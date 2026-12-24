/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it, vi } from 'vitest';
import {
  AxeliteKernel,
  laptopDeviceModule,
  mobileDeviceModule,
  pcDeviceModule,
  tabletDeviceModule,
  tvDeviceModule,
  vrDeviceModule,
} from '../src/index.ts';

describe('Device-specific adaptation modules', () => {
  it('PC adapter dispatches keyboard chords and computes desktop metrics', async () => {
    const adapter = pcDeviceModule.createAdapter();
    const kernel = new AxeliteKernel({ mountFilesystemOnBoot: false, deviceAdapter: adapter });
    await kernel.boot();

    const triggered = vi.fn();
    adapter.api.registerChord({
      id: 'open-palette',
      key: 'k',
      ctrl: true,
      handler: triggered,
    });

    const preventDefault = vi.fn();
    const matched = adapter.api.dispatchKeyEvent({
      key: 'K',
      ctrlKey: true,
      shiftKey: false,
      altKey: false,
      metaKey: false,
      preventDefault,
    });

    expect(matched).toBe(true);
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(triggered).toHaveBeenCalledTimes(1);
    expect(adapter.api.getWorkspaceMetrics().recommendedMaxWindows).toBeGreaterThanOrEqual(3);
    await kernel.shutdown();
  });

  it('Laptop adapter governs power profiles and normalizes trackpad gestures', () => {
    const adapter = laptopDeviceModule.createAdapter();
    expect(adapter.api.computeRecommendedProfile(0.15, false)).toBe('power-saver');
    expect(adapter.api.computeRecommendedProfile(0.4, false)).toBe('balanced');
    expect(adapter.api.computeRecommendedProfile(0.15, true)).toBe('performance');

    const pinch = adapter.api.normalizeWheelEvent({ deltaX: 0, deltaY: -10, ctrlKey: true });
    expect(pinch.kind).toBe('pinch');
    expect(pinch.scaleDelta).toBeGreaterThan(0);

    const scroll = adapter.api.normalizeWheelEvent({ deltaX: 10, deltaY: 20, ctrlKey: false });
    expect(scroll.kind).toBe('scroll');
    expect(scroll.deltaY).toBe(16);
  });

  it('Mobile adapter classifies swipes, long-presses, and pinch scale', () => {
    const adapter = mobileDeviceModule.createAdapter({ swipeThresholdPx: 40, longPressMs: 500 });
    expect(adapter.api.classifySwipe({ x: 0, y: 0, timestamp: 0 }, { x: 80, y: 5, timestamp: 100 })).toBe('right');
    expect(adapter.api.classifySwipe({ x: 0, y: 0, timestamp: 0 }, { x: 10, y: -90, timestamp: 100 })).toBe('up');
    expect(adapter.api.isLongPress({ x: 50, y: 50, timestamp: 0 }, { x: 52, y: 51, timestamp: 600 })).toBe(true);
    expect(adapter.api.computePinchScale(100, 150)).toBe(1.5);
  });

  it('Tablet adapter rejects palm touches and computes split-view layouts', () => {
    const adapter = tabletDeviceModule.createAdapter({ minSplitViewWidthPx: 768 });
    const pen = adapter.api.processStylusSample({
      pointerType: 'pen',
      pressure: 0.5,
      tiltX: 30,
      tiltY: 40,
      width: 2,
      height: 2,
      timestamp: 1000,
    });
    expect(pen.accepted).toBe(true);
    expect(pen.tiltMagnitudeDeg).toBe(50);

    const palm = adapter.api.processStylusSample({
      pointerType: 'touch',
      pressure: 0.3,
      tiltX: 0,
      tiltY: 0,
      width: 40,
      height: 40,
      timestamp: 1100,
    });
    expect(palm.accepted).toBe(false);
    expect(palm.reason).toBe('palm-rejected');

    const split = adapter.api.computeSplitLayout(1000, '65-35');
    expect(split.primaryWidthPx).toBe(650);
    expect(split.secondaryWidthPx).toBe(350);
  });

  it('TV adapter runs spatial D-pad navigation, remote mapping, and overscan math', () => {
    const adapter = tvDeviceModule.createAdapter({ overscanPercent: 5 });
    adapter.api.registerFocusNode({ id: 'home', x: 0, y: 0, width: 100, height: 60 });
    adapter.api.registerFocusNode({ id: 'media', x: 140, y: 0, width: 100, height: 60 });
    adapter.api.registerFocusNode({ id: 'settings', x: 0, y: 120, width: 100, height: 60 });

    expect(adapter.api.moveFocus('right')).toBe('media');
    expect(adapter.api.moveFocus('left')).toBe('home');
    expect(adapter.api.moveFocus('down')).toBe('settings');
    expect(adapter.api.mapRemoteKey('MediaPlayPause')).toBe('play-pause');

    const safe = adapter.api.getOverscanSafeArea(1920, 1080);
    expect(safe.usableWidthPx).toBe(1728);
    expect(safe.usableHeightPx).toBe(972);
  });

  it('VR adapter selects reference spaces, comfort profiles, and snap turns', () => {
    const adapter = vrDeviceModule.createAdapter({ snapTurnDegrees: 45, defaultIpdMm: 64 });
    expect(adapter.api.selectReferenceSpace(['local', 'viewer'])).toBe('local');
    expect(adapter.api.applySnapTurn(10, -1)).toBe(325);
    const comfort = adapter.api.getComfortProfile('snap-turn');
    expect(comfort.halfIpdMeters).toBe(0.032);
    expect(comfort.snapTurnDegrees).toBe(45);
  });
});
