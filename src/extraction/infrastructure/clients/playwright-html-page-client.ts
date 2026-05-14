import type { HtmlPageClient } from '../../domain/interfaces/html-page-client.js';

export class PlaywrightHtmlPageClient implements HtmlPageClient {
  constructor(
    private readonly options: {
      timeoutMs?: number;
      settleDelayMs?: number;
    } = {},
  ) {}

  async fetchHtml(url: string): Promise<string> {
    const { chromium } = await import('playwright');
    const browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
      userAgent: [
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
        'AppleWebKit/537.36 (KHTML, like Gecko)',
        'Chrome/124.0.0.0 Safari/537.36',
      ].join(' '),
      viewport: { width: 1440, height: 2200 },
      locale: 'en-US',
    });

    const page = await context.newPage();
    const timeoutMs = this.options.timeoutMs ?? 30_000;
    const settleDelayMs = this.options.settleDelayMs ?? 2_500;

    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
      try {
        await page.waitForLoadState('networkidle', { timeout: 10_000 });
      } catch {
        // Yelp can keep the network busy; use a small settle delay instead.
      }
      await page.waitForTimeout(settleDelayMs);
      return await page.content();
    } finally {
      await context.close();
      await browser.close();
    }
  }
}
