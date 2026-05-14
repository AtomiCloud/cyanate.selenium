export interface LLMStage<Input, Output> {
  readonly id: string;
  execute(input: Input): Promise<Output>;
  repair(input: Input, request: { previousOutput: Output; instructions: string }): Promise<Output>;
}
