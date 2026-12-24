/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export enum ServiceState {
  REGISTERED = 'registered',
  STARTING = 'starting',
  RUNNING = 'running',
  STOPPING = 'stopping',
  STOPPED = 'stopped',
  FAILED = 'failed',
}

export interface ServiceContext {
  getService<T>(name: string): T | undefined;
  requireService<T>(name: string): T;
  readonly signal?: AbortSignal;
}

export interface ServiceDefinition<TInstance = unknown> {
  readonly name: string;
  readonly version?: string;
  readonly description?: string;
  readonly dependencies?: readonly string[];
  init(context: ServiceContext): Promise<TInstance> | TInstance;
  start?(instance: TInstance, context: ServiceContext): Promise<void> | void;
  stop?(instance: TInstance): Promise<void> | void;
  dispose?(instance: TInstance): Promise<void> | void;
}

export interface ServiceDescriptor {
  readonly name: string;
  readonly version: string;
  readonly description?: string;
  readonly dependencies: readonly string[];
  readonly state: ServiceState;
  readonly startedAt?: number;
  readonly error?: string;
}
