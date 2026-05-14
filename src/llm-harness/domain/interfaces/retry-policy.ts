export interface RetryPolicy {
  canRetry(attempt: number): boolean;
}
