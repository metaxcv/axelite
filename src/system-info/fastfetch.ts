/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { FastfetchColorTheme, FastfetchEntry, FastfetchFieldKey, FastfetchOptions, SystemInfo } from './types.ts';

export const DEFAULT_AXELITE_LOGO: readonly string[] = Object.freeze([
  '      /\\      ',
  '     /  \\     ',
  '    / /\\ \\    ',
  '   / ____ \\   ',
  '  /_/    \\_\\  ',
  '   AXELITE    ',
]);

export const DEFAULT_FASTFETCH_FIELDS: readonly FastfetchFieldKey[] = Object.freeze([
  'os',
  'kernel',
  'api',
  'status',
  'uptime',
  'device',
  'platform',
  'architecture',
  'browser',
  'display',
  'storage',
  'memory',
  'cores',
  'apps',
  'tasks',
  'services',
  'webxr',
]);

export const DEFAULT_FASTFETCH_LABELS: Readonly<Record<FastfetchFieldKey, string>> = Object.freeze({
  os: 'OS',
  kernel: 'Kernel',
  api: 'API',
  status: 'Status',
  uptime: 'Uptime',
  device: 'Device',
  platform: 'Platform',
  architecture: 'Arch',
  browser: 'Browser',
  display: 'Display',
  storage: 'Storage',
  memory: 'Memory',
  cores: 'CPU Cores',
  apps: 'Apps',
  tasks: 'Tasks',
  services: 'Services',
  webxr: 'WebXR',
});

const DEFAULT_ANSI_COLORS: Required<FastfetchColorTheme> = {
  logo: '\x1b[36m',
  label: '\x1b[1;36m',
  value: '\x1b[0m',
  header: '\x1b[1;37m',
  separator: '\x1b[90m',
  reset: '\x1b[0m',
};

function formatBytes(bytes?: number): string {
  if (bytes === undefined || !Number.isFinite(bytes)) return 'unavailable';
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index++;
  }
  return `${value.toFixed(value >= 10 || index === 0 ? 0 : 1)} ${units[index]}`;
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

function resolveFieldValue(key: FastfetchFieldKey, info: SystemInfo): string {
  switch (key) {
    case 'os':
      if (!info.distributionName) return 'unavailable (no distribution name set)';
      return info.distributionVersion ? `${info.distributionName} ${info.distributionVersion}` : info.distributionName;
    case 'kernel':
      return info.kernelIdentity;
    case 'api':
      return info.apiVersion;
    case 'status':
      return info.runtimeStatus;
    case 'uptime':
      return formatDuration(info.diagnostics.uptimeMs);
    case 'device':
      return `${info.device.detectedType} (${info.device.confidence})`;
    case 'platform':
      return info.platform;
    case 'architecture':
      return info.architecture;
    case 'browser':
      return info.browser;
    case 'display':
      if (info.device.display.width === null || info.device.display.height === null) {
        return 'unavailable';
      }
      return `${info.device.display.width}x${info.device.display.height} @${info.device.display.devicePixelRatio ?? 1}x`;
    case 'storage':
      if (!info.diagnostics.storage.available) return 'unavailable';
      return `${formatBytes(info.diagnostics.storage.usageBytes)} / ${formatBytes(info.diagnostics.storage.quotaBytes)} (browser quota)`;
    case 'memory':
      if (info.diagnostics.heap.available) {
        return `${formatBytes(info.diagnostics.heap.usedBytes)} / ${formatBytes(info.diagnostics.heap.limitBytes)} (JS heap)`;
      }
      if (info.device.deviceMemoryGbEstimate !== null) {
        return `~${info.device.deviceMemoryGbEstimate} GiB (browser estimate)`;
      }
      return 'unavailable (JS heap not exposed)';
    case 'cores':
      return info.device.logicalCores !== null
        ? `${info.device.logicalCores} logical`
        : 'unavailable';
    case 'apps':
      return `${info.diagnostics.activeApps} active`;
    case 'tasks':
      return `${info.diagnostics.activeTasks} active`;
    case 'services':
      return `${info.diagnostics.runningServices} running`;
    case 'webxr':
      if (!info.device.webxr.apiAvailable) return 'unavailable';
      return `vr:${String(info.device.webxr.immersiveVrSupported)} ar:${String(info.device.webxr.immersiveArSupported)}`;
  }
}

export function buildFastfetchEntries(info: SystemInfo, options: FastfetchOptions = {}): readonly FastfetchEntry[] {
  const fields = options.fields ?? DEFAULT_FASTFETCH_FIELDS;
  const showUnavailable = options.showUnavailable ?? true;
  const labels = { ...DEFAULT_FASTFETCH_LABELS, ...options.labels };
  const entries: FastfetchEntry[] = [];

  for (const key of fields) {
    const value = resolveFieldValue(key, info);
    if (!showUnavailable && value.startsWith('unavailable')) {
      continue;
    }
    entries.push(Object.freeze({ key, label: labels[key], value }));
  }

  return entries;
}

/**
 * Formats SystemInfo in a reusable Fastfetch/Neofetch-style text block with
 * customizable ASCII logos, colors, labels, fields, and ordering.
 * Does not render any terminal UI.
 */
export function formatFastfetch(info: SystemInfo, options: FastfetchOptions = {}): string {
  const useAnsi = options.useAnsiColors ?? false;
  const colors: Required<FastfetchColorTheme> = {
    logo: options.colors?.logo ?? (useAnsi ? DEFAULT_ANSI_COLORS.logo : ''),
    label: options.colors?.label ?? (useAnsi ? DEFAULT_ANSI_COLORS.label : ''),
    value: options.colors?.value ?? (useAnsi ? DEFAULT_ANSI_COLORS.value : ''),
    header: options.colors?.header ?? (useAnsi ? DEFAULT_ANSI_COLORS.header : ''),
    separator: options.colors?.separator ?? (useAnsi ? DEFAULT_ANSI_COLORS.separator : ''),
    reset: options.colors?.reset ?? (useAnsi ? DEFAULT_ANSI_COLORS.reset : ''),
  };

  const paint = (text: string, color: string): string =>
    color ? `${color}${text}${colors.reset}` : text;

  const logoLines =
    typeof options.logo === 'string'
      ? options.logo.split('\n')
      : options.logo
        ? [...options.logo]
        : [...DEFAULT_AXELITE_LOGO];

  const logoWidth = logoLines.reduce((max, line) => Math.max(max, line.length), 0);
  const gap = ' '.repeat(Math.max(0, options.logoGap ?? 3));

  const headerText = options.header ?? info.distributionName ?? info.kernelIdentity;
  const separator = options.separator ?? '-'.repeat(headerText.length);
  const entries = buildFastfetchEntries(info, options);

  const infoLines: string[] = [
    paint(headerText, colors.header),
    paint(separator, colors.separator),
    ...entries.map((entry) => `${paint(`${entry.label}:`, colors.label)} ${paint(entry.value, colors.value)}`),
  ];

  const rowCount = Math.max(logoLines.length, infoLines.length);
  const output: string[] = [];

  for (let i = 0; i < rowCount; i++) {
    const rawLogo = (logoLines[i] ?? '').padEnd(logoWidth, ' ');
    const styledLogo = paint(rawLogo, colors.logo);
    const right = infoLines[i] ?? '';
    output.push(right ? `${styledLogo}${gap}${right}` : styledLogo.trimEnd());
  }

  return output.join('\n');
}
