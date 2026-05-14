import type { ValidationIssue } from '../../../shared/domain/types/validation-issue.js';

export interface RepairRequest<TOutput> {
  failedFields: string[];
  issues: ValidationIssue[];
  previousOutput: TOutput;
  instructions: string;
}
