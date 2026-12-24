/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { DeviceAdapter, DeviceAdapterContext } from '../shared/types.ts';
import type { PcDeviceConfig } from './config.ts';

export interface KeyboardChord {
  readonly id: string;
  readonly key: string;
  readonly ctrl?: boolean;
  readonly shift?: boolean;
  readonly alt?: boolean;
  readonly meta?: boolean;
  readonly handler: (event: KeyboardEvent) => void;
}

export interface DesktopWorkspaceMetrics {
  readonly width: number | null;
  readonly height: number | null;
  readonly extendedDisplayHint: boolean;
  readonly pointerPrecision: 'fine' | 'coarse' | 'unknown';
  readonly recommendedMaxWindows: number;
}

export interface PcAdapterApi {
  registerChord(chord: KeyboardChord): () => void;
  listChords(): readonly string[];
  dispatchKeyEvent(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey' | 'preventDefault'>): boolean;
  requestPointerLock(element: Element): Promise<boolean>;
  exitPointerLock(): void;
  getWorkspaceMetrics(): DesktopWorkspaceMetrics;
}

/**
 * PC adapter: provides precision keyboard chord dispatch, pointer lock control,
 * and desktop multi-window workspace metrics on top of the shared Axelite kernel.
 */
export class PcDeviceAdapter implements DeviceAdapter<PcDeviceConfig, PcAdapterApi> {
  public readonly deviceType = 'pc' as const;
  public readonly name = 'axelite-device-pc';
  public readonly config: PcDeviceConfig;
  public readonly api: PcAdapterApi;

  private _active = false;
  private context?: DeviceAdapterContext;
  private readonly chords = new Map<string, KeyboardChord>();
  private keyListener?: (event: KeyboardEvent) => void;

  constructor(config: PcDeviceConfig) {
    this.config = Object.freeze({ ...config });
    this.api = {
      registerChord: (chord) => this.registerChord(chord),
      listChords: () => Array.from(this.chords.keys()),
      dispatchKeyEvent: (event) => this.dispatchKeyEvent(event),
      requestPointerLock: (el) => this.requestPointerLock(el),
      exitPointerLock: () => this.exitPointerLock(),
      getWorkspaceMetrics: () => this.getWorkspaceMetrics(),
    };
  }

  public get active(): boolean {
    return this._active;
  }

  public activate(context: DeviceAdapterContext): void {
    this.context = context;
    this._active = true;

    if (this.config.enableKeyboardChords && typeof window !== 'undefined') {
      this.keyListener = (event: KeyboardEvent) => {
        this.dispatchKeyEvent(event);
      };
      window.addEventListener('keydown', this.keyListener);
    }

    context.logger.info('device', this.name, 'Activated PC workstation adapter', {
      multiWindowMode: this.config.multiWindowMode,
      pointerLockAvailable: context.capabilities.input.pointerLock,
    });
  }

  public deactivate(): void {
    if (this.keyListener && typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.keyListener);
      this.keyListener = undefined;
    }
    this.exitPointerLock();
    this._active = false;
  }

  public getDiagnostics(): Readonly<Record<string, unknown>> {
    const metrics = this.getWorkspaceMetrics();
    return Object.freeze({
      adapter: this.name,
      active: this._active,
      registeredChords: this.chords.size,
      multiWindowMode: this.config.multiWindowMode,
      pointerLockSupported: this.context?.capabilities.input.pointerLock ?? false,
      recommendedMaxWindows: metrics.recommendedMaxWindows,
    });
  }

  private registerChord(chord: KeyboardChord): () => void {
    const normalized: KeyboardChord = {
      ...chord,
      key: chord.key.toLowerCase(),
    };
    this.chords.set(normalized.id, normalized);
    return () => {
      this.chords.delete(normalized.id);
    };
  }

  private dispatchKeyEvent(
    event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey' | 'preventDefault'>,
  ): boolean {
    const key = event.key.toLowerCase();
    for (const chord of this.chords.values()) {
      const matched =
        chord.key === key &&
        Boolean(chord.ctrl) === event.ctrlKey &&
        Boolean(chord.shift) === event.shiftKey &&
        Boolean(chord.alt) === event.altKey &&
        Boolean(chord.meta) === event.metaKey;
      if (matched) {
        event.preventDefault();
        chord.handler(event as KeyboardEvent);
        return true;
      }
    }
    return false;
  }

  private async requestPointerLock(element: Element): Promise<boolean> {
    if (!this.config.enablePointerLock || typeof element.requestPointerLock !== 'function') {
      return false;
    }
    try {
      await element.requestPointerLock();
      return true;
    } catch {
      return false;
    }
  }

  private exitPointerLock(): void {
    if (typeof document !== 'undefined' && document.pointerLockElement && typeof document.exitPointerLock === 'function') {
      document.exitPointerLock();
    }
  }

  private getWorkspaceMetrics(): DesktopWorkspaceMetrics {
    const display = this.context?.capabilities.display;
    const input = this.context?.capabilities.input;
    const width = display?.availWidth ?? display?.width ?? null;
    const height = display?.availHeight ?? display?.height ?? null;
    const extendedDisplayHint =
      typeof screen !== 'undefined' && 'isExtended' in screen
        ? Boolean((screen as Screen & { isExtended?: boolean }).isExtended)
        : false;

    const area = width !== null && height !== null ? width * height : 0;
    const recommendedMaxWindows =
      area >= 2560 * 1440 ? 12 : area >= 1920 * 1080 ? 8 : area >= 1280 * 720 ? 5 : 3;

    return {
      width,
      height,
      extendedDisplayHint,
      pointerPrecision: input?.finePointer ? 'fine' : input?.coarsePointer ? 'coarse' : 'unknown',
      recommendedMaxWindows,
    };
  }
}
