/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface MobileDeviceConfig {
  readonly swipeThresholdPx: number;
  readonly longPressMs: number;
  readonly enableHaptics: boolean;
  readonly preferSinglePane: boolean;
  readonly trackVirtualKeyboard: boolean;
  readonly minimumTouchTargetPx: number;
}

export const defaultMobileConfig: MobileDeviceConfig = {
  swipeThresholdPx: 48,
  longPressMs: 500,
  enableHaptics: true,
  preferSinglePane: true,
  trackVirtualKeyboard: true,
  minimumTouchTargetPx: 44,
};
