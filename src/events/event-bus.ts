/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  EventHandler,
  EventRecord,
  KernelEventMap,
  Unsubscribe,
  WildcardEventHandler,
} from './types.ts';

export interface EventBusOptions {
  readonly maxHistory?: number;
  readonly onHandlerError?: (event: string, error: unknown) => void;
}

/**
 * Type-safe publish/subscribe event bus supporting named events, once handlers,
 * wildcard listeners, and bounded event history.
 */
export class EventBus<TMap extends object = KernelEventMap> {
  private readonly listeners = new Map<string, Set<EventHandler<unknown>>>();
  private readonly wildcardListeners = new Set<WildcardEventHandler<TMap>>();
  private readonly history: EventRecord<TMap>[] = [];
  private readonly maxHistory: number;
  private readonly onHandlerError?: (event: string, error: unknown) => void;

  constructor(options: EventBusOptions = {}) {
    this.maxHistory = Math.max(0, options.maxHistory ?? 200);
    this.onHandlerError = options.onHandlerError;
  }

  public on<K extends keyof TMap & string>(event: K, handler: EventHandler<TMap[K]>): Unsubscribe {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(handler as EventHandler<unknown>);
    return () => {
      this.off(event, handler);
    };
  }

  public once<K extends keyof TMap & string>(event: K, handler: EventHandler<TMap[K]>): Unsubscribe {
    const wrapper: EventHandler<TMap[K]> = (payload) => {
      this.off(event, wrapper);
      handler(payload);
    };
    return this.on(event, wrapper);
  }

  public off<K extends keyof TMap & string>(event: K, handler: EventHandler<TMap[K]>): void {
    const set = this.listeners.get(event);
    if (!set) return;
    set.delete(handler as EventHandler<unknown>);
    if (set.size === 0) {
      this.listeners.delete(event);
    }
  }

  public onAny(handler: WildcardEventHandler<TMap>): Unsubscribe {
    this.wildcardListeners.add(handler);
    return () => {
      this.wildcardListeners.delete(handler);
    };
  }

  public emit<K extends keyof TMap & string>(event: K, payload: TMap[K]): void {
    if (this.maxHistory > 0) {
      this.history.push(Object.freeze({ event, payload, timestamp: Date.now() }));
      if (this.history.length > this.maxHistory) {
        this.history.splice(0, this.history.length - this.maxHistory);
      }
    }

    const set = this.listeners.get(event);
    if (set) {
      for (const listener of Array.from(set)) {
        try {
          listener(payload);
        } catch (error) {
          this.onHandlerError?.(event, error);
        }
      }
    }

    for (const listener of Array.from(this.wildcardListeners)) {
      try {
        listener(event, payload);
      } catch (error) {
        this.onHandlerError?.(event, error);
      }
    }
  }

  public getHistory(event?: keyof TMap & string): readonly EventRecord<TMap>[] {
    if (!event) {
      return this.history.slice();
    }
    return this.history.filter((record) => record.event === event);
  }

  public clearHistory(): void {
    this.history.length = 0;
  }

  public listenerCount<K extends keyof TMap & string>(event?: K): number {
    if (event) {
      return (this.listeners.get(event)?.size ?? 0) + this.wildcardListeners.size;
    }
    let count = this.wildcardListeners.size;
    for (const set of this.listeners.values()) {
      count += set.size;
    }
    return count;
  }

  public removeAllListeners(event?: keyof TMap & string): void {
    if (event) {
      this.listeners.delete(event);
      return;
    }
    this.listeners.clear();
    this.wildcardListeners.clear();
  }
}
