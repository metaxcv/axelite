/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ErrorCategory, ErrorCode } from '../kernel/constants.ts';
import { AxeliteError } from '../kernel/errors.ts';
import type { EventBus } from '../events/event-bus.ts';
import type { SystemLogger } from '../logging/logger.ts';
import type {
  PermissionCheckResult,
  PermissionDecision,
  PermissionGrant,
  PermissionPolicy,
  PermissionScope,
} from './types.ts';

export interface PermissionManagerOptions {
  readonly events: EventBus;
  readonly logger: SystemLogger;
  readonly policy?: PermissionPolicy;
}

function matchesScope(granted: PermissionScope, requested: PermissionScope): boolean {
  if (granted === '*' || granted === requested) return true;
  if (granted.endsWith(':*')) {
    const prefix = granted.slice(0, -1);
    return requested.startsWith(prefix);
  }
  return false;
}

/**
 * Capability-based permission manager with wildcard scopes, optional expiration, and audit events.
 */
export class PermissionManager {
  private readonly events: EventBus;
  private readonly logger: SystemLogger;
  private readonly grants = new Map<string, Map<PermissionScope, PermissionGrant>>();
  private readonly denies = new Map<string, Set<PermissionScope>>();
  private defaultDecision: PermissionDecision;

  constructor(options: PermissionManagerOptions) {
    this.events = options.events;
    this.logger = options.logger;
    this.defaultDecision = options.policy?.defaultDecision ?? 'deny';
  }

  public setDefaultPolicy(decision: PermissionDecision): void {
    this.defaultDecision = decision;
    this.logger.info('permission', 'permissions', `Updated default policy to "${decision}"`);
  }

  public grant(
    subject: string,
    permission: PermissionScope,
    options?: { readonly expiresAt?: number; readonly grantedBy?: string },
  ): PermissionGrant {
    this.assertValidSubject(subject);
    let subjectGrants = this.grants.get(subject);
    if (!subjectGrants) {
      subjectGrants = new Map();
      this.grants.set(subject, subjectGrants);
    }

    const denySet = this.denies.get(subject);
    if (denySet) {
      denySet.delete(permission);
    }

    const record: PermissionGrant = Object.freeze({
      subject,
      permission,
      grantedAt: Date.now(),
      expiresAt: options?.expiresAt,
      grantedBy: options?.grantedBy,
    });
    subjectGrants.set(permission, record);

    this.logger.info('permission', 'permissions', `Granted "${permission}" to "${subject}"`);
    this.events.emit('permission:granted', { subject, permission });
    return record;
  }

  public deny(subject: string, permission: PermissionScope): void {
    this.assertValidSubject(subject);
    this.grants.get(subject)?.delete(permission);
    let denySet = this.denies.get(subject);
    if (!denySet) {
      denySet = new Set();
      this.denies.set(subject, denySet);
    }
    denySet.add(permission);
    this.logger.warn('permission', 'permissions', `Explicitly denied "${permission}" for "${subject}"`);
    this.events.emit('permission:revoked', { subject, permission });
  }

  public revoke(subject: string, permission: PermissionScope): boolean {
    const subjectGrants = this.grants.get(subject);
    const removed = subjectGrants?.delete(permission) ?? false;
    if (removed) {
      this.logger.info('permission', 'permissions', `Revoked "${permission}" from "${subject}"`);
      this.events.emit('permission:revoked', { subject, permission });
    }
    return removed;
  }

  public revokeAll(subject: string): void {
    const subjectGrants = this.grants.get(subject);
    if (subjectGrants) {
      for (const permission of Array.from(subjectGrants.keys())) {
        this.events.emit('permission:revoked', { subject, permission });
      }
      this.grants.delete(subject);
    }
    this.denies.delete(subject);
  }

  public check(subject: string, permission: PermissionScope, now = Date.now()): PermissionCheckResult {
    const denySet = this.denies.get(subject);
    if (denySet) {
      for (const denied of denySet) {
        if (matchesScope(denied, permission)) {
          return {
            allowed: false,
            subject,
            permission,
            reason: `Explicitly denied by rule "${denied}".`,
          };
        }
      }
    }

    const subjectGrants = this.grants.get(subject);
    if (subjectGrants) {
      for (const [scope, grant] of subjectGrants.entries()) {
        if (grant.expiresAt !== undefined && grant.expiresAt <= now) {
          subjectGrants.delete(scope);
          this.events.emit('permission:revoked', { subject, permission: scope });
          continue;
        }
        if (matchesScope(scope, permission)) {
          return {
            allowed: true,
            subject,
            permission,
            reason: `Matched grant "${scope}".`,
          };
        }
      }
    }

    return {
      allowed: this.defaultDecision === 'allow',
      subject,
      permission,
      reason: `Default policy "${this.defaultDecision}".`,
    };
  }

  public has(subject: string, permission: PermissionScope): boolean {
    return this.check(subject, permission).allowed;
  }

  public assert(subject: string, permission: PermissionScope): void {
    const result = this.check(subject, permission);
    if (!result.allowed) {
      this.logger.warn('permission', 'permissions', `Denied "${permission}" for "${subject}": ${result.reason}`);
      this.events.emit('permission:denied', {
        subject,
        permission,
        reason: result.reason,
      });
      throw new AxeliteError({
        code: ErrorCode.PERMISSION_DENIED,
        category: ErrorCategory.PERMISSION,
        source: 'permissions',
        message: `Permission "${permission}" denied for "${subject}": ${result.reason}`,
      });
    }
  }

  public listGrants(subject?: string): readonly PermissionGrant[] {
    if (subject) {
      return Array.from(this.grants.get(subject)?.values() ?? []);
    }
    const all: PermissionGrant[] = [];
    for (const map of this.grants.values()) {
      for (const grant of map.values()) {
        all.push(grant);
      }
    }
    return all;
  }

  private assertValidSubject(subject: string): void {
    if (!subject || !subject.trim()) {
      throw new AxeliteError({
        code: ErrorCode.PERMISSION_INVALID,
        category: ErrorCategory.PERMISSION,
        source: 'permissions',
        message: 'Permission subject must be a non-empty string.',
      });
    }
  }
}
