/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export enum NotificationLevel {
  INFO = 'info',
  WARNING = 'warning',
  ERROR = 'error',
}

export interface NotificationInput {
  readonly level: NotificationLevel;
  readonly title: string;
  readonly message: string;
  readonly source: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface Notification {
  readonly id: string;
  readonly level: NotificationLevel;
  readonly title: string;
  readonly message: string;
  readonly source: string;
  readonly timestamp: number;
  readonly dismissed: boolean;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface NotificationFilter {
  readonly level?: NotificationLevel | readonly NotificationLevel[];
  readonly source?: string;
  readonly includeDismissed?: boolean;
  readonly limit?: number;
}

export type NotificationSubscriber = (notification: Notification) => void;
