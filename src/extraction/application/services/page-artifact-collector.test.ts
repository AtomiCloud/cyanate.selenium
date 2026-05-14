import { describe, expect, test } from 'bun:test';
import { PageArtifactCollector } from './page-artifact-collector.js';
import { StaticHtmlPageClient } from '../../infrastructure/clients/static-html-page-client.js';
import type { HtmlPageClient } from '../../domain/interfaces/html-page-client.js';

describe('PageArtifactCollector', () => {
  test('collects title, meta, json-ld, and text blocks', async () => {
    const url = 'https://example.com/menu';
    const html = `
      <html>
        <head>
          <title>Orchids Cafe - Menu - San Francisco</title>
          <meta name="description" content="Menu for Orchids Cafe">
          <script type="application/ld+json">
            {"@context":"https://schema.org","@type":"Menu","name":"Orchids Cafe Menu"}
          </script>
        </head>
        <body>
          <h1>Orchids Cafe</h1>
          <h2>Breakfast</h2>
          <p>Avocado Toast</p>
        </body>
      </html>
    `;

    const collector = new PageArtifactCollector(new StaticHtmlPageClient({ [url]: html }));
    const artifact = await collector.collect(url);

    expect(artifact.title).toBe('Orchids Cafe - Menu - San Francisco');
    expect(artifact.metaTags[0]?.name).toBe('description');
    expect(artifact.jsonLdBlocks).toHaveLength(1);
    expect(artifact.textBlocks.some((block) => block.text.includes('Avocado Toast'))).toBe(true);
  });

  test('enriches images with resolved url, context, and heading, and exposes record blocks', async () => {
    const url = 'https://example.com/menu/orchids-cafe';
    const html = `
      <html>
        <body>
          <h2>Breakfast</h2>
          <ul class="menu">
            <li class="card">
              <img src="/img/avocado-toast.jpg" alt="Avocado Toast">
              <h4>Avocado Toast</h4><p>Sourdough, avocado, chili flakes</p><span>$14.50</span>
            </li>
            <li class="card">
              <img src="data:image/gif;base64,AAAA" data-src="https://cdn.example.com/eggs.jpg" alt="Eggs Benedict">
              <h4>Eggs Benedict</h4><p>Poached eggs, hollandaise</p><span>$18.00</span>
            </li>
            <li class="card">
              <h4>Granola Bowl</h4><p>Yogurt, berries, granola</p><span>$11.00</span>
            </li>
          </ul>
        </body>
      </html>
    `;

    const collector = new PageArtifactCollector(new StaticHtmlPageClient({ [url]: html }));
    const artifact = await collector.collect(url);

    const avocado = artifact.images.find((image) => image.url?.includes('avocado-toast'));
    expect(avocado?.url).toBe('https://example.com/img/avocado-toast.jpg');
    expect(avocado?.context).toContain('Avocado Toast');
    expect(avocado?.nearestHeading).toBe('Breakfast');

    expect(artifact.recordBlocks).toHaveLength(3);
    expect(artifact.recordBlocks?.[0]?.images).toEqual([
      { url: 'https://example.com/img/avocado-toast.jpg', alt: 'Avocado Toast' },
    ]);
    expect(artifact.recordBlocks?.[1]?.images?.[0]?.url).toBe('https://cdn.example.com/eggs.jpg');
    expect(artifact.recordBlocks?.[2]?.images).toEqual([]);
  });

  test('handles malformed / image-less HTML without crashing', async () => {
    const url = 'https://example.com/broken';
    const client: HtmlPageClient = {
      async fetchHtml() {
        return '<div><span>no images here</span><p>just text';
      },
    };

    const collector = new PageArtifactCollector(client);
    const artifact = await collector.collect(url);

    expect(Array.isArray(artifact.images)).toBe(true);
    expect(artifact.images).toHaveLength(0);
    expect(artifact.recordBlocks).toBeUndefined();
  });
});
