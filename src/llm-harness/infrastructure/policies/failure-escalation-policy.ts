import type { EscalationPolicy } from '../../domain/interfaces/escalation-policy.js';
import type { StageValidationResult } from '../../domain/types/stage-validation-result.js';

export class FailureEscalationPolicy implements EscalationPolicy {
  constructor(private readonly maxErrorsBeforeEscalation: number) {}

  shouldEscalate(_attempt: number, validation: StageValidationResult): boolean {
    const errorCount = validation.issues.filter((issue) => issue.severity === 'error').length;
    return errorCount >= this.maxErrorsBeforeEscalation;
  }
}
