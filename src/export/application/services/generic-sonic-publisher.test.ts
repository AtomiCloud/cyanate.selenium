import { describe, expect, test, mock } from 'bun:test';
import { GenericSonicPublisher } from './generic-sonic-publisher.js';
import { SonicCmsClient } from '../../infrastructure/services/sonic-cms-client.js';
import type { ImageFetcher } from './media-ingestion-service.js';

const payload = {
  siteType: 'restaurant_menu',
  collection: {
    name: 'restaurant_menus',
    displayName: 'Restaurant Menus',
    description: 'Menus',
    schema: {
      type: 'object' as const,
      required: ['title'],
      properties: {
        title: { type: 'string' as const, required: true },
        slug: { type: 'slug' as const },
      },
    },
  },
  records: [
    {
      title: 'Orchids Cafe',
      slug: 'orchids-cafe',
    },
  ],
  provenance: {
    sourceUrl: 'https://example.com/menu',
  },
};

const menuItemPayload = {
  siteType: 'restaurant_menu',
  collection: {
    name: 'menu_items',
    displayName: 'Menu Items',
    description: 'Menu items',
    schema: {
      type: 'object' as const,
      required: ['title'],
      properties: {
        title: { type: 'string' as const, required: true },
        image: { type: 'media' as const },
      },
    },
  },
  records: [{ title: 'Avocado Toast', image: 'https://cdn.example.com/avocado.jpg' }],
  provenance: { sourceUrl: 'https://example.com/menu' },
};

describe('GenericSonicPublisher', () => {
  test('creates tenant collection and content when missing', async () => {
    const client = {
      getTenantCollectionByName: mock(async () => null),
      createTenantCollection: mock(async () => ({ id: 'col-1', name: 'restaurant_menus', display_name: 'Restaurant Menus' })),
      findContentBySlug: mock(async () => null),
      createContent: mock(async () => ({ id: 'content-1', title: 'Orchids Cafe', slug: 'orchids-cafe', status: 'draft', collectionId: 'col-1', data: {} })),
      updateContent: mock(async () => {
        throw new Error('should not update');
      }),
    } as unknown as SonicCmsClient;

    const publisher = new GenericSonicPublisher(client, {
      baseUrl: 'http://localhost:8787',
      apiToken: 'token',
    });

    const result = await publisher.publish(payload, { tenantId: 'tenant-1' });

    expect(result.createdCollection).toBe(true);
    expect(result.records[0]?.action).toBe('created');
  });

  test('reuses collection and updates existing content on rerun', async () => {
    const client = {
      getTenantCollectionByName: mock(async () => ({ id: 'col-1', name: 'restaurant_menus', display_name: 'Restaurant Menus' })),
      createTenantCollection: mock(async () => {
        throw new Error('should not create collection');
      }),
      findContentBySlug: mock(async () => ({ id: 'content-1', title: 'Orchids Cafe', slug: 'orchids-cafe', status: 'draft', collectionId: 'col-1', data: {} })),
      createContent: mock(async () => {
        throw new Error('should not create content');
      }),
      updateContent: mock(async () => ({ id: 'content-1', title: 'Orchids Cafe', slug: 'orchids-cafe', status: 'draft', collectionId: 'col-1', data: {} })),
    } as unknown as SonicCmsClient;

    const publisher = new GenericSonicPublisher(client, {
      baseUrl: 'http://localhost:8787',
      apiToken: 'token',
    });

    const result = await publisher.publish(payload, { tenantId: 'tenant-1' });

    expect(result.createdCollection).toBe(false);
    expect(result.records[0]?.action).toBe('updated');
  });

  test('re-hosts record image URLs on Sonic media before creating content', async () => {
    let createdData: Record<string, unknown> | undefined;
    let uploadCalls = 0;
    const client = {
      getTenantCollectionByName: mock(async () => null),
      createTenantCollection: mock(async () => ({ id: 'col-1', name: 'menu_items', display_name: 'Menu Items' })),
      findContentBySlug: mock(async () => null),
      createContent: mock(async (input: { data: Record<string, unknown> }) => {
        createdData = input.data;
        return { id: 'content-1', title: 'Avocado Toast', slug: 'avocado-toast', status: 'draft', collectionId: 'col-1', data: input.data };
      }),
      updateContent: mock(async () => {
        throw new Error('should not update');
      }),
      uploadMedia: mock(async () => {
        uploadCalls += 1;
        return { id: 'media-1', publicUrl: 'https://pub-bucket.r2.dev/tenant-1/ingested/1.jpg' };
      }),
    } as unknown as SonicCmsClient;
    const fetchImage: ImageFetcher = async () => ({ bytes: new Uint8Array([1, 2, 3]).buffer, contentType: 'image/jpeg' });

    const publisher = new GenericSonicPublisher(client, { baseUrl: 'http://localhost:8787', apiToken: 'token' }, fetchImage);
    const result = await publisher.publish(menuItemPayload, { tenantId: 'tenant-1' });

    expect(uploadCalls).toBe(1);
    expect(result.mediaUploaded).toBe(1);
    expect(result.mediaFailures).toEqual([]);
    expect(createdData?.image).toBe('https://pub-bucket.r2.dev/tenant-1/ingested/1.jpg');
  });

  test('skips media re-hosting when MEDIA_INGEST_ENABLED is false', async () => {
    const previous = process.env.MEDIA_INGEST_ENABLED;
    process.env.MEDIA_INGEST_ENABLED = 'false';
    try {
      let createdData: Record<string, unknown> | undefined;
      const client = {
        getTenantCollectionByName: mock(async () => null),
        createTenantCollection: mock(async () => ({ id: 'col-1', name: 'menu_items', display_name: 'Menu Items' })),
        findContentBySlug: mock(async () => null),
        createContent: mock(async (input: { data: Record<string, unknown> }) => {
          createdData = input.data;
          return { id: 'content-1', title: 'Avocado Toast', slug: 'avocado-toast', status: 'draft', collectionId: 'col-1', data: input.data };
        }),
        updateContent: mock(async () => {
          throw new Error('should not update');
        }),
        uploadMedia: mock(async () => {
          throw new Error('should not upload');
        }),
      } as unknown as SonicCmsClient;
      const fetchImage: ImageFetcher = async () => {
        throw new Error('should not fetch');
      };

      const publisher = new GenericSonicPublisher(client, { baseUrl: 'http://localhost:8787', apiToken: 'token' }, fetchImage);
      const result = await publisher.publish(menuItemPayload, { tenantId: 'tenant-1' });

      expect(result.mediaUploaded).toBe(0);
      expect(createdData?.image).toBe('https://cdn.example.com/avocado.jpg');
    } finally {
      if (previous === undefined) delete process.env.MEDIA_INGEST_ENABLED;
      else process.env.MEDIA_INGEST_ENABLED = previous;
    }
  });
});
