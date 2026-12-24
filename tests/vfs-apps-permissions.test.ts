/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import {
  AppState,
  AxeliteKernel,
  ErrorCode,
  Permission,
  VirtualFileSystem,
  basename,
  dirname,
  extname,
  normalizePath,
} from '../src/index.ts';

describe('VirtualFileSystem (IndexedDB)', () => {
  it('normalizes POSIX paths accurately', () => {
    expect(normalizePath('/home//user/../docs/file.txt')).toBe('/home/docs/file.txt');
    expect(dirname('/home/docs/file.txt')).toBe('/home/docs');
    expect(basename('/home/docs/file.txt')).toBe('file.txt');
    expect(extname('/home/docs/file.txt')).toBe('.txt');
  });

  it('performs mkdir, write, read, stat, list, rename, and remove', async () => {
    const vfs = new VirtualFileSystem({
      indexedDB: new IDBFactory(),
      dbName: `vfs-test-${Date.now()}`,
    });
    await vfs.open();

    await vfs.mkdir('/etc');
    await vfs.writeFile('/etc/os.conf', 'kernel=Axelite 0.1\n');
    expect(await vfs.exists('/etc/os.conf')).toBe(true);
    expect(await vfs.readText('/etc/os.conf')).toBe('kernel=Axelite 0.1\n');

    const stat = await vfs.stat('/etc/os.conf');
    expect(stat.type).toBe('file');
    expect(stat.size).toBeGreaterThan(0);

    await vfs.writeFile('/var/log/boot.log', 'ok', { createParents: true });
    await vfs.rename('/var/log', '/var/logs');
    expect(await vfs.exists('/var/logs/boot.log')).toBe(true);
    expect(await vfs.exists('/var/log/boot.log')).toBe(false);

    const listing = await vfs.list('/var/logs');
    expect(listing.map((e) => e.name)).toEqual(['boot.log']);

    expect(await vfs.getUsageBytes()).toBeGreaterThan(0);

    await vfs.remove('/var', true);
    expect(await vfs.exists('/var')).toBe(false);
    vfs.close();
  });
});

describe('Permissions and Applications', () => {
  it('enforces wildcard grants, explicit denies, and app lifecycle transitions', async () => {
    const kernel = new AxeliteKernel({
      mountFilesystemOnBoot: false,
      targetDevice: 'pc',
    });
    await kernel.boot();

    const events: string[] = [];
    kernel.apps.register(
      {
        id: 'notes',
        name: 'Notes',
        version: '0.1.0',
        permissions: [Permission.FS_READ, Permission.FS_WRITE],
        onLaunch(ctx) {
          ctx.assertPermission(Permission.FS_READ);
          events.push('launch');
        },
        onSuspend() {
          events.push('suspend');
        },
        onResume() {
          events.push('resume');
        },
        onStop() {
          events.push('stop');
        },
      },
      true,
    );

    await kernel.apps.launch('notes');
    expect(kernel.apps.get('notes')?.state).toBe(AppState.RUNNING);

    await kernel.apps.suspend('notes');
    expect(kernel.apps.get('notes')?.state).toBe(AppState.SUSPENDED);

    await kernel.apps.resume('notes');
    expect(kernel.apps.get('notes')?.state).toBe(AppState.RUNNING);

    kernel.permissions.deny('app:notes', Permission.FS_DELETE);
    expect(() => kernel.permissions.assert('app:notes', Permission.FS_DELETE)).toThrowError(
      expect.objectContaining({ code: ErrorCode.PERMISSION_DENIED }),
    );

    await kernel.apps.stop('notes');
    expect(kernel.apps.get('notes')?.state).toBe(AppState.STOPPED);
    expect(events).toEqual(['launch', 'suspend', 'resume', 'stop']);
    await kernel.shutdown();
  });
});
