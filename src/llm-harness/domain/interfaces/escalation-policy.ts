import type { StageValidationResult } from '../types/stage-validation-result.js';

export interface EscalationPolicy {
  shouldEscalate(attempt: number, validation: StageValidationResult): boolean;
}
