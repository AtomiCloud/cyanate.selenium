import type { RetryPolicy } from '../../domain/interfaces/retry-policy.js';

export class FixedRetryPolicy implements RetryPolicy {
  constructor(private readonly maxAttempts: number) {}

  canRetry(attempt: number): boolean {
    return attempt < this.maxAttempts;
  }
}
