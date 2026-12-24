/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { API_VERSION, KERNEL_IDENTITY, KERNEL_NAME, KERNEL_VERSION, type KernelState } from '../kernel/constants.ts';
import type { DeviceCapabilities } from '../devices/shared/types.ts';
import type { DiagnosticsSnapshot } from '../diagnostics/types.ts';
import type { SystemInfo } from './types.ts';

function detectBrowserName(userAgent: string): string {
  if (!userAgent) return 'unavailable';
  if (/edg\/([\d.]+)/i.test(userAgent)) return `Edge ${RegExp.$1}`;
  if (/opr\/([\d.]+)/i.test(userAgent)) return `Opera ${RegExp.$1}`;
  if (/firefox\/([\d.]+)/i.test(userAgent)) return `Firefox ${RegExp.$1}`;
  if (/chrome\/([\d.]+)/i.test(userAgent)) return `Chrome ${RegExp.$1}`;
  if (/version\/([\d.]+).*safari/i.test(userAgent)) return `Safari ${RegExp.$1}`;
  return userAgent.slice(0, 48);
}

export interface CollectSystemInfoInput {
  readonly runtimeStatus: KernelState;
  readonly distributionName?: string;
  readonly distributionVersion?: string;
  readonly device: DeviceCapabilities;
  readonly diagnostics: DiagnosticsSnapshot;
}

/**
 * Builds the public Axelite system information snapshot using measured and clearly labeled data.
 */
export function collectSystemInfo(input: CollectSystemInfoInput): SystemInfo {
  const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const arch =
    input.device.architecture !== null
      ? input.device.architecture
      : 'unavailable (not exposed by browser)';

  return Object.freeze({
    kernelName: KERNEL_NAME,
    kernelVersion: KERNEL_VERSION,
    kernelIdentity: KERNEL_IDENTITY,
    apiVersion: API_VERSION,
    runtimeStatus: input.runtimeStatus,
    distributionName: input.distributionName,
    distributionVersion: input.distributionVersion,
    browser: detectBrowserName(userAgent),
    platform: input.device.platform,
    architecture: arch,
    device: input.device,
    diagnostics: input.diagnostics,
  });
}
