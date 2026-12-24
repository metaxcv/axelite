/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { PermissionScope } from '../permissions/types.ts';
import type { EventBus } from '../events/event-bus.ts';
import type { VirtualFileSystem } from '../filesystem/vfs.ts';
import type { SystemLogger } from '../logging/logger.ts';
import type { NotificationCenter } from '../notifications/manager.ts';

export enum AppState {
  REGISTERED = 'registered',
  STARTING = 'starting',
  RUNNING = 'running',
  SUSPENDED = 'suspended',
  STOPPING = 'stopping',
  STOPPED = 'stopped',
  FAILED = 'failed',
}

export interface AppContext {
  readonly appId: string;
  readonly args: Readonly<Record<string, unknown>>;
  readonly events: EventBus;
  readonly logger: SystemLogger;
  readonly fs: VirtualFileSystem;
  readonly notifications: NotificationCenter;
  hasPermission(permission: PermissionScope): boolean;
  assertPermission(permission: PermissionScope): void;
  getService<T>(name: string): T | undefined;
}

export interface AppManifest {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly description?: string;
  readonly permissions?: readonly PermissionScope[];
  readonly singleton?: boolean;
  onLaunch?(context: AppContext): Promise<void> | void;
  onSuspend?(context: AppContext): Promise<void> | void;
  onResume?(context: AppContext): Promise<void> | void;
  onStop?(context: AppContext): Promise<void> | void;
}

export interface AppRecord {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly description?: string;
  readonly permissions: readonly PermissionScope[];
  readonly state: AppState;
  readonly launchedAt?: number;
  readonly lastError?: string;
}
