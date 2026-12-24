/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { KernelState } from '../kernel/constants.ts';
import type { DeviceCapabilities } from '../devices/shared/types.ts';
import type { DiagnosticsSnapshot } from '../diagnostics/types.ts';

export interface SystemInfo {
  readonly kernelName: string;
  readonly kernelVersion: string;
  readonly kernelIdentity: string;
  readonly apiVersion: string;
  readonly runtimeStatus: KernelState;
  readonly distributionName?: string;
  readonly distributionVersion?: string;
  readonly browser: string;
  readonly platform: string;
  readonly architecture: string;
  readonly device: DeviceCapabilities;
  readonly diagnostics: DiagnosticsSnapshot;
}

export type FastfetchFieldKey =
  | 'os'
  | 'kernel'
  | 'api'
  | 'status'
  | 'uptime'
  | 'device'
  | 'platform'
  | 'architecture'
  | 'browser'
  | 'display'
  | 'storage'
  | 'memory'
  | 'cores'
  | 'apps'
  | 'tasks'
  | 'services'
  | 'webxr';

export interface FastfetchColorTheme {
  readonly logo?: string;
  readonly label?: string;
  readonly value?: string;
  readonly header?: string;
  readonly separator?: string;
  readonly reset?: string;
}

export interface FastfetchOptions {
  readonly logo?: readonly string[] | string;
  readonly colors?: FastfetchColorTheme;
  readonly labels?: Partial<Record<FastfetchFieldKey, string>>;
  readonly fields?: readonly FastfetchFieldKey[];
  readonly header?: string;
  readonly separator?: string;
  readonly logoGap?: number;
  readonly useAnsiColors?: boolean;
  readonly showUnavailable?: boolean;
}

export interface FastfetchEntry {
  readonly key: FastfetchFieldKey;
  readonly label: string;
  readonly value: string;
}
