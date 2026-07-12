import { prisma } from '../../shared/db';
import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { AppError } from '../../shared/errors';
import { sseManager } from '../services/sseManager';


export async function getMetricsSummary(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const [total, queued, running, completed, failed, dlq, workers] = await Promise.all([
      prisma.job.count(),
      prisma.job.count({ where: { status: 'QUEUED' } }),
      prisma.job.count({ where: { status: { in: ['CLAIMED', 'RUNNING'] } } }),
      prisma.job.count({ where: { status: 'COMPLETED' } }),
      prisma.job.count({ where: { status: 'FAILED' } }),
      prisma.job.count({ where: { status: 'DLQ' } }),
      prisma.worker.count({ where: { status: 'ACTIVE' } }),
    ]);

    const successRate = total > 0 ? Math.round((completed / total) * 100) : 0;
    const errorRate = total > 0 ? Math.round(((failed + dlq) / total) * 100) : 0;

    // Throughput: jobs completed in last hour
    const oneHourAgo = new Date(Date.now() - 3_600_000);
    const recentCompleted = await prisma.jobExecution.count({
      where: { status: 'COMPLETED', endedAt: { gte: oneHourAgo } },
    });

    res.json({
      data: { total, queued, running, completed, failed, dlq, successRate, errorRate, activeWorkers: workers, throughputPerHour: recentCompleted },
    });
  } catch (err) { next(err); }
}

export async function getThroughput(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { hours } = z.object({ hours: z.coerce.number().int().min(1).max(168).default(24) }).parse(req.query);
    const since = new Date(Date.now() - hours * 3_600_000);

    // Get completed executions grouped by hour
    const executions = await prisma.jobExecution.findMany({
      where: { endedAt: { gte: since } },
      select: { status: true, endedAt: true },
    });

    // Build hourly buckets
    const buckets: Record<string, { hour: string; completed: number; failed: number }> = {};
    for (let i = hours - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 3_600_000);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:00`;
      buckets[key] = { hour: key, completed: 0, failed: 0 };
    }

    executions.forEach(e => {
      if (!e.endedAt) return;
      const d = e.endedAt;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:00`;
      if (buckets[key]) {
        if (e.status === 'COMPLETED') buckets[key].completed++;
        if (e.status === 'FAILED') buckets[key].failed++;
      }
    });

    res.json({ data: Object.values(buckets) });
  } catch (err) { next(err); }
}

export async function getQueueMetrics(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const queues = await prisma.queue.findMany({
      include: { project: { select: { name: true } } },
    });

    const stats = await Promise.all(queues.map(async q => {
      const [queued, running, completed, failed, dlq] = await Promise.all([
        prisma.job.count({ where: { queueId: q.id, status: 'QUEUED' } }),
        prisma.job.count({ where: { queueId: q.id, status: { in: ['CLAIMED', 'RUNNING'] } } }),
        prisma.job.count({ where: { queueId: q.id, status: 'COMPLETED' } }),
        prisma.job.count({ where: { queueId: q.id, status: 'FAILED' } }),
        prisma.job.count({ where: { queueId: q.id, status: 'DLQ' } }),
      ]);
      return { id: q.id, name: q.name, project: q.project.name, isPaused: q.isPaused, queued, running, completed, failed, dlq };
    }));

    res.json({ data: stats });
  } catch (err) { next(err); }
}

export async function getJobTypeDistribution(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const types = ['email_sender', 'report_generator', 'webhook_caller', 'db_backup', 'data_processor'];
    const counts = await Promise.all(types.map(async t => ({
      type: t,
      count: await prisma.job.count({ where: { type: t } }),
    })));
    res.json({ data: counts });
  } catch (err) { next(err); }
}
