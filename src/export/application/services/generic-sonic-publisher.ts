import type { CollectionProvisioningPayload } from '../../../collection-provisioning/domain/entities/collection-provisioning-payload.js';
import type { SonicCmsConfig } from '../../domain/types/sonic-cms-config.js';
import { SonicCmsClient } from '../../infrastructure/services/sonic-cms-client.js';
import { CollectionProvisioningService } from './collection-provisioning-service.js';
import {
  MediaIngestionService,
  type ImageFetcher,
  type MediaRehostFailure,
} from './media-ingestion-service.js';

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function mediaIngestEnabled(): boolean {
  return process.env.MEDIA_INGEST_ENABLED?.trim().toLowerCase() !== 'false';
}

function mediaIngestFolder(): string {
  return process.env.MEDIA_INGEST_FOLDER?.trim() || 'ingested';
}

export interface GenericSonicPublishResult {
  collectionId: string;
  collectionName: string;
  createdCollection: boolean;
  records: Array<{
    action: 'created' | 'updated';
    contentId: string;
    slug: string;
    title: string;
  }>;
  mediaUploaded: number;
  mediaReused: number;
  mediaFailures: MediaRehostFailure[];
}

export class GenericSonicPublisher {
  private readonly provisioningService: CollectionProvisioningService;
  private readonly mediaIngestionService: MediaIngestionService;

  constructor(
    private readonly client: SonicCmsClient,
    private readonly _config: SonicCmsConfig,
    fetchImage?: ImageFetcher,
  ) {
    this.provisioningService = new CollectionProvisioningService(client);
    this.mediaIngestionService = new MediaIngestionService(client, fetchImage);
  }

  async publish(
    payload: CollectionProvisioningPayload,
    options: {
      tenantId: string;
      collectionNameOverride?: string;
    },
  ): Promise<GenericSonicPublishResult> {
    const { collection, created } = await this.provisioningService.ensureCollection(payload, options);

    let recordsToPublish = payload.records;
    let mediaUploaded = 0;
    let mediaReused = 0;
    let mediaFailures: MediaRehostFailure[] = [];
    if (mediaIngestEnabled()) {
      const rehosted = await this.mediaIngestionService.rehostRecordImages(payload.records, payload.collection.schema, {
        tenantId: options.tenantId,
        folder: mediaIngestFolder(),
        cmsBaseUrl: this._config.baseUrl,
      });
      recordsToPublish = rehosted.records;
      mediaUploaded = rehosted.uploaded;
      mediaReused = rehosted.reused;
      mediaFailures = rehosted.failures;
    }

    const records = [];

    for (const record of recordsToPublish) {
      const title = typeof record.title === 'string' && record.title.trim() ? record.title.trim() : 'Untitled';
      const slugSource = typeof record.slug === 'string' && record.slug.trim() ? record.slug : title;
      const slug = slugify(slugSource);
      const existing = await this.client.findContentBySlug(collection.name, slug, options.tenantId);

      if (existing) {
        const updated = await this.client.updateContent(existing.id, {
          tenantId: options.tenantId,
          title,
          slug,
          status: 'draft',
          data: record,
        });

        records.push({
          action: 'updated' as const,
          contentId: updated.id,
          slug: updated.slug,
          title,
        });
        continue;
      }

      const createdContent = await this.client.createContent({
        tenantId: options.tenantId,
        collectionId: collection.id,
        title,
        slug,
        status: 'draft',
        data: record,
      });

      records.push({
        action: 'created' as const,
        contentId: createdContent.id,
        slug: createdContent.slug,
        title,
      });
    }

    return {
      collectionId: collection.id,
      collectionName: collection.name,
      createdCollection: created,
      records,
      mediaUploaded,
      mediaReused,
      mediaFailures,
    };
  }
}
