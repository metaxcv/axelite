/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type VfsNodeType = 'file' | 'directory';

export interface VfsNodeRecord {
  readonly path: string;
  readonly parent: string;
  readonly name: string;
  readonly type: VfsNodeType;
  readonly size: number;
  readonly mimeType?: string;
  readonly createdAt: number;
  readonly modifiedAt: number;
  readonly content?: ArrayBuffer;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface VfsStat {
  readonly path: string;
  readonly name: string;
  readonly type: VfsNodeType;
  readonly size: number;
  readonly mimeType?: string;
  readonly createdAt: number;
  readonly modifiedAt: number;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface VfsOptions {
  readonly dbName?: string;
  readonly version?: number;
  readonly indexedDB?: IDBFactory;
}

export interface VfsWriteOptions {
  readonly mimeType?: string;
  readonly createParents?: boolean;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface StorageEstimateInfo {
  readonly available: boolean;
  readonly usageBytes?: number;
  readonly quotaBytes?: number;
  readonly usagePercent?: number;
  readonly source: 'storage-manager' | 'unavailable';
}
