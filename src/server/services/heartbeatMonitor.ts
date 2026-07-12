import { prisma } from '../../shared/db';
import { PrismaClient } from '@prisma/client';
import { logger } from '../../shared/logger';
import { sseManager } from './sseManager';

const STALE_THRESHOLD_MS = parseInt(process.env.HEARTBEAT_STALE_THRESHOLD_MS || '15000', 10);
const CHECK_INTERVAL_MS = parseInt(process.env.HEARTBEAT_CHECK_INTERVAL_MS || '10000', 10);

/**
 * Heartbeat Monitor Daemon
 *
 * Every CHECK_INTERVAL_MS, finds workers whose lastHeartbeat is stale,
 * marks them OFFLINE, and re-queues their claimed/running jobs.
 */
export function startHeartbeatMonitor(prisma: PrismaClient): void {
  setInterval(async () => {
    const cutoff = new Date(Date.now() - STALE_THRESHOLD_MS);

    try {
      const staleWorkers = await prisma.worker.findMany({
        where: { status: 'ACTIVE', lastHeartbeat: { lt: cutoff } },
      });

      for (const worker of staleWorkers) {
        logger.warn(`[HeartbeatMonitor] Worker ${worker.id} (${worker.hostname}) is stale — marking OFFLINE`);

        await prisma.worker.update({
          where: { id: worker.id },
          data: { status: 'OFFLINE', updatedAt: new Date() },
        });

        // Find jobs this worker was running
        const orphanedExecutions = await prisma.jobExecution.findMany({
          where: { workerId: worker.id, status: 'RUNNING' },
          include: { job: { include: { queue: { include: { retryPolicy: true } } } } },
        });

        for (const exec of orphanedExecutions) {
          const job = exec.job;
          const newRetryCount = job.retryCount + 1;

          // Mark execution as failed
          await prisma.jobExecution.update({
            where: { id: exec.id },
            data: { status: 'FAILED', endedAt: new Date(), error: 'Worker lost — heartbeat timeout' },
          });

          if (newRetryCount <= job.maxRetries) {
            // Re-queue with delay
            const delay = job.queue.retryPolicy?.baseDelaySeconds ?? 10;
            const runAt = new Date(Date.now() + delay * 1000);
            await prisma.job.update({
              where: { id: job.id },
              data: { status: 'QUEUED', retryCount: newRetryCount, runAt, updatedAt: new Date() },
            });
            logger.info(`[HeartbeatMonitor] Re-queued job ${job.id} (attempt ${newRetryCount})`);
            sseManager.broadcast('job.updated', { jobId: job.id, status: 'QUEUED', queueId: job.queueId });
          } else {
            // DLQ
            await prisma.$transaction([
              prisma.job.update({ where: { id: job.id }, data: { status: 'DLQ', updatedAt: new Date() } }),
              prisma.deadLetterQueue.upsert({
                where: { jobId: job.id },
                create: { jobId: job.id, queueId: job.queueId, reason: 'Worker lost after max retries', payload: job.payload },
                update: { reason: 'Worker lost after max retries', failedAt: new Date() },
              }),
            ]);
            logger.warn(`[HeartbeatMonitor] Job ${job.id} moved to DLQ after worker loss`);
            sseManager.broadcast('job.updated', { jobId: job.id, status: 'DLQ', queueId: job.queueId });
          }
        }

        sseManager.broadcast('worker.heartbeat', { workerId: worker.id, status: 'OFFLINE', activeJobs: 0 });
      }
    } catch (err) {
      logger.error('[HeartbeatMonitor] Error', { error: (err as Error).message });
    }
  }, CHECK_INTERVAL_MS);

  logger.info(`[HeartbeatMonitor] Started (stale threshold: ${STALE_THRESHOLD_MS}ms, check interval: ${CHECK_INTERVAL_MS}ms)`);
}
