/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { DeviceModule } from '../shared/types.ts';
import { MobileDeviceAdapter, type MobileAdapterApi } from './adapter.ts';
import { defaultMobileConfig, type MobileDeviceConfig } from './config.ts';

export const mobileDeviceModule: DeviceModule<MobileDeviceConfig, MobileAdapterApi> = {
  deviceType: 'mobile',
  name: 'axelite-device-mobile',
  defaultConfig: defaultMobileConfig,
  createAdapter(overrides?: Partial<MobileDeviceConfig>) {
    return new MobileDeviceAdapter({ ...defaultMobileConfig, ...overrides });
  },
};

export {
  MobileDeviceAdapter,
  type MobileAdapterApi,
  type MobileViewportInsets,
  type SwipeDirection,
  type TouchSample,
} from './adapter.ts';
export { defaultMobileConfig, type MobileDeviceConfig } from './config.ts';
