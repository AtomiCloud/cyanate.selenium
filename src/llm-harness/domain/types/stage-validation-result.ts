import type { ValidationIssue } from '../../../shared/domain/types/validation-issue.js';

export interface StageValidationResult {
  accepted: boolean;
  issues: ValidationIssue[];
}
