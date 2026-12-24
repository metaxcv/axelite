/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { DeviceAdapter, DeviceAdapterContext } from '../shared/types.ts';
import type { TvDeviceConfig } from './config.ts';

export type NavDirection = 'up' | 'down' | 'left' | 'right';
export type RemoteAction = 'up' | 'down' | 'left' | 'right' | 'select' | 'back' | 'play-pause' | 'unknown';

export interface FocusNode {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface OverscanSafeArea {
  readonly topPx: number;
  readonly rightPx: number;
  readonly bottomPx: number;
  readonly leftPx: number;
  readonly usableWidthPx: number;
  readonly usableHeightPx: number;
}

export interface TvAdapterApi {
  registerFocusNode(node: FocusNode): () => void;
  getFocusedId(): string | null;
  setFocus(id: string): boolean;
  moveFocus(direction: NavDirection): string | null;
  mapRemoteKey(key: string): RemoteAction;
  getOverscanSafeArea(widthPx: number, heightPx: number): OverscanSafeArea;
}

/**
 * Smart TV adapter: provides 10-foot overscan safe-area geometry, remote key
 * normalization, and spatial D-pad nearest-neighbor focus navigation.
 */
export class TvDeviceAdapter implements DeviceAdapter<TvDeviceConfig, TvAdapterApi> {
  public readonly deviceType = 'tv' as const;
  public readonly name = 'axelite-device-tv';
  public readonly config: TvDeviceConfig;
  public readonly api: TvAdapterApi;

  private _active = false;
  private readonly nodes = new Map<string, FocusNode>();
  private focusedId: string | null = null;

  constructor(config: TvDeviceConfig) {
    this.config = Object.freeze({ ...config });
    this.api = {
      registerFocusNode: (node) => this.registerFocusNode(node),
      getFocusedId: () => this.focusedId,
      setFocus: (id) => this.setFocus(id),
      moveFocus: (direction) => this.moveFocus(direction),
      mapRemoteKey: (key) => this.mapRemoteKey(key),
      getOverscanSafeArea: (w, h) => this.getOverscanSafeArea(w, h),
    };
  }

  public get active(): boolean {
    return this._active;
  }

  public activate(context: DeviceAdapterContext): void {
    this._active = true;
    context.logger.info('device', this.name, 'Activated TV spatial navigation and overscan adapter', {
      overscanPercent: this.config.overscanPercent,
      viewingScaleFactor: this.config.viewingScaleFactor,
    });
  }

  public deactivate(): void {
    this._active = false;
  }

  public getDiagnostics(): Readonly<Record<string, unknown>> {
    return Object.freeze({
      adapter: this.name,
      active: this._active,
      focusableNodes: this.nodes.size,
      focusedId: this.focusedId,
      overscanPercent: this.config.overscanPercent,
      viewingScaleFactor: this.config.viewingScaleFactor,
    });
  }

  private registerFocusNode(node: FocusNode): () => void {
    this.nodes.set(node.id, node);
    if (!this.focusedId) {
      this.focusedId = node.id;
    }
    return () => {
      this.nodes.delete(node.id);
      if (this.focusedId === node.id) {
        this.focusedId = this.nodes.keys().next().value ?? null;
      }
    };
  }

  private setFocus(id: string): boolean {
    if (!this.nodes.has(id)) return false;
    this.focusedId = id;
    return true;
  }

  private moveFocus(direction: NavDirection): string | null {
    if (!this.config.enableSpatialNavigation || this.nodes.size === 0) return null;
    if (!this.focusedId || !this.nodes.has(this.focusedId)) {
      this.focusedId = this.nodes.keys().next().value ?? null;
      return this.focusedId;
    }

    const current = this.nodes.get(this.focusedId)!;
    const cx = current.x + current.width / 2;
    const cy = current.y + current.height / 2;

    let bestId: string | null = null;
    let bestScore = Number.POSITIVE_INFINITY;

    for (const candidate of this.nodes.values()) {
      if (candidate.id === current.id) continue;
      const nx = candidate.x + candidate.width / 2;
      const ny = candidate.y + candidate.height / 2;
      const dx = nx - cx;
      const dy = ny - cy;

      const inDirection =
        (direction === 'right' && dx > 0) ||
        (direction === 'left' && dx < 0) ||
        (direction === 'down' && dy > 0) ||
        (direction === 'up' && dy < 0);

      if (!inDirection) continue;

      const primary = direction === 'left' || direction === 'right' ? Math.abs(dx) : Math.abs(dy);
      const secondary = direction === 'left' || direction === 'right' ? Math.abs(dy) : Math.abs(dx);
      const score = primary + secondary * 2.5;

      if (score < bestScore) {
        bestScore = score;
        bestId = candidate.id;
      }
    }

    if (bestId) {
      this.focusedId = bestId;
      return bestId;
    }

    return this.focusedId;
  }

  private mapRemoteKey(key: string): RemoteAction {
    switch (key) {
      case 'ArrowUp':
        return 'up';
      case 'ArrowDown':
        return 'down';
      case 'ArrowLeft':
        return 'left';
      case 'ArrowRight':
        return 'right';
      case 'Enter':
      case ' ':
      case 'Select':
        return 'select';
      case 'Escape':
      case 'Backspace':
      case 'GoBack':
      case 'BrowserBack':
        return 'back';
      case 'MediaPlayPause':
      case 'MediaPlay':
      case 'MediaPause':
        return 'play-pause';
      default:
        return 'unknown';
    }
  }

  private getOverscanSafeArea(widthPx: number, heightPx: number): OverscanSafeArea {
    const ratio = Math.max(0, Math.min(20, this.config.overscanPercent)) / 100;
    const leftPx = Math.round(widthPx * ratio);
    const rightPx = Math.round(widthPx * ratio);
    const topPx = Math.round(heightPx * ratio);
    const bottomPx = Math.round(heightPx * ratio);

    return {
      topPx,
      rightPx,
      bottomPx,
      leftPx,
      usableWidthPx: Math.max(0, Math.round(widthPx - leftPx - rightPx)),
      usableHeightPx: Math.max(0, Math.round(heightPx - topPx - bottomPx)),
    };
  }
}
