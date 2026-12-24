/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  API_VERSION,
  ErrorCategory,
  ErrorCode,
  KERNEL_IDENTITY,
  KERNEL_NAME,
  KERNEL_VERSION,
  KernelState,
} from './constants.ts';
import { AxeliteError, ErrorReporter } from './errors.ts';
import { OfflineManager } from './offline.ts';
import type { KernelOptions, KernelSnapshot, ShutdownOptions } from './types.ts';
import { BackgroundTaskManager } from './workers.ts';
import { EventBus } from '../events/event-bus.ts';
import { SystemLogger } from '../logging/logger.ts';
import { ServiceManager, ServiceState } from '../services/index.ts';
import { PermissionManager } from '../permissions/manager.ts';
import { VirtualFileSystem } from '../filesystem/vfs.ts';
import { ApplicationManager } from '../applications/manager.ts';
import { NotificationCenter } from '../notifications/manager.ts';
import { DiagnosticsService } from '../diagnostics/monitor.ts';
import { detectDeviceCapabilities } from '../devices/shared/detect.ts';
import type { DeviceAdapter, DeviceCapabilities, DeviceType } from '../devices/shared/types.ts';
import { getDeviceModule } from '../devices/index.ts';
import { collectSystemInfo } from '../system-info/collector.ts';
import { formatFastfetch } from '../system-info/fastfetch.ts';
import type { FastfetchOptions, SystemInfo } from '../system-info/types.ts';

/**
 * Core Axelite Web Kernel runtime.
 *
 * Framework-independent foundation that wires events, logging, error reporting,
 * services, applications, permissions, IndexedDB VFS, Web Workers, Service Worker
 * offline support, device detection/adaptation, notifications, diagnostics, and
 * Fastfetch-compatible system information — with zero built-in UI.
 */
export class AxeliteKernel {
  public readonly name = KERNEL_NAME;
  public readonly version = KERNEL_VERSION;
  public readonly identity = KERNEL_IDENTITY;
  public readonly apiVersion = API_VERSION;

  public readonly logger: SystemLogger;
  public readonly errors: ErrorReporter;
  public readonly events: EventBus;
  public readonly notifications: NotificationCenter;
  public readonly permissions: PermissionManager;
  public readonly services: ServiceManager;
  public readonly fs: VirtualFileSystem;
  public readonly apps: ApplicationManager;
  public readonly workers: BackgroundTaskManager;
  public readonly offline: OfflineManager;
  public readonly diagnostics: DiagnosticsService;

  private readonly options: KernelOptions;
  private _state: KernelState = KernelState.IDLE;
  private bootedAt: number | null = null;
  private _deviceCapabilities: DeviceCapabilities | null = null;
  private _deviceAdapter: DeviceAdapter<unknown, unknown> | null = null;

  constructor(options: KernelOptions = {}) {
    this.options = options;
    this.logger = new SystemLogger({ maxEntries: options.maxLogEntries });
    this.errors = new ErrorReporter({ maxReports: options.maxErrorReports, logger: this.logger });

    this.events = new EventBus({
      maxHistory: options.maxEventHistory,
      onHandlerError: (eventName, error) => {
        this.errors.report(
          new AxeliteError({
            code: ErrorCode.EVENT_HANDLER_FAILED,
            category: ErrorCategory.EVENT,
            source: `event:${eventName}`,
            message: error instanceof Error ? error.message : String(error),
            cause: error,
          }),
          `event:${eventName}`,
          ErrorCategory.EVENT,
        );
      },
    });

    this.logger.subscribe((entry) => {
      this.events.emit('log:entry', entry);
    });

    this.errors.subscribe((report) => {
      this.events.emit('kernel:error', report);
    });

    this.notifications = new NotificationCenter({
      events: this.events,
      logger: this.logger,
      maxHistory: options.maxNotifications,
    });

    this.permissions = new PermissionManager({
      events: this.events,
      logger: this.logger,
      policy: options.permissionPolicy,
    });

    this.services = new ServiceManager({
      events: this.events,
      logger: this.logger,
      errors: this.errors,
    });

    this.fs = new VirtualFileSystem({
      ...options.filesystem,
      events: this.events,
      logger: this.logger,
    });

    this.apps = new ApplicationManager({
      events: this.events,
      logger: this.logger,
      errors: this.errors,
      permissions: this.permissions,
      services: this.services,
      fs: this.fs,
      notifications: this.notifications,
    });

    this.workers = new BackgroundTaskManager({
      events: this.events,
      logger: this.logger,
      errors: this.errors,
    });

    this.offline = new OfflineManager({
      events: this.events,
      logger: this.logger,
      errors: this.errors,
    });

    this.diagnostics = new DiagnosticsService({
      events: this.events,
      logger: this.logger,
      notifications: this.notifications,
      fs: this.fs,
      getUptimeMs: () => this.uptimeMs,
      getActiveApps: () => this.apps.getActiveCount(),
      getActiveTasks: () => this.workers.getActiveCount(),
      getRunningServices: () => this.services.list().filter((svc) => svc.state === ServiceState.RUNNING).length,
      getErrorCount: () => this.errors.getReports().length,
      getDeviceDiagnostics: () => this._deviceAdapter?.getDiagnostics() ?? null,
      thresholds: options.diagnosticsThresholds,
    });
  }

  public get state(): KernelState {
    return this._state;
  }

  public get uptimeMs(): number {
    return this.bootedAt === null ? 0 : Math.max(0, Date.now() - this.bootedAt);
  }

  public get deviceCapabilities(): DeviceCapabilities | null {
    return this._deviceCapabilities;
  }

  public get deviceAdapter(): DeviceAdapter<unknown, unknown> | null {
    return this._deviceAdapter;
  }

  public async boot(): Promise<KernelSnapshot> {
    if (this._state === KernelState.RUNNING) {
      return this.getSnapshot();
    }
    if (this._state === KernelState.BOOTING || this._state === KernelState.SHUTTING_DOWN) {
      throw new AxeliteError({
        code: ErrorCode.KERNEL_INVALID_STATE,
        category: ErrorCategory.KERNEL,
        source: 'kernel',
        message: `Cannot boot kernel from state "${this._state}".`,
      });
    }

    this.transitionState(KernelState.BOOTING);
    this.logger.info('kernel', 'kernel', `Booting ${this.identity} (API ${this.apiVersion})`);

    try {
      // 1. Detect device capabilities honestly.
      this._deviceCapabilities = await detectDeviceCapabilities(this.options.targetDevice);
      this.logger.info('device', 'kernel', `Detected device profile "${this._deviceCapabilities.detectedType}"`, {
        basis: this._deviceCapabilities.detectionBasis,
        confidence: this._deviceCapabilities.confidence,
      });
      this.events.emit('device:detected', {
        deviceType: this._deviceCapabilities.detectedType,
        capabilities: this._deviceCapabilities,
      });

      // 2. Activate matching device adapter (or custom adapter).
      const adapter =
        this.options.deviceAdapter ??
        getDeviceModule(this._deviceCapabilities.detectedType).createAdapter();
      await adapter.activate({
        events: this.events,
        logger: this.logger,
        notifications: this.notifications,
        capabilities: this._deviceCapabilities,
      });
      this._deviceAdapter = adapter;
      this.events.emit('device:adapted', {
        deviceType: adapter.deviceType,
        adapterName: adapter.name,
      });

      // 3. Mount IndexedDB virtual filesystem if enabled and available.
      if (this.options.mountFilesystemOnBoot ?? true) {
        if (typeof indexedDB !== 'undefined' || this.options.filesystem?.indexedDB) {
          await this.fs.open();
        } else {
          this.logger.warn('filesystem', 'kernel', 'IndexedDB unavailable; virtual filesystem not mounted automatically.');
        }
      }

      // 4. Start registered services in topological dependency order.
      await this.services.startAll();

      // 5. Optional offline service worker registration.
      if (this.options.serviceWorkerUrl && this.offline.isSupported) {
        await this.offline.register({ scriptUrl: this.options.serviceWorkerUrl });
      }

      this.bootedAt = Date.now();
      this.transitionState(KernelState.RUNNING);
      this.logger.info('lifecycle', 'kernel', `${this.identity} boot complete`);
      this.events.emit('kernel:booted', {
        version: this.version,
        apiVersion: this.apiVersion,
        distributionName: this.options.distributionName,
        timestamp: this.bootedAt,
      });

      return this.getSnapshot();
    } catch (error) {
      this.transitionState(KernelState.ERROR);
      const wrapped =
        error instanceof AxeliteError
          ? error
          : new AxeliteError({
              code: ErrorCode.KERNEL_BOOT_FAILED,
              category: ErrorCategory.KERNEL,
              source: 'kernel',
              message: `Kernel boot failed: ${error instanceof Error ? error.message : String(error)}`,
              cause: error,
            });
      this.errors.report(wrapped, 'kernel', ErrorCategory.KERNEL);
      throw wrapped;
    }
  }

  public async shutdown(options: ShutdownOptions = {}): Promise<void> {
    if (this._state === KernelState.STOPPED || this._state === KernelState.IDLE) {
      return;
    }
    const reason = options.reason ?? 'requested';
    this.transitionState(KernelState.SHUTTING_DOWN);
    this.logger.info('lifecycle', 'kernel', `Shutting down ${this.identity} (${reason})`);

    try {
      await this.apps.stopAll();
      this.workers.terminateAll();
      await this.services.stopAll();

      if (this._deviceAdapter) {
        await this._deviceAdapter.deactivate();
        this._deviceAdapter = null;
      }

      if (options.unregisterOfflineWorker) {
        await this.offline.unregister();
      }

      this.fs.close();
      this.bootedAt = null;
      this.transitionState(KernelState.STOPPED);
      this.events.emit('kernel:shutdown', { reason, timestamp: Date.now() });
      this.logger.info('lifecycle', 'kernel', `${this.identity} shutdown complete`);
    } catch (error) {
      this.transitionState(KernelState.ERROR);
      this.errors.report(
        new AxeliteError({
          code: ErrorCode.KERNEL_SHUTDOWN_FAILED,
          category: ErrorCategory.KERNEL,
          source: 'kernel',
          message: `Kernel shutdown failed: ${error instanceof Error ? error.message : String(error)}`,
          cause: error,
        }),
        'kernel',
        ErrorCategory.KERNEL,
      );
      throw error;
    }
  }

  /**
   * Switches the active device adaptation module at runtime without rebooting the kernel.
   */
  public async switchDeviceAdapter(
    target: DeviceType | DeviceAdapter<unknown, unknown>,
  ): Promise<DeviceAdapter<unknown, unknown>> {
    if (this._deviceAdapter) {
      await this._deviceAdapter.deactivate();
    }

    const capabilities =
      this._deviceCapabilities ??
      (await detectDeviceCapabilities(typeof target === 'string' ? target : target.deviceType));
    this._deviceCapabilities = capabilities;

    const adapter = typeof target === 'string' ? getDeviceModule(target).createAdapter() : target;
    await adapter.activate({
      events: this.events,
      logger: this.logger,
      notifications: this.notifications,
      capabilities,
    });
    this._deviceAdapter = adapter;
    this.events.emit('device:adapted', {
      deviceType: adapter.deviceType,
      adapterName: adapter.name,
    });
    return adapter;
  }

  public getSnapshot(): KernelSnapshot {
    return Object.freeze({
      name: this.name,
      version: this.version,
      identity: this.identity,
      apiVersion: this.apiVersion,
      state: this._state,
      distributionName: this.options.distributionName,
      distributionVersion: this.options.distributionVersion,
      bootedAt: this.bootedAt,
      uptimeMs: this.uptimeMs,
      deviceType: this._deviceCapabilities?.detectedType ?? null,
      activeAdapter: this._deviceAdapter?.name ?? null,
    });
  }

  public async getSystemInfo(): Promise<SystemInfo> {
    const device = this._deviceCapabilities ?? (await detectDeviceCapabilities(this.options.targetDevice));
    const diagnostics = await this.diagnostics.snapshot();
    return collectSystemInfo({
      runtimeStatus: this._state,
      distributionName: this.options.distributionName,
      distributionVersion: this.options.distributionVersion,
      device,
      diagnostics,
    });
  }

  public async formatSystemInfo(options?: FastfetchOptions): Promise<string> {
    const info = await this.getSystemInfo();
    return formatFastfetch(info, options);
  }

  private transitionState(next: KernelState): void {
    const previous = this._state;
    this._state = next;
    this.events.emit('kernel:state', {
      previous,
      current: next,
      timestamp: Date.now(),
    });
  }
}

export function createAxeliteKernel(options?: KernelOptions): AxeliteKernel {
  return new AxeliteKernel(options);
}
