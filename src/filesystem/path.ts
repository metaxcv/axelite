/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ErrorCategory, ErrorCode } from '../kernel/constants.ts';
import { AxeliteError } from '../kernel/errors.ts';

/**
 * Normalizes a virtual filesystem path into canonical POSIX absolute form.
 */
export function normalizePath(input: string): string {
  if (typeof input !== 'string' || input.length === 0) {
    throw new AxeliteError({
      code: ErrorCode.FS_INVALID_PATH,
      category: ErrorCategory.FILESYSTEM,
      source: 'filesystem',
      message: 'Path must be a non-empty string.',
    });
  }
  if (input.includes('\0')) {
    throw new AxeliteError({
      code: ErrorCode.FS_INVALID_PATH,
      category: ErrorCategory.FILESYSTEM,
      source: 'filesystem',
      message: 'Path must not contain null bytes.',
    });
  }

  const replaced = input.replace(/\\/g, '/');
  const rawSegments = replaced.split('/');
  const resolved: string[] = [];

  for (const segment of rawSegments) {
    if (!segment || segment === '.') continue;
    if (segment === '..') {
      resolved.pop();
      continue;
    }
    resolved.push(segment);
  }

  return resolved.length === 0 ? '/' : `/${resolved.join('/')}`;
}

export function dirname(input: string): string {
  const normalized = normalizePath(input);
  if (normalized === '/') return '/';
  const lastSlash = normalized.lastIndexOf('/');
  return lastSlash <= 0 ? '/' : normalized.slice(0, lastSlash);
}

export function basename(input: string): string {
  const normalized = normalizePath(input);
  if (normalized === '/') return '/';
  const lastSlash = normalized.lastIndexOf('/');
  return normalized.slice(lastSlash + 1);
}

export function joinPath(...parts: string[]): string {
  return normalizePath(parts.join('/'));
}

export function extname(input: string): string {
  const base = basename(input);
  if (base === '/') return '';
  const dot = base.lastIndexOf('.');
  return dot <= 0 ? '' : base.slice(dot);
}
