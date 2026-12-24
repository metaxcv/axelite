/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type SplitRatio = 'single' | '50-50' | '65-35' | '70-30';

export interface TabletDeviceConfig {
  readonly enablePalmRejection: boolean;
  readonly palmContactRadiusThresholdPx: number;
  readonly minSplitViewWidthPx: number;
  readonly defaultSplitRatio: SplitRatio;
  readonly stylusPressureCurveGamma: number;
}

export const defaultTabletConfig: TabletDeviceConfig = {
  enablePalmRejection: true,
  palmContactRadiusThresholdPx: 28,
  minSplitViewWidthPx: 768,
  defaultSplitRatio: '65-35',
  stylusPressureCurveGamma: 1.0,
};
