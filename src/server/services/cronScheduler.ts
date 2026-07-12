import { prisma } from '../../shared/db';
import { PrismaClient } from '@prisma/client';
import cron from 'node-cron';
import { logger } from '../../shared/logger';
import { sseManager } from './sseManager';

/**
 * Cron Scheduler Daemon
 *
 * Runs every minute and:
 * 1. Promotes SCHEDULED jobs whose runAt <= now to QUEUED
 * 2. Spawns new job instances for active ScheduledJob (cron) entries
 */
export function startCronScheduler(prisma: PrismaClient): void {
  // Every 30 seconds: promote SCHEDULED → QUEUED
  cron.schedule('*/30 * * * * *', async () => {
    try {
      const promoted = await prisma.job.updateMany({
        where: { status: 'SCHEDULED', runAt: { lte: new Date() } },
        data: { status: 'QUEUED', updatedAt: new Date() },
      });
      if (promoted.count > 0) {
        logger.info(`[CronScheduler] Promoted ${promoted.count} jobs SCHEDULED → QUEUED`);
        sseManager.broadcast('queue.stats', { promoted: promoted.count });
      }
    } catch (err) {
      logger.error('[CronScheduler] Error promoting scheduled jobs', { error: (err as Error).message });
    }
  });

  // Every minute: check ScheduledJob entries and spawn instances
  cron.schedule('* * * * *', async () => {
    try {
      const scheduledJobs = await prisma.scheduledJob.findMany({ where: { isActive: true } });
      const now = new Date();

      for (const sj of scheduledJobs) {
        if (shouldRun(sj.cronExpression, sj.lastTriggeredAt, now)) {
          await prisma.job.create({
            data: {
              queueId: sj.queueId,
              type: sj.type,
              status: 'QUEUED',
              payload: sj.payload,
              runAt: now,
              scheduledJobId: sj.id,
            },
          });

          await prisma.scheduledJob.update({
            where: { id: sj.id },
            data: { lastTriggeredAt: now, updatedAt: now },
          });

          logger.info(`[CronScheduler] Spawned job for schedule "${sj.name}" (${sj.cronExpression})`);
          sseManager.broadcast('queue.stats', { queueId: sj.queueId, event: 'job_spawned' });
        }
      }
    } catch (err) {
      logger.error('[CronScheduler] Error spawning scheduled jobs', { error: (err as Error).message });
    }
  });

  logger.info('[CronScheduler] Started');
}

/**
 * Simple cron trigger check: has this expression fired in the last minute
 * and not been triggered yet in this minute window?
 */
function shouldRun(expression: string, lastTriggered: Date | null, now: Date): boolean {
  try {
    if (!cron.validate(expression)) return false;
    if (!lastTriggered) return true;
    // Check if last triggered was more than 55 seconds ago (to avoid double-firing)
    return (now.getTime() - lastTriggered.getTime()) > 55_000;
  } catch {
    return false;
  }
}
