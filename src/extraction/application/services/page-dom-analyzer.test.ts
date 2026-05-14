import { describe, expect, test } from 'bun:test';
import { analyzeDom, DOM_ANALYZER_LIMITS, resolveImageUrl } from './page-dom-analyzer.js';
import { parse } from 'node-html-parser';

const BASE = 'https://example.com/menu/orchids-cafe';

function img(html: string) {
  return parse(html).querySelector('img')!;
}

describe('resolveImageUrl', () => {
  test('resolves a relative src against the base URL', () => {
    expect(resolveImageUrl(img('<img src="/photos/dish.jpg">'), BASE)).toBe('https://example.com/photos/dish.jpg');
  });

  test('falls back to data-src when src is a data URI', () => {
    const el = img('<img src="data:image/gif;base64,R0lGOD" data-src="https://cdn.example.com/real.jpg">');
    expect(resolveImageUrl(el, BASE)).toBe('https://cdn.example.com/real.jpg');
  });

  test('picks the largest candidate from a srcset', () => {
    const el = img('<img srcset="https://cdn.example.com/s.jpg 100w, https://cdn.example.com/l.jpg 800w">');
    expect(resolveImageUrl(el, BASE)).toBe('https://cdn.example.com/l.jpg');
  });

  test('drops obvious spacer / placeholder images', () => {
    expect(resolveImageUrl(img('<img src="/assets/spacer.gif">'), BASE)).toBeUndefined();
    expect(resolveImageUrl(img('<img src="data:image/png;base64,iVBORw0KGgo=">'), BASE)).toBeUndefined();
    expect(resolveImageUrl(img('<img src="/x.gif" width="1" height="1">'), BASE)).toBeUndefined();
  });
});

describe('analyzeDom', () => {
  const menuHtml = `
    <html>
      <head><title>Orchids Cafe</title><script>var noise = 1;</script></head>
      <body>
        <h1>Orchids Cafe</h1>
        <section>
          <h2>Breakfast</h2>
          <ul class="menu-list">
            <li class="menu-card">
              <img src="/img/avocado-toast.jpg" alt="Avocado Toast">
              <h4>Avocado Toast</h4>
              <p>Sourdough, avocado, chili flakes</p>
              <span>$14.50</span>
            </li>
            <li class="menu-card">
              <img src="data:image/gif;base64,AAAA" data-src="https://cdn.example.com/eggs.jpg" alt="Eggs Benedict">
              <h4>Eggs Benedict</h4>
              <p>Poached eggs, hollandaise, English muffin</p>
              <span>$18.00</span>
            </li>
            <li class="menu-card">
              <h4>Granola Bowl</h4>
              <p>Yogurt, berries, house granola</p>
              <span>$11.00</span>
            </li>
          </ul>
        </section>
      </body>
    </html>
  `;

  test('detects repeated record blocks with their text, heading, and resolved images', () => {
    const analysis = analyzeDom(menuHtml, BASE);

    expect(analysis.recordBlocks).toHaveLength(3);
    expect(analysis.recordBlocksTruncated).toBe(false);

    const [first, second, third] = analysis.recordBlocks;
    expect(first?.heading).toBe('Breakfast');
    expect(first?.text).toContain('Avocado Toast');
    expect(first?.images).toEqual([{ url: 'https://example.com/img/avocado-toast.jpg', alt: 'Avocado Toast' }]);
    expect(second?.images).toEqual([{ url: 'https://cdn.example.com/eggs.jpg', alt: 'Eggs Benedict' }]);
    expect(third?.images).toEqual([]);
  });

  test('attaches context and nearest heading to page-level images', () => {
    const analysis = analyzeDom(menuHtml, BASE);

    expect(analysis.images).toHaveLength(2);
    const avocado = analysis.images.find((image) => image.url?.includes('avocado-toast'));
    expect(avocado?.context).toContain('Avocado Toast');
    expect(avocado?.context).toContain('14.50');
    expect(avocado?.nearestHeading).toBe('Breakfast');
  });

  test('excludes script text and exposes headings + body text', () => {
    const analysis = analyzeDom(menuHtml, BASE);

    expect(analysis.headings.map((heading) => heading.text)).toEqual(['Orchids Cafe', 'Breakfast']);
    expect(analysis.bodyText).toContain('Avocado Toast');
    expect(analysis.bodyText).not.toContain('var noise');
    expect(analysis.bodyText.length).toBeLessThanOrEqual(DOM_ANALYZER_LIMITS.maxBodyTextChars);
  });

  test('returns no record blocks when there is no repeated structure', () => {
    const html = '<html><body><h1>Title</h1><p>Some prose paragraph that stands alone.</p></body></html>';
    const analysis = analyzeDom(html, BASE);
    expect(analysis.recordBlocks).toEqual([]);
  });

  test('truncates record blocks beyond the cap and flags it', () => {
    const cards = Array.from(
      { length: DOM_ANALYZER_LIMITS.maxRecordBlocks + 5 },
      (_, index) => `<li class="row"><span>Item ${index}</span></li>`,
    ).join('');
    const analysis = analyzeDom(`<html><body><ul>${cards}</ul></body></html>`, BASE);
    expect(analysis.recordBlocks).toHaveLength(DOM_ANALYZER_LIMITS.maxRecordBlocks);
    expect(analysis.recordBlocksTruncated).toBe(true);
  });
});
