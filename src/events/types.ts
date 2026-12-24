/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { KernelState } from '../kernel/constants.ts';
import type { ErrorReport } from '../kernel/errors.ts';
import type { LogEntry } from '../logging/types.ts';
import type { Notification } from '../notifications/types.ts';
import type { DiagnosticsWarning } from '../diagnostics/types.ts';
import type { DeviceCapabilities, DeviceType } from '../devices/shared/types.ts';
import type { PermissionScope } from '../permissions/types.ts';
import type { AppState } from '../applications/types.ts';
import type { ServiceState } from '../services/types.ts';

/**
 * Strongly typed map of built-in Axelite kernel events.
 * Distributions can extend this map via declaration merging or custom generic event maps.
 */
export interface KernelEventMap {
  'kernel:state': { readonly previous: KernelState; readonly current: KernelState; readonly timestamp: number };
  'kernel:booted': { readonly version: string; readonly apiVersion: string; readonly distributionName?: string; readonly timestamp: number };
  'kernel:shutdown': { readonly reason: string; readonly timestamp: number };
  'kernel:error': ErrorReport;
  'log:entry': LogEntry;
  'service:registered': { readonly name: string; readonly version: string; readonly dependencies: readonly string[] };
  'service:state': { readonly name: string; readonly state: ServiceState; readonly error?: string };
  'service:unregistered': { readonly name: string };
  'app:registered': { readonly id: string; readonly name: string; readonly version: string };
  'app:state': { readonly id: string; readonly previous: AppState; readonly current: AppState };
  'app:unregistered': { readonly id: string };
  'permission:granted': { readonly subject: string; readonly permission: PermissionScope };
  'permission:revoked': { readonly subject: string; readonly permission: PermissionScope };
  'permission:denied': { readonly subject: string; readonly permission: PermissionScope; readonly reason: string };
  'fs:changed': { readonly operation: 'write' | 'delete' | 'mkdir' | 'rename' | 'clear'; readonly path: string; readonly targetPath?: string };
  'device:detected': { readonly deviceType: DeviceType; readonly capabilities: DeviceCapabilities };
  'device:adapted': { readonly deviceType: DeviceType; readonly adapterName: string };
  'worker:started': { readonly id: string; readonly name: string };
  'worker:completed': { readonly id: string; readonly name: string; readonly durationMs: number };
  'worker:terminated': { readonly id: string; readonly name: string };
  'worker:error': { readonly id: string; readonly name: string; readonly message: string };
  'offline:status': { readonly registered: boolean; readonly scope?: string; readonly state?: string };
  'notification:created': Notification;
  'notification:dismissed': { readonly id: string };
  'notification:cleared': { readonly count: number };
  'diagnostics:warning': DiagnosticsWarning;
}

export type EventHandler<Payload> = (payload: Payload) => void;
export type WildcardEventHandler<TMap> = <K extends keyof TMap & string>(event: K, payload: TMap[K]) => void;
export type Unsubscribe = () => void;

export interface EventRecord<TMap = Record<string, unknown>> {
  readonly event: keyof TMap & string;
  readonly payload: unknown;
  readonly timestamp: number;
}
