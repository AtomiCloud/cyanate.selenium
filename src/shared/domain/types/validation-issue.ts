import type { FieldEvidence } from './field-evidence.js';

export type ValidationIssueCode =
  | 'schema_invalid'
  | 'missing_provenance'
  | 'low_confidence'
  | 'source_conflict'
  | 'business_rule_violation'
  | 'unsupported_inference';

export type ValidationSeverity = 'warning' | 'error';

export interface ValidationIssue {
  code: ValidationIssueCode;
  severity: ValidationSeverity;
  fieldPath: string;
  message: string;
  evidence?: FieldEvidence[];
}
