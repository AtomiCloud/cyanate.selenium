export interface HtmlPageClient {
  fetchHtml(url: string): Promise<string>;
}
