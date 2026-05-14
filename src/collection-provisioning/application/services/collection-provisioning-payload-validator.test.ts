import { describe, expect, test } from 'bun:test';
import {
  CollectionProvisioningPayloadValidator,
  parseCollectionProvisioningPayload,
} from './collection-provisioning-payload-validator.js';

describe('CollectionProvisioningPayloadValidator', () => {
  test('normalizes collection and field names from parsed payloads', () => {
    const payload = parseCollectionProvisioningPayload({
      siteType: 'menu',
      collection: {
        name: 'Restaurant Menus',
        displayName: 'Restaurant Menus',
        schema: {
          type: 'object',
          properties: {
            Title: { type: 'string' },
            MenuItems: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  ItemName: { type: 'string', required: true },
                },
              },
            },
          },
        },
      },
      records: [
        {
          Title: 'Brunch Menu',
          MenuItems: [{ ItemName: 'Avocado Toast' }],
        },
      ],
      provenance: {
        sourceUrl: 'https://example.com/menu',
      },
    });

    expect(payload.collection.name).toBe('restaurant_menus');
    expect(payload.collection.schema.properties.menu_items).toBeDefined();
    expect(payload.records[0]?.menu_items).toBeDefined();
  });

  test('reports schema errors when a record does not match the inferred schema', () => {
    const validator = new CollectionProvisioningPayloadValidator();
    const result = validator.evaluate({
      siteType: 'menu',
      collection: {
        name: 'menus',
        displayName: 'Menus',
        schema: {
          type: 'object',
          required: ['title', 'price'],
          properties: {
            title: { type: 'string', required: true },
            price: { type: 'number', required: true },
          },
        },
      },
      records: [
        {
          title: 'Avocado Toast',
          price: '14.50',
        },
      ],
      provenance: {
        sourceUrl: 'https://example.com/menu',
      },
    });

    expect(result.accepted).toBe(false);
    expect(result.issues.some((issue) => issue.fieldPath === 'records[0].price')).toBe(true);
  });
});
