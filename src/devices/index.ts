/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { pcDeviceModule } from './pc/index.ts';
import { laptopDeviceModule } from './laptop/index.ts';
import { mobileDeviceModule } from './mobile/index.ts';
import { tabletDeviceModule } from './tablet/index.ts';
import { tvDeviceModule } from './tv/index.ts';
import { vrDeviceModule } from './vr/index.ts';
import type { DeviceModule, DeviceType } from './shared/types.ts';

export const deviceModules: Readonly<Record<DeviceType, DeviceModule<unknown, unknown>>> = Object.freeze({
  pc: pcDeviceModule as DeviceModule<unknown, unknown>,
  laptop: laptopDeviceModule as DeviceModule<unknown, unknown>,
  mobile: mobileDeviceModule as DeviceModule<unknown, unknown>,
  tablet: tabletDeviceModule as DeviceModule<unknown, unknown>,
  tv: tvDeviceModule as DeviceModule<unknown, unknown>,
  vr: vrDeviceModule as DeviceModule<unknown, unknown>,
});

export function getDeviceModule(type: DeviceType): DeviceModule<unknown, unknown> {
  return deviceModules[type];
}

export * from './shared/index.ts';
export * from './pc/index.ts';
export * from './laptop/index.ts';
export * from './mobile/index.ts';
export * from './tablet/index.ts';
export * from './tv/index.ts';
export * from './vr/index.ts';
