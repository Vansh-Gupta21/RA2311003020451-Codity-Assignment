import { prisma } from '../../shared/db';
import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { AppError } from '../../shared/errors';
import { sseManager } from '../services/sseManager';
import { param } from '../../shared/param';


const createQueueSchema = z.object({
  name: z.string().min(1).max(64).regex(/^[a-zA-Z0-9_-]+$/),
  projectId: z.string(),
  priority: z.number().int().min(1).max(10).default(5),
  concurrencyLimit: z.number().int().min(1).max(50).default(5),
  retryPolicy: z.object({
    name: z.string().optional(),
    type: z.enum(['FIXED', 'LINEAR', 'EXPONENTIAL']).default('EXPONENTIAL'),
    maxRetries: z.number().int().min(0).max(20).default(3),
    baseDelaySeconds: z.number().int().min(1).default(10),
    backoffFactor: z.number().min(1).max(10).default(2),
    maxDelaySeconds: z.number().int().default(3600),
  }).optional(),
});

const updateQueueSchema = z.object({
  priority: z.number().int().min(1).max(10).optional(),
  concurrencyLimit: z.number().int().min(1).max(50).optional(),
  isPaused: z.boolean().optional(),
});

async function getQueueStats(queueId: string) {
  const [queued, scheduled, running, completed, failed, dlq] = await Promise.all([
    prisma.job.count({ where: { queueId, status: 'QUEUED' } }),
    prisma.job.count({ where: { queueId, status: 'SCHEDULED' } }),
    prisma.job.count({ where: { queueId, status: { in: ['CLAIMED', 'RUNNING'] } } }),
    prisma.job.count({ where: { queueId, status: 'COMPLETED' } }),
    prisma.job.count({ where: { queueId, status: 'FAILED' } }),
    prisma.job.count({ where: { queueId, status: 'DLQ' } }),
  ]);
  return { queued, scheduled, running, completed, failed, dlq };
}

export async function listQueues(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw AppError.unauthorized();
    const { projectId } = z.object({ projectId: z.string().optional() }).parse(req.query);

    const queues = await prisma.queue.findMany({
      where: projectId ? { projectId } : {},
      include: { retryPolicy: true, project: { select: { name: true, organizationId: true } } },
      orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
    });

    const queuesWithStats = await Promise.all(
      queues.map(async q => ({ ...q, stats: await getQueueStats(q.id) }))
    );
    res.json({ data: queuesWithStats });
  } catch (err) { next(err); }
}

export async function createQueue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw AppError.unauthorized();
    const { name, projectId, priority, concurrencyLimit, retryPolicy } = createQueueSchema.parse(req.body);

    let retryPolicyId: string | undefined;
    if (retryPolicy) {
      const rp = await prisma.retryPolicy.create({
        data: {
          name: retryPolicy.name || `${name}-policy`,
          type: retryPolicy.type,
          maxRetries: retryPolicy.maxRetries,
          baseDelaySeconds: retryPolicy.baseDelaySeconds,
          backoffFactor: retryPolicy.backoffFactor,
          maxDelaySeconds: retryPolicy.maxDelaySeconds,
        },
      });
      retryPolicyId = rp.id;
    }

    const queue = await prisma.queue.create({
      data: { name, projectId, priority, concurrencyLimit, retryPolicyId },
      include: { retryPolicy: true },
    });
    res.status(201).json({ data: { ...queue, stats: await getQueueStats(queue.id) } });
  } catch (err) { next(err); }
}

export async function getQueue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw AppError.unauthorized();
    const queue = await prisma.queue.findUnique({
      where: { id: param(req.params.id) },
      include: { retryPolicy: true, project: true },
    });
    if (!queue) throw AppError.notFound('Queue');
    res.json({ data: { ...queue, stats: await getQueueStats(queue.id) } });
  } catch (err) { next(err); }
}

export async function updateQueue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw AppError.unauthorized();
    const data = updateQueueSchema.parse(req.body);
    const queue = await prisma.queue.update({
      where: { id: param(req.params.id) },
      data,
      include: { retryPolicy: true },
    });
    sseManager.broadcast('queue.stats', { queueId: queue.id, isPaused: queue.isPaused });
    res.json({ data: { ...queue, stats: await getQueueStats(queue.id) } });
  } catch (err) { next(err); }
}

export async function deleteQueue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw AppError.unauthorized();
    await prisma.queue.delete({ where: { id: param(req.params.id) } });
    res.status(204).send();
  } catch (err) { next(err); }
}
