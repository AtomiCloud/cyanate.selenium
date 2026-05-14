import { describe, expect, test } from 'bun:test';
import type { LLMStage } from '../../domain/interfaces/llm-stage.js';
import { DefaultRepairPlanner } from '../../infrastructure/planners/default-repair-planner.js';
import { FailureEscalationPolicy } from '../../infrastructure/policies/failure-escalation-policy.js';
import { FixedRetryPolicy } from '../../infrastructure/policies/fixed-retry-policy.js';
import { StageHarnessService } from './stage-harness-service.js';

interface Output {
  valid: boolean;
}

class RepairingStage implements LLMStage<string, Output> {
  readonly id = 'test-stage';

  async execute(): Promise<Output> {
    return { valid: false };
  }

  async repair(): Promise<Output> {
    return { valid: true };
  }
}

describe('StageHarnessService', () => {
  test('repairs invalid output on retry', async () => {
    const harness = new StageHarnessService(
      new RepairingStage(),
      {
        evaluate(output) {
          return output.valid
            ? { accepted: true, issues: [] }
            : {
                accepted: false,
                issues: [
                  {
                    code: 'schema_invalid',
                    severity: 'error',
                    fieldPath: 'valid',
                    message: 'Output is invalid',
                  },
                ],
              };
        },
      },
      new DefaultRepairPlanner<Output>(),
      new FixedRetryPolicy(3),
      new FailureEscalationPolicy(99),
    );

    const result = await harness.run('input');
    expect(result.validation.accepted).toBe(true);
    expect(result.attempts).toBe(2);
  });
});
