/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pure Node.js release packager (zero extra dependencies) that generates:
 *   dist-releases/Axelite-PC.zip
 *   dist-releases/Axelite-Laptop.zip
 *   dist-releases/Axelite-Mobile.zip
 *   dist-releases/Axelite-Tablet.zip
 *   dist-releases/Axelite-TV.zip
 *   dist-releases/Axelite-VR.zip
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { API_VERSION, KERNEL_IDENTITY, KERNEL_NAME, KERNEL_VERSION } from '../src/kernel/constants.ts';

interface ZipEntry {
  readonly name: string;
  readonly data: Buffer;
}

const CRC_TABLE = new Uint32Array(256).map((_, index) => {
  let c = index;
  for (let bit = 0; bit < 8; bit++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  return c >>> 0;
});

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZip(entries: readonly ZipEntry[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const fileNameBuf = Buffer.from(entry.name.replace(/\\/g, '/'), 'utf8');
    const uncompressed = entry.data;
    const compressed = zlib.deflateRawSync(uncompressed);
    const checksum = crc32(uncompressed);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // local file header signature
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0, 6); // flags
    localHeader.writeUInt16LE(8, 8); // deflate
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0x5421, 12); // mod date
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(fileNameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, fileNameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // central dir signature
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0, 8); // flags
    centralHeader.writeUInt16LE(8, 10); // deflate
    centralHeader.writeUInt16LE(0, 12); // mod time
    centralHeader.writeUInt16LE(0x5421, 14); // mod date
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(uncompressed.length, 24);
    centralHeader.writeUInt16LE(fileNameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra length
    centralHeader.writeUInt16LE(0, 32); // comment length
    centralHeader.writeUInt16LE(0, 34); // disk number
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, fileNameBuf);
    offset += localHeader.length + fileNameBuf.length + compressed.length;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(0, 4);
  endRecord.writeUInt16LE(0, 6);
  endRecord.writeUInt16LE(entries.length, 8);
  endRecord.writeUInt16LE(entries.length, 10);
  endRecord.writeUInt32LE(centralSize, 12);
  endRecord.writeUInt32LE(offset, 16);
  endRecord.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, endRecord]);
}

function collectFiles(dirPath: string, baseDir: string, archivePrefix: string): ZipEntry[] {
  if (!fs.existsSync(dirPath)) return [];
  const entries: ZipEntry[] = [];
  for (const item of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, item.name);
    if (item.isDirectory()) {
      entries.push(...collectFiles(full, baseDir, archivePrefix));
    } else if (item.isFile()) {
      const rel = path.relative(baseDir, full);
      entries.push({
        name: path.join(archivePrefix, rel),
        data: fs.readFileSync(full),
      });
    }
  }
  return entries;
}

const TARGETS = [
  { id: 'pc', label: 'PC' },
  { id: 'laptop', label: 'Laptop' },
  { id: 'mobile', label: 'Mobile' },
  { id: 'tablet', label: 'Tablet' },
  { id: 'tv', label: 'TV' },
  { id: 'vr', label: 'VR' },
] as const;

const SHARED_SRC_DIRS = [
  'kernel',
  'events',
  'services',
  'applications',
  'filesystem',
  'permissions',
  'notifications',
  'diagnostics',
  'system-info',
  'logging',
];

const rootDir = process.cwd();
const outDir = path.join(rootDir, 'dist-releases');
fs.mkdirSync(outDir, { recursive: true });

for (const target of TARGETS) {
  const pkgName = `Axelite-${target.label}`;
  const prefix = pkgName;
  const entries: ZipEntry[] = [];

  // Shared core kernel modules (identical version & implementation across all targets)
  for (const subdir of SHARED_SRC_DIRS) {
    entries.push(...collectFiles(path.join(rootDir, 'src', subdir), rootDir, prefix));
  }
  entries.push(...collectFiles(path.join(rootDir, 'src', 'devices', 'shared'), rootDir, prefix));
  entries.push(...collectFiles(path.join(rootDir, 'src', 'devices', target.id), rootDir, prefix));

  // Target-scoped device barrel so each package cleanly exposes its target + shared kernel
  const deviceBarrel = `export * from './shared/index.ts';\nexport * from './${target.id}/index.ts';\n`;
  const targetIndex = `/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * ${pkgName} — Kernel: ${KERNEL_IDENTITY} (API ${API_VERSION})
 */
export * from './kernel/index.ts';
export * from './events/index.ts';
export * from './services/index.ts';
export * from './applications/index.ts';
export * from './filesystem/index.ts';
export * from './permissions/index.ts';
export * from './notifications/index.ts';
export * from './diagnostics/index.ts';
export * from './system-info/index.ts';
export * from './logging/index.ts';
export * from './devices/shared/index.ts';
export * from './devices/${target.id}/index.ts';
`;

  // Patch src/devices/index.ts in-archive and src/index.ts to avoid broken imports
  entries.push({
    name: `${prefix}/src/devices/index.ts`,
    data: Buffer.from(
      `import { ${target.id}DeviceModule } from './${target.id}/index.ts';\n` +
        `import type { DeviceModule, DeviceType } from './shared/types.ts';\n` +
        `export const targetDevice = '${target.id}' as const;\n` +
        `export const deviceModules: Partial<Record<DeviceType, DeviceModule<unknown, unknown>>> = { ${target.id}: ${target.id}DeviceModule as DeviceModule<unknown, unknown> };\n` +
        `export function getDeviceModule(type: DeviceType): DeviceModule<unknown, unknown> {\n` +
        `  if (type === '${target.id}') return ${target.id}DeviceModule as DeviceModule<unknown, unknown>;\n` +
        `  throw new Error('This package only bundles the "${target.id}" device adapter. Use the full Axelite repository for other targets.');\n` +
        `}\n` +
        deviceBarrel,
      'utf8',
    ),
  });
  entries.push({ name: `${prefix}/src/index.ts`, data: Buffer.from(targetIndex, 'utf8') });

  // Docs, license, README, and package manifest
  entries.push(...collectFiles(path.join(rootDir, 'docs'), rootDir, prefix));
  for (const metaFile of ['LICENSE', 'README.md']) {
    const full = path.join(rootDir, metaFile);
    if (fs.existsSync(full)) {
      entries.push({ name: `${prefix}/${metaFile}`, data: fs.readFileSync(full) });
    }
  }

  entries.push({
    name: `${prefix}/manifest.json`,
    data: Buffer.from(
      JSON.stringify(
        {
          package: `${pkgName}.zip`,
          kernel: KERNEL_NAME,
          kernelVersion: KERNEL_VERSION,
          identity: KERNEL_IDENTITY,
          apiVersion: API_VERSION,
          targetDevice: target.id,
          license: 'Apache-2.0',
          generatedAt: new Date().toISOString(),
        },
        null,
        2,
      ) + '\n',
      'utf8',
    ),
  });

  const zipBuffer = buildZip(entries);
  const zipPath = path.join(outDir, `${pkgName}.zip`);
  fs.writeFileSync(zipPath, zipBuffer);
  console.log(`Built ${path.relative(rootDir, zipPath)} (${entries.length} files, ${zipBuffer.length} bytes)`);
}
