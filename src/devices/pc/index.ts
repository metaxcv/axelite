/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { DeviceModule } from '../shared/types.ts';
import { PcDeviceAdapter, type PcAdapterApi } from './adapter.ts';
import { defaultPcConfig, type PcDeviceConfig } from './config.ts';

export const pcDeviceModule: DeviceModule<PcDeviceConfig, PcAdapterApi> = {
  deviceType: 'pc',
  name: 'axelite-device-pc',
  defaultConfig: defaultPcConfig,
  createAdapter(overrides?: Partial<PcDeviceConfig>) {
    return new PcDeviceAdapter({ ...defaultPcConfig, ...overrides });
  },
};

export { PcDeviceAdapter, type DesktopWorkspaceMetrics, type KeyboardChord, type PcAdapterApi } from './adapter.ts';
export { defaultPcConfig, type PcDeviceConfig } from './config.ts';
