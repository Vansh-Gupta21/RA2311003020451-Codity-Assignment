import { prisma } from '../../shared/db';
import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { AppError } from '../../shared/errors';
import { sseManager } from '../services/sseManager';
import { param } from '../../shared/param';


const createScheduledJobSchema = z.object({
  queueId: z.string(),
  name: z.string().min(2),
  type: z.enum(['email_sender', 'report_generator', 'webhook_caller', 'db_backup', 'data_processor']),
  cronExpression: z.string(),
  payload: z.record(z.unknown()).default({}),
});

export async function listScheduledJobs(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw AppError.unauthorized();
    const { queueId } = z.object({ queueId: z.string().optional() }).parse(req.query);
    const jobs = await prisma.scheduledJob.findMany({
      where: queueId ? { queueId } : {},
      include: { queue: { select: { name: true } }, _count: { select: { jobs: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ data: jobs });
  } catch (err) { next(err); }
}

export async function createScheduledJob(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw AppError.unauthorized();
    const data = createScheduledJobSchema.parse(req.body);
    const sj = await prisma.scheduledJob.create({
      data: {
        queueId: data.queueId,
        name: data.name,
        type: data.type,
        cronExpression: data.cronExpression,
        payload: JSON.stringify(data.payload),
        isActive: true,
      },
    });
    res.status(201).json({ data: sj });
  } catch (err) { next(err); }
}

export async function updateScheduledJob(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw AppError.unauthorized();
    const { isActive } = z.object({ isActive: z.boolean() }).parse(req.body);
    const sj = await prisma.scheduledJob.update({
      where: { id: param(req.params.id) },
      data: { isActive },
    });
    res.json({ data: sj });
  } catch (err) { next(err); }
}

export async function deleteScheduledJob(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw AppError.unauthorized();
    await prisma.scheduledJob.delete({ where: { id: param(req.params.id) } });
    res.status(204).send();
  } catch (err) { next(err); }
}
