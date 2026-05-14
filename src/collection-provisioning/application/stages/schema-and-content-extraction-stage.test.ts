import { describe, expect, test } from 'bun:test';
import { SchemaAndContentExtractionStage } from './schema-and-content-extraction-stage.js';
import type { PageArtifact } from '../../../extraction/domain/entities/page-artifact.js';
import type {
  StructuredLLMClient,
  StructuredLLMRequest,
} from '../../../llm-harness/domain/interfaces/structured-llm-client.js';

const artifact: PageArtifact = {
  url: 'https://www.yelp.com/menu/orchids-cafe-san-francisco-5',
  html: '<html></html>',
  title: 'Orchids Cafe - Menu - San Francisco',
  metaTags: [
    {
      name: 'description',
      content: 'Menu for Orchids Cafe: Reviews and photos of Avocado Toast',
    },
  ],
  jsonLdBlocks: [
    {
      raw: '{}',
      parsed: {
        '@context': 'https://schema.org',
        '@type': 'Menu',
        name: 'Orchids Cafe Menu',
        hasMenuSection: [
          {
            '@type': 'MenuSection',
            name: 'Breakfast',
            hasMenuItem: [
              {
                '@type': 'MenuItem',
                name: 'Avocado Toast',
                description: 'Sourdough, avocado, chili flakes',
                offers: { '@type': 'Offer', price: '14.50', priceCurrency: 'USD' },
              },
            ],
          },
        ],
      },
    },
  ],
  textBlocks: [],
  images: [
    {
      src: '/img/avocado-toast.jpg',
      url: 'https://cdn.example.com/img/avocado-toast.jpg',
      alt: 'Avocado Toast',
      context: 'Avocado Toast Sourdough, avocado, chili flakes $14.50',
      nearestHeading: 'Breakfast',
    },
  ],
  recordBlocks: [
    {
      index: 0,
      heading: 'Breakfast',
      text: 'Avocado Toast Sourdough, avocado, chili flakes $14.50',
      images: [{ url: 'https://cdn.example.com/img/avocado-toast.jpg', alt: 'Avocado Toast' }],
    },
  ],
};

describe('SchemaAndContentExtractionStage', () => {
  test('uses deterministic fallback to infer a collection payload', async () => {
    const client = {
      generateObject: async () => {
        throw new Error('should not be called');
      },
    } satisfies StructuredLLMClient;

    const stage = new SchemaAndContentExtractionStage(client, 'deterministic_first');
    const result = await stage.execute(artifact);

    expect(result.collection.name).toBe('restaurant_menus');
    expect(result.records).toHaveLength(1);
    expect(result.records[0]?.title).toBe('Orchids Cafe');
  });

  test('llm_only mode passes record blocks and image guidance to the model and round-trips the payload', async () => {
    let capturedPrompt = '';
    const client: StructuredLLMClient = {
      async generateObject<TOutput>(request: StructuredLLMRequest<TOutput>): Promise<TOutput> {
        capturedPrompt = request.prompt;
        return request.validate({
          siteType: 'restaurant_menu',
          collection: {
            name: 'menu_items',
            displayName: 'Menu Items',
            description: 'Menu items scraped from a Yelp menu page',
            schema: {
              type: 'object',
              properties: {
                title: { type: 'string', title: 'Title', required: true },
                description: { type: 'textarea', title: 'Description' },
                price: { type: 'number', title: 'Price' },
                image: { type: 'media', title: 'Image' },
              },
            },
          },
          records: [
            {
              title: 'Avocado Toast',
              description: 'Sourdough, avocado, chili flakes',
              price: 14.5,
              image: 'https://cdn.example.com/img/avocado-toast.jpg',
            },
          ],
          provenance: { sourceUrl: artifact.url },
        });
      },
    };

    const stage = new SchemaAndContentExtractionStage(client, 'llm_only');
    const result = await stage.execute(artifact);

    expect(capturedPrompt).toContain('recordBlocks');
    expect(capturedPrompt).toContain('"image"');
    expect(capturedPrompt).toContain('https://cdn.example.com/img/avocado-toast.jpg');
    expect(result.collection.name).toBe('menu_items');
    expect(result.collection.schema.properties.image?.type).toBe('media');
    expect(result.records[0]?.image).toBe('https://cdn.example.com/img/avocado-toast.jpg');
  });
});
