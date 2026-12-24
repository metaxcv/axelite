/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { sanitizeMessage, sanitizeMetadata } from './sanitize.ts';
import {
  LogLevel,
  type LogCategory,
  type LogEntry,
  type LogFilter,
  type LogSubscriber,
} from './types.ts';

export interface SystemLoggerOptions {
  readonly maxEntries?: number;
}

const DEFAULT_MAX_ENTRIES = 1000;

/**
 * Centralized system logger with bounded retention, filtering, and subscriptions.
 */
export class SystemLogger {
  private readonly maxEntries: number;
  private entries: LogEntry[] = [];
  private readonly subscribers = new Set<LogSubscriber>();
  private sequence = 0;

  constructor(options: SystemLoggerOptions = {}) {
    this.maxEntries = Math.max(10, options.maxEntries ?? DEFAULT_MAX_ENTRIES);
  }

  public log(
    level: LogLevel,
    category: LogCategory,
    source: string,
    message: string,
    metadata?: Record<string, unknown>,
  ): LogEntry {
    const entry: LogEntry = Object.freeze({
      id: `log-${++this.sequence}`,
      timestamp: Date.now(),
      level,
      category,
      source,
      message: sanitizeMessage(message),
      metadata: sanitizeMetadata(metadata),
    });

    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries.splice(0, this.entries.length - this.maxEntries);
    }

    for (const subscriber of this.subscribers) {
      try {
        subscriber(entry);
      } catch {
        // Subscriber errors must not break kernel logging.
      }
    }

    return entry;
  }

  public debug(category: LogCategory, source: string, message: string, metadata?: Record<string, unknown>): LogEntry {
    return this.log(LogLevel.DEBUG, category, source, message, metadata);
  }

  public info(category: LogCategory, source: string, message: string, metadata?: Record<string, unknown>): LogEntry {
    return this.log(LogLevel.INFO, category, source, message, metadata);
  }

  public warn(category: LogCategory, source: string, message: string, metadata?: Record<string, unknown>): LogEntry {
    return this.log(LogLevel.WARNING, category, source, message, metadata);
  }

  public error(category: LogCategory, source: string, message: string, metadata?: Record<string, unknown>): LogEntry {
    return this.log(LogLevel.ERROR, category, source, message, metadata);
  }

  public getLogs(filter?: LogFilter): readonly LogEntry[] {
    let result = this.entries;

    if (filter) {
      const levels = filter.level
        ? new Set(Array.isArray(filter.level) ? filter.level : [filter.level])
        : null;
      const categories = filter.category
        ? new Set(Array.isArray(filter.category) ? filter.category : [filter.category])
        : null;
      const query = filter.search?.toLowerCase();

      result = result.filter((entry) => {
        if (levels && !levels.has(entry.level)) return false;
        if (categories && !categories.has(entry.category)) return false;
        if (filter.source && entry.source !== filter.source) return false;
        if (filter.since !== undefined && entry.timestamp < filter.since) return false;
        if (filter.until !== undefined && entry.timestamp > filter.until) return false;
        if (
          query &&
          !entry.message.toLowerCase().includes(query) &&
          !entry.source.toLowerCase().includes(query) &&
          !entry.category.toLowerCase().includes(query)
        ) {
          return false;
        }
        return true;
      });

      if (filter.limit !== undefined && filter.limit >= 0) {
        result = result.slice(-filter.limit);
      }
    }

    return result.slice();
  }

  public subscribe(subscriber: LogSubscriber): () => void {
    this.subscribers.add(subscriber);
    return () => {
      this.subscribers.delete(subscriber);
    };
  }

  public clear(): void {
    this.entries = [];
  }

  public get size(): number {
    return this.entries.length;
  }
}
