/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { DeviceAdapter, DeviceAdapterContext, WebXRSupport } from '../shared/types.ts';
import type { VrDeviceConfig, VrLocomotionComfort, VrReferenceSpace } from './config.ts';

export interface VrComfortProfile {
  readonly mode: VrLocomotionComfort;
  readonly snapTurnDegrees: number;
  readonly vignetteStrength: number;
  readonly halfIpdMeters: number;
}

export interface VrAdapterApi {
  getWebXRSupport(): WebXRSupport;
  selectReferenceSpace(availableSpaces: readonly VrReferenceSpace[]): VrReferenceSpace;
  getComfortProfile(modeOverride?: VrLocomotionComfort): VrComfortProfile;
  applySnapTurn(currentYawDeg: number, direction: -1 | 1): number;
  canStartImmersiveSession(): boolean;
}

/**
 * VR adapter: provides WebXR capability checks, reference-space fallback selection,
 * stereo IPD comfort bounds, and snap-turn locomotion helpers.
 */
export class VrDeviceAdapter implements DeviceAdapter<VrDeviceConfig, VrAdapterApi> {
  public readonly deviceType = 'vr' as const;
  public readonly name = 'axelite-device-vr';
  public readonly config: VrDeviceConfig;
  public readonly api: VrAdapterApi;

  private _active = false;
  private context?: DeviceAdapterContext;

  constructor(config: VrDeviceConfig) {
    this.config = Object.freeze({
      ...config,
      preferredReferenceSpaces: Object.freeze([...config.preferredReferenceSpaces]),
    });
    this.api = {
      getWebXRSupport: () =>
        this.context?.capabilities.webxr ?? {
          apiAvailable: false,
          immersiveVrSupported: 'unknown',
          immersiveArSupported: 'unknown',
          inlineSupported: 'unknown',
        },
      selectReferenceSpace: (spaces) => this.selectReferenceSpace(spaces),
      getComfortProfile: (mode) => this.getComfortProfile(mode),
      applySnapTurn: (yaw, dir) => this.applySnapTurn(yaw, dir),
      canStartImmersiveSession: () => this.context?.capabilities.webxr.immersiveVrSupported === true,
    };
  }

  public get active(): boolean {
    return this._active;
  }

  public activate(context: DeviceAdapterContext): void {
    this.context = context;
    this._active = true;
    context.logger.info('device', this.name, 'Activated VR WebXR adapter', {
      webxrAvailable: context.capabilities.webxr.apiAvailable,
      immersiveVrSupported: context.capabilities.webxr.immersiveVrSupported,
      comfortMode: this.config.defaultComfortMode,
    });
  }

  public deactivate(): void {
    this._active = false;
  }

  public getDiagnostics(): Readonly<Record<string, unknown>> {
    const webxr = this.api.getWebXRSupport();
    return Object.freeze({
      adapter: this.name,
      active: this._active,
      webxrApiAvailable: webxr.apiAvailable,
      immersiveVrSupported: webxr.immersiveVrSupported,
      immersiveArSupported: webxr.immersiveArSupported,
      comfortMode: this.config.defaultComfortMode,
      defaultIpdMm: this.config.defaultIpdMm,
    });
  }

  private selectReferenceSpace(availableSpaces: readonly VrReferenceSpace[]): VrReferenceSpace {
    for (const preferred of this.config.preferredReferenceSpaces) {
      if (availableSpaces.includes(preferred)) {
        return preferred;
      }
    }
    return availableSpaces[0] ?? 'viewer';
  }

  private getComfortProfile(modeOverride?: VrLocomotionComfort): VrComfortProfile {
    const mode = modeOverride ?? this.config.defaultComfortMode;
    const clampedIpd = Math.max(54, Math.min(75, this.config.defaultIpdMm));
    return {
      mode,
      snapTurnDegrees: mode === 'snap-turn' ? this.config.snapTurnDegrees : 0,
      vignetteStrength: this.config.comfortVignetteEnabled ? (mode === 'smooth' ? 0.55 : 0.25) : 0,
      halfIpdMeters: Number(((clampedIpd / 1000) / 2).toFixed(5)),
    };
  }

  private applySnapTurn(currentYawDeg: number, direction: -1 | 1): number {
    const next = (currentYawDeg + direction * this.config.snapTurnDegrees) % 360;
    return next < 0 ? next + 360 : next;
  }
}
