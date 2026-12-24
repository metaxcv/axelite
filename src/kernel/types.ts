/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { KernelState } from './constants.ts';
import type { DiagnosticsThresholds } from '../diagnostics/types.ts';
import type { DeviceAdapter, DeviceType } from '../devices/shared/types.ts';
import type { VfsOptions } from '../filesystem/types.ts';
import type { PermissionPolicy } from '../permissions/types.ts';

export interface KernelOptions {
  /** Optional OS distribution metadata supplied by developers building on Axelite. */
  readonly distributionName?: string;
  readonly distributionVersion?: string;
  /** Explicitly target a device form factor instead of auto-detecting. */
  readonly targetDevice?: DeviceType;
  /** Optional custom device adapter instance to activate on boot. */
  readonly deviceAdapter?: DeviceAdapter<unknown, unknown>;
  /** IndexedDB virtual filesystem configuration. */
  readonly filesystem?: VfsOptions;
  /** Skip mounting IndexedDB on boot (useful in constrained environments). */
  readonly mountFilesystemOnBoot?: boolean;
  /** Permission manager default policy. */
  readonly permissionPolicy?: PermissionPolicy;
  /** Configurable diagnostics warning thresholds. */
  readonly diagnosticsThresholds?: Partial<DiagnosticsThresholds>;
  /** Bounded retention sizes. */
  readonly maxLogEntries?: number;
  readonly maxErrorReports?: number;
  readonly maxNotifications?: number;
  readonly maxEventHistory?: number;
  /** Optional Service Worker URL to register automatically on boot. */
  readonly serviceWorkerUrl?: string;
}

export interface KernelSnapshot {
  readonly name: string;
  readonly version: string;
  readonly identity: string;
  readonly apiVersion: string;
  readonly state: KernelState;
  readonly distributionName?: string;
  readonly distributionVersion?: string;
  readonly bootedAt: number | null;
  readonly uptimeMs: number;
  readonly deviceType: DeviceType | null;
  readonly activeAdapter: string | null;
}

export interface ShutdownOptions {
  readonly reason?: string;
  readonly unregisterOfflineWorker?: boolean;
}
