import Anthropic from '@anthropic-ai/sdk';

let client: Anthropic | null = null;

export function hasAnthropicCredentials(): boolean {
  return Boolean(process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_API_KEY);
}

export function extractJson(text: string): string {
  let normalized = text.trim();

  if (normalized.startsWith('```json')) {
    normalized = normalized.replace(/^```json\s*/, '').replace(/```\s*$/, '');
  } else if (normalized.startsWith('```')) {
    normalized = normalized.replace(/^```\s*/, '').replace(/```\s*$/, '');
  }

  const firstBrace = normalized.indexOf('{');
  const lastBrace = normalized.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    normalized = normalized.slice(firstBrace, lastBrace + 1);
  }

  return normalized.trim();
}

export function getAnthropicClient(): Anthropic {
  if (client) return client;

  const authToken = process.env.ANTHROPIC_AUTH_TOKEN;
  const apiKey = process.env.ANTHROPIC_API_KEY;
  const baseURL = process.env.ANTHROPIC_BASE_URL || undefined;

  if (authToken) {
    client = new Anthropic({ authToken, baseURL });
    return client;
  }

  if (apiKey) {
    client = new Anthropic({ apiKey, baseURL });
    return client;
  }

  throw new Error('Set ANTHROPIC_API_KEY or ANTHROPIC_AUTH_TOKEN');
}
