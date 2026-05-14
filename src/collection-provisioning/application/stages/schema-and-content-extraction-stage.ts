import type { PageArtifact } from '../../../extraction/domain/entities/page-artifact.js';
import type { LLMStage } from '../../../llm-harness/domain/interfaces/llm-stage.js';
import type { StructuredLLMClient } from '../../../llm-harness/domain/interfaces/structured-llm-client.js';
import type { CollectionProvisioningPayload } from '../../domain/entities/collection-provisioning-payload.js';
import { parseCollectionProvisioningPayload } from '../services/collection-provisioning-payload-validator.js';
import { CollectionProvisioningPayloadFromPageArtifact } from '../services/collection-provisioning-payload-from-page-artifact.js';

export type SchemaExtractionMode =
  | 'deterministic_only'
  | 'deterministic_first'
  | 'llm_first'
  | 'llm_only';

function buildPrompt(input: PageArtifact, repairInstructions?: string): string {
  const lines = [
    'You are converting scraped page artifacts into a tenant-scoped CMS collection definition and matching content records.',
    'Return strict JSON only.',
    'Infer a single collection name, display name, description, schema, and records from the source page.',
    'Field names must be lowercase snake_case and CMS-safe.',
    'Use only supported field types: string, number, boolean, date, datetime, email, url, richtext, markdown, mdxeditor, easymde, quill, tinymce, json, array, object, reference, media, select, multiselect, checkbox, radio, textarea, slug, color, file.',
    'Every record must include a non-empty title string and must validate against the returned schema.',
    'Prefer one collection per source page. Reuse nested object and array fields instead of creating multiple collections.',
    'Do not invent facts not supported by the artifacts.',
    'The artifacts may include "recordBlocks": each block is a candidate record already segmented from the page, with its "text" and any "images" (resolved absolute URLs) found inside it. When recordBlocks are present, each output record should correspond to one recordBlock; when they are absent, derive records from textBlocks and jsonLdBlocks.',
    'For images: if a recordBlock contains an image URL, or a page-level "images" entry has a "context" or "nearestHeading" that clearly matches a record, attach that exact absolute URL to the record. Use a field named "image" of type "media" for a single image, or "images" (type array, items type media) when a record has several. Never fabricate or guess image URLs; omit the field for records with no associated image.',
    'Any field used in records must also be defined in the returned schema, including image/media fields.',
    '',
    'Return JSON with this shape:',
    JSON.stringify({
      siteType: 'string',
      collection: {
        name: 'string',
        displayName: 'string',
        description: 'string',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string', title: 'Title', required: true },
            image: { type: 'media', title: 'Image' },
          },
        },
      },
      records: [{ title: 'string', image: 'https://...' }],
      provenance: { sourceUrl: input.url },
    }, null, 2),
    '',
    `Source URL: ${input.url}`,
    'Page artifacts:',
    JSON.stringify({
      title: input.title,
      metaTags: input.metaTags,
      jsonLdBlocks: input.jsonLdBlocks.map((block, index) => ({ index, parsed: block.parsed })),
      textBlocks: input.textBlocks,
      recordBlocks: input.recordBlocks ?? [],
      recordBlocksTruncated: input.recordBlocksTruncated ?? false,
      images: input.images,
    }, null, 2),
  ];

  if (repairInstructions) {
    lines.push('', 'Repair instructions:', repairInstructions);
  }

  return lines.join('\n');
}

export class SchemaAndContentExtractionStage implements LLMStage<PageArtifact, CollectionProvisioningPayload> {
  readonly id = 'schema-and-content-extraction';

  private readonly deterministicExtractor = new CollectionProvisioningPayloadFromPageArtifact();

  constructor(
    private readonly client: StructuredLLMClient,
    private readonly mode: SchemaExtractionMode = 'deterministic_first',
  ) {}

  async execute(input: PageArtifact): Promise<CollectionProvisioningPayload> {
    if (this.mode === 'deterministic_only') {
      const deterministic = this.deterministicExtractor.create(input);
      if (deterministic) {
        return deterministic;
      }
      throw new Error('Deterministic extraction could not infer a collection payload');
    }

    if (this.mode === 'deterministic_first') {
      const deterministic = this.deterministicExtractor.create(input);
      if (deterministic) {
        return deterministic;
      }
    }

    if (this.mode === 'llm_only') {
      return this.generateWithLLM(input);
    }

    try {
      return await this.generateWithLLM(input);
    } catch (error) {
      const deterministic = this.deterministicExtractor.create(input);
      if (deterministic) {
        return deterministic;
      }
      throw error;
    }
  }

  async repair(
    input: PageArtifact,
    request: { previousOutput: CollectionProvisioningPayload; instructions: string },
  ): Promise<CollectionProvisioningPayload> {
    if (this.mode === 'deterministic_only') {
      throw new Error('Repair is unavailable in deterministic_only mode');
    }

    return this.client.generateObject({
      prompt: [
        buildPrompt(input, request.instructions),
        '',
        'Previously generated output:',
        JSON.stringify(request.previousOutput, null, 2),
      ].join('\n'),
      validate: parseCollectionProvisioningPayload,
    });
  }

  private async generateWithLLM(input: PageArtifact): Promise<CollectionProvisioningPayload> {
    return this.client.generateObject({
      prompt: buildPrompt(input),
      validate: parseCollectionProvisioningPayload,
    });
  }
}
