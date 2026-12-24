/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Minimal example: boot Axelite headless with a service, app, VFS write, and custom Fastfetch output.
 */

import {
  Permission,
  createAxeliteKernel,
  formatFastfetch,
  pcDeviceModule,
} from '../src/index.ts';

export async function runMinimalDistribution(): Promise<string> {
  const pcAdapter = pcDeviceModule.createAdapter();
  const kernel = createAxeliteKernel({
    distributionName: 'MinimalWebOS',
    distributionVersion: '0.1.0',
    deviceAdapter: pcAdapter,
  });

  kernel.services.register({
    name: 'clock',
    version: '1.0.0',
    init: () => ({ now: () => new Date().toISOString() }),
  });

  kernel.apps.register(
    {
      id: 'hello',
      name: 'Hello App',
      version: '0.1.0',
      permissions: [Permission.FS_WRITE, Permission.NOTIFICATIONS],
      async onLaunch(ctx) {
        ctx.assertPermission(Permission.FS_WRITE);
        await ctx.fs.writeFile('/home/hello.txt', 'Hello from Axelite!');
        ctx.notifications.info('hello', 'Launched', 'Wrote /home/hello.txt');
      },
    },
    true,
  );

  await kernel.boot();
  await kernel.apps.launch('hello');

  const info = await kernel.getSystemInfo();
  const output = formatFastfetch(info, {
    fields: ['os', 'kernel', 'api', 'device', 'display', 'storage', 'memory', 'services', 'apps'],
    labels: { os: 'Distribution' },
    useAnsiColors: false,
  });

  await kernel.shutdown();
  return output;
}
