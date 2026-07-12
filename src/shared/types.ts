import { prisma } from './db';
// Shared TypeScript types across server and worker

export type JobStatus =
  | 'SCHEDULED'
  | 'QUEUED'
  | 'CLAIMED'
  | 'RUNNING'
  | 'COMPLETED'
  | 'FAILED'
  | 'DLQ';

export type JobType =
  | 'email_sender'
  | 'report_generator'
  | 'webhook_caller'
  | 'db_backup'
  | 'data_processor';

export type RetryPolicyType = 'FIXED' | 'LINEAR' | 'EXPONENTIAL';

export type WorkerStatus = 'ACTIVE' | 'OFFLINE' | 'DRAINING';

export type OrgMemberRole = 'OWNER' | 'ADMIN' | 'MEMBER';

export type LogLevel = 'INFO' | 'WARN' | 'ERROR';

export interface RetryPolicyConfig {
  type: RetryPolicyType;
  maxRetries: number;
  baseDelaySeconds: number;
  backoffFactor: number;
  maxDelaySeconds: number;
}

/**
 * Compute the next runAt timestamp for a retry attempt.
 */
export function computeNextRunAt(policy: RetryPolicyConfig, attempt: number): Date {
  let delaySeconds: number;

  switch (policy.type) {
    case 'FIXED':
      delaySeconds = policy.baseDelaySeconds;
      break;
    case 'LINEAR':
      delaySeconds = policy.baseDelaySeconds * attempt;
      break;
    case 'EXPONENTIAL':
      delaySeconds = policy.baseDelaySeconds * Math.pow(policy.backoffFactor, attempt - 1);
      break;
    default:
      delaySeconds = policy.baseDelaySeconds;
  }

  // Cap at maxDelaySeconds
  delaySeconds = Math.min(delaySeconds, policy.maxDelaySeconds);

  return new Date(Date.now() + delaySeconds * 1000);
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: PaginationMeta;
}

export interface ApiUser {
  id: string;
  email: string;
  name: string;
}

// SSE event types
export type SSEEventType =
  | 'job.updated'
  | 'worker.heartbeat'
  | 'metrics.update'
  | 'queue.stats'
  | 'connected';

export interface SSEEvent {
  type: SSEEventType;
  payload: Record<string, unknown>;
}
