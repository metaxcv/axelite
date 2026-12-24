/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { EventBus } from '../../events/event-bus.ts';
import type { SystemLogger } from '../../logging/logger.ts';
import type { NotificationCenter } from '../../notifications/manager.ts';

export type DeviceType = 'pc' | 'laptop' | 'mobile' | 'tablet' | 'tv' | 'vr';

export interface DisplayInfo {
  readonly width: number | null;
  readonly height: number | null;
  readonly availWidth: number | null;
  readonly availHeight: number | null;
  readonly devicePixelRatio: number | null;
  readonly colorDepth: number | null;
  readonly orientation: string;
  readonly label: 'measured' | 'unavailable';
}

export interface InputCapabilities {
  readonly touch: boolean;
  readonly maxTouchPoints: number;
  readonly finePointer: boolean | null;
  readonly coarsePointer: boolean | null;
  readonly hover: boolean | null;
  readonly keyboardHint: boolean | null;
  readonly pointerLock: boolean;
  readonly stylusHint: boolean;
}

export interface ControllerInfo {
  readonly index: number;
  readonly id: string;
  readonly mapping: string;
  readonly connected: boolean;
  readonly buttonCount: number;
  readonly axisCount: number;
}

export interface WebXRSupport {
  readonly apiAvailable: boolean;
  readonly immersiveVrSupported: boolean | 'unknown';
  readonly immersiveArSupported: boolean | 'unknown';
  readonly inlineSupported: boolean | 'unknown';
}

export interface BrowserCapabilities {
  readonly indexedDB: boolean;
  readonly webWorkers: boolean;
  readonly serviceWorker: boolean;
  readonly storageEstimate: boolean;
  readonly clipboard: boolean;
  readonly geolocation: boolean;
  readonly bluetooth: boolean;
  readonly usb: boolean;
  readonly gamepad: boolean;
  readonly webgl: boolean;
  readonly webgl2: boolean;
  readonly webgpu: boolean;
  readonly vibration: boolean;
  readonly wakeLock: boolean;
  readonly batteryApi: boolean;
  readonly fullscreen: boolean;
  readonly screenOrientation: boolean;
}

export interface DeviceCapabilities {
  readonly detectedType: DeviceType;
  readonly detectionBasis: readonly string[];
  readonly confidence: 'estimated' | 'explicit';
  readonly platform: string;
  readonly architecture: string | null;
  readonly architectureSource: 'user-agent-data' | 'unavailable';
  readonly logicalCores: number | null;
  readonly logicalCoresLabel: 'reported' | 'unavailable';
  readonly deviceMemoryGbEstimate: number | null;
  readonly deviceMemoryLabel: 'browser-estimate' | 'unavailable';
  readonly display: DisplayInfo;
  readonly input: InputCapabilities;
  readonly controllers: readonly ControllerInfo[];
  readonly webxr: WebXRSupport;
  readonly browser: BrowserCapabilities;
}

export interface DeviceAdapterContext {
  readonly events: EventBus;
  readonly logger: SystemLogger;
  readonly notifications: NotificationCenter;
  readonly capabilities: DeviceCapabilities;
}

export interface DeviceAdapter<TConfig = unknown, TApi = unknown> {
  readonly deviceType: DeviceType;
  readonly name: string;
  readonly config: TConfig;
  readonly api: TApi;
  readonly active: boolean;
  activate(context: DeviceAdapterContext): Promise<void> | void;
  deactivate(): Promise<void> | void;
  getDiagnostics(): Readonly<Record<string, unknown>>;
}

export interface DeviceModule<TConfig = unknown, TApi = unknown> {
  readonly deviceType: DeviceType;
  readonly name: string;
  readonly defaultConfig: TConfig;
  createAdapter(overrides?: Partial<TConfig>): DeviceAdapter<TConfig, TApi>;
}
