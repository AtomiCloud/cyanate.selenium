import type { ConfidenceScore } from '../value-objects/confidence-score.js';
import type { SourceLocator } from '../value-objects/source-locator.js';

export type EvidenceSourceType = 'html' | 'ocr' | 'pdf' | 'api' | 'llm_inferred';
export type EvidenceMethod = 'rule' | 'ocr' | 'llm_map' | 'llm_infer';

export interface FieldEvidence {
  sourceType: EvidenceSourceType;
  locator: SourceLocator;
  snippet: string;
  method: EvidenceMethod;
  sourceConfidence?: ConfidenceScore;
}
