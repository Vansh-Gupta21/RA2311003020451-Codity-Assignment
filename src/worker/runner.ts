import { prisma } from '../shared/db';
import { handlers, JobContext } from './handlers/index';
import { logger } from '../shared/logger';

const API_BASE = process.env.API_BASE_URL || 'http://localhost:3000';
const POLL_INTERVAL_MS = parseInt(process.env.WORKER_POLL_INTERVAL_MS || '500', 10);
const HEARTBEAT_INTERVAL_MS = parseInt(process.env.WORKER_HEARTBEAT_INTERVAL_MS || '5000', 10);
const MAX_CONCURRENCY = parseInt(process.env.WORKER_MAX_CONCURRENCY || '5', 10);
const SHUTDOWN_TIMEOUT_MS = parseInt(process.env.WORKER_SHUTDOWN_TIMEOUT_MS || '30000', 10);

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function apiCall(method: string, path: string, body?: unknown): Promise<unknown> {
  const res = await fetch(`${API_BASE}/api/v1${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`API ${method} ${path} failed: ${res.status} ${text}`);
  }
  return res.json();
}

export class WorkerRunner {
  private workerId: string | null = null;
  private hostname: string;
  private pid: number;
  private isShuttingDown = false;
  private activeJobs: Map<string, Promise<void>> = new Map();
  private pendingLogs: Map<string, Array<{ level: string; message: string; timestamp: string }>> = new Map();

  constructor() {
    this.hostname = require('os').hostname();
    this.pid = process.pid;
  }

  async register(): Promise<void> {
    const res: any = await apiCall('POST', '/workers/register', {
      hostname: this.hostname,
      pid: this.pid,
      maxConcurrency: MAX_CONCURRENCY,
    });
    this.workerId = res.data.id;
    logger.info(`Worker registered: ${this.workerId} (${this.hostname}:${this.pid})`);
  }

  async start(): Promise<void> {
    if (!this.workerId) throw new Error('Worker not registered');

    // Start heartbeat loop
    this.startHeartbeat();

    logger.info(`Worker polling started (poll interval: ${POLL_INTERVAL_MS}ms, max concurrency: ${MAX_CONCURRENCY})`);

    // Main polling loop
    while (!this.isShuttingDown) {
      if (this.activeJobs.size < MAX_CONCURRENCY) {
        await this.pollAndClaim();
      }
      await sleep(POLL_INTERVAL_MS);
    }

    // Graceful drain
    logger.info(`Draining ${this.activeJobs.size} active jobs...`);
    await Promise.race([
      Promise.all(this.activeJobs.values()),
      sleep(SHUTDOWN_TIMEOUT_MS),
    ]);

    logger.info('All jobs drained. Worker shutting down.');
    await apiCall('DELETE', `/workers/${this.workerId}`);
  }

  private async pollAndClaim(): Promise<void> {
    try {
      const res: any = await apiCall('POST', `/workers/${this.workerId}/claim-job`, {});
      const claimed = res.data;

      if (!claimed) return; // No job available

      const { job, executionId } = claimed;
      logger.info(`Claimed job ${job.id} (type: ${job.type}, attempt: ${job.retryCount + 1})`);

      // Execute asynchronously — don't await
      const execPromise = this.executeJob(job, executionId);
      this.activeJobs.set(job.id, execPromise);
      execPromise.finally(() => this.activeJobs.delete(job.id));
    } catch (err) {
      logger.error('Poll/claim error', { error: (err as Error).message });
      await sleep(2000); // back off on error
    }
  }

  private async executeJob(job: any, executionId: string): Promise<void> {
    const startTime = Date.now();
    const logs: Array<{ level: string; message: string; timestamp: string }> = [];

    const logFn = (level: 'INFO' | 'WARN' | 'ERROR', message: string) => {
      logs.push({ level, message, timestamp: new Date().toISOString() });
      logger.info(`[Job:${job.id}] [${level}] ${message}`);
    };

    // Mark as RUNNING
    await apiCall('PATCH', `/workers/${this.workerId}/jobs/${job.id}`, {
      executionId,
      status: 'RUNNING',
      durationMs: 0,
    });

    const ctx: JobContext = {
      jobId: job.id,
      type: job.type,
      payload: JSON.parse(job.payload || '{}'),
      attempt: job.retryCount + 1,
      log: logFn,
    };

    try {
      const handler = handlers[job.type];
      if (!handler) {
        throw new Error(`No handler registered for job type: ${job.type}`);
      }

      await handler(ctx);

      const durationMs = Date.now() - startTime;
      logger.info(`Job ${job.id} COMPLETED in ${durationMs}ms`);

      // Flush logs
      if (logs.length > 0) {
        await apiCall('POST', `/workers/${this.workerId}/jobs/${job.id}/logs`, { executionId, logs });
      }

      await apiCall('PATCH', `/workers/${this.workerId}/jobs/${job.id}`, {
        executionId,
        status: 'COMPLETED',
        durationMs,
      });

    } catch (err) {
      const durationMs = Date.now() - startTime;
      const errorMsg = (err as Error).message;
      logger.warn(`Job ${job.id} FAILED: ${errorMsg}`);

      if (logs.length > 0) {
        await apiCall('POST', `/workers/${this.workerId}/jobs/${job.id}/logs`, { executionId, logs });
      }

      await apiCall('PATCH', `/workers/${this.workerId}/jobs/${job.id}`, {
        executionId,
        status: 'FAILED',
        error: errorMsg,
        durationMs,
      });
    }
  }

  private startHeartbeat(): void {
    const send = async () => {
      if (!this.workerId) return;
      try {
        const memUsage = process.memoryUsage();
        await apiCall('POST', `/workers/${this.workerId}/heartbeat`, {
          activeJobs: this.activeJobs.size,
          memoryMB: Math.round(memUsage.heapUsed / 1024 / 1024),
          cpuPercent: null,
        });
      } catch (err) {
        logger.warn('Heartbeat failed', { error: (err as Error).message });
      }
    };

    setInterval(send, HEARTBEAT_INTERVAL_MS);
  }

  initiateShutdown(): void {
    logger.info('Shutdown signal received — draining...');
    this.isShuttingDown = true;
  }
}
