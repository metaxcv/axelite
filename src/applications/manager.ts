/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ErrorCategory, ErrorCode } from '../kernel/constants.ts';
import { AxeliteError, type ErrorReporter } from '../kernel/errors.ts';
import type { EventBus } from '../events/event-bus.ts';
import type { VirtualFileSystem } from '../filesystem/vfs.ts';
import type { SystemLogger } from '../logging/logger.ts';
import type { NotificationCenter } from '../notifications/manager.ts';
import type { PermissionManager } from '../permissions/manager.ts';
import type { ServiceManager } from '../services/registry.ts';
import { AppState, type AppContext, type AppManifest, type AppRecord } from './types.ts';

interface InternalAppEntry {
  readonly manifest: AppManifest;
  state: AppState;
  context?: AppContext;
  launchedAt?: number;
  lastError?: string;
}

export interface ApplicationManagerOptions {
  readonly events: EventBus;
  readonly logger: SystemLogger;
  readonly errors: ErrorReporter;
  readonly permissions: PermissionManager;
  readonly services: ServiceManager;
  readonly fs: VirtualFileSystem;
  readonly notifications: NotificationCenter;
}

/**
 * Manages application registration, declared permission grants, and lifecycle transitions.
 */
export class ApplicationManager {
  private readonly apps = new Map<string, InternalAppEntry>();
  private readonly events: EventBus;
  private readonly logger: SystemLogger;
  private readonly errors: ErrorReporter;
  private readonly permissions: PermissionManager;
  private readonly services: ServiceManager;
  private readonly fs: VirtualFileSystem;
  private readonly notifications: NotificationCenter;

  constructor(options: ApplicationManagerOptions) {
    this.events = options.events;
    this.logger = options.logger;
    this.errors = options.errors;
    this.permissions = options.permissions;
    this.services = options.services;
    this.fs = options.fs;
    this.notifications = options.notifications;
  }

  public register(manifest: AppManifest, autoGrantDeclaredPermissions = false): void {
    const id = manifest.id.trim();
    if (!id) {
      throw new AxeliteError({
        code: ErrorCode.APP_LIFECYCLE_FAILED,
        category: ErrorCategory.APPLICATION,
        source: 'applications',
        message: 'Application id must be a non-empty string.',
      });
    }
    if (this.apps.has(id)) {
      throw new AxeliteError({
        code: ErrorCode.APP_DUPLICATE,
        category: ErrorCategory.APPLICATION,
        source: 'applications',
        message: `Application "${id}" is already registered.`,
      });
    }

    this.apps.set(id, {
      manifest,
      state: AppState.REGISTERED,
    });

    if (autoGrantDeclaredPermissions && manifest.permissions) {
      const subject = `app:${id}`;
      for (const perm of manifest.permissions) {
        this.permissions.grant(subject, perm, { grantedBy: 'kernel:registration' });
      }
    }

    this.logger.info('application', 'applications', `Registered application "${manifest.name}" (${id}) v${manifest.version}`);
    this.events.emit('app:registered', { id, name: manifest.name, version: manifest.version });
  }

  public async unregister(id: string): Promise<void> {
    const entry = this.apps.get(id);
    if (!entry) return;
    if (entry.state === AppState.RUNNING || entry.state === AppState.SUSPENDED) {
      await this.stop(id);
    }
    this.permissions.revokeAll(`app:${id}`);
    this.apps.delete(id);
    this.logger.info('application', 'applications', `Unregistered application "${id}"`);
    this.events.emit('app:unregistered', { id });
  }

  public async launch(id: string, args: Readonly<Record<string, unknown>> = {}): Promise<void> {
    const entry = this.requireApp(id);
    if (entry.state === AppState.RUNNING) {
      if (entry.manifest.singleton ?? true) {
        return;
      }
    }

    const subject = `app:${id}`;
    const context: AppContext = {
      appId: id,
      args,
      events: this.events,
      logger: this.logger,
      fs: this.fs,
      notifications: this.notifications,
      hasPermission: (permission) => this.permissions.has(subject, permission),
      assertPermission: (permission) => this.permissions.assert(subject, permission),
      getService: <T>(name: string) => this.services.get<T>(name),
    };

    entry.context = context;
    this.setState(entry, AppState.STARTING);

    try {
      if (entry.manifest.onLaunch) {
        await entry.manifest.onLaunch(context);
      }
      entry.launchedAt = Date.now();
      entry.lastError = undefined;
      this.setState(entry, AppState.RUNNING);
      this.logger.info('application', 'applications', `Launched application "${id}"`);
    } catch (error) {
      entry.lastError = error instanceof Error ? error.message : String(error);
      this.setState(entry, AppState.FAILED);
      this.errors.report(error, `app:${id}`, ErrorCategory.APPLICATION);
      throw error;
    }
  }

  public async suspend(id: string): Promise<void> {
    const entry = this.requireApp(id);
    if (entry.state !== AppState.RUNNING) {
      throw new AxeliteError({
        code: ErrorCode.APP_INVALID_STATE,
        category: ErrorCategory.APPLICATION,
        source: 'applications',
        message: `Cannot suspend app "${id}" from state "${entry.state}".`,
      });
    }
    try {
      if (entry.manifest.onSuspend && entry.context) {
        await entry.manifest.onSuspend(entry.context);
      }
      this.setState(entry, AppState.SUSPENDED);
      this.logger.info('application', 'applications', `Suspended application "${id}"`);
    } catch (error) {
      entry.lastError = error instanceof Error ? error.message : String(error);
      this.setState(entry, AppState.FAILED);
      this.errors.report(error, `app:${id}`, ErrorCategory.APPLICATION);
      throw error;
    }
  }

  public async resume(id: string): Promise<void> {
    const entry = this.requireApp(id);
    if (entry.state !== AppState.SUSPENDED) {
      throw new AxeliteError({
        code: ErrorCode.APP_INVALID_STATE,
        category: ErrorCategory.APPLICATION,
        source: 'applications',
        message: `Cannot resume app "${id}" from state "${entry.state}".`,
      });
    }
    try {
      if (entry.manifest.onResume && entry.context) {
        await entry.manifest.onResume(entry.context);
      }
      this.setState(entry, AppState.RUNNING);
      this.logger.info('application', 'applications', `Resumed application "${id}"`);
    } catch (error) {
      entry.lastError = error instanceof Error ? error.message : String(error);
      this.setState(entry, AppState.FAILED);
      this.errors.report(error, `app:${id}`, ErrorCategory.APPLICATION);
      throw error;
    }
  }

  public async stop(id: string): Promise<void> {
    const entry = this.requireApp(id);
    if (entry.state === AppState.STOPPED || entry.state === AppState.REGISTERED) {
      return;
    }
    this.setState(entry, AppState.STOPPING);
    try {
      if (entry.manifest.onStop && entry.context) {
        await entry.manifest.onStop(entry.context);
      }
      this.setState(entry, AppState.STOPPED);
      this.logger.info('application', 'applications', `Stopped application "${id}"`);
    } catch (error) {
      entry.lastError = error instanceof Error ? error.message : String(error);
      this.setState(entry, AppState.FAILED);
      this.errors.report(error, `app:${id}`, ErrorCategory.APPLICATION);
      throw error;
    }
  }

  public async stopAll(): Promise<void> {
    for (const [id, entry] of this.apps.entries()) {
      if (entry.state === AppState.RUNNING || entry.state === AppState.SUSPENDED) {
        try {
          await this.stop(id);
        } catch {
          // Reported already; continue stopping remaining apps.
        }
      }
    }
  }

  public get(id: string): AppRecord | undefined {
    const entry = this.apps.get(id);
    return entry ? this.toRecord(entry) : undefined;
  }

  public list(): readonly AppRecord[] {
    return Array.from(this.apps.values()).map((entry) => this.toRecord(entry));
  }

  public getActiveCount(): number {
    let count = 0;
    for (const entry of this.apps.values()) {
      if (entry.state === AppState.RUNNING || entry.state === AppState.SUSPENDED) {
        count++;
      }
    }
    return count;
  }

  private requireApp(id: string): InternalAppEntry {
    const entry = this.apps.get(id);
    if (!entry) {
      throw new AxeliteError({
        code: ErrorCode.APP_NOT_FOUND,
        category: ErrorCategory.APPLICATION,
        source: 'applications',
        message: `Application "${id}" is not registered.`,
      });
    }
    return entry;
  }

  private setState(entry: InternalAppEntry, next: AppState): void {
    const previous = entry.state;
    entry.state = next;
    this.events.emit('app:state', { id: entry.manifest.id, previous, current: next });
  }

  private toRecord(entry: InternalAppEntry): AppRecord {
    return Object.freeze({
      id: entry.manifest.id,
      name: entry.manifest.name,
      version: entry.manifest.version,
      description: entry.manifest.description,
      permissions: entry.manifest.permissions ? [...entry.manifest.permissions] : [],
      state: entry.state,
      launchedAt: entry.launchedAt,
      lastError: entry.lastError,
    });
  }
}
