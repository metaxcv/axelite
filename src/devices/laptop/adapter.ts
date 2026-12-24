/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { DeviceAdapter, DeviceAdapterContext } from '../shared/types.ts';
import type { LaptopDeviceConfig, PowerProfile } from './config.ts';

export interface BatterySnapshot {
  readonly available: boolean;
  readonly level: number | null;
  readonly charging: boolean | null;
  readonly dischargingTimeSec: number | null;
  readonly chargingTimeSec: number | null;
}

export interface NormalizedTrackpadGesture {
  readonly kind: 'scroll' | 'pinch';
  readonly deltaX: number;
  readonly deltaY: number;
  readonly scaleDelta: number;
}

interface BatteryManagerLike extends EventTarget {
  level: number;
  charging: boolean;
  dischargingTime: number;
  chargingTime: number;
}

export interface LaptopAdapterApi {
  getPowerProfile(): PowerProfile;
  setPowerProfile(profile: PowerProfile): void;
  getBattery(): BatterySnapshot;
  computeRecommendedProfile(level: number, charging: boolean): PowerProfile;
  normalizeWheelEvent(event: Pick<WheelEvent, 'deltaX' | 'deltaY' | 'ctrlKey'>): NormalizedTrackpadGesture;
  onPowerProfileChange(listener: (profile: PowerProfile) => void): () => void;
  onVisibilitySleep(listener: (hidden: boolean) => void): () => void;
}

/**
 * Laptop adapter: adds Battery Status API power governing, trackpad scroll/pinch
 * gesture normalization, and lid-close / tab-hidden sleep callbacks.
 */
export class LaptopDeviceAdapter implements DeviceAdapter<LaptopDeviceConfig, LaptopAdapterApi> {
  public readonly deviceType = 'laptop' as const;
  public readonly name = 'axelite-device-laptop';
  public readonly config: LaptopDeviceConfig;
  public readonly api: LaptopAdapterApi;

  private _active = false;
  private profile: PowerProfile;
  private battery: BatteryManagerLike | null = null;
  private readonly profileListeners = new Set<(profile: PowerProfile) => void>();
  private readonly sleepListeners = new Set<(hidden: boolean) => void>();
  private visibilityHandler?: () => void;
  private batteryHandler?: () => void;

  constructor(config: LaptopDeviceConfig) {
    this.config = Object.freeze({ ...config });
    this.profile = config.defaultPowerProfile;
    this.api = {
      getPowerProfile: () => this.profile,
      setPowerProfile: (profile) => this.setPowerProfile(profile),
      getBattery: () => this.getBattery(),
      computeRecommendedProfile: (level, charging) => this.computeRecommendedProfile(level, charging),
      normalizeWheelEvent: (event) => this.normalizeWheelEvent(event),
      onPowerProfileChange: (listener) => {
        this.profileListeners.add(listener);
        return () => this.profileListeners.delete(listener);
      },
      onVisibilitySleep: (listener) => {
        this.sleepListeners.add(listener);
        return () => this.sleepListeners.delete(listener);
      },
    };
  }

  public get active(): boolean {
    return this._active;
  }

  public async activate(context: DeviceAdapterContext): Promise<void> {
    this._active = true;

    const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { getBattery?: () => Promise<BatteryManagerLike> }) : undefined;
    if (nav && typeof nav.getBattery === 'function') {
      try {
        this.battery = await nav.getBattery();
        this.syncBatteryProfile();
        this.batteryHandler = () => this.syncBatteryProfile();
        this.battery.addEventListener('levelchange', this.batteryHandler);
        this.battery.addEventListener('chargingchange', this.batteryHandler);
      } catch {
        this.battery = null;
      }
    }

    if (this.config.pauseBackgroundOnHidden && typeof document !== 'undefined') {
      this.visibilityHandler = () => {
        const hidden = document.visibilityState === 'hidden';
        for (const listener of this.sleepListeners) {
          listener(hidden);
        }
      };
      document.addEventListener('visibilitychange', this.visibilityHandler);
    }

    context.logger.info('device', this.name, 'Activated laptop power and trackpad adapter', {
      powerProfile: this.profile,
      batteryApiAvailable: this.battery !== null,
    });
  }

  public deactivate(): void {
    if (this.battery && this.batteryHandler) {
      this.battery.removeEventListener('levelchange', this.batteryHandler);
      this.battery.removeEventListener('chargingchange', this.batteryHandler);
    }
    this.battery = null;
    this.batteryHandler = undefined;

    if (this.visibilityHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = undefined;
    }
    this._active = false;
  }

  public getDiagnostics(): Readonly<Record<string, unknown>> {
    const battery = this.getBattery();
    return Object.freeze({
      adapter: this.name,
      active: this._active,
      powerProfile: this.profile,
      batteryAvailable: battery.available,
      batteryLevel: battery.level,
      batteryCharging: battery.charging,
    });
  }

  private computeRecommendedProfile(level: number, charging: boolean): PowerProfile {
    if (charging) return 'performance';
    if (level <= this.config.batterySaverThreshold) return 'power-saver';
    if (level <= this.config.balancedThreshold) return 'balanced';
    return 'performance';
  }

  private setPowerProfile(profile: PowerProfile): void {
    if (this.profile === profile) return;
    this.profile = profile;
    for (const listener of this.profileListeners) {
      listener(profile);
    }
  }

  private syncBatteryProfile(): void {
    if (!this.battery) return;
    this.setPowerProfile(this.computeRecommendedProfile(this.battery.level, this.battery.charging));
  }

  private getBattery(): BatterySnapshot {
    if (!this.battery) {
      return {
        available: false,
        level: null,
        charging: null,
        dischargingTimeSec: null,
        chargingTimeSec: null,
      };
    }
    return {
      available: true,
      level: this.battery.level,
      charging: this.battery.charging,
      dischargingTimeSec: Number.isFinite(this.battery.dischargingTime) ? this.battery.dischargingTime : null,
      chargingTimeSec: Number.isFinite(this.battery.chargingTime) ? this.battery.chargingTime : null,
    };
  }

  private normalizeWheelEvent(
    event: Pick<WheelEvent, 'deltaX' | 'deltaY' | 'ctrlKey'>,
  ): NormalizedTrackpadGesture {
    if (event.ctrlKey) {
      return {
        kind: 'pinch',
        deltaX: 0,
        deltaY: 0,
        scaleDelta: Number((-event.deltaY * 0.01).toFixed(4)),
      };
    }
    const factor = this.config.enableTrackpadNormalization ? this.config.wheelScaleFactor : 1;
    return {
      kind: 'scroll',
      deltaX: Number((event.deltaX * factor).toFixed(2)),
      deltaY: Number((event.deltaY * factor).toFixed(2)),
      scaleDelta: 0,
    };
  }
}
