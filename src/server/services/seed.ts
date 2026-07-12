import { prisma } from '../../shared/db';
/**
 * Database Seed Script
 * Creates demo data so the dashboard looks populated on first run.
 * Run with: npm run seed
 */
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { logger } from '../../shared/logger';


const JOB_TYPES = ['email_sender', 'report_generator', 'webhook_caller', 'db_backup', 'data_processor'] as const;
const JOB_STATUSES = ['QUEUED', 'COMPLETED', 'COMPLETED', 'COMPLETED', 'FAILED', 'RUNNING'] as const;

function randomFrom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

async function main() {
  logger.info('🌱 Seeding database...');

  await prisma.deadLetterQueue.deleteMany();
  await prisma.jobLog.deleteMany();
  await prisma.jobExecution.deleteMany();
  await prisma.workerHeartbeat.deleteMany();
  await prisma.job.deleteMany();
  await prisma.scheduledJob.deleteMany();
  await prisma.queue.deleteMany();
  await prisma.retryPolicy.deleteMany();
  await prisma.project.deleteMany();
  await prisma.organizationMember.deleteMany();
  await prisma.organization.deleteMany();
  await prisma.worker.deleteMany();
  await prisma.user.deleteMany();

  // User
  const passwordHash = await bcrypt.hash('password123', 12);
  const user = await prisma.user.create({
    data: { email: 'admin@codity.dev', passwordHash, name: 'Admin User' },
  });

  // Org
  const org = await prisma.organization.create({ data: { name: 'Codity Corp' } });
  await prisma.organizationMember.create({ data: { userId: user.id, organizationId: org.id, role: 'OWNER' } });

  // Second user
  const user2 = await prisma.user.create({
    data: { email: 'dev@codity.dev', passwordHash, name: 'Dev Member' },
  });
  await prisma.organizationMember.create({ data: { userId: user2.id, organizationId: org.id, role: 'MEMBER' } });

  // Project
  const project = await prisma.project.create({
    data: { name: 'Production', description: 'Main production environment', organizationId: org.id },
  });

  // Retry Policies
  const expPolicy = await prisma.retryPolicy.create({
    data: { name: 'Exponential Backoff', type: 'EXPONENTIAL', maxRetries: 5, baseDelaySeconds: 10, backoffFactor: 2, maxDelaySeconds: 3600 },
  });
  const fixedPolicy = await prisma.retryPolicy.create({
    data: { name: 'Fixed 30s', type: 'FIXED', maxRetries: 3, baseDelaySeconds: 30, backoffFactor: 1, maxDelaySeconds: 3600 },
  });
  const linearPolicy = await prisma.retryPolicy.create({
    data: { name: 'Linear Backoff', type: 'LINEAR', maxRetries: 4, baseDelaySeconds: 15, backoffFactor: 1, maxDelaySeconds: 3600 },
  });

  // Queues
  const emailQueue = await prisma.queue.create({
    data: { name: 'emails', projectId: project.id, priority: 9, concurrencyLimit: 10, retryPolicyId: expPolicy.id },
  });
  const reportsQueue = await prisma.queue.create({
    data: { name: 'reports', projectId: project.id, priority: 6, concurrencyLimit: 3, retryPolicyId: linearPolicy.id },
  });
  const webhooksQueue = await prisma.queue.create({
    data: { name: 'webhooks', projectId: project.id, priority: 7, concurrencyLimit: 5, retryPolicyId: fixedPolicy.id },
  });
  const backupsQueue = await prisma.queue.create({
    data: { name: 'backups', projectId: project.id, priority: 4, concurrencyLimit: 2, retryPolicyId: expPolicy.id },
  });

  const queues = [emailQueue, reportsQueue, webhooksQueue, backupsQueue];
  const queueTypes: Record<string, string[]> = {
    [emailQueue.id]: ['email_sender'],
    [reportsQueue.id]: ['report_generator'],
    [webhooksQueue.id]: ['webhook_caller'],
    [backupsQueue.id]: ['db_backup', 'data_processor'],
  };

  // Workers
  const workers = await Promise.all([
    prisma.worker.create({ data: { hostname: 'worker-node-01', pid: 12345, status: 'ACTIVE', maxConcurrency: 5, lastHeartbeat: new Date() } }),
    prisma.worker.create({ data: { hostname: 'worker-node-02', pid: 12346, status: 'ACTIVE', maxConcurrency: 5, lastHeartbeat: new Date() } }),
    prisma.worker.create({ data: { hostname: 'worker-node-03', pid: 12347, status: 'OFFLINE', maxConcurrency: 5, lastHeartbeat: new Date(Date.now() - 60000) } }),
  ]);

  // Worker heartbeats (history)
  for (const worker of workers.slice(0, 2)) {
    for (let i = 30; i >= 0; i--) {
      await prisma.workerHeartbeat.create({
        data: {
          workerId: worker.id,
          activeJobs: randomInt(0, 4),
          memoryMB: randomInt(100, 400) + Math.random(),
          cpuPercent: randomInt(5, 60) + Math.random(),
          timestamp: new Date(Date.now() - i * 5000),
        },
      });
    }
  }

  // Scheduled Jobs
  await prisma.scheduledJob.create({
    data: { queueId: emailQueue.id, name: 'Daily Digest Email', type: 'email_sender', cronExpression: '0 8 * * *', payload: JSON.stringify({ template: 'digest', recipients: ['all'] }) },
  });
  await prisma.scheduledJob.create({
    data: { queueId: reportsQueue.id, name: 'Weekly Report', type: 'report_generator', cronExpression: '0 0 * * 1', payload: JSON.stringify({ reportType: 'weekly-summary' }) },
  });
  await prisma.scheduledJob.create({
    data: { queueId: backupsQueue.id, name: 'Hourly DB Backup', type: 'db_backup', cronExpression: '0 * * * *', payload: JSON.stringify({ target: 's3://codity-backups' }) },
  });

  // Jobs — 120 historical jobs across queues
  const createdJobs: string[] = [];
  for (let i = 0; i < 120; i++) {
    const queue = queues[i % queues.length];
    const types = queueTypes[queue.id];
    const type = randomFrom(types as any[]);
    const status = randomFrom(JOB_STATUSES);
    const daysAgo = randomInt(0, 7);
    const createdAt = new Date(Date.now() - daysAgo * 86400000 - randomInt(0, 86400000));

    const job = await prisma.job.create({
      data: {
        queueId: queue.id,
        type,
        status: status === 'RUNNING' && i > 100 ? 'QUEUED' : status,
        payload: JSON.stringify({ taskId: `task-${i}`, data: { index: i } }),
        priority: randomInt(1, 10),
        runAt: createdAt,
        retryCount: status === 'FAILED' ? randomInt(1, 3) : 0,
        maxRetries: 5,
        createdAt,
        updatedAt: createdAt,
      },
    });
    createdJobs.push(job.id);

    // Create executions for completed/failed jobs
    if (['COMPLETED', 'FAILED'].includes(status) && i < 80) {
      const worker = randomFrom(workers);
      const durationMs = randomInt(200, 8000);
      const startedAt = new Date(createdAt.getTime() + randomInt(100, 2000));
      const endedAt = new Date(startedAt.getTime() + durationMs);

      const execution = await prisma.jobExecution.create({
        data: {
          jobId: job.id,
          workerId: worker.id,
          status: status === 'COMPLETED' ? 'COMPLETED' : 'FAILED',
          attempt: 1,
          startedAt,
          endedAt,
          durationMs,
          error: status === 'FAILED' ? 'Simulated error: connection timeout' : null,
        },
      });

      // Logs
      await prisma.jobLog.createMany({
        data: [
          { jobExecutionId: execution.id, level: 'INFO', message: `Starting ${type} job`, timestamp: startedAt },
          { jobExecutionId: execution.id, level: 'INFO', message: `Processing payload...`, timestamp: new Date(startedAt.getTime() + durationMs / 2) },
          status === 'COMPLETED'
            ? { jobExecutionId: execution.id, level: 'INFO', message: `Job completed successfully in ${durationMs}ms`, timestamp: endedAt }
            : { jobExecutionId: execution.id, level: 'ERROR', message: `Job failed: connection timeout after ${durationMs}ms`, timestamp: endedAt },
        ],
      });
    }
  }

  // DLQ entries (last 5 failed jobs with max retries)
  const failedJobs = await prisma.job.findMany({ where: { status: 'FAILED' }, take: 5 });
  for (const fj of failedJobs) {
    await prisma.job.update({ where: { id: fj.id }, data: { status: 'DLQ', retryCount: fj.maxRetries } });
    await prisma.deadLetterQueue.create({
      data: { jobId: fj.id, queueId: fj.queueId, reason: 'Max retries (5) exceeded', payload: fj.payload },
    });
  }

  // A few currently QUEUED jobs to show on dashboard
  for (let i = 0; i < 15; i++) {
    const queue = queues[i % queues.length];
    const types = queueTypes[queue.id];
    await prisma.job.create({
      data: {
        queueId: queue.id,
        type: randomFrom(types as any[]),
        status: 'QUEUED',
        payload: JSON.stringify({ taskId: `live-${i}` }),
        priority: randomInt(3, 10),
        runAt: new Date(),
        maxRetries: 3,
      },
    });
  }

  const counts = {
    users: await prisma.user.count(),
    orgs: await prisma.organization.count(),
    queues: await prisma.queue.count(),
    jobs: await prisma.job.count(),
    workers: await prisma.worker.count(),
    scheduledJobs: await prisma.scheduledJob.count(),
    dlq: await prisma.deadLetterQueue.count(),
  };

  logger.info('✅ Seed complete!', counts as any);
  logger.info('🔑 Login: admin@codity.dev / password123');
}

main()
  .catch(err => { logger.error('Seed failed', { error: err.message }); process.exit(1); })
  .finally(() => prisma.$disconnect());
