/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { DeviceAdapter, DeviceAdapterContext } from '../shared/types.ts';
import type { MobileDeviceConfig } from './config.ts';

export type SwipeDirection = 'left' | 'right' | 'up' | 'down' | null;

export interface TouchSample {
  readonly x: number;
  readonly y: number;
  readonly timestamp: number;
}

export interface MobileViewportInsets {
  readonly visualWidth: number | null;
  readonly visualHeight: number | null;
  readonly estimatedKeyboardHeight: number;
  readonly keyboardLikelyOpen: boolean;
}

export interface MobileAdapterApi {
  classifySwipe(start: TouchSample, end: TouchSample): SwipeDirection;
  isLongPress(start: TouchSample, end: TouchSample): boolean;
  computePinchScale(initialDistance: number, currentDistance: number): number;
  vibrate(pattern?: number | number[]): boolean;
  getViewportInsets(): MobileViewportInsets;
  lockOrientation(orientation: 'portrait' | 'landscape'): Promise<boolean>;
}

/**
 * Mobile adapter: provides touch gesture classification (swipe, long-press, pinch),
 * soft-keyboard viewport inset tracking, haptics, and orientation locking.
 */
export class MobileDeviceAdapter implements DeviceAdapter<MobileDeviceConfig, MobileAdapterApi> {
  public readonly deviceType = 'mobile' as const;
  public readonly name = 'axelite-device-mobile';
  public readonly config: MobileDeviceConfig;
  public readonly api: MobileAdapterApi;

  private _active = false;
  private context?: DeviceAdapterContext;

  constructor(config: MobileDeviceConfig) {
    this.config = Object.freeze({ ...config });
    this.api = {
      classifySwipe: (start, end) => this.classifySwipe(start, end),
      isLongPress: (start, end) => this.isLongPress(start, end),
      computePinchScale: (a, b) => this.computePinchScale(a, b),
      vibrate: (pattern) => this.vibrate(pattern),
      getViewportInsets: () => this.getViewportInsets(),
      lockOrientation: (orientation) => this.lockOrientation(orientation),
    };
  }

  public get active(): boolean {
    return this._active;
  }

  public activate(context: DeviceAdapterContext): void {
    this.context = context;
    this._active = true;
    context.logger.info('device', this.name, 'Activated mobile touch and viewport adapter', {
      maxTouchPoints: context.capabilities.input.maxTouchPoints,
      hapticsSupported: context.capabilities.browser.vibration,
    });
  }

  public deactivate(): void {
    this._active = false;
  }

  public getDiagnostics(): Readonly<Record<string, unknown>> {
    const insets = this.getViewportInsets();
    return Object.freeze({
      adapter: this.name,
      active: this._active,
      swipeThresholdPx: this.config.swipeThresholdPx,
      minimumTouchTargetPx: this.config.minimumTouchTargetPx,
      hapticsSupported: this.context?.capabilities.browser.vibration ?? false,
      estimatedKeyboardHeight: insets.estimatedKeyboardHeight,
    });
  }

  private classifySwipe(start: TouchSample, end: TouchSample): SwipeDirection {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    const threshold = this.config.swipeThresholdPx;

    if (absX < threshold && absY < threshold) {
      return null;
    }
    if (absX >= absY) {
      return dx > 0 ? 'right' : 'left';
    }
    return dy > 0 ? 'down' : 'up';
  }

  private isLongPress(start: TouchSample, end: TouchSample): boolean {
    const distance = Math.hypot(end.x - start.x, end.y - start.y);
    return distance < 12 && end.timestamp - start.timestamp >= this.config.longPressMs;
  }

  private computePinchScale(initialDistance: number, currentDistance: number): number {
    if (initialDistance <= 0 || currentDistance <= 0) return 1;
    return Number((currentDistance / initialDistance).toFixed(3));
  }

  private vibrate(pattern: number | number[] = 15): boolean {
    if (!this.config.enableHaptics || typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
      return false;
    }
    try {
      return navigator.vibrate(pattern);
    } catch {
      return false;
    }
  }

  private getViewportInsets(): MobileViewportInsets {
    if (typeof window === 'undefined') {
      return {
        visualWidth: null,
        visualHeight: null,
        estimatedKeyboardHeight: 0,
        keyboardLikelyOpen: false,
      };
    }
    const vv = window.visualViewport;
    if (!vv) {
      return {
        visualWidth: window.innerWidth,
        visualHeight: window.innerHeight,
        estimatedKeyboardHeight: 0,
        keyboardLikelyOpen: false,
      };
    }
    const keyboardHeight = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
    return {
      visualWidth: Math.round(vv.width),
      visualHeight: Math.round(vv.height),
      estimatedKeyboardHeight: keyboardHeight,
      keyboardLikelyOpen: keyboardHeight > 120,
    };
  }

  private async lockOrientation(orientation: 'portrait' | 'landscape'): Promise<boolean> {
    if (typeof screen === 'undefined' || !screen.orientation) return false;
    const api = screen.orientation as ScreenOrientation & { lock?: (mode: string) => Promise<void> };
    if (typeof api.lock !== 'function') return false;
    try {
      await api.lock(orientation);
      return true;
    } catch {
      return false;
    }
  }
}
