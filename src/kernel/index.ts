/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export {
  API_VERSION,
  ErrorCategory,
  ErrorCode,
  KERNEL_IDENTITY,
  KERNEL_NAME,
  KERNEL_VERSION,
  KernelState,
} from './constants.ts';
export { AxeliteError, ErrorReporter, type ErrorReport, type ErrorReportInput, type ErrorReporterOptions, type ErrorSubscriber } from './errors.ts';
export { AxeliteKernel, createAxeliteKernel } from './kernel.ts';
export { OfflineManager, type OfflineManagerOptions, type OfflineRegisterOptions, type OfflineStatus } from './offline.ts';
export type { KernelOptions, KernelSnapshot, ShutdownOptions } from './types.ts';
export {
  BackgroundTaskManager,
  type BackgroundTaskDescriptor,
  type BackgroundTaskManagerOptions,
  type RunWorkerTaskOptions,
  type TaskStatus,
} from './workers.ts';
