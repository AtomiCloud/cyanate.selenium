import { HTMLElement, parse } from 'node-html-parser';
import type {
  PageImageArtifact,
  PageRecordBlock,
  PageRecordBlockImage,
  PageTextBlock,
} from '../../domain/entities/page-artifact.js';

export const DOM_ANALYZER_LIMITS = {
  /** Minimum text length for an ancestor element to be considered an image's "context" card. */
  minContextChars: 12,
  /** Maximum length of an image context string. */
  maxContextChars: 400,
  /** Minimum number of same-signature siblings to count as a repeated record group. */
  minGroupSize: 3,
  /** Maximum number of record blocks emitted (must exceed realistic record counts). */
  maxRecordBlocks: 100,
  /** Maximum length of a record block's text. */
  maxBlockChars: 700,
  /** Maximum length of the page-level body text blob. */
  maxBodyTextChars: 20_000,
} as const;

const STOP_TAGS = new Set(['BODY', 'HTML', 'MAIN', 'HEADER', 'FOOTER', 'NAV']);
const HEADING_RE = /^H[1-6]$/;

function isElement(node: unknown): node is HTMLElement {
  return node instanceof HTMLElement && typeof node.tagName === 'string' && node.tagName.length > 0;
}

function collapseWhitespace(value: string | undefined | null): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function elementText(el: HTMLElement): string {
  return collapseWhitespace(el.structuredText);
}

function elementChildren(el: HTMLElement): HTMLElement[] {
  return el.childNodes.filter(isElement);
}

function classSignature(el: HTMLElement): string {
  const classAttr = el.getAttribute('class') ?? '';
  const classes = classAttr.split(/\s+/).filter(Boolean).sort().join('.');
  return `${el.tagName}|${classes}`;
}

function pickFromSrcset(srcset: string): string | undefined {
  let best: { url: string; weight: number } | undefined;
  for (const entry of srcset.split(',')) {
    const parts = entry.trim().split(/\s+/);
    const url = parts[0]?.trim();
    if (!url) continue;
    const descriptor = parts[1]?.trim() ?? '';
    let weight = 1;
    const wMatch = descriptor.match(/^(\d+(?:\.\d+)?)w$/);
    const xMatch = descriptor.match(/^(\d+(?:\.\d+)?)x$/);
    if (wMatch) weight = Number.parseFloat(wMatch[1]!);
    else if (xMatch) weight = Number.parseFloat(xMatch[1]!) * 1000; // prefer w-based; bias x up a bit
    if (!best || weight > best.weight) best = { url, weight };
  }
  return best?.url;
}

const PLACEHOLDER_RE = /(^|[\/_-])(spacer|blank|pixel|1x1|transparent|placeholder|loading|empty)([._-]|$)/i;

function toAbsoluteUrl(candidate: string | undefined, baseUrl: string): string | undefined {
  if (!candidate) return undefined;
  const value = candidate.trim();
  if (!value || value.startsWith('data:')) return undefined;
  if (PLACEHOLDER_RE.test(value)) return undefined;
  try {
    const url = new URL(value, baseUrl);
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.href;
  } catch {
    return undefined;
  }
  return undefined;
}

export function resolveImageUrl(img: HTMLElement, baseUrl: string): string | undefined {
  const width = img.getAttribute('width');
  const height = img.getAttribute('height');
  if ((width === '0' || width === '1') && (height === '0' || height === '1')) return undefined;

  // 1. a real, non-placeholder `src` (already-resolved by the renderer)
  const directSrc = toAbsoluteUrl(img.getAttribute('src'), baseUrl);
  if (directSrc) return directSrc;

  // 2. best candidate from a srcset / lazy-srcset
  const srcset = img.getAttribute('srcset') ?? img.getAttribute('data-srcset') ?? img.getAttribute('data-lazy-srcset');
  if (srcset) {
    const fromSrcset = toAbsoluteUrl(pickFromSrcset(srcset), baseUrl);
    if (fromSrcset) return fromSrcset;
  }

  // 3. lazy-load attributes
  for (const attr of ['data-src', 'data-lazy-src', 'data-original', 'data-url', 'data-image', 'data-hi-res-src']) {
    const resolved = toAbsoluteUrl(img.getAttribute(attr), baseUrl);
    if (resolved) return resolved;
  }
  return undefined;
}

function imageAlt(img: HTMLElement): string | undefined {
  const alt = collapseWhitespace(img.getAttribute('alt'));
  return alt.length > 0 ? alt : undefined;
}

function dedupeBlockImages(images: PageRecordBlockImage[]): PageRecordBlockImage[] {
  const seen = new Set<string>();
  const result: PageRecordBlockImage[] = [];
  for (const image of images) {
    if (seen.has(image.url)) continue;
    seen.add(image.url);
    result.push(image);
  }
  return result;
}

function collectImagesIn(el: HTMLElement, baseUrl: string): PageRecordBlockImage[] {
  const images: PageRecordBlockImage[] = [];
  for (const img of el.querySelectorAll('img')) {
    const url = resolveImageUrl(img, baseUrl);
    if (!url) continue;
    images.push({ url, alt: imageAlt(img) });
  }
  return dedupeBlockImages(images);
}

function findNearestHeading(start: HTMLElement): string | undefined {
  let current: HTMLElement | null = start;
  while (current && isElement(current) && !STOP_TAGS.has(current.tagName)) {
    let sibling: HTMLElement | null = current.previousElementSibling ?? null;
    while (sibling && isElement(sibling)) {
      if (HEADING_RE.test(sibling.tagName)) {
        const text = elementText(sibling);
        if (text) return text;
      }
      // Descend into a previous sibling only when it is essentially just a heading wrapper
      // (e.g. <div class="section-header"><h2>...</h2></div>) — never into a sibling record card.
      const nested = sibling.querySelectorAll('h1, h2, h3, h4, h5, h6');
      if (nested.length > 0) {
        const heading = elementText(nested[nested.length - 1]!);
        if (heading && elementText(sibling).length <= heading.length + 8) {
          return heading;
        }
      }
      sibling = sibling.previousElementSibling ?? null;
    }
    current = (current.parentNode as HTMLElement | null) ?? null;
  }
  return undefined;
}

function findImageContext(img: HTMLElement): string | undefined {
  const ancestors: HTMLElement[] = [];
  let node: HTMLElement | null = (img.parentNode as HTMLElement | null) ?? null;
  while (node && isElement(node) && !STOP_TAGS.has(node.tagName)) {
    ancestors.push(node);
    node = (node.parentNode as HTMLElement | null) ?? null;
  }

  for (const ancestor of ancestors) {
    const text = elementText(ancestor);
    if (text.length >= DOM_ANALYZER_LIMITS.minContextChars && text.length <= DOM_ANALYZER_LIMITS.maxContextChars) {
      return text;
    }
  }
  for (const ancestor of ancestors) {
    const text = elementText(ancestor);
    if (text.length >= DOM_ANALYZER_LIMITS.minContextChars) {
      return text.slice(0, DOM_ANALYZER_LIMITS.maxContextChars);
    }
  }
  return undefined;
}

function collectImages(root: HTMLElement, baseUrl: string): PageImageArtifact[] {
  const seen = new Set<string>();
  const images: PageImageArtifact[] = [];
  for (const img of root.querySelectorAll('img')) {
    const url = resolveImageUrl(img, baseUrl);
    const src = (img.getAttribute('src') ?? '').trim();
    const key = url ?? src;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    images.push({
      src,
      alt: imageAlt(img),
      url,
      context: findImageContext(img),
      nearestHeading: findNearestHeading(img),
    });
  }
  return images;
}

interface RecordGroupCandidate {
  members: HTMLElement[];
  totalTextLength: number;
}

function detectRecordBlocks(
  root: HTMLElement,
  baseUrl: string,
): { blocks: PageRecordBlock[]; truncated: boolean } {
  let best: RecordGroupCandidate | undefined;

  const visit = (el: HTMLElement): void => {
    const children = elementChildren(el);
    if (children.length >= DOM_ANALYZER_LIMITS.minGroupSize) {
      const bySignature = new Map<string, HTMLElement[]>();
      for (const child of children) {
        const signature = classSignature(child);
        const existing = bySignature.get(signature);
        if (existing) existing.push(child);
        else bySignature.set(signature, [child]);
      }
      for (const members of bySignature.values()) {
        if (members.length < DOM_ANALYZER_LIMITS.minGroupSize) continue;
        const texts = members.map((member) => elementText(member));
        if (!texts.some((text) => text.length > 0)) continue;
        const totalTextLength = texts.reduce((sum, text) => sum + text.length, 0);
        if (
          !best ||
          members.length > best.members.length ||
          (members.length === best.members.length && totalTextLength > best.totalTextLength)
        ) {
          best = { members, totalTextLength };
        }
      }
    }
    for (const child of children) visit(child);
  };
  visit(root);

  if (!best) return { blocks: [], truncated: false };

  const allMembers = best.members;
  const truncated = allMembers.length > DOM_ANALYZER_LIMITS.maxRecordBlocks;
  const members = truncated ? allMembers.slice(0, DOM_ANALYZER_LIMITS.maxRecordBlocks) : allMembers;

  const blocks = members.map((member, index): PageRecordBlock => {
    const heading = findNearestHeading(member);
    const block: PageRecordBlock = {
      index,
      text: elementText(member).slice(0, DOM_ANALYZER_LIMITS.maxBlockChars),
      images: collectImagesIn(member, baseUrl),
    };
    if (heading) block.heading = heading;
    return block;
  });

  return { blocks, truncated };
}

function collectHeadings(root: HTMLElement): PageTextBlock[] {
  const blocks: PageTextBlock[] = [];
  let counter = 0;
  for (const heading of root.querySelectorAll('h1, h2, h3')) {
    const text = elementText(heading);
    if (!text) continue;
    counter += 1;
    blocks.push({ label: `heading_${counter}`, text });
  }
  return blocks;
}

function collectBodyText(root: HTMLElement): string {
  const body = root.querySelector('body') ?? root;
  return collapseWhitespace(body.structuredText).slice(0, DOM_ANALYZER_LIMITS.maxBodyTextChars);
}

export interface DomAnalysis {
  images: PageImageArtifact[];
  recordBlocks: PageRecordBlock[];
  recordBlocksTruncated: boolean;
  bodyText: string;
  headings: PageTextBlock[];
}

export function analyzeDom(html: string, baseUrl: string): DomAnalysis {
  const root = parse(html, { lowerCaseTagName: false, comment: false });
  for (const noise of root.querySelectorAll('script, style, template, link, meta')) {
    noise.remove();
  }

  const { blocks, truncated } = detectRecordBlocks(root, baseUrl);

  return {
    images: collectImages(root, baseUrl),
    recordBlocks: blocks,
    recordBlocksTruncated: truncated,
    bodyText: collectBodyText(root),
    headings: collectHeadings(root),
  };
}
