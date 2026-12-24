/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type PowerProfile = 'performance' | 'balanced' | 'power-saver';

export interface LaptopDeviceConfig {
  readonly batterySaverThreshold: number;
  readonly balancedThreshold: number;
  readonly enableTrackpadNormalization: boolean;
  readonly wheelScaleFactor: number;
  readonly pauseBackgroundOnHidden: boolean;
  readonly defaultPowerProfile: PowerProfile;
}

export const defaultLaptopConfig: LaptopDeviceConfig = {
  batterySaverThreshold: 0.2,
  balancedThreshold: 0.5,
  enableTrackpadNormalization: true,
  wheelScaleFactor: 0.8,
  pauseBackgroundOnHidden: true,
  defaultPowerProfile: 'balanced',
};
