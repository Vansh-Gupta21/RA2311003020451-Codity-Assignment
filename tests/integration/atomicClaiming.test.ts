import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';

const adapter = new PrismaBetterSqlite3({ url: './test.db' });
const prisma = new PrismaClient({ adapter });

describe('Atomic Job Claiming', () => {
  let queueId: string;
  let jobId: string;
  let workerId1: string;
  let workerId2: string;

  beforeAll(async () => {
    await prisma.$executeRawUnsafe('PRAGMA journal_mode=WAL;');

    // Create minimal test data
    const org = await prisma.organization.create({ data: { name: 'Test Org' } });
    const project = await prisma.project.create({ data: { name: 'Test', organizationId: org.id } });
    const queue = await prisma.queue.create({
      data: { name: 'test-atomic', projectId: project.id, concurrencyLimit: 5 },
    });
    queueId = queue.id;

    const job = await prisma.job.create({
      data: { queueId, type: 'email_sender', status: 'QUEUED', runAt: new Date(), maxRetries: 3 },
    });
    jobId = job.id;

    const [w1, w2] = await Promise.all([
      prisma.worker.create({ data: { hostname: 'w1', pid: 1, maxConcurrency: 5, lastHeartbeat: new Date() } }),
      prisma.worker.create({ data: { hostname: 'w2', pid: 2, maxConcurrency: 5, lastHeartbeat: new Date() } }),
    ]);
    workerId1 = w1.id;
    workerId2 = w2.id;
  });

  afterAll(async () => {
    // Clean up test DB entries
    await prisma.job.deleteMany({ where: { queueId } });
    await prisma.queue.delete({ where: { id: queueId } });
    await prisma.$disconnect();
  });

  async function claimJobForWorker(workerId: string): Promise<string | null> {
    return prisma.$transaction(async (tx) => {
      const candidate = await tx.job.findFirst({
        where: { status: 'QUEUED', runAt: { lte: new Date() } },
        include: { queue: true },
      });
      if (!candidate) return null;

      const runningCount = await tx.job.count({
        where: { queueId: candidate.queueId, status: { in: ['CLAIMED', 'RUNNING'] } },
      });
      if (runningCount >= candidate.queue.concurrencyLimit) return null;

      await tx.job.update({
        where: { id: candidate.id, status: 'QUEUED' },
        data: { status: 'CLAIMED', updatedAt: new Date() },
      });
      return candidate.id;
    });
  }

  it('allows only one worker to claim the same job concurrently', async () => {
    // Re-set job to QUEUED
    await prisma.job.update({ where: { id: jobId }, data: { status: 'QUEUED' } });

    // Fire 5 concurrent claim attempts
    const results = await Promise.all([
      claimJobForWorker(workerId1),
      claimJobForWorker(workerId2),
      claimJobForWorker(workerId1),
      claimJobForWorker(workerId2),
      claimJobForWorker(workerId1),
    ]);

    const successfulClaims = results.filter(r => r === jobId);
    expect(successfulClaims.length).toBe(1); // exactly 1 claim succeeds

    const job = await prisma.job.findUnique({ where: { id: jobId } });
    expect(job?.status).toBe('CLAIMED');
  });

  it('respects concurrency limits', async () => {
    // Create a queue with concurrencyLimit=2
    const org = await prisma.organization.findFirst();
    const project = await prisma.project.findFirst({ where: { organizationId: org!.id } });
    const limitedQueue = await prisma.queue.create({
      data: { name: 'limited-test', projectId: project!.id, concurrencyLimit: 2 },
    });

    // Create 5 jobs
    const jobs = await Promise.all(
      Array.from({ length: 5 }, () =>
        prisma.job.create({
          data: { queueId: limitedQueue.id, type: 'email_sender', status: 'QUEUED', runAt: new Date(), maxRetries: 3 },
        })
      )
    );

    // Simulate 2 already running
    await prisma.job.updateMany({
      where: { id: { in: [jobs[0].id, jobs[1].id] } },
      data: { status: 'RUNNING' },
    });

    // Attempt to claim — should return null (limit reached)
    const result = await claimJobForWorker(workerId1);
    expect(result).toBeNull();

    // Cleanup
    await prisma.job.deleteMany({ where: { queueId: limitedQueue.id } });
    await prisma.queue.delete({ where: { id: limitedQueue.id } });
  });
});
