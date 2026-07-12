import { prisma } from '../shared/db';
import 'dotenv/config';
import { WorkerRunner } from './runner';
import { logger } from '../shared/logger';

async function main() {
  const worker = new WorkerRunner();

  process.on('SIGTERM', () => worker.initiateShutdown());
  process.on('SIGINT', () => worker.initiateShutdown());

  try {
    await worker.register();
    await worker.start();
  } catch (err) {
    logger.error('Worker failed to start', { error: (err as Error).message });
    process.exit(1);
  }
}

main();
