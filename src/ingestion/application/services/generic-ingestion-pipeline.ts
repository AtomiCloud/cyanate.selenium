import type { PageArtifact } from '../../../extraction/domain/entities/page-artifact.js';
import { StageHarnessService } from '../../../llm-harness/application/services/stage-harness-service.js';
import type { LLMStage } from '../../../llm-harness/domain/interfaces/llm-stage.js';
import { DefaultRepairPlanner } from '../../../llm-harness/infrastructure/planners/default-repair-planner.js';
import { FailureEscalationPolicy } from '../../../llm-harness/infrastructure/policies/failure-escalation-policy.js';
import { FixedRetryPolicy } from '../../../llm-harness/infrastructure/policies/fixed-retry-policy.js';
import { CollectionProvisioningPayloadValidator } from '../../../collection-provisioning/application/services/collection-provisioning-payload-validator.js';
import type { CollectionProvisioningPayload } from '../../../collection-provisioning/domain/entities/collection-provisioning-payload.js';
import { ReviewTicketFactory } from '../../../review/application/services/review-ticket-factory.js';
import type { HumanReviewTicket } from '../../../review/domain/entities/human-review-ticket.js';
import type { IngestionJob } from '../../domain/entities/ingestion-job.js';

export interface GenericIngestionResult {
  accepted: boolean;
  attempts: number;
  payload?: CollectionProvisioningPayload;
  reviewTicket?: HumanReviewTicket;
}

export class GenericIngestionPipeline {
  constructor(
    private readonly stage: LLMStage<PageArtifact, CollectionProvisioningPayload>,
    private readonly reviewTicketFactory = new ReviewTicketFactory(),
  ) {}

  async run(job: IngestionJob, artifact: PageArtifact): Promise<GenericIngestionResult> {
    job.transitionTo('structuring');

    const harness = new StageHarnessService(
      this.stage,
      new CollectionProvisioningPayloadValidator(),
      new DefaultRepairPlanner<CollectionProvisioningPayload>(),
      new FixedRetryPolicy(3),
      new FailureEscalationPolicy(5),
    );

    const harnessResult = await harness.run(artifact);
    if (!harnessResult.validation.accepted) {
      job.transitionTo('needs_review');
      return {
        accepted: false,
        attempts: harnessResult.attempts,
        reviewTicket: this.reviewTicketFactory.create(job.id, this.stage.id, harnessResult.validation.issues),
      };
    }

    job.transitionTo('exporting');
    job.transitionTo('completed');
    return {
      accepted: true,
      attempts: harnessResult.attempts,
      payload: harnessResult.output,
    };
  }
}
