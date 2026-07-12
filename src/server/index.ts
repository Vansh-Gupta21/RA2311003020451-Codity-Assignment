import { prisma } from '../shared/db';
import 'dotenv/config';
import { createApp } from './app';
import { sseManager } from './services/sseManager';
import { startCronScheduler } from './services/cronScheduler';
import { startHeartbeatMonitor } from './services/heartbeatMonitor';
import { logger } from '../shared/logger';

const PORT = parseInt(process.env.PORT || '3000', 10);

async function main() {
  // Enable WAL mode for SQLite (better concurrency)
  await prisma.$queryRawUnsafe('PRAGMA journal_mode=WAL;');
  await prisma.$queryRawUnsafe('PRAGMA synchronous=NORMAL;');
  logger.info('SQLite WAL mode enabled');

  // Move SCHEDULED jobs whose runAt has passed to QUEUED
  const promoted = await prisma.job.updateMany({
    where: { status: 'SCHEDULED', runAt: { lte: new Date() } },
    data: { status: 'QUEUED', updatedAt: new Date() },
  });
  if (promoted.count > 0) logger.info(`Promoted ${promoted.count} SCHEDULED → QUEUED on startup`);

  const app = createApp();

  app.listen(PORT, () => {
    logger.info(`🚀 Codity API server running on http://localhost:${PORT}`);
    logger.info(`📖 API Docs: http://localhost:${PORT}/api/v1/docs`);
  });

  // Start background daemons
  sseManager.startKeepalive();
  startCronScheduler(prisma);
  startHeartbeatMonitor(prisma);

  // Graceful shutdown
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}

async function gracefulShutdown(signal: string) {
  logger.info(`Received ${signal}, shutting down gracefully...`);
  await prisma.$disconnect();
  process.exit(0);
}

main().catch(err => {
  logger.error('Failed to start server', { error: err.message });
  process.exit(1);
});
