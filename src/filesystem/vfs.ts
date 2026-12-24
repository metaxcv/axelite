/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ErrorCategory, ErrorCode } from '../kernel/constants.ts';
import { AxeliteError } from '../kernel/errors.ts';
import type { EventBus } from '../events/event-bus.ts';
import type { SystemLogger } from '../logging/logger.ts';
import { basename, dirname, normalizePath } from './path.ts';
import type {
  StorageEstimateInfo,
  VfsNodeRecord,
  VfsOptions,
  VfsStat,
  VfsWriteOptions,
} from './types.ts';

const STORE_NAME = 'nodes';
const PARENT_INDEX = 'by_parent';
const DEFAULT_DB_NAME = 'axelite-vfs';
const DEFAULT_DB_VERSION = 1;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function toArrayBuffer(data: string | ArrayBuffer | Uint8Array): ArrayBuffer {
  if (typeof data === 'string') {
    const encoded = textEncoder.encode(data);
    return encoded.buffer.slice(encoded.byteOffset, encoded.byteOffset + encoded.byteLength);
  }
  if (data instanceof Uint8Array) {
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    return copy.buffer;
  }
  return data.slice(0);
}

function toStat(record: VfsNodeRecord): VfsStat {
  return Object.freeze({
    path: record.path,
    name: record.name,
    type: record.type,
    size: record.size,
    mimeType: record.mimeType,
    createdAt: record.createdAt,
    modifiedAt: record.modifiedAt,
    metadata: record.metadata,
  });
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

export interface VirtualFileSystemOptions extends VfsOptions {
  readonly events?: EventBus;
  readonly logger?: SystemLogger;
}

/**
 * IndexedDB-backed virtual POSIX filesystem supporting files, directories,
 * metadata, recursive directory listing, move/rename, and storage estimation.
 */
export class VirtualFileSystem {
  private readonly dbName: string;
  private readonly version: number;
  private readonly idbFactory?: IDBFactory;
  private readonly events?: EventBus;
  private readonly logger?: SystemLogger;
  private db: IDBDatabase | null = null;

  constructor(options: VirtualFileSystemOptions = {}) {
    this.dbName = options.dbName ?? DEFAULT_DB_NAME;
    this.version = options.version ?? DEFAULT_DB_VERSION;
    this.idbFactory = options.indexedDB ?? (typeof indexedDB !== 'undefined' ? indexedDB : undefined);
    this.events = options.events;
    this.logger = options.logger;
  }

  public get isOpen(): boolean {
    return this.db !== null;
  }

  public async open(): Promise<void> {
    if (this.db) return;
    if (!this.idbFactory) {
      throw new AxeliteError({
        code: ErrorCode.FS_UNAVAILABLE,
        category: ErrorCategory.FILESYSTEM,
        source: 'filesystem',
        message: 'IndexedDB is not available in this runtime environment.',
      });
    }

    this.db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = this.idbFactory!.open(this.dbName, this.version);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(STORE_NAME)) {
          const store = database.createObjectStore(STORE_NAME, { keyPath: 'path' });
          store.createIndex(PARENT_INDEX, 'parent', { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () =>
        reject(
          new AxeliteError({
            code: ErrorCode.FS_UNAVAILABLE,
            category: ErrorCategory.FILESYSTEM,
            source: 'filesystem',
            message: `Failed to open IndexedDB database "${this.dbName}".`,
            cause: request.error,
          }),
        );
    });

    await this.ensureRoot();
    this.logger?.info('filesystem', 'filesystem', `Mounted IndexedDB filesystem "${this.dbName}"`);
  }

  public close(): void {
    if (this.db) {
      this.db.close();
      this.db = null;
      this.logger?.info('filesystem', 'filesystem', `Unmounted filesystem "${this.dbName}"`);
    }
  }

  public async mkdir(rawPath: string, recursive = true): Promise<VfsStat> {
    const path = normalizePath(rawPath);
    if (path === '/') {
      return this.stat('/');
    }

    const existing = await this.getRecord(path);
    if (existing) {
      if (existing.type === 'directory') {
        if (recursive) return toStat(existing);
        throw new AxeliteError({
          code: ErrorCode.FS_ALREADY_EXISTS,
          category: ErrorCategory.FILESYSTEM,
          source: 'filesystem',
          message: `Directory already exists: ${path}`,
        });
      }
      throw new AxeliteError({
        code: ErrorCode.FS_NOT_DIRECTORY,
        category: ErrorCategory.FILESYSTEM,
        source: 'filesystem',
        message: `Path exists and is a file: ${path}`,
      });
    }

    const parentPath = dirname(path);
    const parent = await this.getRecord(parentPath);
    if (!parent) {
      if (!recursive) {
        throw new AxeliteError({
          code: ErrorCode.FS_NOT_FOUND,
          category: ErrorCategory.FILESYSTEM,
          source: 'filesystem',
          message: `Parent directory does not exist: ${parentPath}`,
        });
      }
      await this.mkdir(parentPath, true);
    } else if (parent.type !== 'directory') {
      throw new AxeliteError({
        code: ErrorCode.FS_NOT_DIRECTORY,
        category: ErrorCategory.FILESYSTEM,
        source: 'filesystem',
        message: `Parent path is not a directory: ${parentPath}`,
      });
    }

    const now = Date.now();
    const record: VfsNodeRecord = {
      path,
      parent: parentPath,
      name: basename(path),
      type: 'directory',
      size: 0,
      createdAt: now,
      modifiedAt: now,
    };
    await this.putRecord(record);
    this.events?.emit('fs:changed', { operation: 'mkdir', path });
    return toStat(record);
  }

  public async writeFile(
    rawPath: string,
    data: string | ArrayBuffer | Uint8Array,
    options: VfsWriteOptions = {},
  ): Promise<VfsStat> {
    const path = normalizePath(rawPath);
    if (path === '/') {
      throw new AxeliteError({
        code: ErrorCode.FS_IS_DIRECTORY,
        category: ErrorCategory.FILESYSTEM,
        source: 'filesystem',
        message: 'Cannot write file content to root directory "/".',
      });
    }

    const parentPath = dirname(path);
    const parent = await this.getRecord(parentPath);
    if (!parent) {
      if (options.createParents ?? true) {
        await this.mkdir(parentPath, true);
      } else {
        throw new AxeliteError({
          code: ErrorCode.FS_NOT_FOUND,
          category: ErrorCategory.FILESYSTEM,
          source: 'filesystem',
          message: `Parent directory does not exist: ${parentPath}`,
        });
      }
    } else if (parent.type !== 'directory') {
      throw new AxeliteError({
        code: ErrorCode.FS_NOT_DIRECTORY,
        category: ErrorCategory.FILESYSTEM,
        source: 'filesystem',
        message: `Parent path is not a directory: ${parentPath}`,
      });
    }

    const existing = await this.getRecord(path);
    if (existing && existing.type === 'directory') {
      throw new AxeliteError({
        code: ErrorCode.FS_IS_DIRECTORY,
        category: ErrorCategory.FILESYSTEM,
        source: 'filesystem',
        message: `Path is a directory: ${path}`,
      });
    }

    const buffer = toArrayBuffer(data);
    const now = Date.now();
    const record: VfsNodeRecord = {
      path,
      parent: parentPath,
      name: basename(path),
      type: 'file',
      size: buffer.byteLength,
      mimeType: options.mimeType ?? existing?.mimeType ?? (typeof data === 'string' ? 'text/plain;charset=utf-8' : 'application/octet-stream'),
      createdAt: existing?.createdAt ?? now,
      modifiedAt: now,
      content: buffer,
      metadata: options.metadata ?? existing?.metadata,
    };

    try {
      await this.putRecord(record);
    } catch (error) {
      if (error instanceof Error && error.name === 'QuotaExceededError') {
        throw new AxeliteError({
          code: ErrorCode.FS_QUOTA_EXCEEDED,
          category: ErrorCategory.FILESYSTEM,
          source: 'filesystem',
          message: `Storage quota exceeded writing "${path}".`,
          cause: error,
        });
      }
      throw error;
    }

    this.events?.emit('fs:changed', { operation: 'write', path });
    return toStat(record);
  }

  public async readFile(rawPath: string): Promise<Uint8Array> {
    const path = normalizePath(rawPath);
    const record = await this.getRecord(path);
    if (!record) {
      throw new AxeliteError({
        code: ErrorCode.FS_NOT_FOUND,
        category: ErrorCategory.FILESYSTEM,
        source: 'filesystem',
        message: `File not found: ${path}`,
      });
    }
    if (record.type === 'directory') {
      throw new AxeliteError({
        code: ErrorCode.FS_IS_DIRECTORY,
        category: ErrorCategory.FILESYSTEM,
        source: 'filesystem',
        message: `Path is a directory: ${path}`,
      });
    }
    return record.content ? new Uint8Array(record.content.slice(0)) : new Uint8Array(0);
  }

  public async readText(rawPath: string): Promise<string> {
    const bytes = await this.readFile(rawPath);
    return textDecoder.decode(bytes);
  }

  public async exists(rawPath: string): Promise<boolean> {
    const path = normalizePath(rawPath);
    return (await this.getRecord(path)) !== undefined;
  }

  public async stat(rawPath: string): Promise<VfsStat> {
    const path = normalizePath(rawPath);
    const record = await this.getRecord(path);
    if (!record) {
      throw new AxeliteError({
        code: ErrorCode.FS_NOT_FOUND,
        category: ErrorCategory.FILESYSTEM,
        source: 'filesystem',
        message: `Path not found: ${path}`,
      });
    }
    return toStat(record);
  }

  public async list(rawPath: string): Promise<readonly VfsStat[]> {
    const path = normalizePath(rawPath);
    const record = await this.getRecord(path);
    if (!record) {
      throw new AxeliteError({
        code: ErrorCode.FS_NOT_FOUND,
        category: ErrorCategory.FILESYSTEM,
        source: 'filesystem',
        message: `Directory not found: ${path}`,
      });
    }
    if (record.type !== 'directory') {
      throw new AxeliteError({
        code: ErrorCode.FS_NOT_DIRECTORY,
        category: ErrorCategory.FILESYSTEM,
        source: 'filesystem',
        message: `Path is not a directory: ${path}`,
      });
    }

    const db = this.requireDb();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const index = tx.objectStore(STORE_NAME).index(PARENT_INDEX);
    const children = (await requestToPromise(index.getAll(path))) as VfsNodeRecord[];
    await transactionDone(tx);

    return children
      .filter((child) => child.path !== path)
      .sort((a, b) => {
        if (a.type !== b.type) return a.type === 'directory' ? -1 : 1;
        return a.name.localeCompare(b.name);
      })
      .map(toStat);
  }

  public async remove(rawPath: string, recursive = false): Promise<void> {
    const path = normalizePath(rawPath);
    if (path === '/') {
      throw new AxeliteError({
        code: ErrorCode.FS_INVALID_PATH,
        category: ErrorCategory.FILESYSTEM,
        source: 'filesystem',
        message: 'Cannot remove root directory "/".',
      });
    }

    const record = await this.getRecord(path);
    if (!record) {
      throw new AxeliteError({
        code: ErrorCode.FS_NOT_FOUND,
        category: ErrorCategory.FILESYSTEM,
        source: 'filesystem',
        message: `Path not found: ${path}`,
      });
    }

    if (record.type === 'directory') {
      const children = await this.list(path);
      if (children.length > 0) {
        if (!recursive) {
          throw new AxeliteError({
            code: ErrorCode.FS_NOT_EMPTY,
            category: ErrorCategory.FILESYSTEM,
            source: 'filesystem',
            message: `Directory is not empty: ${path}`,
          });
        }
        for (const child of children) {
          await this.remove(child.path, true);
        }
      }
    }

    const db = this.requireDb();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(path);
    await transactionDone(tx);
    this.events?.emit('fs:changed', { operation: 'delete', path });
  }

  public async rename(rawSource: string, rawTarget: string): Promise<VfsStat> {
    const source = normalizePath(rawSource);
    const target = normalizePath(rawTarget);
    if (source === '/' || target === '/') {
      throw new AxeliteError({
        code: ErrorCode.FS_INVALID_PATH,
        category: ErrorCategory.FILESYSTEM,
        source: 'filesystem',
        message: 'Cannot rename the root directory.',
      });
    }

    const record = await this.getRecord(source);
    if (!record) {
      throw new AxeliteError({
        code: ErrorCode.FS_NOT_FOUND,
        category: ErrorCategory.FILESYSTEM,
        source: 'filesystem',
        message: `Source path not found: ${source}`,
      });
    }
    if (source === target) {
      return toStat(record);
    }

    const targetParent = dirname(target);
    await this.mkdir(targetParent, true);

    if (record.type === 'file') {
      const updated: VfsNodeRecord = {
        ...record,
        path: target,
        parent: targetParent,
        name: basename(target),
        modifiedAt: Date.now(),
      };
      const db = this.requireDb();
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(source);
      store.put(updated);
      await transactionDone(tx);
      this.events?.emit('fs:changed', { operation: 'rename', path: source, targetPath: target });
      return toStat(updated);
    }

    const allNodes = await this.getAllRecords();
    const prefix = `${source}/`;
    const toMove = allNodes.filter((node) => node.path === source || node.path.startsWith(prefix));
    const db = this.requireDb();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const now = Date.now();
    let newRoot: VfsNodeRecord | undefined;

    for (const node of toMove) {
      const newPath = node.path === source ? target : `${target}${node.path.slice(source.length)}`;
      const moved: VfsNodeRecord = {
        ...node,
        path: newPath,
        parent: dirname(newPath),
        name: basename(newPath),
        modifiedAt: now,
      };
      store.delete(node.path);
      store.put(moved);
      if (node.path === source) {
        newRoot = moved;
      }
    }

    await transactionDone(tx);
    this.events?.emit('fs:changed', { operation: 'rename', path: source, targetPath: target });
    return toStat(newRoot ?? record);
  }

  public async clear(): Promise<void> {
    const db = this.requireDb();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    await transactionDone(tx);
    await this.ensureRoot();
    this.events?.emit('fs:changed', { operation: 'clear', path: '/' });
  }

  public async getUsageBytes(): Promise<number> {
    const all = await this.getAllRecords();
    return all.reduce((sum, node) => sum + (node.type === 'file' ? node.size : 0), 0);
  }

  public async estimateStorage(): Promise<StorageEstimateInfo> {
    if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.estimate === 'function') {
      try {
        const estimate = await navigator.storage.estimate();
        const usageBytes = estimate.usage;
        const quotaBytes = estimate.quota;
        const usagePercent =
          usageBytes !== undefined && quotaBytes !== undefined && quotaBytes > 0
            ? Number(((usageBytes / quotaBytes) * 100).toFixed(2))
            : undefined;
        return {
          available: true,
          usageBytes,
          quotaBytes,
          usagePercent,
          source: 'storage-manager',
        };
      } catch {
        // Fall through to unavailable descriptor.
      }
    }
    return {
      available: false,
      source: 'unavailable',
    };
  }

  private async ensureRoot(): Promise<void> {
    const existing = await this.getRecord('/');
    if (!existing) {
      const now = Date.now();
      await this.putRecord({
        path: '/',
        parent: '/',
        name: '/',
        type: 'directory',
        size: 0,
        createdAt: now,
        modifiedAt: now,
      });
    }
  }

  private requireDb(): IDBDatabase {
    if (!this.db) {
      throw new AxeliteError({
        code: ErrorCode.FS_NOT_OPEN,
        category: ErrorCategory.FILESYSTEM,
        source: 'filesystem',
        message: 'Virtual filesystem is not open. Call kernel.boot() or fs.open() first.',
      });
    }
    return this.db;
  }

  private async getRecord(path: string): Promise<VfsNodeRecord | undefined> {
    const db = this.requireDb();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const result = (await requestToPromise(tx.objectStore(STORE_NAME).get(path))) as VfsNodeRecord | undefined;
    await transactionDone(tx);
    return result;
  }

  private async putRecord(record: VfsNodeRecord): Promise<void> {
    const db = this.requireDb();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    await transactionDone(tx);
  }

  private async getAllRecords(): Promise<VfsNodeRecord[]> {
    const db = this.requireDb();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const result = (await requestToPromise(tx.objectStore(STORE_NAME).getAll())) as VfsNodeRecord[];
    await transactionDone(tx);
    return result;
  }
}
