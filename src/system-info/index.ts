/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export { collectSystemInfo, type CollectSystemInfoInput } from './collector.ts';
export {
  buildFastfetchEntries,
  DEFAULT_AXELITE_LOGO,
  DEFAULT_FASTFETCH_FIELDS,
  DEFAULT_FASTFETCH_LABELS,
  formatFastfetch,
} from './fastfetch.ts';
export type {
  FastfetchColorTheme,
  FastfetchEntry,
  FastfetchFieldKey,
  FastfetchOptions,
  SystemInfo,
} from './types.ts';
