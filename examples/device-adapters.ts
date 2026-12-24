/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Device-targeted example demonstrating distinct adapter APIs without duplicating the kernel.
 */

import {
  createAxeliteKernel,
  laptopDeviceModule,
  tvDeviceModule,
  vrDeviceModule,
} from '../src/index.ts';

export async function runDeviceExamples(): Promise<void> {
  const laptop = laptopDeviceModule.createAdapter({ batterySaverThreshold: 0.25 });
  const kernel = createAxeliteKernel({ deviceAdapter: laptop, mountFilesystemOnBoot: false });
  await kernel.boot();

  const powerMode = laptop.api.computeRecommendedProfile(0.2, false);
  kernel.logger.info('device', 'example', `Laptop power profile: ${powerMode}`);

  const tv = tvDeviceModule.createAdapter({ overscanPercent: 5 });
  await kernel.switchDeviceAdapter(tv);
  tv.api.registerFocusNode({ id: 'play', x: 0, y: 0, width: 120, height: 64 });
  tv.api.registerFocusNode({ id: 'settings', x: 160, y: 0, width: 120, height: 64 });
  tv.api.moveFocus('right');

  const vr = vrDeviceModule.createAdapter({ snapTurnDegrees: 30 });
  await kernel.switchDeviceAdapter(vr);
  vr.api.selectReferenceSpace(['local-floor', 'local', 'viewer']);

  await kernel.shutdown();
}
