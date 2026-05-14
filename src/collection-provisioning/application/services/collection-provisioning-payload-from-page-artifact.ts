import type { PageArtifact } from '../../../extraction/domain/entities/page-artifact.js';
import type { CollectionProvisioningPayload } from '../../domain/entities/collection-provisioning-payload.js';
import { RestaurantSnapshotFromPageArtifact } from '../../../restaurant/application/services/restaurant-snapshot-from-page-artifact.js';

export class CollectionProvisioningPayloadFromPageArtifact {
  private readonly restaurantSnapshot = new RestaurantSnapshotFromPageArtifact();

  create(artifact: PageArtifact): CollectionProvisioningPayload | null {
    const snapshot = this.restaurantSnapshot.create(artifact);
    if (!snapshot) {
      return null;
    }

    return {
      siteType: 'restaurant_menu',
      collection: {
        name: 'restaurant_menus',
        displayName: 'Restaurant Menus',
        description: 'Restaurant profiles and menus inferred from scraped page artifacts',
        schema: {
          type: 'object',
          required: ['title', 'restaurant_name', 'menus'],
          properties: {
            title: { type: 'string', title: 'Title', required: true },
            slug: { type: 'slug', title: 'Slug' },
            restaurant_name: { type: 'string', title: 'Restaurant Name', required: true },
            source_url: { type: 'url', title: 'Source URL' },
            source_type: { type: 'string', title: 'Source Type' },
            phone: { type: 'string', title: 'Phone' },
            website: { type: 'url', title: 'Website' },
            menus: {
              type: 'array',
              title: 'Menus',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string', title: 'Menu Title', required: true },
                  sections: {
                    type: 'array',
                    title: 'Sections',
                    items: {
                      type: 'object',
                      properties: {
                        title: { type: 'string', title: 'Section Title', required: true },
                        items: {
                          type: 'array',
                          title: 'Items',
                          items: {
                            type: 'object',
                            properties: {
                              name: { type: 'string', title: 'Name', required: true },
                              description: { type: 'textarea', title: 'Description' },
                              price: { type: 'number', title: 'Price' },
                              currency: { type: 'string', title: 'Currency' },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
            import_meta: { type: 'json', title: 'Import Metadata' },
          },
        },
      },
      records: [
        {
          title: snapshot.name.value,
          slug: snapshot.name.value,
          restaurant_name: snapshot.name.value,
          source_url: artifact.url,
          source_type: 'website',
          phone: snapshot.phone?.value ?? null,
          website: snapshot.website?.value ?? null,
          menus: snapshot.menus.map((menu) => ({
            title: menu.title.value,
            sections: menu.sections.map((section) => ({
              title: section.title.value,
              items: section.items.map((item) => ({
                name: item.name.value,
                description: item.description?.value ?? null,
                price: item.price?.value ?? null,
                currency: item.currency?.value ?? null,
              })),
            })),
          })),
          import_meta: {
            extractor: 'page-artifact-deterministic-fallback',
            source_url: artifact.url,
          },
        },
      ],
      provenance: {
        sourceUrl: artifact.url,
      },
    };
  }
}
