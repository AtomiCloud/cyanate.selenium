# cyanate.selenium

Generic ingestion and normalization platform for external sources such as websites, Yelp, LinkedIn, PDFs, and images.

## Principles

- SOLID-first service boundaries
- DDD bounded contexts
- deterministic extraction first
- LLM-assisted structuring only when needed
- programmatic validation and repair harness around every LLM stage

## Current Scope

This includes:

- bounded-context folder structure
- shared domain contracts and value objects
- LLM harness interfaces and retry loop
- DOM-aware page artifact collection (record blocks + per-image context)
- generic `collection + schema + records` extraction
- image re-hosting to Sonic R2 media
- tenant-scoped Sonic collection provisioning and content upsert

## Commands

```bash
bun install
bun run typecheck
bun test
```

## Yelp Menu Runs

Run the fixture-backed example:

```bash
bun src/index.ts
```

Run a live Yelp menu page with Playwright:

```bash
bun src/index.ts https://www.yelp.com/menu/orchids-cafe-san-francisco-5
```

This expects `playwright` to be installed and live network access to be available.

## Environment

Use `.env` for stable integration settings only:

```bash
SONIC_BASE_URL=
SONIC_API_TOKEN=
ANTHROPIC_API_KEY=
ANTHROPIC_AUTH_TOKEN=
SCHEMA_EXTRACTION_MODE=llm_first
PLAYWRIGHT_HEADLESS=true
```

Do not put `tenantId` or collection name in `.env`. Pass them at runtime instead:

```bash
bun src/index.ts https://www.yelp.com/menu/orchids-cafe-san-francisco-5 --tenant-id tenant_123
```

`--collection` is optional and intended only as a debug override when you need to force the tenant collection name.

`SCHEMA_EXTRACTION_MODE` supports:

- `llm_first`
- `llm_only`
- `deterministic_first`
- `deterministic_only`

If no mode is set, the CLI defaults to `llm_first` when Anthropic credentials are present and `deterministic_first` otherwise.

## Image Re-hosting

When publishing to Sonic, image/media URLs found on records (e.g. menu-item photos scraped from a
Yelp page) are downloaded and re-uploaded to the tenant's Sonic R2 media bucket via
`POST /api/media/upload`, and the record value is rewritten to the returned public URL. This is
controlled by:

- `MEDIA_INGEST_ENABLED` — set to `false` to skip re-hosting and keep the original source URLs.
- `MEDIA_INGEST_FOLDER` — Sonic media folder for uploaded images (default `ingested`).

Images that already live on Cloudflare R2 are reused as-is. Downloads that fail or return a
non-image content type are skipped; the original URL is kept and reported in `mediaFailures`.
