import { prisma } from '../../shared/db';
/**
 * Mock Job Handlers Registry
 * Each handler simulates a real job with realistic timing and success/failure rates.
 */

export interface JobContext {
  jobId: string;
  type: string;
  payload: Record<string, unknown>;
  attempt: number;
  log: (level: 'INFO' | 'WARN' | 'ERROR', message: string) => void;
}

export type JobHandler = (ctx: JobContext) => Promise<void>;

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

// ─── Email Sender ─────────────────────────────────────────────────────────────
const emailSender: JobHandler = async (ctx) => {
  ctx.log('INFO', `Initializing email sender for payload: ${JSON.stringify(ctx.payload)}`);
  await sleep(200 + Math.random() * 300);

  const recipients = (ctx.payload.recipients as string[]) || ['user@example.com'];
  ctx.log('INFO', `Connecting to SMTP server...`);
  await sleep(300 + Math.random() * 500);

  ctx.log('INFO', `Sending email to ${recipients.length} recipient(s)...`);
  await sleep(500 + Math.random() * 1000);

  // 10% failure rate
  if (Math.random() < 0.10) {
    throw new Error('SMTP connection refused: connection timeout after 5000ms');
  }

  ctx.log('INFO', `✓ Email delivered successfully to ${recipients.join(', ')}`);
};

// ─── Report Generator ─────────────────────────────────────────────────────────
const reportGenerator: JobHandler = async (ctx) => {
  const reportType = (ctx.payload.reportType as string) || 'summary';
  ctx.log('INFO', `Starting report generation: ${reportType}`);
  await sleep(500 + Math.random() * 500);

  ctx.log('INFO', `Querying data warehouse... (this may take a moment)`);
  await sleep(1000 + Math.random() * 2000);

  ctx.log('INFO', `Processing ${Math.floor(Math.random() * 50000 + 1000)} records...`);
  await sleep(800 + Math.random() * 1200);

  // 8% failure rate
  if (Math.random() < 0.08) {
    throw new Error(`Report generation failed: data warehouse timeout for ${reportType}`);
  }

  ctx.log('INFO', `Rendering PDF output...`);
  await sleep(600 + Math.random() * 800);
  ctx.log('INFO', `✓ Report "${reportType}" generated and uploaded to S3`);
};

// ─── Webhook Caller ───────────────────────────────────────────────────────────
const webhookCaller: JobHandler = async (ctx) => {
  const url = (ctx.payload.url as string) || 'https://api.example.com/webhook';
  ctx.log('INFO', `Preparing webhook call to ${url}`);
  await sleep(100 + Math.random() * 200);

  ctx.log('INFO', `POST ${url} — awaiting response...`);
  await sleep(300 + Math.random() * 700);

  // 15% failure rate (webhooks are often flaky)
  if (Math.random() < 0.15) {
    const codes = [500, 502, 503, 429];
    const code = codes[Math.floor(Math.random() * codes.length)];
    throw new Error(`Webhook returned HTTP ${code}: ${code === 429 ? 'Rate limited' : 'Server error'}`);
  }

  ctx.log('INFO', `✓ Webhook delivered — HTTP 200 OK (${Math.floor(Math.random() * 300 + 50)}ms)`);
};

// ─── DB Backup ────────────────────────────────────────────────────────────────
const dbBackup: JobHandler = async (ctx) => {
  const target = (ctx.payload.target as string) || 's3://backups/db';
  ctx.log('INFO', `Starting database backup to ${target}`);
  await sleep(300 + Math.random() * 300);

  ctx.log('INFO', `Acquiring read lock on database...`);
  await sleep(200 + Math.random() * 400);

  const sizeMB = Math.floor(Math.random() * 500 + 50);
  ctx.log('INFO', `Dumping ${sizeMB}MB of data...`);
  await sleep(1500 + Math.random() * 2500);

  // 5% failure rate
  if (Math.random() < 0.05) {
    throw new Error(`Backup failed: S3 upload interrupted after ${sizeMB / 2}MB`);
  }

  ctx.log('INFO', `Compressing backup archive...`);
  await sleep(500 + Math.random() * 500);
  ctx.log('INFO', `✓ Backup complete: ${sizeMB}MB uploaded to ${target}`);
};

// ─── Data Processor ──────────────────────────────────────────────────────────
const dataProcessor: JobHandler = async (ctx) => {
  const count = (ctx.payload.count as number) || Math.floor(Math.random() * 10000 + 100);
  ctx.log('INFO', `Initializing data processing pipeline for ${count} records`);
  await sleep(200 + Math.random() * 300);

  ctx.log('INFO', `Loading data into memory...`);
  await sleep(400 + Math.random() * 600);

  const batches = Math.ceil(count / 1000);
  for (let i = 1; i <= batches; i++) {
    ctx.log('INFO', `Processing batch ${i}/${batches}...`);
    await sleep(200 + Math.random() * 400);

    // 3% failure per batch
    if (Math.random() < 0.03) {
      throw new Error(`Data validation failed in batch ${i}: null value in required field`);
    }
  }

  ctx.log('INFO', `Flushing results to output store...`);
  await sleep(300 + Math.random() * 400);
  ctx.log('INFO', `✓ Processed ${count} records across ${batches} batches`);
};

// ─── Handler Registry ─────────────────────────────────────────────────────────
export const handlers: Record<string, JobHandler> = {
  email_sender: emailSender,
  report_generator: reportGenerator,
  webhook_caller: webhookCaller,
  db_backup: dbBackup,
  data_processor: dataProcessor,
};
