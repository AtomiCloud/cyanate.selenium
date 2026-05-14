import type {
  ProvisionableCollectionSchema,
  ProvisionableFieldSchema,
} from '../../../collection-provisioning/domain/entities/collection-provisioning-payload.js';

/** Minimal contract the media ingestion service needs from a CMS client. */
export interface MediaUploader {
  uploadMedia(input: {
    tenantId: string;
    bytes: ArrayBuffer;
    filename: string;
    contentType: string;
    folder?: string;
  }): Promise<{ id: string; publicUrl: string; thumbnailUrl?: string }>;
}

export interface ImageFetchResult {
  bytes: ArrayBuffer;
  contentType: string;
}

export type ImageFetcher = (url: string) => Promise<ImageFetchResult | null>;

export interface MediaRehostOptions {
  tenantId: string;
  folder?: string;
  /** Base URL of the CMS — used to skip re-hosting images that already live on it. */
  cmsBaseUrl?: string;
  maxBytes?: number;
}

export interface MediaRehostFailure {
  url: string;
  reason: string;
}

export interface MediaRehostResult {
  records: Array<Record<string, unknown>>;
  uploaded: number;
  reused: number;
  failures: MediaRehostFailure[];
}

const IMAGE_FIELD_NAME_RE = /(^|_)(image|images|photo|photos|thumbnail|thumb|picture|avatar|logo|cover|banner|hero|gallery)(_|$)/i;
const ALLOWED_IMAGE_CONTENT_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/svg+xml',
]);
const DEFAULT_MAX_BYTES = 25 * 1024 * 1024;
const EXTENSION_BY_CONTENT_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
};
const CONTENT_TYPE_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isImageFieldType(field: ProvisionableFieldSchema, fieldName: string): boolean {
  if (field.type === 'media' || field.type === 'file') return true;
  if ((field.type === 'url' || field.type === 'string') && IMAGE_FIELD_NAME_RE.test(fieldName)) return true;
  return false;
}

function schemaHasImageField(schema: ProvisionableCollectionSchema): boolean {
  const visit = (field: ProvisionableFieldSchema, name: string): boolean => {
    if (isImageFieldType(field, name)) return true;
    if (field.type === 'array' && field.items) return visit(field.items, name);
    if (field.type === 'object' && field.properties) {
      return Object.entries(field.properties).some(([key, sub]) => visit(sub, key));
    }
    return false;
  };
  return Object.entries(schema.properties).some(([key, field]) => visit(field, key));
}

function fileExtensionFromUrl(url: string): string | undefined {
  try {
    const pathname = new URL(url).pathname;
    const match = pathname.match(/\.([a-z0-9]{2,5})$/i);
    return match?.[1]?.toLowerCase();
  } catch {
    return undefined;
  }
}

function normalizeContentType(rawContentType: string, url: string): string | undefined {
  const base = rawContentType.split(';')[0]?.trim().toLowerCase() ?? '';
  if (ALLOWED_IMAGE_CONTENT_TYPES.has(base)) return base === 'image/jpg' ? 'image/jpeg' : base;
  // Fall back to the URL extension when the server is unhelpful (octet-stream, empty, etc.).
  const ext = fileExtensionFromUrl(url);
  if (ext && CONTENT_TYPE_BY_EXTENSION[ext]) return CONTENT_TYPE_BY_EXTENSION[ext];
  return undefined;
}

function buildFilename(url: string, contentType: string): string {
  const ext = EXTENSION_BY_CONTENT_TYPE[contentType] ?? 'jpg';
  let base = 'image';
  try {
    const last = new URL(url).pathname.split('/').filter(Boolean).pop();
    if (last) base = last.replace(/\.[a-z0-9]{2,5}$/i, '');
  } catch {
    // keep default
  }
  base = base.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 80);
  if (!base) base = 'image';
  return `${base}.${ext}`;
}

function hostOf(url: string): string | undefined {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return undefined;
  }
}

function isAlreadyHosted(url: string, cmsHost?: string): boolean {
  const host = hostOf(url);
  if (!host) return false;
  if (host.endsWith('.r2.dev') || host.includes('imagedelivery.net') || host.includes('r2.cloudflarestorage.com')) return true;
  if (cmsHost && host === cmsHost) return true;
  return false;
}

const defaultFetchImage: ImageFetcher = async (url) => {
  const response = await fetch(url, {
    redirect: 'follow',
    headers: {
      Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8,*/*;q=0.5',
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    },
  });
  if (!response.ok) return null;
  const contentType = response.headers.get('content-type') ?? '';
  const bytes = await response.arrayBuffer();
  return { bytes, contentType };
};

export class MediaIngestionService {
  constructor(
    private readonly uploader: MediaUploader,
    private readonly fetchImage: ImageFetcher = defaultFetchImage,
  ) {}

  async rehostRecordImages(
    records: Array<Record<string, unknown>>,
    schema: ProvisionableCollectionSchema,
    options: MediaRehostOptions,
  ): Promise<MediaRehostResult> {
    if (!schemaHasImageField(schema)) {
      return { records, uploaded: 0, reused: 0, failures: [] };
    }

    const cmsHost = options.cmsBaseUrl ? hostOf(options.cmsBaseUrl) : undefined;
    const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
    const cache = new Map<string, string | null>();
    const failures: MediaRehostFailure[] = [];
    let uploaded = 0;
    let reused = 0;

    const rehostUrl = async (sourceUrl: string): Promise<string | null> => {
      const value = sourceUrl.trim();
      if (!value) return null;
      const cached = cache.get(value);
      if (cached !== undefined) return cached;

      let resolved: string | null = null;
      try {
        if (!/^https?:\/\//i.test(value)) {
          failures.push({ url: value, reason: 'not an absolute http(s) URL' });
        } else if (isAlreadyHosted(value, cmsHost)) {
          resolved = value;
          reused += 1;
        } else {
          const fetched = await this.fetchImage(value);
          if (!fetched) {
            failures.push({ url: value, reason: 'image download failed' });
          } else if (fetched.bytes.byteLength === 0) {
            failures.push({ url: value, reason: 'image download was empty' });
          } else if (fetched.bytes.byteLength > maxBytes) {
            failures.push({ url: value, reason: `image exceeds ${maxBytes} bytes` });
          } else {
            const contentType = normalizeContentType(fetched.contentType, value);
            if (!contentType) {
              failures.push({ url: value, reason: `unsupported image content type "${fetched.contentType || 'unknown'}"` });
            } else {
              const upload = await this.uploader.uploadMedia({
                tenantId: options.tenantId,
                bytes: fetched.bytes,
                filename: buildFilename(value, contentType),
                contentType,
                folder: options.folder,
              });
              resolved = upload.publicUrl;
              uploaded += 1;
            }
          }
        }
      } catch (error) {
        failures.push({ url: value, reason: error instanceof Error ? error.message : 'unknown error' });
        resolved = null;
      }

      cache.set(value, resolved);
      return resolved;
    };

    const rewriteValue = async (
      value: unknown,
      field: ProvisionableFieldSchema,
      fieldName: string,
    ): Promise<unknown> => {
      if (value === null || value === undefined) return value;

      if (field.type === 'array') {
        if (!Array.isArray(value) || !field.items) return value;
        const out: unknown[] = [];
        for (const item of value) out.push(await rewriteValue(item, field.items, fieldName));
        return out;
      }

      if (field.type === 'object') {
        if (!isPlainObject(value)) return value;
        const out: Record<string, unknown> = { ...value };
        for (const [key, sub] of Object.entries(field.properties ?? {})) {
          out[key] = await rewriteValue(value[key], sub, key);
        }
        return out;
      }

      if (isImageFieldType(field, fieldName) && typeof value === 'string') {
        return (await rehostUrl(value)) ?? value;
      }
      return value;
    };

    const rewrittenRecords: Array<Record<string, unknown>> = [];
    for (const record of records) {
      const next: Record<string, unknown> = { ...record };
      for (const [fieldName, field] of Object.entries(schema.properties)) {
        next[fieldName] = await rewriteValue(record[fieldName], field, fieldName);
      }
      rewrittenRecords.push(next);
    }

    return { records: rewrittenRecords, uploaded, reused, failures };
  }
}
