import type { HtmlPageClient } from '../../domain/interfaces/html-page-client.js';
import type {
  JsonLdArtifact,
  PageArtifact,
  PageArtifactMetaTag,
  PageImageArtifact,
  PageTextBlock,
} from '../../domain/entities/page-artifact.js';
import { analyzeDom } from './page-dom-analyzer.js';

/** Body text is shortened when record blocks are available — the blocks already carry per-record text. */
const BODY_TEXT_CHARS_WITH_BLOCKS = 4_000;

function stripTags(value: string): string {
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function collectMetaTags(html: string): PageArtifactMetaTag[] {
  return [...html.matchAll(/<meta[^>]+(?:name|property)=["']([^"']+)["'][^>]+content=["']([^"]*)["'][^>]*>/gi)]
    .map((match) => ({
      name: match[1] ?? '',
      content: match[2] ?? '',
    }))
    .filter((tag) => tag.name && tag.content);
}

function collectJsonLdBlocks(html: string): JsonLdArtifact[] {
  return [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)]
    .map((match) => {
      const raw = (match[1] ?? '').trim();
      return {
        raw,
        parsed: parseJson(raw),
      };
    })
    .filter((block) => block.raw.length > 0);
}

function collectTitle(html: string): string {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return match?.[1] ? stripTags(match[1]) : '';
}

/** Regex fallback used only when DOM parsing yields no images. */
function collectImagesViaRegex(html: string): PageImageArtifact[] {
  const images = [...html.matchAll(/<img\b[^>]*src=["']([^"']+)["'][^>]*>/gi)]
    .map((match) => {
      const tag = match[0] ?? '';
      const src = match[1]?.trim() ?? '';
      const altMatch = tag.match(/\balt=["']([^"']*)["']/i);
      return {
        src,
        alt: altMatch?.[1] ? stripTags(altMatch[1]) : undefined,
      };
    })
    .filter((image) => image.src.length > 0);

  const seen = new Set<string>();
  return images.filter((image) => {
    const key = `${image.src}::${image.alt ?? ''}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

export class PageArtifactCollector {
  constructor(private readonly pageClient: HtmlPageClient) {}

  async collect(url: string): Promise<PageArtifact> {
    const html = await this.pageClient.fetchHtml(url);
    const analysis = analyzeDom(html, url);

    const images = analysis.images.length > 0 ? analysis.images : collectImagesViaRegex(html);
    const hasRecordBlocks = analysis.recordBlocks.length > 0;
    const bodyText = hasRecordBlocks ? analysis.bodyText.slice(0, BODY_TEXT_CHARS_WITH_BLOCKS) : analysis.bodyText;

    const textBlocks: PageTextBlock[] = [...analysis.headings];
    if (bodyText) {
      textBlocks.push({ label: 'body_text', text: bodyText });
    }

    const artifact: PageArtifact = {
      url,
      html,
      title: collectTitle(html),
      metaTags: collectMetaTags(html),
      jsonLdBlocks: collectJsonLdBlocks(html),
      textBlocks,
      images,
    };

    if (hasRecordBlocks) {
      artifact.recordBlocks = analysis.recordBlocks;
      if (analysis.recordBlocksTruncated) {
        artifact.recordBlocksTruncated = true;
      }
    }

    return artifact;
  }
}
