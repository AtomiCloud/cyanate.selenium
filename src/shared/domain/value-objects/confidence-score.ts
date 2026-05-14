export class ConfidenceScore {
  private constructor(public readonly value: number) {}

  static create(value: number): ConfidenceScore {
    if (!Number.isFinite(value) || value < 0 || value > 1) {
      throw new Error(`Confidence score must be between 0 and 1. Received: ${value}`);
    }
    return new ConfidenceScore(value);
  }

  isBelow(threshold: ConfidenceScore): boolean {
    return this.value < threshold.value;
  }
}
