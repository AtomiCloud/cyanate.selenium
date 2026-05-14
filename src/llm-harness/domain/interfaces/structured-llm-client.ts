export interface StructuredLLMRequest<TOutput> {
  prompt: string;
  validate: (value: unknown) => TOutput;
}

export interface StructuredLLMClient {
  generateObject<TOutput>(request: StructuredLLMRequest<TOutput>): Promise<TOutput>;
}
