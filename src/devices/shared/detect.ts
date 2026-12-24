/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  BrowserCapabilities,
  ControllerInfo,
  DeviceCapabilities,
  DeviceType,
  DisplayInfo,
  InputCapabilities,
  WebXRSupport,
} from './types.ts';

interface NavigatorUADataLike {
  readonly platform?: string;
  readonly mobile?: boolean;
  getHighEntropyValues?(hints: string[]): Promise<{ architecture?: string }>;
}

interface NavigatorExtended extends Navigator {
  readonly userAgentData?: NavigatorUADataLike;
  readonly deviceMemory?: number;
  readonly xr?: {
    isSessionSupported(mode: 'immersive-vr' | 'immersive-ar' | 'inline'): Promise<boolean>;
  };
}

function queryMedia(query: string): boolean | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return null;
  }
  try {
    return window.matchMedia(query).matches;
  } catch {
    return null;
  }
}

function detectWebGL(version: 1 | 2): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const ctx = version === 2 ? canvas.getContext('webgl2') : canvas.getContext('webgl');
    return ctx !== null;
  } catch {
    return false;
  }
}

export function detectDisplayInfo(): DisplayInfo {
  if (typeof window === 'undefined' || typeof screen === 'undefined') {
    return {
      width: null,
      height: null,
      availWidth: null,
      availHeight: null,
      devicePixelRatio: null,
      colorDepth: null,
      orientation: 'unavailable',
      label: 'unavailable',
    };
  }
  return {
    width: typeof screen.width === 'number' ? screen.width : null,
    height: typeof screen.height === 'number' ? screen.height : null,
    availWidth: typeof screen.availWidth === 'number' ? screen.availWidth : null,
    availHeight: typeof screen.availHeight === 'number' ? screen.availHeight : null,
    devicePixelRatio: typeof window.devicePixelRatio === 'number' ? window.devicePixelRatio : null,
    colorDepth: typeof screen.colorDepth === 'number' ? screen.colorDepth : null,
    orientation: screen.orientation?.type ?? (window.innerWidth >= window.innerHeight ? 'landscape' : 'portrait'),
    label: 'measured',
  };
}

export function detectInputCapabilities(): InputCapabilities {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const maxTouchPoints = nav?.maxTouchPoints ?? 0;
  const finePointer = queryMedia('(any-pointer: fine)');
  const coarsePointer = queryMedia('(any-pointer: coarse)');
  const hover = queryMedia('(any-hover: hover)');
  const pointerLock = typeof document !== 'undefined' && 'pointerLockElement' in document;
  const hasPointerEvents = typeof PointerEvent !== 'undefined';

  return {
    touch: maxTouchPoints > 0 || Boolean(coarsePointer),
    maxTouchPoints,
    finePointer,
    coarsePointer,
    hover,
    keyboardHint: finePointer !== null ? finePointer : null,
    pointerLock,
    stylusHint: hasPointerEvents && maxTouchPoints > 0 && Boolean(finePointer),
  };
}

export function detectControllers(): readonly ControllerInfo[] {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return [];
  }
  try {
    const pads = navigator.getGamepads();
    const list: ControllerInfo[] = [];
    for (const pad of pads) {
      if (!pad) continue;
      list.push(
        Object.freeze({
          index: pad.index,
          id: pad.id,
          mapping: pad.mapping || 'non-standard',
          connected: pad.connected,
          buttonCount: pad.buttons.length,
          axisCount: pad.axes.length,
        }),
      );
    }
    return list;
  } catch {
    return [];
  }
}

export async function detectWebXRSupport(): Promise<WebXRSupport> {
  const nav = typeof navigator !== 'undefined' ? (navigator as NavigatorExtended) : undefined;
  const xr = nav?.xr;
  if (!xr || typeof xr.isSessionSupported !== 'function') {
    return {
      apiAvailable: false,
      immersiveVrSupported: 'unknown',
      immersiveArSupported: 'unknown',
      inlineSupported: 'unknown',
    };
  }

  const probe = async (mode: 'immersive-vr' | 'immersive-ar' | 'inline'): Promise<boolean | 'unknown'> => {
    try {
      return await xr.isSessionSupported(mode);
    } catch {
      return 'unknown';
    }
  };

  const [immersiveVrSupported, immersiveArSupported, inlineSupported] = await Promise.all([
    probe('immersive-vr'),
    probe('immersive-ar'),
    probe('inline'),
  ]);

  return {
    apiAvailable: true,
    immersiveVrSupported,
    immersiveArSupported,
    inlineSupported,
  };
}

export function detectBrowserCapabilities(): BrowserCapabilities {
  const nav = typeof navigator !== 'undefined' ? (navigator as NavigatorExtended) : undefined;
  const doc = typeof document !== 'undefined' ? document : undefined;

  return {
    indexedDB: typeof indexedDB !== 'undefined',
    webWorkers: typeof Worker !== 'undefined',
    serviceWorker: Boolean(nav && 'serviceWorker' in nav),
    storageEstimate: Boolean(nav?.storage && typeof nav.storage.estimate === 'function'),
    clipboard: Boolean(nav && 'clipboard' in nav),
    geolocation: Boolean(nav && 'geolocation' in nav),
    bluetooth: Boolean(nav && 'bluetooth' in nav),
    usb: Boolean(nav && 'usb' in nav),
    gamepad: Boolean(nav && typeof nav.getGamepads === 'function'),
    webgl: detectWebGL(1),
    webgl2: detectWebGL(2),
    webgpu: Boolean(nav && 'gpu' in nav),
    vibration: Boolean(nav && typeof nav.vibrate === 'function'),
    wakeLock: Boolean(nav && 'wakeLock' in nav),
    batteryApi: Boolean(nav && 'getBattery' in nav),
    fullscreen: Boolean(doc && 'fullscreenEnabled' in doc && doc.fullscreenEnabled),
    screenOrientation: Boolean(typeof screen !== 'undefined' && 'orientation' in screen),
  };
}

function classifyDevice(
  userAgent: string,
  display: DisplayInfo,
  input: InputCapabilities,
  webxr: WebXRSupport,
  browser: BrowserCapabilities,
  mobileHint?: boolean,
): { type: DeviceType; basis: string[] } {
  const ua = userAgent.toLowerCase();
  const basis: string[] = [];

  if (/oculusbrowser|quest|pico|vive|hololens|magicleap|wolvic|xr/.test(ua) || webxr.immersiveVrSupported === true) {
    basis.push(webxr.immersiveVrSupported === true ? 'webxr-immersive-vr-supported' : 'xr-user-agent');
    return { type: 'vr', basis };
  }

  if (/smart-?tv|tizen|web0s|webos|googletv|android tv|bravia|roku|firetv|aft|hbbtv|netcast/.test(ua)) {
    basis.push('tv-user-agent');
    return { type: 'tv', basis };
  }

  const minDim = display.width !== null && display.height !== null ? Math.min(display.width, display.height) : null;
  const maxDim = display.width !== null && display.height !== null ? Math.max(display.width, display.height) : null;

  if (/ipad|tablet|playbook|silk/.test(ua) || (input.touch && minDim !== null && minDim >= 600 && minDim <= 1024 && maxDim !== null && maxDim <= 1400)) {
    basis.push(/ipad|tablet/.test(ua) ? 'tablet-user-agent' : 'touch-tablet-viewport-estimate');
    return { type: 'tablet', basis };
  }

  if (mobileHint === true || /iphone|ipod|android.*mobile|windows phone|mobile/.test(ua) || (input.coarsePointer && !input.finePointer && minDim !== null && minDim < 600)) {
    basis.push('mobile-pointer-or-ua-hint');
    return { type: 'mobile', basis };
  }

  if (browser.batteryApi && input.finePointer) {
    basis.push('battery-api-with-fine-pointer');
    return { type: 'laptop', basis };
  }

  if (maxDim !== null && maxDim <= 1600 && input.hover === true && input.finePointer === true) {
    basis.push('compact-desktop-viewport-estimate');
    return { type: 'laptop', basis };
  }

  basis.push('default-desktop-profile');
  return { type: 'pc', basis };
}

/**
 * Probes only real browser APIs and explicitly labels estimated or unavailable fields.
 */
export async function detectDeviceCapabilities(overrideType?: DeviceType): Promise<DeviceCapabilities> {
  const nav = typeof navigator !== 'undefined' ? (navigator as NavigatorExtended) : undefined;
  const userAgent = nav?.userAgent ?? '';
  const display = detectDisplayInfo();
  const input = detectInputCapabilities();
  const controllers = detectControllers();
  const webxr = await detectWebXRSupport();
  const browser = detectBrowserCapabilities();

  let architecture: string | null = null;
  let architectureSource: 'user-agent-data' | 'unavailable' = 'unavailable';

  if (nav?.userAgentData && typeof nav.userAgentData.getHighEntropyValues === 'function') {
    try {
      const highEntropy = await nav.userAgentData.getHighEntropyValues(['architecture']);
      if (highEntropy.architecture) {
        architecture = highEntropy.architecture;
        architectureSource = 'user-agent-data';
      }
    } catch {
      // High-entropy hints are optional and may be denied by browser privacy policies.
    }
  }

  const platform = nav?.userAgentData?.platform || nav?.platform || 'unavailable';
  const logicalCores = typeof nav?.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null;
  const deviceMemoryGbEstimate = typeof nav?.deviceMemory === 'number' ? nav.deviceMemory : null;

  const classified = overrideType
    ? { type: overrideType, basis: ['explicit-override'] }
    : classifyDevice(userAgent, display, input, webxr, browser, nav?.userAgentData?.mobile);

  return Object.freeze({
    detectedType: classified.type,
    detectionBasis: Object.freeze(classified.basis),
    confidence: overrideType ? 'explicit' : 'estimated',
    platform,
    architecture,
    architectureSource,
    logicalCores,
    logicalCoresLabel: logicalCores !== null ? 'reported' : 'unavailable',
    deviceMemoryGbEstimate,
    deviceMemoryLabel: deviceMemoryGbEstimate !== null ? 'browser-estimate' : 'unavailable',
    display,
    input,
    controllers,
    webxr,
    browser,
  });
}
