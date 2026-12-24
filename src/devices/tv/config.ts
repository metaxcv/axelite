/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface TvDeviceConfig {
  readonly overscanPercent: number;
  readonly viewingScaleFactor: number;
  readonly enableSpatialNavigation: boolean;
  readonly wrapFocusEdges: boolean;
}

export const defaultTvConfig: TvDeviceConfig = {
  overscanPercent: 5,
  viewingScaleFactor: 1.5,
  enableSpatialNavigation: true,
  wrapFocusEdges: false,
};
