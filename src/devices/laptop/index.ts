/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { DeviceModule } from '../shared/types.ts';
import { LaptopDeviceAdapter, type LaptopAdapterApi } from './adapter.ts';
import { defaultLaptopConfig, type LaptopDeviceConfig } from './config.ts';

export const laptopDeviceModule: DeviceModule<LaptopDeviceConfig, LaptopAdapterApi> = {
  deviceType: 'laptop',
  name: 'axelite-device-laptop',
  defaultConfig: defaultLaptopConfig,
  createAdapter(overrides?: Partial<LaptopDeviceConfig>) {
    return new LaptopDeviceAdapter({ ...defaultLaptopConfig, ...overrides });
  },
};

export {
  LaptopDeviceAdapter,
  type BatterySnapshot,
  type LaptopAdapterApi,
  type NormalizedTrackpadGesture,
} from './adapter.ts';
export { defaultLaptopConfig, type LaptopDeviceConfig, type PowerProfile } from './config.ts';
