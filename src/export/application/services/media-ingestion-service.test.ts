import { describe, expect, test } from 'bun:test';
import { MediaIngestionService, type ImageFetcher, type MediaUploader } from './media-ingestion-service.js';
import type { ProvisionableCollectionSchema } from '../../../collection-provisioning/domain/entities/collection-provisioning-payload.js';

const imageBytes = (): ArrayBuffer => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]).buffer;

const schema: ProvisionableCollectionSchema = {
  type: 'object',
  properties: {
    title: { type: 'string', required: true },
    image: { type: 'media' },
    gallery: { type: 'array', items: { type: 'media' } },
    details: {
      type: 'object',
      properties: {
        hero_image: { type: 'url' },
        note: { type: 'string' },
      },
    },
  },
};

function countingUploader(): { uploader: MediaUploader; calls: () => number } {
  let calls = 0;
  return {
    calls: () => calls,
    uploader: {
      async uploadMedia() {
        calls += 1;
        return { id: `m${calls}`, publicUrl: `https://pub-bucket.r2.dev/t1/ingested/${calls}.png` };
      },
    },
  };
}

describe('MediaIngestionService', () => {
  test('rehosts image fields (including nested + arrays) and reuses uploads for duplicate URLs', async () => {
    const fetchImage: ImageFetcher = async (url) =>
      url.startsWith('https://cdn.example.com/') ? { bytes: imageBytes(), contentType: 'image/png' } : null;
    const { uploader, calls } = countingUploader();
    const service = new MediaIngestionService(uploader, fetchImage);

    const result = await service.rehostRecordImages(
      [
        {
          title: 'Avocado Toast',
          image: 'https://cdn.example.com/a.png',
          gallery: ['https://cdn.example.com/a.png', 'https://cdn.example.com/b.png'],
          details: { hero_image: 'https://cdn.example.com/b.png', note: 'keep me' },
        },
      ],
      schema,
      { tenantId: 't1', folder: 'ingested', cmsBaseUrl: 'https://cms.example.com' },
    );

    expect(calls()).toBe(2); // a.png + b.png fetched/uploaded once each
    expect(result.uploaded).toBe(2);
    expect(result.failures).toEqual([]);
    expect(result.records[0]?.image).toBe('https://pub-bucket.r2.dev/t1/ingested/1.png');
    expect(result.records[0]?.gallery).toEqual([
      'https://pub-bucket.r2.dev/t1/ingested/1.png',
      'https://pub-bucket.r2.dev/t1/ingested/2.png',
    ]);
    const details = result.records[0]?.details as Record<string, unknown>;
    expect(details.hero_image).toBe('https://pub-bucket.r2.dev/t1/ingested/2.png');
    expect(details.note).toBe('keep me');
  });

  test('keeps the original URL and records a failure when an image cannot be re-hosted', async () => {
    const fetchImage: ImageFetcher = async (url) => {
      if (url.includes('good')) return { bytes: imageBytes(), contentType: 'image/jpeg' };
      if (url.includes('notanimage')) return { bytes: new TextEncoder().encode('<html></html>').buffer, contentType: 'text/html' };
      return null;
    };
    const { uploader, calls } = countingUploader();
    const service = new MediaIngestionService(uploader, fetchImage);

    const result = await service.rehostRecordImages(
      [
        { title: 'Good', image: 'https://cdn.example.com/good.jpg' },
        { title: 'Wrong type', image: 'https://cdn.example.com/notanimage' },
        { title: 'Missing', image: 'https://cdn.example.com/missing.jpg' },
        { title: 'Relative', image: '/local/path.jpg' },
      ],
      schema,
      { tenantId: 't1' },
    );

    expect(calls()).toBe(1);
    expect(result.uploaded).toBe(1);
    expect(result.records[0]?.image).toBe('https://pub-bucket.r2.dev/t1/ingested/1.png');
    expect(result.records[1]?.image).toBe('https://cdn.example.com/notanimage');
    expect(result.records[2]?.image).toBe('https://cdn.example.com/missing.jpg');
    expect(result.records[3]?.image).toBe('/local/path.jpg');
    expect(result.failures).toHaveLength(3);
    expect(result.failures.map((failure) => failure.url).sort()).toEqual([
      '/local/path.jpg',
      'https://cdn.example.com/missing.jpg',
      'https://cdn.example.com/notanimage',
    ]);
  });

  test('returns records untouched when the schema has no image fields', async () => {
    const fetchImage: ImageFetcher = async () => {
      throw new Error('should not fetch');
    };
    const { uploader } = countingUploader();
    const service = new MediaIngestionService(uploader, fetchImage);
    const plainSchema: ProvisionableCollectionSchema = {
      type: 'object',
      properties: { title: { type: 'string' }, body: { type: 'richtext' } },
    };
    const records = [{ title: 'A', body: 'hello' }];

    const result = await service.rehostRecordImages(records, plainSchema, { tenantId: 't1' });

    expect(result.uploaded).toBe(0);
    expect(result.records).toBe(records);
  });

  test('reuses images that already live on Cloudflare R2 without re-uploading', async () => {
    const fetchImage: ImageFetcher = async () => {
      throw new Error('should not fetch');
    };
    const uploader: MediaUploader = {
      async uploadMedia() {
        throw new Error('should not upload');
      },
    };
    const service = new MediaIngestionService(uploader, fetchImage);

    const result = await service.rehostRecordImages(
      [{ title: 'A', image: 'https://pub-mybucket.r2.dev/t1/ingested/x.png' }],
      schema,
      { tenantId: 't1', cmsBaseUrl: 'https://cms.example.com' },
    );

    expect(result.uploaded).toBe(0);
    expect(result.reused).toBe(1);
    expect(result.failures).toEqual([]);
    expect(result.records[0]?.image).toBe('https://pub-mybucket.r2.dev/t1/ingested/x.png');
  });
});
