/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { DeviceAdapter, DeviceAdapterContext } from '../shared/types.ts';
import type { SplitRatio, TabletDeviceConfig } from './config.ts';

export interface StylusSample {
  readonly pointerType: string;
  readonly pressure: number;
  readonly tiltX: number;
  readonly tiltY: number;
  readonly width: number;
  readonly height: number;
  readonly timestamp: number;
}

export interface NormalizedStylusInput {
  readonly accepted: boolean;
  readonly reason?: 'palm-rejected';
  readonly normalizedPressure: number;
  readonly tiltMagnitudeDeg: number;
}

export interface SplitViewLayout {
  readonly supported: boolean;
  readonly ratio: SplitRatio;
  readonly primaryWidthPx: number;
  readonly secondaryWidthPx: number;
}

export interface TabletAdapterApi {
  processStylusSample(sample: StylusSample): NormalizedStylusInput;
  computeSplitLayout(viewportWidthPx: number, requestedRatio?: SplitRatio): SplitViewLayout;
  isStylusActive(): boolean;
  resetStylusState(): void;
}

/**
 * Tablet adapter: adds stylus pressure/tilt normalization with palm rejection,
 * and adaptive split-view layout calculation for dual-pane tablet OS distributions.
 */
export class TabletDeviceAdapter implements DeviceAdapter<TabletDeviceConfig, TabletAdapterApi> {
  public readonly deviceType = 'tablet' as const;
  public readonly name = 'axelite-device-tablet';
  public readonly config: TabletDeviceConfig;
  public readonly api: TabletAdapterApi;

  private _active = false;
  private lastPenTimestamp = 0;

  constructor(config: TabletDeviceConfig) {
    this.config = Object.freeze({ ...config });
    this.api = {
      processStylusSample: (sample) => this.processStylusSample(sample),
      computeSplitLayout: (width, ratio) => this.computeSplitLayout(width, ratio),
      isStylusActive: () => Date.now() - this.lastPenTimestamp < 1200,
      resetStylusState: () => {
        this.lastPenTimestamp = 0;
      },
    };
  }

  public get active(): boolean {
    return this._active;
  }

  public activate(context: DeviceAdapterContext): void {
    this._active = true;
    context.logger.info('device', this.name, 'Activated tablet stylus and split-view adapter', {
      palmRejection: this.config.enablePalmRejection,
      stylusHint: context.capabilities.input.stylusHint,
    });
  }

  public deactivate(): void {
    this.lastPenTimestamp = 0;
    this._active = false;
  }

  public getDiagnostics(): Readonly<Record<string, unknown>> {
    return Object.freeze({
      adapter: this.name,
      active: this._active,
      palmRejection: this.config.enablePalmRejection,
      defaultSplitRatio: this.config.defaultSplitRatio,
      stylusRecentlyActive: this.lastPenTimestamp > 0 && Date.now() - this.lastPenTimestamp < 1200,
    });
  }

  private processStylusSample(sample: StylusSample): NormalizedStylusInput {
    if (sample.pointerType === 'pen') {
      this.lastPenTimestamp = sample.timestamp;
    } else if (this.config.enablePalmRejection && sample.pointerType === 'touch') {
      const contactSize = Math.max(sample.width, sample.height);
      const penRecentlyActive = this.lastPenTimestamp > 0 && Math.abs(sample.timestamp - this.lastPenTimestamp) < 400;
      if (penRecentlyActive || contactSize >= this.config.palmContactRadiusThresholdPx) {
        return {
          accepted: false,
          reason: 'palm-rejected',
          normalizedPressure: 0,
          tiltMagnitudeDeg: 0,
        };
      }
    }

    const clamped = Math.max(0, Math.min(1, sample.pressure));
    const normalizedPressure = Number(Math.pow(clamped, this.config.stylusPressureCurveGamma).toFixed(4));
    const tiltMagnitudeDeg = Number(Math.min(90, Math.hypot(sample.tiltX, sample.tiltY)).toFixed(2));

    return {
      accepted: true,
      normalizedPressure,
      tiltMagnitudeDeg,
    };
  }

  private computeSplitLayout(viewportWidthPx: number, requestedRatio?: SplitRatio): SplitViewLayout {
    const ratio = requestedRatio ?? this.config.defaultSplitRatio;
    if (viewportWidthPx < this.config.minSplitViewWidthPx || ratio === 'single') {
      return {
        supported: viewportWidthPx >= this.config.minSplitViewWidthPx,
        ratio: 'single',
        primaryWidthPx: Math.max(0, Math.round(viewportWidthPx)),
        secondaryWidthPx: 0,
      };
    }

    const primaryFraction = ratio === '50-50' ? 0.5 : ratio === '65-35' ? 0.65 : 0.7;
    const primaryWidthPx = Math.round(viewportWidthPx * primaryFraction);
    const secondaryWidthPx = Math.max(0, Math.round(viewportWidthPx) - primaryWidthPx);

    return {
      supported: true,
      ratio,
      primaryWidthPx,
      secondaryWidthPx,
    };
  }
}
