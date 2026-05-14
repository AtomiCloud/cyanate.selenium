import type { ValidationIssue } from '../../../shared/domain/types/validation-issue.js';

export interface HumanReviewTicketProps {
  jobId: string;
  stageId: string;
  summary: string;
  issues: ValidationIssue[];
}

export class HumanReviewTicket {
  constructor(public readonly props: HumanReviewTicketProps) {}
}
