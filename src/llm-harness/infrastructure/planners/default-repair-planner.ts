import type { RepairPlanner } from '../../domain/interfaces/repair-planner.js';
import type { RepairRequest } from '../../domain/types/repair-request.js';
import type { StageValidationResult } from '../../domain/types/stage-validation-result.js';

export class DefaultRepairPlanner<Output> implements RepairPlanner<Output> {
  createRepairRequest(output: Output, validation: StageValidationResult): RepairRequest<Output> {
    const failedFields = [...new Set(validation.issues.map((issue) => issue.fieldPath))];
    const issueLines = validation.issues.map((issue) => `- ${issue.fieldPath}: ${issue.code} (${issue.message})`);

    return {
      failedFields,
      issues: validation.issues,
      previousOutput: output,
      instructions: [
        'Revise only the failed fields.',
        'Do not overwrite accepted fields.',
        'Fix the following issues:',
        ...issueLines,
      ].join('\n'),
    };
  }
}
