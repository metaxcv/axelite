/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface PcDeviceConfig {
  readonly enableKeyboardChords: boolean;
  readonly enablePointerLock: boolean;
  readonly pointerAccelerationHint: 'raw' | 'standard';
  readonly recommendedDensity: 'compact' | 'normal';
  readonly multiWindowMode: boolean;
  readonly shortcutPrefix: 'ctrl' | 'meta' | 'alt';
}

export const defaultPcConfig: PcDeviceConfig = {
  enableKeyboardChords: true,
  enablePointerLock: true,
  pointerAccelerationHint: 'standard',
  recommendedDensity: 'compact',
  multiWindowMode: true,
  shortcutPrefix: 'ctrl',
};
