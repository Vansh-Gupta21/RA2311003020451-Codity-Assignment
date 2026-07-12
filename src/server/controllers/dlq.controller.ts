import { prisma } from '../../shared/db';
import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { AppError } from '../../shared/errors';
import { sseManager } from '../services/sseManager';
import { param } from '../../shared/param';


export async function listDLQ(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw AppError.unauthorized();
    const { queueId, page, limit } = z.object({
      queueId: z.string().optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
    }).parse(req.query);

    const where = queueId ? { queueId } : {};
    const [total, entries] = await Promise.all([
      prisma.deadLetterQueue.count({ where }),
      prisma.deadLetterQueue.findMany({
        where,
        include: { job: { select: { id: true, type: true, retryCount: true, createdAt: true } } },
        orderBy: { failedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    res.json({ data: entries, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
  } catch (err) { next(err); }
}

export async function retryDLQEntry(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw AppError.unauthorized();
    const entry = await prisma.deadLetterQueue.findUnique({
      where: { id: param(req.params.id) },
      include: { job: true },
    });
    if (!entry) throw AppError.notFound('DLQ entry');

    const updated = await prisma.$transaction(async (tx) => {
      await tx.deadLetterQueue.delete({ where: { id: entry.id } });
      return tx.job.update({
        where: { id: entry.jobId },
        data: { status: 'QUEUED', retryCount: 0, runAt: new Date(), updatedAt: new Date() },
      });
    });

    sseManager.broadcast('job.updated', { jobId: updated.id, status: 'QUEUED', queueId: updated.queueId });
    res.json({ data: updated });
  } catch (err) { next(err); }
}

export async function deleteDLQEntry(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw AppError.unauthorized();
    const entry = await prisma.deadLetterQueue.findUnique({ where: { id: param(req.params.id) } });
    if (!entry) throw AppError.notFound('DLQ entry');
    await prisma.$transaction([
      prisma.deadLetterQueue.delete({ where: { id: entry.id } }),
      prisma.job.delete({ where: { id: entry.jobId } }),
    ]);
    res.status(204).send();
  } catch (err) { next(err); }
}
