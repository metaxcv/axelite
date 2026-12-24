/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ErrorCategory, ErrorCode } from './constants.ts';
import { AxeliteError, type ErrorReporter } from './errors.ts';
import type { EventBus } from '../events/event-bus.ts';
import type { SystemLogger } from '../logging/logger.ts';

export type TaskStatus = 'running' | 'completed' | 'failed' | 'terminated';

export interface BackgroundTaskDescriptor {
  readonly id: string;
  readonly name: string;
  readonly status: TaskStatus;
  readonly startedAt: number;
  readonly endedAt?: number;
  readonly mode: 'worker' | 'inline';
  readonly error?: string;
}

export interface RunWorkerTaskOptions<TPayload = unknown> {
  readonly name: string;
  readonly workerUrl?: string | URL;
  readonly script?: string;
  readonly payload?: TPayload;
  readonly timeoutMs?: number;
  readonly workerType?: WorkerType;
}

interface InternalTask {
  id: string;
  name: string;
  status: TaskStatus;
  startedAt: number;
  endedAt?: number;
  mode: 'worker' | 'inline';
  error?: string;
  worker?: Worker;
  objectUrl?: string;
}

export interface BackgroundTaskManagerOptions {
  readonly events: EventBus;
  readonly logger: SystemLogger;
  readonly errors: ErrorReporter;
}

/**
 * Manages background tasks executed via Web Workers (URL or inline Blob script)
 * with timeouts, cancellation, lifecycle events, and graceful environment checks.
 */
export class BackgroundTaskManager {
  private readonly events: EventBus;
  private readonly logger: SystemLogger;
  private readonly errors: ErrorReporter;
  private readonly tasks = new Map<string, InternalTask>();
  private sequence = 0;

  constructor(options: BackgroundTaskManagerOptions) {
    this.events = options.events;
    this.logger = options.logger;
    this.errors = options.errors;
  }

  public get isSupported(): boolean {
    return typeof Worker !== 'undefined';
  }

  public runTask<TPayload = unknown, TResult = unknown>(
    options: RunWorkerTaskOptions<TPayload>,
  ): { readonly id: string; readonly result: Promise<TResult>; terminate(): void } {
    if (!this.isSupported) {
      throw new AxeliteError({
        code: ErrorCode.WORKER_UNAVAILABLE,
        category: ErrorCategory.WORKER,
        source: 'workers',
        message: 'Web Workers are not supported in this runtime environment.',
      });
    }
    if (!options.workerUrl && !options.script) {
      throw new AxeliteError({
        code: ErrorCode.WORKER_FAILED,
        category: ErrorCategory.WORKER,
        source: 'workers',
        message: 'Task requires either "workerUrl" or "script".',
      });
    }

    const id = `task-${++this.sequence}`;
    let objectUrl: string | undefined;
    let url: string | URL;

    if (options.workerUrl) {
      url = options.workerUrl;
    } else {
      const blob = new Blob([options.script!], { type: 'application/javascript' });
      objectUrl = URL.createObjectURL(blob);
      url = objectUrl;
    }

    const worker = new Worker(url, {
      name: options.name,
      type: options.workerType ?? 'classic',
    });

    const task: InternalTask = {
      id,
      name: options.name,
      status: 'running',
      startedAt: Date.now(),
      mode: 'worker',
      worker,
      objectUrl,
    };
    this.tasks.set(id, task);
    this.logger.info('worker', 'workers', `Started background task "${options.name}" (${id})`);
    this.events.emit('worker:started', { id, name: options.name });

    let timer: ReturnType<typeof setTimeout> | undefined;
    let settled = false;

    const cleanup = (): void => {
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
      worker.terminate();
      task.worker = undefined;
      if (task.objectUrl) {
        URL.revokeObjectURL(task.objectUrl);
        task.objectUrl = undefined;
      }
    };

    const result = new Promise<TResult>((resolve, reject) => {
      worker.onmessage = (event: MessageEvent<TResult>) => {
        if (settled) return;
        settled = true;
        task.status = 'completed';
        task.endedAt = Date.now();
        cleanup();
        const durationMs = task.endedAt - task.startedAt;
        this.logger.info('worker', 'workers', `Completed task "${options.name}" (${id}) in ${durationMs}ms`);
        this.events.emit('worker:completed', { id, name: options.name, durationMs });
        resolve(event.data);
      };

      worker.onerror = (event: ErrorEvent) => {
        if (settled) return;
        settled = true;
        const message = event.message || 'Worker execution failed';
        task.status = 'failed';
        task.endedAt = Date.now();
        task.error = message;
        cleanup();
        const err = new AxeliteError({
          code: ErrorCode.WORKER_FAILED,
          category: ErrorCategory.WORKER,
          source: `worker:${options.name}`,
          message,
        });
        this.errors.report(err, `worker:${options.name}`, ErrorCategory.WORKER);
        this.events.emit('worker:error', { id, name: options.name, message });
        reject(err);
      };

      if (options.timeoutMs !== undefined && options.timeoutMs > 0) {
        timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          task.status = 'terminated';
          task.endedAt = Date.now();
          task.error = `Timed out after ${options.timeoutMs}ms`;
          cleanup();
          const err = new AxeliteError({
            code: ErrorCode.WORKER_FAILED,
            category: ErrorCategory.WORKER,
            source: `worker:${options.name}`,
            message: task.error,
          });
          this.events.emit('worker:terminated', { id, name: options.name });
          reject(err);
        }, options.timeoutMs);
      }

      if (options.payload !== undefined) {
        worker.postMessage(options.payload);
      }
    });

    const terminate = (): void => {
      if (settled) return;
      settled = true;
      task.status = 'terminated';
      task.endedAt = Date.now();
      cleanup();
      this.logger.info('worker', 'workers', `Terminated task "${options.name}" (${id})`);
      this.events.emit('worker:terminated', { id, name: options.name });
    };

    return { id, result, terminate };
  }

  /**
   * Executes an async function as a tracked background job on environments without Web Workers
   * (or when calling code already owns an asynchronous workload).
   */
  public runInlineTask<TResult>(
    name: string,
    executor: (signal: AbortSignal) => Promise<TResult>,
  ): { readonly id: string; readonly result: Promise<TResult>; terminate(): void } {
    const id = `task-${++this.sequence}`;
    const controller = new AbortController();
    const task: InternalTask = {
      id,
      name,
      status: 'running',
      startedAt: Date.now(),
      mode: 'inline',
    };
    this.tasks.set(id, task);
    this.events.emit('worker:started', { id, name });

    const result = executor(controller.signal)
      .then((value) => {
        if (task.status === 'running') {
          task.status = 'completed';
          task.endedAt = Date.now();
          this.events.emit('worker:completed', { id, name, durationMs: task.endedAt - task.startedAt });
        }
        return value;
      })
      .catch((error) => {
        if (task.status === 'running') {
          task.status = controller.signal.aborted ? 'terminated' : 'failed';
          task.endedAt = Date.now();
          task.error = error instanceof Error ? error.message : String(error);
          if (controller.signal.aborted) {
            this.events.emit('worker:terminated', { id, name });
          } else {
            this.errors.report(error, `worker:${name}`, ErrorCategory.WORKER);
            this.events.emit('worker:error', { id, name, message: task.error });
          }
        }
        throw error;
      });

    return {
      id,
      result,
      terminate: () => {
        if (task.status !== 'running') return;
        task.status = 'terminated';
        task.endedAt = Date.now();
        controller.abort();
        this.events.emit('worker:terminated', { id, name });
      },
    };
  }

  public terminate(id: string): boolean {
    const task = this.tasks.get(id);
    if (!task) return false;
    if (task.status !== 'running') return false;
    task.status = 'terminated';
    task.endedAt = Date.now();
    task.worker?.terminate();
    task.worker = undefined;
    if (task.objectUrl) {
      URL.revokeObjectURL(task.objectUrl);
      task.objectUrl = undefined;
    }
    this.events.emit('worker:terminated', { id: task.id, name: task.name });
    return true;
  }

  public terminateAll(): void {
    for (const id of this.tasks.keys()) {
      this.terminate(id);
    }
  }

  public list(): readonly BackgroundTaskDescriptor[] {
    return Array.from(this.tasks.values()).map((task) =>
      Object.freeze({
        id: task.id,
        name: task.name,
        status: task.status,
        startedAt: task.startedAt,
        endedAt: task.endedAt,
        mode: task.mode,
        error: task.error,
      }),
    );
  }

  public getActiveCount(): number {
    let count = 0;
    for (const task of this.tasks.values()) {
      if (task.status === 'running') count++;
    }
    return count;
  }
}
