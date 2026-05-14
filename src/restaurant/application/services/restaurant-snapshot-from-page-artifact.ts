import type { PageArtifact } from '../../../extraction/domain/entities/page-artifact.js';
import type { RestaurantSnapshot } from '../../domain/entities/restaurant-snapshot.js';
import { ConfidenceScore } from '../../../shared/domain/value-objects/confidence-score.js';
import { SourceLocator } from '../../../shared/domain/value-objects/source-locator.js';

interface JsonLdOffer {
  price?: string;
  priceCurrency?: string;
}

interface JsonLdMenuItem {
  '@type'?: string;
  name?: string;
  description?: string;
  offers?: JsonLdOffer;
}

interface JsonLdMenuSection {
  '@type'?: string;
  name?: string;
  hasMenuItem?: JsonLdMenuItem[];
}

interface JsonLdMenu {
  '@context'?: string;
  '@type'?: string;
  name?: string;
  hasMenuSection?: JsonLdMenuSection[];
}

function buildEvidence(sourceId: string, pointer: string, snippet: string, confidence = 0.98) {
  return [{
    sourceType: 'html' as const,
    locator: SourceLocator.create({ sourceId, pointer }),
    snippet,
    method: 'rule' as const,
    sourceConfidence: ConfidenceScore.create(confidence),
  }];
}

function normalizeRestaurantName(value: string): string {
  return value
    .replace(/\s+-\s+Menu\s+-.*$/i, '')
    .replace(/\s+-\s+Yelp$/i, '')
    .replace(/\s+Menu$/i, '')
    .trim();
}

function extractRestaurantName(artifact: PageArtifact): { value: string; pointer: string } | null {
  for (let i = 0; i < artifact.jsonLdBlocks.length; i += 1) {
    const parsed = artifact.jsonLdBlocks[i]?.parsed;
    const blocks = Array.isArray(parsed) ? parsed : [parsed];
    for (const block of blocks) {
      if (!block || typeof block !== 'object') continue;
      const menu = block as JsonLdMenu;
      if (menu['@type'] === 'Menu' && typeof menu.name === 'string' && menu.name.trim()) {
        return {
          value: normalizeRestaurantName(menu.name),
          pointer: `jsonld[${i}].name`,
        };
      }
    }
  }

  const description = artifact.metaTags.find((tag) => tag.name.toLowerCase() === 'description')?.content;
  const descriptionMatch = description?.match(/^Menu for ([^:]+)/i);
  if (descriptionMatch?.[1]) {
    return {
      value: normalizeRestaurantName(descriptionMatch[1]),
      pointer: 'meta.description',
    };
  }

  if (artifact.title) {
    return {
      value: normalizeRestaurantName(artifact.title),
      pointer: 'title',
    };
  }

  const heading = artifact.textBlocks.find((block) => block.label.startsWith('heading_') && block.text.trim());
  if (heading) {
    return {
      value: normalizeRestaurantName(heading.text),
      pointer: heading.label,
    };
  }

  return null;
}

export class RestaurantSnapshotFromPageArtifact {
  create(artifact: PageArtifact): RestaurantSnapshot | null {
    const restaurantName = extractRestaurantName(artifact);
    if (!restaurantName) {
      return null;
    }

    for (let i = 0; i < artifact.jsonLdBlocks.length; i += 1) {
      const parsed = artifact.jsonLdBlocks[i]?.parsed;
      const blocks = Array.isArray(parsed) ? parsed : [parsed];

      for (const block of blocks) {
        if (!block || typeof block !== 'object') continue;
        const menu = block as JsonLdMenu;
        if (menu['@type'] !== 'Menu' || !Array.isArray(menu.hasMenuSection) || menu.hasMenuSection.length === 0) {
          continue;
        }

        const sections = menu.hasMenuSection
          .map((section, sectionIndex) => {
            if (!section?.name || !Array.isArray(section.hasMenuItem) || section.hasMenuItem.length === 0) {
              return undefined;
            }

            const items = section.hasMenuItem
              .map((item, itemIndex) => {
                if (!item?.name) return undefined;

                const priceValue = item.offers?.price;
                const parsedPrice = priceValue !== undefined ? Number.parseFloat(priceValue) : undefined;
                const price = Number.isFinite(parsedPrice) ? parsedPrice : undefined;
                const currency = item.offers?.priceCurrency;
                const description = item.description?.trim() || undefined;
                const evidence = buildEvidence(
                  artifact.url,
                  `jsonld[${i}].hasMenuSection[${sectionIndex}].hasMenuItem[${itemIndex}]`,
                  [item.name, description, priceValue, currency].filter(Boolean).join(' | '),
                  0.99,
                );

                return {
                  name: { value: item.name, evidence },
                  description: description ? { value: description, evidence } : undefined,
                  price: price !== undefined ? { value: price, evidence } : undefined,
                  currency: currency ? { value: currency, evidence } : undefined,
                };
              })
              .filter((item): item is NonNullable<typeof item> => item !== undefined);

            if (items.length === 0) return undefined;

            return {
              title: {
                value: section.name,
                evidence: buildEvidence(
                  artifact.url,
                  `jsonld[${i}].hasMenuSection[${sectionIndex}].name`,
                  section.name,
                  0.99,
                ),
              },
              items,
            };
          })
          .filter((section): section is NonNullable<typeof section> => section !== undefined);

        if (sections.length === 0) continue;

        return {
          name: {
            value: restaurantName.value,
            evidence: buildEvidence(artifact.url, restaurantName.pointer, restaurantName.value, 0.99),
          },
          menus: [
            {
              title: {
                value: 'Yelp Menu',
                evidence: buildEvidence(artifact.url, `jsonld[${i}].name`, 'Yelp Menu', 0.99),
              },
              sections,
            },
          ],
        };
      }
    }

    return null;
  }
}
