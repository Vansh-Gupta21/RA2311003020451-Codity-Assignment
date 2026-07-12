import { prisma } from '../../shared/db';
import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { AppError } from '../../shared/errors';
import { sseManager } from '../services/sseManager';
import { computeNextRunAt } from '../../shared/types';
import { param } from '../../shared/param';


export async function registerWorker(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { hostname, pid, maxConcurrency } = z.object({
      hostname: z.string(),
      pid: z.number().int(),
      maxConcurrency: z.number().int().min(1).max(50).default(5),
    }).parse(req.body);

    const worker = await prisma.worker.create({
      data: { hostname, pid, maxConcurrency, status: 'ACTIVE', lastHeartbeat: new Date() },
    });
    res.status(201).json({ data: worker });
  } catch (err) { next(err); }
}

export async function listWorkers(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const workers = await prisma.worker.findMany({
      include: {
        _count: { select: { executions: true } },
        heartbeats: { orderBy: { timestamp: 'desc' }, take: 1 },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Count active executions per worker
    const withActive = await Promise.all(workers.map(async w => {
      const activeJobs = await prisma.jobExecution.count({
        where: { workerId: w.id, status: 'RUNNING' },
      });
      return { ...w, activeJobs };
    }));

    res.json({ data: withActive });
  } catch (err) { next(err); }
}

export async function getWorker(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const worker = await prisma.worker.findUnique({
      where: { id: param(req.params.id) },
      include: {
        heartbeats: { orderBy: { timestamp: 'desc' }, take: 30 },
        executions: {
          orderBy: { startedAt: 'desc' },
          take: 10,
          include: { job: { select: { id: true, type: true, status: true } } },
        },
      },
    });
    if (!worker) throw AppError.notFound('Worker');
    res.json({ data: worker });
  } catch (err) { next(err); }
}

export async function heartbeat(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { activeJobs, memoryMB, cpuPercent } = z.object({
      activeJobs: z.number().int().default(0),
      memoryMB: z.number().optional(),
      cpuPercent: z.number().optional(),
    }).parse(req.body);

    const now = new Date();
    await prisma.worker.update({
      where: { id: param(req.params.id) },
      data: { lastHeartbeat: now, status: 'ACTIVE', updatedAt: now },
    });
    await prisma.workerHeartbeat.create({
      data: { workerId: param(req.params.id), activeJobs, memoryMB, cpuPercent, timestamp: now },
    });

    sseManager.broadcast('worker.heartbeat', { workerId: param(req.params.id), activeJobs, memoryMB, cpuPercent });
    res.json({ ok: true, ts: now });
  } catch (err) { next(err); }
}

export async function claimJob(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const workerId = param(req.params.id);

    // Atomic transaction: find eligible job + check concurrency + claim it
    const job = await prisma.$transaction(async (tx) => {
      const candidate = await tx.job.findFirst({
        where: {
          status: 'QUEUED',
          runAt: { lte: new Date() },
          queue: { isPaused: false },
        },
        orderBy: [
          { priority: 'desc' },
          { queue: { priority: 'desc' } },
          { createdAt: 'asc' },
        ],
        include: { queue: { include: { retryPolicy: true } } },
      });

      if (!candidate) return null;

      // Check concurrency limit
      const runningCount = await tx.job.count({
        where: {
          queueId: candidate.queueId,
          status: { in: ['CLAIMED', 'RUNNING'] },
        },
      });

      if (runningCount >= candidate.queue.concurrencyLimit) return null;

      // Claim it (optimistic lock on status field)
      return tx.job.update({
        where: { id: candidate.id, status: 'QUEUED' },
        data: { status: 'CLAIMED', updatedAt: new Date() },
        include: { queue: { include: { retryPolicy: true } } },
      });
    });

    if (!job) {
      res.json({ data: null });
      return;
    }

    // Create execution record
    const execution = await prisma.jobExecution.create({
      data: {
        jobId: job.id,
        workerId,
        status: 'RUNNING',
        attempt: job.retryCount + 1,
      },
    });

    sseManager.broadcast('job.updated', { jobId: job.id, status: 'CLAIMED', queueId: job.queueId });
    res.json({ data: { job, executionId: execution.id } });
  } catch (err) { next(err); }
}

export async function updateJobStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const workerId = param(req.params.id);
    const jobId = param(req.params.jobId);
    const { executionId, status, error, durationMs } = z.object({
      executionId: z.string(),
      status: z.enum(['RUNNING', 'COMPLETED', 'FAILED']),
      error: z.string().optional(),
      durationMs: z.number().int().optional(),
    }).parse(req.body);

    const job = await prisma.job.findUnique({
      where: { id: jobId },
      include: { queue: { include: { retryPolicy: true } } },
    });
    if (!job) throw AppError.notFound('Job');

    if (status === 'COMPLETED') {
      await prisma.job.update({ where: { id: jobId }, data: { status: 'COMPLETED', updatedAt: new Date() } });
      await prisma.jobExecution.update({
        where: { id: executionId },
        data: { status: 'COMPLETED', endedAt: new Date(), durationMs },
      });
      sseManager.broadcast('job.updated', { jobId, status: 'COMPLETED', queueId: job.queueId });

    } else if (status === 'FAILED') {
      const newRetryCount = job.retryCount + 1;
      const policy = job.queue.retryPolicy;
      const canRetry = newRetryCount <= job.maxRetries;

      await prisma.jobExecution.update({
        where: { id: executionId },
        data: { status: 'FAILED', endedAt: new Date(), durationMs, error },
      });

      if (canRetry) {
        const nextRunAt = policy
          ? computeNextRunAt(
              { type: policy.type as any, maxRetries: policy.maxRetries, baseDelaySeconds: policy.baseDelaySeconds, backoffFactor: policy.backoffFactor, maxDelaySeconds: policy.maxDelaySeconds },
              newRetryCount
            )
          : new Date(Date.now() + 10_000);

        await prisma.job.update({
          where: { id: jobId },
          data: { status: 'QUEUED', retryCount: newRetryCount, runAt: nextRunAt, updatedAt: new Date() },
        });
        sseManager.broadcast('job.updated', { jobId, status: 'QUEUED', retryCount: newRetryCount, queueId: job.queueId });
      } else {
        // Move to DLQ
        await prisma.$transaction([
          prisma.job.update({ where: { id: jobId }, data: { status: 'DLQ', updatedAt: new Date() } }),
          prisma.deadLetterQueue.upsert({
            where: { jobId },
            create: { jobId, queueId: job.queueId, reason: error || 'Max retries exceeded', payload: job.payload },
            update: { reason: error || 'Max retries exceeded', failedAt: new Date() },
          }),
        ]);
        sseManager.broadcast('job.updated', { jobId, status: 'DLQ', queueId: job.queueId });
      }
    }

    res.json({ ok: true });
  } catch (err) { next(err); }
}

export async function addJobLogs(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { executionId, logs } = z.object({
      executionId: z.string(),
      logs: z.array(z.object({
        level: z.enum(['INFO', 'WARN', 'ERROR']),
        message: z.string(),
        timestamp: z.string().datetime().optional(),
      })),
    }).parse(req.body);

    await prisma.jobLog.createMany({
      data: logs.map(l => ({
        jobExecutionId: executionId,
        level: l.level,
        message: l.message,
        timestamp: l.timestamp ? new Date(l.timestamp) : new Date(),
      })),
    });
    res.status(201).json({ ok: true });
  } catch (err) { next(err); }
}

export async function deregisterWorker(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const workerId = param(req.params.id);
    await prisma.worker.update({
      where: { id: workerId },
      data: { status: 'OFFLINE', updatedAt: new Date() },
    });
    // Re-queue any jobs still claimed by this worker
    await prisma.job.updateMany({
      where: { status: { in: ['CLAIMED', 'RUNNING'] }, executions: { some: { workerId, status: 'RUNNING' } } },
      data: { status: 'QUEUED', updatedAt: new Date() },
    });
    sseManager.broadcast('worker.heartbeat', { workerId, status: 'OFFLINE', activeJobs: 0 });
    res.json({ ok: true });
  } catch (err) { next(err); }
}
