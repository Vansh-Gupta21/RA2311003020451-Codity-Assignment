import { prisma } from '../../shared/db';
import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { AppError } from '../../shared/errors';
import { sseManager } from '../services/sseManager';
import { computeNextRunAt } from '../../shared/types';
import { param } from '../../shared/param';


const createJobSchema = z.object({
  queueId: z.string(),
  type: z.enum(['email_sender', 'report_generator', 'webhook_caller', 'db_backup', 'data_processor']),
  payload: z.record(z.unknown()).default({}),
  priority: z.number().int().min(1).max(10).default(5),
  runAt: z.string().datetime().optional(),
  maxRetries: z.number().int().min(0).max(20).optional(),
  idempotencyKey: z.string().optional(),
  parentJobId: z.string().optional(),
});

const batchJobSchema = z.object({
  queueId: z.string(),
  jobs: z.array(z.object({
    type: z.enum(['email_sender', 'report_generator', 'webhook_caller', 'db_backup', 'data_processor']),
    payload: z.record(z.unknown()).default({}),
    priority: z.number().int().min(1).max(10).default(5),
    idempotencyKey: z.string().optional(),
  })).min(1).max(100),
});

const listJobsSchema = z.object({
  queueId: z.string().optional(),
  status: z.string().optional(),
  type: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export async function listJobs(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw AppError.unauthorized();
    const { queueId, status, type, page, limit } = listJobsSchema.parse(req.query);

    const where: Record<string, unknown> = {};
    if (queueId) where.queueId = queueId;
    if (status) where.status = status;
    if (type) where.type = type;

    const [total, jobs] = await Promise.all([
      prisma.job.count({ where }),
      prisma.job.findMany({
        where,
        include: { queue: { select: { name: true } }, _count: { select: { executions: true } } },
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    res.json({
      data: jobs,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) { next(err); }
}

export async function createJob(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw AppError.unauthorized();
    const body = createJobSchema.parse(req.body);

    const queue = await prisma.queue.findUnique({
      where: { id: body.queueId },
      include: { retryPolicy: true },
    });
    if (!queue) throw AppError.notFound('Queue');

    const runAt = body.runAt ? new Date(body.runAt) : new Date();
    const isDelayed = runAt > new Date();
    const status = isDelayed ? 'SCHEDULED' : 'QUEUED';
    const maxRetries = body.maxRetries ?? queue.retryPolicy?.maxRetries ?? 3;

    const job = await prisma.job.create({
      data: {
        queueId: body.queueId,
        type: body.type,
        status,
        payload: JSON.stringify(body.payload),
        priority: body.priority,
        runAt,
        maxRetries,
        idempotencyKey: body.idempotencyKey,
        parentJobId: body.parentJobId,
      },
    });

    sseManager.broadcast('job.updated', { jobId: job.id, status: job.status, queueId: job.queueId });
    res.status(201).json({ data: job });
  } catch (err) { next(err); }
}

export async function createBatchJobs(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw AppError.unauthorized();
    const { queueId, jobs } = batchJobSchema.parse(req.body);

    const queue = await prisma.queue.findUnique({ where: { id: queueId }, include: { retryPolicy: true } });
    if (!queue) throw AppError.notFound('Queue');

    const created = await prisma.$transaction(
      jobs.map(j => prisma.job.create({
        data: {
          queueId,
          type: j.type,
          status: 'QUEUED',
          payload: JSON.stringify(j.payload),
          priority: j.priority,
          runAt: new Date(),
          maxRetries: queue.retryPolicy?.maxRetries ?? 3,
          idempotencyKey: j.idempotencyKey,
        },
      }))
    );

    sseManager.broadcast('queue.stats', { queueId, newJobs: created.length });
    res.status(201).json({ data: created, count: created.length });
  } catch (err) { next(err); }
}

export async function getJob(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw AppError.unauthorized();
    const job = await prisma.job.findUnique({
      where: { id: param(req.params.id) },
      include: {
        queue: { include: { retryPolicy: true } },
        executions: {
          orderBy: { startedAt: 'desc' },
          include: { worker: { select: { id: true, hostname: true } }, logs: { orderBy: { timestamp: 'asc' } } },
        },
        dlqEntry: true,
      },
    });
    if (!job) throw AppError.notFound('Job');
    res.json({ data: job });
  } catch (err) { next(err); }
}

export async function getJobExecutions(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw AppError.unauthorized();
    const executions = await prisma.jobExecution.findMany({
      where: { jobId: param(req.params.id) },
      include: {
        worker: { select: { id: true, hostname: true, pid: true } },
        logs: { orderBy: { timestamp: 'asc' } },
      },
      orderBy: { startedAt: 'desc' },
    });
    res.json({ data: executions });
  } catch (err) { next(err); }
}

export async function retryJob(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw AppError.unauthorized();
    const job = await prisma.job.findUnique({ where: { id: param(req.params.id) } });
    if (!job) throw AppError.notFound('Job');
    if (!['FAILED', 'DLQ'].includes(job.status)) {
      throw AppError.badRequest('Only FAILED or DLQ jobs can be retried');
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (job.status === 'DLQ') {
        await tx.deadLetterQueue.deleteMany({ where: { jobId: job.id } });
      }
      return tx.job.update({
        where: { id: job.id },
        data: { status: 'QUEUED', retryCount: 0, runAt: new Date(), updatedAt: new Date() },
      });
    });

    sseManager.broadcast('job.updated', { jobId: updated.id, status: updated.status, queueId: updated.queueId });
    res.json({ data: updated });
  } catch (err) { next(err); }
}

export async function deleteJob(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw AppError.unauthorized();
    await prisma.job.delete({ where: { id: param(req.params.id) } });
    res.status(204).send();
  } catch (err) { next(err); }
}
