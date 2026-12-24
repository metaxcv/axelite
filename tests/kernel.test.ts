/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import {
  AxeliteKernel,
  ErrorCode,
  KERNEL_IDENTITY,
  KERNEL_VERSION,
  KernelState,
  ServiceState,
} from '../src/index.ts';

describe('AxeliteKernel lifecycle, events, and services', () => {
  it('boots cleanly, reports Axelite 0.1 identity, and shuts down', async () => {
    const states: KernelState[] = [];
    const kernel = new AxeliteKernel({
      distributionName: 'ExampleOS',
      distributionVersion: '0.1',
      targetDevice: 'pc',
      filesystem: { indexedDB: new IDBFactory(), dbName: 'test-boot-vfs' },
    });

    kernel.events.on('kernel:state', (payload) => states.push(payload.current));

    const snap = await kernel.boot();
    expect(snap.identity).toBe('Axelite 0.1');
    expect(snap.version).toBe(KERNEL_VERSION);
    expect(KERNEL_IDENTITY).toBe('Axelite 0.1');
    expect(snap.state).toBe(KernelState.RUNNING);
    expect(snap.deviceType).toBe('pc');
    expect(states).toEqual([KernelState.BOOTING, KernelState.RUNNING]);

    await kernel.shutdown({ reason: 'test-complete' });
    expect(kernel.state).toBe(KernelState.STOPPED);
  });

  it('starts services in topological dependency order and stops in reverse', async () => {
    const order: string[] = [];
    const kernel = new AxeliteKernel({ mountFilesystemOnBoot: false, targetDevice: 'pc' });

    kernel.services.register({
      name: 'network',
      dependencies: ['config'],
      init: () => ({ ready: true }),
      start: () => {
        order.push('start:network');
      },
      stop: () => {
        order.push('stop:network');
      },
    });

    kernel.services.register({
      name: 'config',
      init: () => ({ mode: 'dev' }),
      start: () => {
        order.push('start:config');
      },
      stop: () => {
        order.push('stop:config');
      },
    });

    await kernel.boot();
    expect(order).toEqual(['start:config', 'start:network']);
    expect(kernel.services.list().every((s) => s.state === ServiceState.RUNNING)).toBe(true);

    await kernel.shutdown();
    expect(order).toEqual(['start:config', 'start:network', 'stop:network', 'stop:config']);
  });

  it('detects circular service dependencies', () => {
    const kernel = new AxeliteKernel({ mountFilesystemOnBoot: false });
    kernel.services.register({ name: 'a', dependencies: ['b'], init: () => ({}) });
    kernel.services.register({ name: 'b', dependencies: ['a'], init: () => ({}) });

    expect(() => kernel.services.resolveOrder()).toThrowError(
      expect.objectContaining({ code: ErrorCode.SERVICE_DEPENDENCY_CYCLE }),
    );
  });

  it('supports once, wildcard, and isolated handler errors in EventBus', () => {
    const kernel = new AxeliteKernel({ mountFilesystemOnBoot: false });
    const seenOnce = vi.fn();
    const seenAny = vi.fn();

    kernel.events.once('app:registered', seenOnce);
    kernel.events.on('app:registered', () => {
      throw new Error('boom');
    });
    kernel.events.onAny(seenAny);

    kernel.events.emit('app:registered', { id: 'demo', name: 'Demo', version: '1.0' });
    kernel.events.emit('app:registered', { id: 'demo2', name: 'Demo 2', version: '1.0' });

    expect(seenOnce).toHaveBeenCalledTimes(1);
    expect(seenAny).toHaveBeenCalled();
    expect(kernel.errors.getReports().length).toBe(2);
  });
});
