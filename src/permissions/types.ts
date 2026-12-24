/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export enum Permission {
  FS_READ = 'fs:read',
  FS_WRITE = 'fs:write',
  FS_DELETE = 'fs:delete',
  NOTIFICATIONS = 'notifications:send',
  WORKERS = 'workers:spawn',
  DEVICE_INFO = 'device:read',
  DEVICE_CONTROL = 'device:control',
  SERVICES_ACCESS = 'services:access',
  EVENTS_SUBSCRIBE = 'events:subscribe',
  EVENTS_EMIT = 'events:emit',
  DIAGNOSTICS = 'diagnostics:read',
  SYSTEM_INFO = 'system:read',
  OFFLINE = 'offline:manage',
  ALL = '*',
}

export type PermissionScope = Permission | `${string}:${string}` | '*';

export type PermissionDecision = 'allow' | 'deny';

export interface PermissionGrant {
  readonly subject: string;
  readonly permission: PermissionScope;
  readonly grantedAt: number;
  readonly expiresAt?: number;
  readonly grantedBy?: string;
}

export interface PermissionCheckResult {
  readonly allowed: boolean;
  readonly subject: string;
  readonly permission: PermissionScope;
  readonly reason: string;
}

export interface PermissionPolicy {
  readonly defaultDecision: PermissionDecision;
}
