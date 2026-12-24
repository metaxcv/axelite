/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { EventBus } from '../events/event-bus.ts';
import type { SystemLogger } from '../logging/logger.ts';
import {
  NotificationLevel,
  type Notification,
  type NotificationFilter,
  type NotificationInput,
  type NotificationSubscriber,
} from './types.ts';

export interface NotificationCenterOptions {
  readonly events: EventBus;
  readonly logger: SystemLogger;
  readonly maxHistory?: number;
}

/**
 * Centralized kernel notification hub with INFO, WARNING, and ERROR levels.
 */
export class NotificationCenter {
  private readonly events: EventBus;
  private readonly logger: SystemLogger;
  private readonly maxHistory: number;
  private items: Notification[] = [];
  private readonly subscribers = new Set<NotificationSubscriber>();
  private sequence = 0;

  constructor(options: NotificationCenterOptions) {
    this.events = options.events;
    this.logger = options.logger;
    this.maxHistory = Math.max(10, options.maxHistory ?? 200);
  }

  public notify(input: NotificationInput): Notification {
    const notification: Notification = Object.freeze({
      id: `ntf-${++this.sequence}`,
      level: input.level,
      title: input.title,
      message: input.message,
      source: input.source,
      timestamp: Date.now(),
      dismissed: false,
      metadata: input.metadata,
    });

    this.items.push(notification);
    if (this.items.length > this.maxHistory) {
      this.items.splice(0, this.items.length - this.maxHistory);
    }

    if (input.level === NotificationLevel.ERROR) {
      this.logger.error('notification', input.source, `${input.title}: ${input.message}`);
    } else if (input.level === NotificationLevel.WARNING) {
      this.logger.warn('notification', input.source, `${input.title}: ${input.message}`);
    } else {
      this.logger.info('notification', input.source, `${input.title}: ${input.message}`);
    }

    this.events.emit('notification:created', notification);
    for (const subscriber of this.subscribers) {
      try {
        subscriber(notification);
      } catch {
        // Ignore subscriber failures.
      }
    }

    return notification;
  }

  public info(source: string, title: string, message: string, metadata?: Readonly<Record<string, unknown>>): Notification {
    return this.notify({ level: NotificationLevel.INFO, source, title, message, metadata });
  }

  public warn(source: string, title: string, message: string, metadata?: Readonly<Record<string, unknown>>): Notification {
    return this.notify({ level: NotificationLevel.WARNING, source, title, message, metadata });
  }

  public error(source: string, title: string, message: string, metadata?: Readonly<Record<string, unknown>>): Notification {
    return this.notify({ level: NotificationLevel.ERROR, source, title, message, metadata });
  }

  public dismiss(id: string): boolean {
    const index = this.items.findIndex((item) => item.id === id);
    if (index === -1) return false;
    const current = this.items[index];
    if (current.dismissed) return false;
    this.items[index] = Object.freeze({ ...current, dismissed: true });
    this.events.emit('notification:dismissed', { id });
    return true;
  }

  public list(filter?: NotificationFilter): readonly Notification[] {
    let result = this.items;
    if (filter) {
      const levels = filter.level
        ? new Set(Array.isArray(filter.level) ? filter.level : [filter.level])
        : null;
      result = result.filter((item) => {
        if (!filter.includeDismissed && item.dismissed) return false;
        if (levels && !levels.has(item.level)) return false;
        if (filter.source && item.source !== filter.source) return false;
        return true;
      });
      if (filter.limit !== undefined && filter.limit >= 0) {
        result = result.slice(-filter.limit);
      }
    } else {
      result = result.filter((item) => !item.dismissed);
    }
    return result.slice();
  }

  public clear(): void {
    const count = this.items.length;
    this.items = [];
    this.events.emit('notification:cleared', { count });
  }

  public subscribe(subscriber: NotificationSubscriber): () => void {
    this.subscribers.add(subscriber);
    return () => {
      this.subscribers.delete(subscriber);
    };
  }
}
