import type { RepairRequest } from '../types/repair-request.js';
import type { StageValidationResult } from '../types/stage-validation-result.js';

export interface RepairPlanner<Output> {
  createRepairRequest(output: Output, validation: StageValidationResult): RepairRequest<Output>;
}
