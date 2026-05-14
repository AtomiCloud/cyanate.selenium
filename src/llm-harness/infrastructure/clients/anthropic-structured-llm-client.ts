import Anthropic from '@anthropic-ai/sdk';
import type { StructuredLLMClient, StructuredLLMRequest } from '../../domain/interfaces/structured-llm-client.js';
import { extractJson, getAnthropicClient } from './anthropic-client-shared.js';

const DEFAULT_MODEL = process.env.LLM_MODEL || 'claude-sonnet-4-6';
const DEFAULT_MAX_TOKENS = parseInt(process.env.MAX_TOKENS_STRUCTURED || '16384', 10);

export class AnthropicStructuredLLMClient implements StructuredLLMClient {
  constructor(
    private readonly model = DEFAULT_MODEL,
    private readonly maxTokens = DEFAULT_MAX_TOKENS,
  ) {}

  async generateObject<TOutput>(request: StructuredLLMRequest<TOutput>): Promise<TOutput> {
    const client = getAnthropicClient();
    const response = await client.messages.create({
      model: this.model,
      max_tokens: this.maxTokens,
      messages: [
        {
          role: 'user',
          content: `${request.prompt}\n\nReturn JSON only.`,
        },
      ],
    });

    const text = response.content
      .filter((block): block is Anthropic.TextBlock => block.type === 'text')
      .map((block) => block.text)
      .join('');

    const json = extractJson(text);
    return request.validate(JSON.parse(json));
  }
}
