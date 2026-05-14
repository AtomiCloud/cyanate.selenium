import { IngestionJob } from '../../ingestion/domain/entities/ingestion-job.js';
import { GenericIngestionPipeline } from '../../ingestion/application/services/generic-ingestion-pipeline.js';
import type { StructuredLLMClient, StructuredLLMRequest } from '../../llm-harness/domain/interfaces/structured-llm-client.js';
import { AnthropicStructuredLLMClient } from '../../llm-harness/infrastructure/clients/anthropic-structured-llm-client.js';
import { hasAnthropicCredentials } from '../../llm-harness/infrastructure/clients/anthropic-client-shared.js';
import type { HtmlPageClient } from '../../extraction/domain/interfaces/html-page-client.js';
import { StaticHtmlPageClient } from '../../extraction/infrastructure/clients/static-html-page-client.js';
import { PlaywrightHtmlPageClient } from '../../extraction/infrastructure/clients/playwright-html-page-client.js';
import { PageArtifactCollector } from '../../extraction/application/services/page-artifact-collector.js';
import { SonicCmsClient } from '../../export/infrastructure/services/sonic-cms-client.js';
import { GenericSonicPublisher } from '../../export/application/services/generic-sonic-publisher.js';
import { SchemaAndContentExtractionStage, type SchemaExtractionMode } from '../../collection-provisioning/application/stages/schema-and-content-extraction-stage.js';

interface CliRunOptions {
  tenantId?: string;
  collectionName?: string;
}

class UnavailableStructuredLLMClient implements StructuredLLMClient {
  async generateObject<TOutput>(_request: StructuredLLMRequest<TOutput>): Promise<TOutput> {
    throw new Error('LLM schema extraction requires ANTHROPIC_API_KEY or ANTHROPIC_AUTH_TOKEN');
  }
}

function resolveSchemaExtractionMode(): SchemaExtractionMode {
  const configured = process.env.SCHEMA_EXTRACTION_MODE?.trim().toLowerCase();
  if (configured === 'deterministic_only' || configured === 'deterministic_first' || configured === 'llm_first' || configured === 'llm_only') {
    return configured;
  }

  return hasAnthropicCredentials() ? 'llm_first' : 'deterministic_first';
}

function createStructuredClient(): StructuredLLMClient {
  if (hasAnthropicCredentials()) {
    return new AnthropicStructuredLLMClient();
  }

  return new UnavailableStructuredLLMClient();
}

const yelpMenuFixture = `
<html>
  <head>
    <title>Orchids Cafe - Menu - San Francisco</title>
    <meta name="description" content="Menu for Orchids Cafe: Reviews and photos of Avocado Toast, Eggs Benedict, Grilled Salmon Salad">
    <script type="application/ld+json">
      {
        "@context": "https://schema.org",
        "@type": "Menu",
        "name": "Orchids Cafe Menu",
        "hasMenuSection": [
          {
            "@type": "MenuSection",
            "name": "Breakfast",
            "hasMenuItem": [
              {
                "@type": "MenuItem",
                "name": "Avocado Toast",
                "description": "Sourdough, avocado, chili flakes",
                "offers": { "@type": "Offer", "price": "14.50", "priceCurrency": "USD" }
              },
              {
                "@type": "MenuItem",
                "name": "Eggs Benedict",
                "description": "Poached eggs, hollandaise, English muffin",
                "offers": { "@type": "Offer", "price": "18.00", "priceCurrency": "USD" }
              }
            ]
          },
          {
            "@type": "MenuSection",
            "name": "Lunch",
            "hasMenuItem": [
              {
                "@type": "MenuItem",
                "name": "Grilled Salmon Salad",
                "description": "Mixed greens, citrus vinaigrette",
                "offers": { "@type": "Offer", "price": "22.00", "priceCurrency": "USD" }
              }
            ]
          }
        ]
      }
    </script>
  </head>
  <body>
    <h1>Orchids Cafe</h1>
    <section data-menu-section data-section-title="Breakfast">
      <article data-menu-item>
        <h4>Avocado Toast</h4>
        <p class="menu-item-description">Sourdough, avocado, chili flakes</p>
        <span class="menu-item-price">$14.50</span>
      </article>
      <article data-menu-item>
        <h4>Eggs Benedict</h4>
        <p class="menu-item-description">Poached eggs, hollandaise, English muffin</p>
        <span class="menu-item-price">$18.00</span>
      </article>
    </section>
    <section data-menu-section>
      <h2>Lunch</h2>
      <article data-menu-item data-item-name="Grilled Salmon Salad" data-item-price="$22.00" data-item-description="Mixed greens, citrus vinaigrette"></article>
    </section>
  </body>
</html>
`;

function createGenericPipeline() {
  const stage = new SchemaAndContentExtractionStage(createStructuredClient(), resolveSchemaExtractionMode());
  return new GenericIngestionPipeline(stage);
}

async function runPipeline(url: string, pageClient: HtmlPageClient, options: CliRunOptions = {}) {
  const pipeline = createGenericPipeline();
  const artifactCollector = new PageArtifactCollector(pageClient);
  const job = new IngestionJob({
    id: `job-${Date.now()}`,
    sourceType: 'website',
    sourceLocator: url,
    targetDomain: 'generic_content',
    tenantId: options.tenantId,
  });
  const artifact = await artifactCollector.collect(url);
  const result = await pipeline.run(job, artifact);

  if (!result.accepted || !result.payload) {
    return result;
  }

  const baseUrl = process.env.SONIC_BASE_URL;
  const apiToken = process.env.SONIC_API_TOKEN;
  const tenantId = options.tenantId;
  const collectionName = options.collectionName;

  if (!baseUrl || !apiToken || !tenantId) {
    return result;
  }

  const publisher = new GenericSonicPublisher(
    new SonicCmsClient({
      baseUrl,
      apiToken,
    }),
    {
      baseUrl,
      apiToken,
    },
  );

  const publishResult = await publisher.publish(result.payload, {
    tenantId,
    collectionNameOverride: collectionName,
  });

  return {
    ...result,
    cms: {
      configured: true,
      published: true,
      result: publishResult,
    },
  };
}

export function createCliApplication() {
  return {
    async runExample(options: CliRunOptions = {}) {
      const menuUrl = 'https://www.yelp.com/menu/orchids-cafe-san-francisco-5';
      return runPipeline(
        menuUrl,
        new StaticHtmlPageClient({
          [menuUrl]: yelpMenuFixture,
        }),
        options,
      );
    },

    async runLiveUrl(url: string, options: CliRunOptions = {}) {
      return runPipeline(url, new PlaywrightHtmlPageClient(), options);
    },
  };
}
