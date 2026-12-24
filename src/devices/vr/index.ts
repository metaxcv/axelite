/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { DeviceModule } from '../shared/types.ts';
import { VrDeviceAdapter, type VrAdapterApi } from './adapter.ts';
import { defaultVrConfig, type VrDeviceConfig } from './config.ts';

export const vrDeviceModule: DeviceModule<VrDeviceConfig, VrAdapterApi> = {
  deviceType: 'vr',
  name: 'axelite-device-vr',
  defaultConfig: defaultVrConfig,
  createAdapter(overrides?: Partial<VrDeviceConfig>) {
    return new VrDeviceAdapter({ ...defaultVrConfig, ...overrides });
  },
};

export { VrDeviceAdapter, type VrAdapterApi, type VrComfortProfile } from './adapter.ts';
export {
  defaultVrConfig,
  type VrDeviceConfig,
  type VrLocomotionComfort,
  type VrReferenceSpace,
} from './config.ts';
