/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { DeviceModule } from '../shared/types.ts';
import { TabletDeviceAdapter, type TabletAdapterApi } from './adapter.ts';
import { defaultTabletConfig, type TabletDeviceConfig } from './config.ts';

export const tabletDeviceModule: DeviceModule<TabletDeviceConfig, TabletAdapterApi> = {
  deviceType: 'tablet',
  name: 'axelite-device-tablet',
  defaultConfig: defaultTabletConfig,
  createAdapter(overrides?: Partial<TabletDeviceConfig>) {
    return new TabletDeviceAdapter({ ...defaultTabletConfig, ...overrides });
  },
};

export {
  TabletDeviceAdapter,
  type NormalizedStylusInput,
  type SplitViewLayout,
  type StylusSample,
  type TabletAdapterApi,
} from './adapter.ts';
export { defaultTabletConfig, type SplitRatio, type TabletDeviceConfig } from './config.ts';
