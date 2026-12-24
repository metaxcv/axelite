/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { StorageEstimateInfo } from '../filesystem/types.ts';

export interface HeapMeasurement {
  readonly available: boolean;
  readonly usedBytes?: number;
  readonly totalBytes?: number;
  readonly limitBytes?: number;
  readonly usedPercent?: number;
  readonly source: 'performance-memory' | 'unavailable';
}

export interface DiagnosticsThresholds {
  readonly heapWarningPercent: number;
  readonly storageWarningPercent: number;
  readonly activeAppsWarningCount: number;
  readonly activeTasksWarningCount: number;
}

export interface DiagnosticsWarning {
  readonly id: string;
  readonly metric: 'heap' | 'storage' | 'apps' | 'tasks';
  readonly value: number;
  readonly threshold: number;
  readonly message: string;
  readonly timestamp: number;
}

export interface DiagnosticsSnapshot {
  readonly timestamp: number;
  readonly uptimeMs: number;
  readonly heap: HeapMeasurement;
  readonly storage: StorageEstimateInfo;
  readonly activeApps: number;
  readonly activeTasks: number;
  readonly runningServices: number;
  readonly errorCount: number;
  readonly deviceDiagnostics: Readonly<Record<string, unknown>> | null;
  readonly unavailableHardwareNotice: string;
  readonly warnings: readonly DiagnosticsWarning[];
}
