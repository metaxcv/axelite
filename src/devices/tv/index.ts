/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { DeviceModule } from '../shared/types.ts';
import { TvDeviceAdapter, type TvAdapterApi } from './adapter.ts';
import { defaultTvConfig, type TvDeviceConfig } from './config.ts';

export const tvDeviceModule: DeviceModule<TvDeviceConfig, TvAdapterApi> = {
  deviceType: 'tv',
  name: 'axelite-device-tv',
  defaultConfig: defaultTvConfig,
  createAdapter(overrides?: Partial<TvDeviceConfig>) {
    return new TvDeviceAdapter({ ...defaultTvConfig, ...overrides });
  },
};

export {
  TvDeviceAdapter,
  type FocusNode,
  type NavDirection,
  type OverscanSafeArea,
  type RemoteAction,
  type TvAdapterApi,
} from './adapter.ts';
export { defaultTvConfig, type TvDeviceConfig } from './config.ts';
