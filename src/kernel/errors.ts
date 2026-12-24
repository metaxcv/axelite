/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ErrorCategory, ErrorCode } from './constants.ts';
import type { SystemLogger } from '../logging/logger.ts';
import { sanitizeMessage } from '../logging/sanitize.ts';

export interface ErrorReport {
  readonly id: string;
  readonly code: ErrorCode | string;
  readonly category: ErrorCategory | string;
  readonly message: string;
  readonly timestamp: number;
  readonly source: string;
  readonly stack?: string;
  readonly cause?: unknown;
}

export interface ErrorReportInput {
  readonly code?: ErrorCode | string;
  readonly category?: ErrorCategory | string;
  readonly message: string;
  readonly source: string;
  readonly stack?: string;
  readonly cause?: unknown;
}

export type ErrorSubscriber = (report: ErrorReport) => void;

/**
 * Structured error class for Axelite kernel and module failures.
 */
export class AxeliteError extends Error {
  public readonly code: ErrorCode | string;
  public readonly category: ErrorCategory | string;
  public readonly source: string;
  public readonly timestamp: number;
  public readonly details?: unknown;

  constructor(options: {
    code: ErrorCode | string;
    category: ErrorCategory | string;
    message: string;
    source: string;
    cause?: unknown;
    details?: unknown;
  }) {
    super(sanitizeMessage(options.message), options.cause ? { cause: options.cause } : undefined);
    this.name = 'AxeliteError';
    this.code = options.code;
    this.category = options.category;
    this.source = options.source;
    this.timestamp = Date.now();
    this.details = options.details;
  }

  public toReport(id = 'err-inline'): ErrorReport {
    return Object.freeze({
      id,
      code: this.code,
      category: this.category,
      message: this.message,
      timestamp: this.timestamp,
      source: this.source,
      stack: this.stack,
      cause: this.cause,
    });
  }
}

export interface ErrorReporterOptions {
  readonly maxReports?: number;
  readonly logger?: SystemLogger;
}

/**
 * Centralized error reporting registry with subscription, filtering, and log integration.
 */
export class ErrorReporter {
  private readonly maxReports: number;
  private readonly logger?: SystemLogger;
  private reports: ErrorReport[] = [];
  private readonly subscribers = new Set<ErrorSubscriber>();
  private sequence = 0;

  constructor(options: ErrorReporterOptions = {}) {
    this.maxReports = Math.max(10, options.maxReports ?? 250);
    this.logger = options.logger;
  }

  public report(error: unknown, fallbackSource = 'kernel', fallbackCategory: ErrorCategory = ErrorCategory.UNKNOWN): ErrorReport {
    const id = `err-${++this.sequence}`;
    let report: ErrorReport;

    if (error instanceof AxeliteError) {
      report = error.toReport(id);
    } else if (error instanceof Error) {
      report = Object.freeze({
        id,
        code: ErrorCode.UNKNOWN,
        category: fallbackCategory,
        message: sanitizeMessage(error.message),
        timestamp: Date.now(),
        source: fallbackSource,
        stack: error.stack,
        cause: error.cause,
      });
    } else if (typeof error === 'object' && error !== null && 'message' in error && 'source' in error) {
      const input = error as ErrorReportInput;
      report = Object.freeze({
        id,
        code: input.code ?? ErrorCode.UNKNOWN,
        category: input.category ?? fallbackCategory,
        message: sanitizeMessage(String(input.message)),
        timestamp: Date.now(),
        source: String(input.source),
        stack: input.stack,
        cause: input.cause,
      });
    } else {
      report = Object.freeze({
        id,
        code: ErrorCode.UNKNOWN,
        category: fallbackCategory,
        message: sanitizeMessage(String(error)),
        timestamp: Date.now(),
        source: fallbackSource,
      });
    }

    this.reports.push(report);
    if (this.reports.length > this.maxReports) {
      this.reports.splice(0, this.reports.length - this.maxReports);
    }

    this.logger?.error(report.category, report.source, `[${report.code}] ${report.message}`);

    for (const subscriber of this.subscribers) {
      try {
        subscriber(report);
      } catch {
        // Ignore subscriber errors to avoid cascading failures.
      }
    }

    return report;
  }

  public getReports(filter?: {
    readonly category?: ErrorCategory | string;
    readonly code?: ErrorCode | string;
    readonly source?: string;
    readonly since?: number;
    readonly limit?: number;
  }): readonly ErrorReport[] {
    let result = this.reports;
    if (filter) {
      result = result.filter((report) => {
        if (filter.category && report.category !== filter.category) return false;
        if (filter.code && report.code !== filter.code) return false;
        if (filter.source && report.source !== filter.source) return false;
        if (filter.since !== undefined && report.timestamp < filter.since) return false;
        return true;
      });
      if (filter.limit !== undefined && filter.limit >= 0) {
        result = result.slice(-filter.limit);
      }
    }
    return result.slice();
  }

  public subscribe(subscriber: ErrorSubscriber): () => void {
    this.subscribers.add(subscriber);
    return () => {
      this.subscribers.delete(subscriber);
    };
  }

  public clear(): void {
    this.reports = [];
  }
}
