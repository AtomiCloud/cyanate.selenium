import type { HtmlPageClient } from '../../domain/interfaces/html-page-client.js';

export class StaticHtmlPageClient implements HtmlPageClient {
  constructor(private readonly htmlByUrl: Record<string, string>) {}

  async fetchHtml(url: string): Promise<string> {
    const html = this.htmlByUrl[url];
    if (!html) {
      throw new Error(`No fixture HTML registered for URL: ${url}`);
    }
    return html;
  }
}
