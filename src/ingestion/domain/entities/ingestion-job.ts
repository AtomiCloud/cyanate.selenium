export type IngestionSourceType = 'website' | 'yelp' | 'linkedin' | 'pdf' | 'image';
export type TargetDomainType = 'restaurant' | 'company_profile' | 'professional_profile' | 'generic_content';
export type IngestionJobStatus =
  | 'pending'
  | 'extracting'
  | 'structuring'
  | 'validating'
  | 'normalizing'
  | 'exporting'
  | 'needs_review'
  | 'completed'
  | 'failed';

export interface IngestionJobProps {
  id: string;
  sourceType: IngestionSourceType;
  sourceLocator: string;
  targetDomain: TargetDomainType;
  tenantId?: string;
}

export class IngestionJob {
  private status: IngestionJobStatus = 'pending';

  constructor(private readonly props: IngestionJobProps) {}

  get id(): string {
    return this.props.id;
  }

  get sourceType(): IngestionSourceType {
    return this.props.sourceType;
  }

  get sourceLocator(): string {
    return this.props.sourceLocator;
  }

  get targetDomain(): TargetDomainType {
    return this.props.targetDomain;
  }

  get tenantId(): string | undefined {
    return this.props.tenantId;
  }

  get currentStatus(): IngestionJobStatus {
    return this.status;
  }

  transitionTo(status: IngestionJobStatus): void {
    this.status = status;
  }
}
