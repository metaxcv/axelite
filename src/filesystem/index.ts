/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export { basename, dirname, extname, joinPath, normalizePath } from './path.ts';
export { VirtualFileSystem, type VirtualFileSystemOptions } from './vfs.ts';
export type {
  StorageEstimateInfo,
  VfsNodeRecord,
  VfsNodeType,
  VfsOptions,
  VfsStat,
  VfsWriteOptions,
} from './types.ts';
