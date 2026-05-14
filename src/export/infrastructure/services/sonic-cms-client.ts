import type { SonicCmsConfig } from '../../domain/types/sonic-cms-config.js';

interface SonicCollectionRecord {
  id: string;
  name: string;
  display_name: string;
  description?: string | null;
  tenant_id?: string | null;
}

interface SonicContentRecord {
  id: string;
  title: string;
  slug: string;
  status: string;
  collectionId: string;
  data: Record<string, unknown>;
}

export class SonicCmsClient {
  constructor(private readonly config: SonicCmsConfig) {}

  private buildHeaders(tenantId: string): HeadersInit {
    return {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${this.config.apiToken}`,
      'X-Tenant-Id': tenantId,
    };
  }

  private buildUrl(path: string): string {
    return new URL(path, this.config.baseUrl.endsWith('/') ? this.config.baseUrl : `${this.config.baseUrl}/`).toString();
  }

  async uploadMedia(input: {
    tenantId: string;
    bytes: ArrayBuffer;
    filename: string;
    contentType: string;
    folder?: string;
  }): Promise<{ id: string; publicUrl: string; thumbnailUrl?: string }> {
    const form = new FormData();
    form.append('file', new Blob([input.bytes], { type: input.contentType }), input.filename);
    if (input.folder) {
      form.append('folder', input.folder);
    }

    const response = await fetch(this.buildUrl('/api/media/upload'), {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${this.config.apiToken}`,
        'X-Tenant-Id': input.tenantId,
      },
      body: form,
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Failed to upload Sonic media: ${response.status} ${response.statusText} ${body}`);
    }

    const payload = await response.json() as {
      success?: boolean;
      file?: { id: string; publicUrl?: string; public_url?: string; thumbnailUrl?: string | null };
      error?: string;
    };
    const publicUrl = payload.file?.publicUrl ?? payload.file?.public_url;
    if (!payload.success || !payload.file?.id || !publicUrl) {
      throw new Error(`Sonic media upload returned an unexpected response: ${JSON.stringify(payload)}`);
    }
    return {
      id: payload.file.id,
      publicUrl,
      thumbnailUrl: payload.file.thumbnailUrl ?? undefined,
    };
  }

  async getCollectionByName(name: string, tenantId: string): Promise<SonicCollectionRecord> {
    const response = await fetch(this.buildUrl('/api/collections'), {
      headers: this.buildHeaders(tenantId),
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch Sonic collections: ${response.status} ${response.statusText}`);
    }

    const payload = await response.json() as { data?: SonicCollectionRecord[] };
    const collection = payload.data?.find((item) => item.name === name);
    if (!collection) {
      throw new Error(`Sonic collection "${name}" not found`);
    }
    return collection;
  }

  async getTenantCollectionByName(name: string, tenantId: string): Promise<SonicCollectionRecord | null> {
    const response = await fetch(this.buildUrl('/admin/api/collections'), {
      headers: this.buildHeaders(tenantId),
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch tenant Sonic collections: ${response.status} ${response.statusText}`);
    }

    const payload = await response.json() as { data?: SonicCollectionRecord[] };
    return payload.data?.find((item) => item.name === name) ?? null;
  }

  async createTenantCollection(input: {
    tenantId: string;
    name: string;
    displayName: string;
    description?: string;
    schema: Record<string, unknown>;
  }): Promise<SonicCollectionRecord> {
    const response = await fetch(this.buildUrl('/admin/api/collections'), {
      method: 'POST',
      headers: this.buildHeaders(input.tenantId),
      body: JSON.stringify({
        name: input.name,
        displayName: input.displayName,
        description: input.description,
        schema: input.schema,
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Failed to create Sonic collection: ${response.status} ${response.statusText} ${body}`);
    }

    const payload = await response.json() as SonicCollectionRecord & { displayName?: string };
    return {
      id: payload.id,
      name: payload.name,
      display_name: payload.display_name ?? payload.displayName ?? input.displayName,
      description: payload.description,
      tenant_id: payload.tenant_id,
    };
  }

  async findContentBySlug(collectionName: string, slug: string, tenantId: string): Promise<SonicContentRecord | null> {
    const where = encodeURIComponent(JSON.stringify({
      and: [
        {
          field: 'slug',
          operator: 'equals',
          value: slug,
        },
      ],
    }));
    const response = await fetch(
      this.buildUrl(`/api/content?collection=${encodeURIComponent(collectionName)}&where=${where}&limit=1`),
      { headers: this.buildHeaders(tenantId) },
    );

    if (!response.ok) {
      throw new Error(`Failed to query Sonic content: ${response.status} ${response.statusText}`);
    }

    const payload = await response.json() as { data?: SonicContentRecord[] };
    return payload.data?.find((item) => item.slug === slug) ?? null;
  }

  async createContent(input: {
    tenantId: string;
    collectionId: string;
    title: string;
    slug: string;
    status: 'draft' | 'published' | 'archived';
    data: Record<string, unknown>;
  }): Promise<SonicContentRecord> {
    const response = await fetch(this.buildUrl('/api/content'), {
      method: 'POST',
      headers: this.buildHeaders(input.tenantId),
      body: JSON.stringify({
        collectionId: input.collectionId,
        title: input.title,
        slug: input.slug,
        status: input.status,
        data: input.data,
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Failed to create Sonic content: ${response.status} ${response.statusText} ${body}`);
    }

    const payload = await response.json() as { data: SonicContentRecord };
    return payload.data;
  }

  async updateContent(contentId: string, input: {
    tenantId: string;
    title: string;
    slug: string;
    status: 'draft' | 'published' | 'archived';
    data: Record<string, unknown>;
  }): Promise<SonicContentRecord> {
    const response = await fetch(this.buildUrl(`/api/content/${contentId}`), {
      method: 'PUT',
      headers: this.buildHeaders(input.tenantId),
      body: JSON.stringify({
        title: input.title,
        slug: input.slug,
        status: input.status,
        data: input.data,
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Failed to update Sonic content: ${response.status} ${response.statusText} ${body}`);
    }

    const payload = await response.json() as { data: SonicContentRecord };
    return payload.data;
  }
}

export type { SonicCollectionRecord, SonicContentRecord };
