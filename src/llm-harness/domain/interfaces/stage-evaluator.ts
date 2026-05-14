import type { StageValidationResult } from '../types/stage-validation-result.js';

export interface StageEvaluator<Output> {
  evaluate(output: Output): StageValidationResult;
}
