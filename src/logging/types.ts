/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export enum LogLevel {
  DEBUG = 'debug',
  INFO = 'info',
  WARNING = 'warning',
  ERROR = 'error',
}

export type LogCategory =
  | 'kernel'
  | 'service'
  | 'application'
  | 'device'
  | 'filesystem'
  | 'permission'
  | 'worker'
  | 'offline'
  | 'diagnostics'
  | 'notification'
  | 'error'
  | 'lifecycle'
  | (string & {});

export interface LogEntry {
  readonly id: string;
  readonly timestamp: number;
  readonly level: LogLevel;
  readonly category: LogCategory;
  readonly source: string;
  readonly message: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface LogFilter {
  readonly level?: LogLevel | readonly LogLevel[];
  readonly category?: LogCategory | readonly LogCategory[];
  readonly source?: string;
  readonly search?: string;
  readonly since?: number;
  readonly until?: number;
  readonly limit?: number;
}

export type LogSubscriber = (entry: LogEntry) => void;
