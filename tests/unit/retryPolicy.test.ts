import { describe, it, expect } from 'vitest';
import { computeNextRunAt, RetryPolicyConfig } from '../../src/shared/types';

describe('Retry Policy — computeNextRunAt', () => {
  const basePolicy: RetryPolicyConfig = {
    type: 'FIXED',
    maxRetries: 5,
    baseDelaySeconds: 10,
    backoffFactor: 2,
    maxDelaySeconds: 3600,
  };

  describe('FIXED delay', () => {
    it('returns base delay regardless of attempt number', () => {
      const policy = { ...basePolicy, type: 'FIXED' as const };
      const now = Date.now();
      const result1 = computeNextRunAt(policy, 1);
      const result2 = computeNextRunAt(policy, 5);
      const result3 = computeNextRunAt(policy, 10);

      expect(result1.getTime() - now).toBeCloseTo(10_000, -2);
      expect(result2.getTime() - now).toBeCloseTo(10_000, -2);
      expect(result3.getTime() - now).toBeCloseTo(10_000, -2);
    });
  });

  describe('LINEAR delay', () => {
    it('scales delay linearly with attempt number', () => {
      const policy = { ...basePolicy, type: 'LINEAR' as const, baseDelaySeconds: 10 };
      const now = Date.now();

      const r1 = computeNextRunAt(policy, 1);
      const r2 = computeNextRunAt(policy, 2);
      const r3 = computeNextRunAt(policy, 3);

      expect(r1.getTime() - now).toBeCloseTo(10_000, -2);   // 10 × 1
      expect(r2.getTime() - now).toBeCloseTo(20_000, -2);   // 10 × 2
      expect(r3.getTime() - now).toBeCloseTo(30_000, -2);   // 10 × 3
    });
  });

  describe('EXPONENTIAL delay', () => {
    it('grows exponentially with backoffFactor=2', () => {
      const policy = { ...basePolicy, type: 'EXPONENTIAL' as const, baseDelaySeconds: 10, backoffFactor: 2 };
      const now = Date.now();

      const r1 = computeNextRunAt(policy, 1);
      const r2 = computeNextRunAt(policy, 2);
      const r3 = computeNextRunAt(policy, 3);

      expect(r1.getTime() - now).toBeCloseTo(10_000, -2);   // 10 × 2^0 = 10
      expect(r2.getTime() - now).toBeCloseTo(20_000, -2);   // 10 × 2^1 = 20
      expect(r3.getTime() - now).toBeCloseTo(40_000, -2);   // 10 × 2^2 = 40
    });

    it('caps at maxDelaySeconds', () => {
      const policy = {
        ...basePolicy,
        type: 'EXPONENTIAL' as const,
        baseDelaySeconds: 10,
        backoffFactor: 2,
        maxDelaySeconds: 60,  // cap at 60s
      };
      const now = Date.now();

      // Attempt 10 would give 10 × 2^9 = 5120s — should be capped at 60s
      const r = computeNextRunAt(policy, 10);
      expect(r.getTime() - now).toBeCloseTo(60_000, -2);
    });

    it('returns a future Date', () => {
      const policy = { ...basePolicy, type: 'EXPONENTIAL' as const };
      const now = new Date();
      const result = computeNextRunAt(policy, 1);
      expect(result.getTime()).toBeGreaterThan(now.getTime());
    });
  });
});
