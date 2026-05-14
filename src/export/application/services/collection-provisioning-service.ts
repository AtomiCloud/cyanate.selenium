import type { CollectionProvisioningPayload } from '../../../collection-provisioning/domain/entities/collection-provisioning-payload.js';
import { normalizeCollectionName } from '../../../collection-provisioning/application/services/collection-provisioning-payload-validator.js';
import { SonicCmsClient, type SonicCollectionRecord } from '../../infrastructure/services/sonic-cms-client.js';

export class CollectionProvisioningService {
  constructor(private readonly client: SonicCmsClient) {}

  async ensureCollection(
    payload: CollectionProvisioningPayload,
    options: { tenantId: string; collectionNameOverride?: string },
  ): Promise<{ collection: SonicCollectionRecord; created: boolean }> {
    const requestedName = options.collectionNameOverride
      ? normalizeCollectionName(options.collectionNameOverride)
      : payload.collection.name;
    const existing = await this.client.getTenantCollectionByName(requestedName, options.tenantId);

    if (existing) {
      return {
        collection: existing,
        created: false,
      };
    }

    const created = await this.client.createTenantCollection({
      tenantId: options.tenantId,
      name: requestedName,
      displayName: payload.collection.displayName,
      description: payload.collection.description,
      schema: payload.collection.schema as unknown as Record<string, unknown>,
    });

    return {
      collection: created,
      created: true,
    };
  }
}
