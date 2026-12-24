/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ErrorCategory, ErrorCode } from '../kernel/constants.ts';
import { AxeliteError, type ErrorReporter } from '../kernel/errors.ts';
import type { EventBus } from '../events/event-bus.ts';
import type { SystemLogger } from '../logging/logger.ts';
import {
  ServiceState,
  type ServiceContext,
  type ServiceDefinition,
  type ServiceDescriptor,
} from './types.ts';

interface ServiceRecord {
  definition: ServiceDefinition<unknown>;
  state: ServiceState;
  instance?: unknown;
  startedAt?: number;
  error?: string;
}

export interface ServiceManagerOptions {
  readonly events: EventBus;
  readonly logger: SystemLogger;
  readonly errors: ErrorReporter;
}

/**
 * Dependency-aware service manager supporting topological startup and reverse shutdown.
 */
export class ServiceManager {
  private readonly records = new Map<string, ServiceRecord>();
  private readonly events: EventBus;
  private readonly logger: SystemLogger;
  private readonly errors: ErrorReporter;

  constructor(options: ServiceManagerOptions) {
    this.events = options.events;
    this.logger = options.logger;
    this.errors = options.errors;
  }

  public register<TInstance>(definition: ServiceDefinition<TInstance>): void {
    const name = definition.name.trim();
    if (!name) {
      throw new AxeliteError({
        code: ErrorCode.SERVICE_LIFECYCLE_FAILED,
        category: ErrorCategory.SERVICE,
        source: 'services',
        message: 'Service name must be a non-empty string.',
      });
    }
    if (this.records.has(name)) {
      throw new AxeliteError({
        code: ErrorCode.SERVICE_DUPLICATE,
        category: ErrorCategory.SERVICE,
        source: 'services',
        message: `Service "${name}" is already registered.`,
      });
    }

    const record: ServiceRecord = {
      definition: definition as ServiceDefinition<unknown>,
      state: ServiceState.REGISTERED,
    };
    this.records.set(name, record);

    const version = definition.version ?? '1.0.0';
    const dependencies = definition.dependencies ? [...definition.dependencies] : [];
    this.logger.info('service', 'services', `Registered service "${name}" v${version}`, {
      dependencies,
    });
    this.events.emit('service:registered', { name, version, dependencies });
  }

  public unregister(name: string): void {
    const record = this.records.get(name);
    if (!record) return;
    if (record.state === ServiceState.RUNNING) {
      throw new AxeliteError({
        code: ErrorCode.SERVICE_LIFECYCLE_FAILED,
        category: ErrorCategory.SERVICE,
        source: 'services',
        message: `Cannot unregister running service "${name}". Stop it first.`,
      });
    }
    this.records.delete(name);
    this.logger.info('service', 'services', `Unregistered service "${name}"`);
    this.events.emit('service:unregistered', { name });
  }

  public get<T>(name: string): T | undefined {
    return this.records.get(name)?.instance as T | undefined;
  }

  public require<T>(name: string): T {
    const record = this.records.get(name);
    if (!record || record.instance === undefined) {
      throw new AxeliteError({
        code: ErrorCode.SERVICE_NOT_FOUND,
        category: ErrorCategory.SERVICE,
        source: 'services',
        message: `Required service "${name}" is not initialized.`,
      });
    }
    return record.instance as T;
  }

  public has(name: string): boolean {
    return this.records.has(name);
  }

  public list(): readonly ServiceDescriptor[] {
    return Array.from(this.records.values()).map((record) => ({
      name: record.definition.name,
      version: record.definition.version ?? '1.0.0',
      description: record.definition.description,
      dependencies: record.definition.dependencies ? [...record.definition.dependencies] : [],
      state: record.state,
      startedAt: record.startedAt,
      error: record.error,
    }));
  }

  public resolveOrder(targetNames?: readonly string[]): string[] {
    const names = targetNames ? [...targetNames] : Array.from(this.records.keys());
    const visited = new Set<string>();
    const visiting = new Set<string>();
    const order: string[] = [];

    const visit = (name: string): void => {
      if (visited.has(name)) return;
      if (visiting.has(name)) {
        throw new AxeliteError({
          code: ErrorCode.SERVICE_DEPENDENCY_CYCLE,
          category: ErrorCategory.SERVICE,
          source: 'services',
          message: `Circular service dependency detected involving "${name}".`,
        });
      }
      const record = this.records.get(name);
      if (!record) {
        throw new AxeliteError({
          code: ErrorCode.SERVICE_DEPENDENCY_MISSING,
          category: ErrorCategory.SERVICE,
          source: 'services',
          message: `Missing service dependency "${name}".`,
        });
      }

      visiting.add(name);
      for (const dep of record.definition.dependencies ?? []) {
        if (!this.records.has(dep)) {
          throw new AxeliteError({
            code: ErrorCode.SERVICE_DEPENDENCY_MISSING,
            category: ErrorCategory.SERVICE,
            source: 'services',
            message: `Service "${name}" depends on unregistered service "${dep}".`,
          });
        }
        visit(dep);
      }
      visiting.delete(name);
      visited.add(name);
      order.push(name);
    };

    for (const name of names) {
      visit(name);
    }

    return order;
  }

  public async startService(name: string, signal?: AbortSignal): Promise<void> {
    const order = this.resolveOrder([name]);
    for (const serviceName of order) {
      await this.startSingle(serviceName, signal);
    }
  }

  public async startAll(signal?: AbortSignal): Promise<void> {
    const order = this.resolveOrder();
    for (const serviceName of order) {
      await this.startSingle(serviceName, signal);
    }
  }

  public async stopService(name: string): Promise<void> {
    const record = this.records.get(name);
    if (!record) {
      throw new AxeliteError({
        code: ErrorCode.SERVICE_NOT_FOUND,
        category: ErrorCategory.SERVICE,
        source: 'services',
        message: `Service "${name}" is not registered.`,
      });
    }
    if (record.state !== ServiceState.RUNNING && record.state !== ServiceState.STARTING) {
      return;
    }

    this.setState(record, ServiceState.STOPPING);
    try {
      if (record.definition.stop && record.instance !== undefined) {
        await record.definition.stop(record.instance);
      }
      if (record.definition.dispose && record.instance !== undefined) {
        await record.definition.dispose(record.instance);
      }
      this.setState(record, ServiceState.STOPPED);
      this.logger.info('service', 'services', `Stopped service "${name}"`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.setState(record, ServiceState.FAILED, message);
      this.errors.report(error, `service:${name}`, ErrorCategory.SERVICE);
      throw error;
    }
  }

  public async stopAll(): Promise<void> {
    let order: string[];
    try {
      order = this.resolveOrder().reverse();
    } catch {
      order = Array.from(this.records.keys()).reverse();
    }

    for (const serviceName of order) {
      try {
        await this.stopService(serviceName);
      } catch {
        // Continue shutting down remaining services after reporting error.
      }
    }
  }

  private async startSingle(name: string, signal?: AbortSignal): Promise<void> {
    const record = this.records.get(name);
    if (!record) {
      throw new AxeliteError({
        code: ErrorCode.SERVICE_NOT_FOUND,
        category: ErrorCategory.SERVICE,
        source: 'services',
        message: `Service "${name}" is not registered.`,
      });
    }
    if (record.state === ServiceState.RUNNING) {
      return;
    }

    const context: ServiceContext = {
      getService: <T>(depName: string) => this.get<T>(depName),
      requireService: <T>(depName: string) => this.require<T>(depName),
      signal,
    };

    this.setState(record, ServiceState.STARTING);
    try {
      const instance = await record.definition.init(context);
      record.instance = instance;
      if (record.definition.start) {
        await record.definition.start(instance, context);
      }
      record.startedAt = Date.now();
      this.setState(record, ServiceState.RUNNING);
      this.logger.info('service', 'services', `Started service "${name}"`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.setState(record, ServiceState.FAILED, message);
      this.errors.report(error, `service:${name}`, ErrorCategory.SERVICE);
      throw error;
    }
  }

  private setState(record: ServiceRecord, state: ServiceState, error?: string): void {
    record.state = state;
    record.error = error;
    this.events.emit('service:state', {
      name: record.definition.name,
      state,
      error,
    });
  }
}
