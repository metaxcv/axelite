/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { EventBus } from '../events/event-bus.ts';
import type { VirtualFileSystem } from '../filesystem/vfs.ts';
import type { SystemLogger } from '../logging/logger.ts';
import type { NotificationCenter } from '../notifications/manager.ts';
import type { DiagnosticsSnapshot, DiagnosticsThresholds, DiagnosticsWarning, HeapMeasurement } from './types.ts';

interface PerformanceWithMemory extends Performance {
  readonly memory?: {
    readonly usedJSHeapSize: number;
    readonly totalJSHeapSize: number;
    readonly jsHeapSizeLimit: number;
  };
}

export const DEFAULT_DIAGNOSTICS_THRESHOLDS: DiagnosticsThresholds = Object.freeze({
  heapWarningPercent: 80,
  storageWarningPercent: 85,
  activeAppsWarningCount: 16,
  activeTasksWarningCount: 8,
});

export interface DiagnosticsServiceOptions {
  readonly events: EventBus;
  readonly logger: SystemLogger;
  readonly notifications: NotificationCenter;
  readonly fs: VirtualFileSystem;
  readonly getUptimeMs: () => number;
  readonly getActiveApps: () => number;
  readonly getActiveTasks: () => number;
  readonly getRunningServices: () => number;
  readonly getErrorCount: () => number;
  readonly getDeviceDiagnostics: () => Readonly<Record<string, unknown>> | null;
  readonly thresholds?: Partial<DiagnosticsThresholds>;
}

/**
 * Monitors browser-observable runtime resources (JS heap, storage quota, uptime,
 * apps, services, tasks) with configurable warning thresholds.
 * Explicitly labels unavailable hardware metrics rather than fabricating values.
 */
export class DiagnosticsService {
  private readonly options: DiagnosticsServiceOptions;
  private thresholds: DiagnosticsThresholds;
  private warningSequence = 0;

  constructor(options: DiagnosticsServiceOptions) {
    this.options = options;
    this.thresholds = Object.freeze({
      ...DEFAULT_DIAGNOSTICS_THRESHOLDS,
      ...options.thresholds,
    });
  }

  public getThresholds(): DiagnosticsThresholds {
    return this.thresholds;
  }

  public setThresholds(overrides: Partial<DiagnosticsThresholds>): DiagnosticsThresholds {
    this.thresholds = Object.freeze({
      ...this.thresholds,
      ...overrides,
    });
    return this.thresholds;
  }

  public measureHeap(): HeapMeasurement {
    const perf = typeof performance !== 'undefined' ? (performance as PerformanceWithMemory) : undefined;
    const mem = perf?.memory;
    if (!mem || typeof mem.usedJSHeapSize !== 'number') {
      return { available: false, source: 'unavailable' };
    }
    const usedPercent =
      mem.jsHeapSizeLimit > 0
        ? Number(((mem.usedJSHeapSize / mem.jsHeapSizeLimit) * 100).toFixed(2))
        : undefined;
    return {
      available: true,
      usedBytes: mem.usedJSHeapSize,
      totalBytes: mem.totalJSHeapSize,
      limitBytes: mem.jsHeapSizeLimit,
      usedPercent,
      source: 'performance-memory',
    };
  }

  public async snapshot(): Promise<DiagnosticsSnapshot> {
    const timestamp = Date.now();
    const heap = this.measureHeap();
    const storage = await this.options.fs.estimateStorage();
    const activeApps = this.options.getActiveApps();
    const activeTasks = this.options.getActiveTasks();
    const runningServices = this.options.getRunningServices();
    const errorCount = this.options.getErrorCount();
    const warnings: DiagnosticsWarning[] = [];

    const pushWarning = (metric: DiagnosticsWarning['metric'], value: number, threshold: number, message: string): void => {
      const warning: DiagnosticsWarning = Object.freeze({
        id: `diag-${++this.warningSequence}`,
        metric,
        value,
        threshold,
        message,
        timestamp,
      });
      warnings.push(warning);
      this.options.logger.warn('diagnostics', 'diagnostics', message, { metric, value, threshold });
      this.options.notifications.warn('diagnostics', `Threshold warning: ${metric}`, message);
      this.options.events.emit('diagnostics:warning', warning);
    };

    if (heap.available && heap.usedPercent !== undefined && heap.usedPercent >= this.thresholds.heapWarningPercent) {
      pushWarning(
        'heap',
        heap.usedPercent,
        this.thresholds.heapWarningPercent,
        `JS heap usage at ${heap.usedPercent}% exceeds threshold (${this.thresholds.heapWarningPercent}%).`,
      );
    }

    if (storage.available && storage.usagePercent !== undefined && storage.usagePercent >= this.thresholds.storageWarningPercent) {
      pushWarning(
        'storage',
        storage.usagePercent,
        this.thresholds.storageWarningPercent,
        `Browser storage quota usage at ${storage.usagePercent}% exceeds threshold (${this.thresholds.storageWarningPercent}%).`,
      );
    }

    if (activeApps >= this.thresholds.activeAppsWarningCount) {
      pushWarning(
        'apps',
        activeApps,
        this.thresholds.activeAppsWarningCount,
        `Active application count (${activeApps}) reached threshold (${this.thresholds.activeAppsWarningCount}).`,
      );
    }

    if (activeTasks >= this.thresholds.activeTasksWarningCount) {
      pushWarning(
        'tasks',
        activeTasks,
        this.thresholds.activeTasksWarningCount,
        `Active background task count (${activeTasks}) reached threshold (${this.thresholds.activeTasksWarningCount}).`,
      );
    }

    return Object.freeze({
      timestamp,
      uptimeMs: this.options.getUptimeMs(),
      heap,
      storage,
      activeApps,
      activeTasks,
      runningServices,
      errorCount,
      deviceDiagnostics: this.options.getDeviceDiagnostics(),
      unavailableHardwareNotice:
        'Physical RAM, CPU temperature, and low-level firmware sensors are not exposed by standard browser APIs.',
      warnings: Object.freeze(warnings),
    });
  }
}
