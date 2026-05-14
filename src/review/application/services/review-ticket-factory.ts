import type { ValidationIssue } from '../../../shared/domain/types/validation-issue.js';
import { HumanReviewTicket } from '../../domain/entities/human-review-ticket.js';

export class ReviewTicketFactory {
  create(jobId: string, stageId: string, issues: ValidationIssue[]): HumanReviewTicket {
    return new HumanReviewTicket({
      jobId,
      stageId,
      summary: `${issues.length} unresolved validation issues`,
      issues,
    });
  }
}
