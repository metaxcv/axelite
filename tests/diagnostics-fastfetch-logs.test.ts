/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import {
  AxeliteKernel,
  LogLevel,
  NotificationLevel,
  OfflineManager,
  formatFastfetch,
} from '../src/index.ts';

describe('Notifications, diagnostics, logs, offline, and Fastfetch', () => {
  it('sanitizes sensitive keys and bearer tokens in system logs', () => {
    const kernel = new AxeliteKernel({ mountFilesystemOnBoot: false });
    const entry = kernel.logger.info('kernel', 'auth', 'Header Bearer abcdef.123456.xyz', {
      password: 'super-secret-value',
      apiKey: 'sk-123456',
      ok: true,
    });

    expect(entry.message).not.toContain('abcdef');
    expect(entry.message).toContain('Bearer [REDACTED]');
    expect(entry.metadata?.password).toBe('[REDACTED]');
    expect(entry.metadata?.apiKey).toBe('[REDACTED]');
    expect(entry.metadata?.ok).toBe(true);

    const filtered = kernel.logger.getLogs({ level: LogLevel.INFO, source: 'auth' });
    expect(filtered).toHaveLength(1);
    kernel.logger.clear();
    expect(kernel.logger.size).toBe(0);
  });

  it('publishes INFO/WARNING/ERROR notifications and triggers diagnostics thresholds', async () => {
    const kernel = new AxeliteKernel({
      mountFilesystemOnBoot: false,
      targetDevice: 'pc',
      diagnosticsThresholds: { activeAppsWarningCount: 1 },
    });
    await kernel.boot();

    kernel.notifications.info('shell', 'Ready', 'Booted');
    kernel.notifications.warn('shell', 'Notice', 'Low quota');
    kernel.notifications.error('shell', 'Failure', 'Write failed');

    expect(kernel.notifications.list({ level: NotificationLevel.ERROR })).toHaveLength(1);

    kernel.apps.register({ id: 'daemon', name: 'Daemon', version: '1.0' });
    await kernel.apps.launch('daemon');

    const snapshot = await kernel.diagnostics.snapshot();
    expect(snapshot.activeApps).toBe(1);
    expect(snapshot.warnings.some((w) => w.metric === 'apps')).toBe(true);
    expect(snapshot.unavailableHardwareNotice).toMatch(/Physical RAM/i);
    await kernel.shutdown();
  });

  it('formats customizable Fastfetch output with Kernel: Axelite 0.1', async () => {
    const kernel = new AxeliteKernel({
      distributionName: 'NovaWebOS',
      distributionVersion: '0.2',
      mountFilesystemOnBoot: false,
      targetDevice: 'laptop',
    });
    await kernel.boot();

    const info = await kernel.getSystemInfo();
    expect(info.kernelIdentity).toBe('Axelite 0.1');

    const output = formatFastfetch(info, {
      logo: ['[A]', '[X]', '[E]'],
      fields: ['kernel', 'os', 'device', 'status'],
      labels: { os: 'Distro' },
    });

    expect(output).toContain('Kernel: Axelite 0.1');
    expect(output).toContain('Distro: NovaWebOS 0.2');
    expect(output).toContain('Device: laptop (explicit)');
    expect(output).toContain('[A]');
    await kernel.shutdown();
  });

  it('tracks inline background tasks and generates static-host service worker script', async () => {
    const kernel = new AxeliteKernel({ mountFilesystemOnBoot: false });
    const job = kernel.workers.runInlineTask('hash', async () => 'done-42');
    expect(await job.result).toBe('done-42');
    expect(kernel.workers.list()[0].status).toBe('completed');

    const sw = OfflineManager.generateServiceWorkerScript({
      cacheName: 'axelite-v1',
      precacheUrls: ['/', '/index.html'],
    });
    expect(sw).toContain('axelite-v1');
    expect(sw).toContain('/index.html');
  });
});
