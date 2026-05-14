import type { EscalationPolicy } from '../../domain/interfaces/escalation-policy.js';
import type { LLMStage } from '../../domain/interfaces/llm-stage.js';
import type { RepairPlanner } from '../../domain/interfaces/repair-planner.js';
import type { RetryPolicy } from '../../domain/interfaces/retry-policy.js';
import type { StageEvaluator } from '../../domain/interfaces/stage-evaluator.js';
import type { StageValidationResult } from '../../domain/types/stage-validation-result.js';

export interface StageHarnessRunResult<Output> {
  output: Output;
  validation: StageValidationResult;
  attempts: number;
  escalated: boolean;
}

export class StageHarnessService<Input, Output> {
  constructor(
    private readonly stage: LLMStage<Input, Output>,
    private readonly evaluator: StageEvaluator<Output>,
    private readonly repairPlanner: RepairPlanner<Output>,
    private readonly retryPolicy: RetryPolicy,
    private readonly escalationPolicy: EscalationPolicy,
  ) {}

  async run(input: Input): Promise<StageHarnessRunResult<Output>> {
    let attempts = 1;
    let output = await this.stage.execute(input);
    let validation = this.evaluator.evaluate(output);

    while (!validation.accepted && this.retryPolicy.canRetry(attempts)) {
      if (this.escalationPolicy.shouldEscalate(attempts, validation)) {
        return { output, validation, attempts, escalated: true };
      }

      const repair = this.repairPlanner.createRepairRequest(output, validation);
      output = await this.stage.repair(input, {
        previousOutput: repair.previousOutput,
        instructions: repair.instructions,
      });
      attempts += 1;
      validation = this.evaluator.evaluate(output);
    }

    return {
      output,
      validation,
      attempts,
      escalated: !validation.accepted,
    };
  }
}
