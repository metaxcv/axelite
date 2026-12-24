/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ErrorCategory, ErrorCode } from './constants.ts';
import { AxeliteError, type ErrorReporter } from './errors.ts';
import type { EventBus } from '../events/event-bus.ts';
import type { SystemLogger } from '../logging/logger.ts';

export interface OfflineRegisterOptions {
  readonly scriptUrl: string;
  readonly scope?: string;
  readonly type?: WorkerType;
}

export interface OfflineStatus {
  readonly supported: boolean;
  readonly registered: boolean;
  readonly scope?: string;
  readonly state?: ServiceWorkerState;
  readonly updateAvailable: boolean;
}

export interface OfflineManagerOptions {
  readonly events: EventBus;
  readonly logger: SystemLogger;
  readonly errors: ErrorReporter;
}

/**
 * Service Worker lifecycle manager for offline-capable static OS distributions.
 */
export class OfflineManager {
  private readonly events: EventBus;
  private readonly logger: SystemLogger;
  private readonly errors: ErrorReporter;
  private registration: ServiceWorkerRegistration | null = null;
  private updateAvailable = false;

  constructor(options: OfflineManagerOptions) {
    this.events = options.events;
    this.logger = options.logger;
    this.errors = options.errors;
  }

  public get isSupported(): boolean {
    return typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
  }

  public async register(options: OfflineRegisterOptions): Promise<OfflineStatus> {
    if (!this.isSupported) {
      throw new AxeliteError({
        code: ErrorCode.OFFLINE_UNAVAILABLE,
        category: ErrorCategory.OFFLINE,
        source: 'offline',
        message: 'Service Workers are not supported in this runtime environment.',
      });
    }

    try {
      const registration = await navigator.serviceWorker.register(options.scriptUrl, {
        scope: options.scope,
        type: options.type,
      });
      this.registration = registration;
      this.updateAvailable = Boolean(registration.waiting);

      registration.addEventListener('updatefound', () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            this.updateAvailable = true;
            this.logger.info('offline', 'offline', 'Service worker update available');
          }
          this.emitStatus();
        });
      });

      const status = this.getStatus();
      this.logger.info('offline', 'offline', `Registered service worker "${options.scriptUrl}"`, {
        scope: status.scope,
      });
      this.emitStatus();
      return status;
    } catch (error) {
      const wrapped = new AxeliteError({
        code: ErrorCode.OFFLINE_REGISTRATION_FAILED,
        category: ErrorCategory.OFFLINE,
        source: 'offline',
        message: `Failed to register service worker "${options.scriptUrl}".`,
        cause: error,
      });
      this.errors.report(wrapped, 'offline', ErrorCategory.OFFLINE);
      throw wrapped;
    }
  }

  public async unregister(): Promise<boolean> {
    if (!this.registration) return false;
    const result = await this.registration.unregister();
    if (result) {
      this.registration = null;
      this.updateAvailable = false;
      this.logger.info('offline', 'offline', 'Unregistered service worker');
      this.emitStatus();
    }
    return result;
  }

  public async checkForUpdates(): Promise<boolean> {
    if (!this.registration) return false;
    await this.registration.update();
    this.updateAvailable = Boolean(this.registration.waiting);
    return this.updateAvailable;
  }

  public getStatus(): OfflineStatus {
    const activeWorker = this.registration?.active ?? this.registration?.waiting ?? this.registration?.installing;
    return Object.freeze({
      supported: this.isSupported,
      registered: this.registration !== null,
      scope: this.registration?.scope,
      state: activeWorker?.state,
      updateAvailable: this.updateAvailable,
    });
  }

  /**
   * Generates a standalone cache-first service worker script suitable for static hosting
   * (GitHub Pages, Netlify, Cloudflare Pages).
   */
  public static generateServiceWorkerScript(config: {
    readonly cacheName: string;
    readonly precacheUrls: readonly string[];
  }): string {
    const cacheName = JSON.stringify(config.cacheName);
    const urls = JSON.stringify([...config.precacheUrls]);
    return `const CACHE_NAME = ${cacheName};
const PRECACHE_URLS = ${urls};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        if (response && response.ok && event.request.url.startsWith(self.location.origin)) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      });
    })
  );
});
`;
  }

  private emitStatus(): void {
    const status = this.getStatus();
    this.events.emit('offline:status', {
      registered: status.registered,
      scope: status.scope,
      state: status.state,
    });
  }
}
