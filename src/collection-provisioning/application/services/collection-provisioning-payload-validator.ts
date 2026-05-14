import type {
  CollectionProvisioningPayload,
  ProvisionableCollectionDefinition,
  ProvisionableCollectionSchema,
  ProvisionableFieldSchema,
  ProvisionableFieldType,
} from '../../domain/entities/collection-provisioning-payload.js';
import type { StageEvaluator } from '../../../llm-harness/domain/interfaces/stage-evaluator.js';
import type { StageValidationResult } from '../../../llm-harness/domain/types/stage-validation-result.js';
import type { ValidationIssue } from '../../../shared/domain/types/validation-issue.js';

const SUPPORTED_FIELD_TYPES = new Set<ProvisionableFieldType>([
  'string',
  'number',
  'boolean',
  'date',
  'datetime',
  'email',
  'url',
  'richtext',
  'markdown',
  'mdxeditor',
  'easymde',
  'quill',
  'tinymce',
  'json',
  'array',
  'object',
  'reference',
  'media',
  'select',
  'multiselect',
  'checkbox',
  'radio',
  'textarea',
  'slug',
  'color',
  'file',
]);

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringLikeField(type: ProvisionableFieldType): boolean {
  return !['number', 'boolean', 'json', 'array', 'object', 'checkbox', 'multiselect'].includes(type);
}

function toTitleCase(value: string): string {
  return value
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function normalizeCollectionName(value: string): string {
  const normalized = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');

  if (!normalized) {
    throw new Error('Collection name cannot be empty after normalization');
  }

  return /^[a-z]/.test(normalized) ? normalized : `collection_${normalized}`;
}

export function normalizeFieldName(value: string): string {
  const normalized = value
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');

  if (!normalized) {
    throw new Error('Field name cannot be empty after normalization');
  }

  return /^[a-z]/.test(normalized) ? normalized : `field_${normalized}`;
}

function normalizeFieldSchema(value: unknown, fieldPath: string): ProvisionableFieldSchema {
  if (!isObject(value)) {
    throw new Error(`${fieldPath} must be an object`);
  }

  const fieldType = value.type;
  if (typeof fieldType !== 'string' || !SUPPORTED_FIELD_TYPES.has(fieldType as ProvisionableFieldType)) {
    throw new Error(`${fieldPath}.type is unsupported`);
  }

  const normalized: ProvisionableFieldSchema = {
    type: fieldType as ProvisionableFieldType,
  };

  const passthroughKeys = [
    'title',
    'description',
    'required',
    'default',
    'placeholder',
    'helpText',
    'min',
    'max',
    'minLength',
    'maxLength',
    'pattern',
    'enum',
    'enumLabels',
    'collection',
    'itemTitle',
    'format',
    'widget',
  ] as const;

  for (const key of passthroughKeys) {
    if (value[key] !== undefined) {
      (normalized as unknown as Record<string, unknown>)[key] = value[key];
    }
  }

  if (normalized.type === 'array' && value.items !== undefined) {
    normalized.items = normalizeFieldSchema(value.items, `${fieldPath}.items`);
  }

  if (normalized.type === 'object') {
    const properties = isObject(value.properties) ? value.properties : {};
    normalized.properties = Object.fromEntries(
      Object.entries(properties).map(([key, propertyValue]) => [
        normalizeFieldName(key),
        normalizeFieldSchema(propertyValue, `${fieldPath}.properties.${key}`),
      ]),
    );
  }

  return normalized;
}

function normalizeCollectionSchema(value: unknown): ProvisionableCollectionSchema {
  if (!isObject(value)) {
    throw new Error('collection.schema must be an object');
  }

  if (value.type !== 'object') {
    throw new Error('collection.schema.type must be "object"');
  }

  if (!isObject(value.properties)) {
    throw new Error('collection.schema.properties must be an object');
  }

  const properties = Object.fromEntries(
    Object.entries(value.properties).map(([key, propertyValue]) => [
      normalizeFieldName(key),
      normalizeFieldSchema(propertyValue, `collection.schema.properties.${key}`),
    ]),
  );

  if (!properties.title) {
    properties.title = { type: 'string', title: 'Title', required: true };
  }

  const required = Array.isArray(value.required)
    ? Array.from(new Set(value.required
      .filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0)
      .map((entry) => normalizeFieldName(entry))
      .filter((entry) => properties[entry])))
    : [];

  if (!required.includes('title')) {
    required.push('title');
  }

  return {
    type: 'object',
    properties,
    required,
  };
}

function normalizeCollectionDefinition(value: unknown): ProvisionableCollectionDefinition {
  if (!isObject(value)) {
    throw new Error('collection must be an object');
  }

  if (typeof value.name !== 'string' || !value.name.trim()) {
    throw new Error('collection.name is required');
  }

  const name = normalizeCollectionName(value.name);
  const displayName = typeof value.displayName === 'string' && value.displayName.trim()
    ? value.displayName.trim()
    : toTitleCase(name);

  return {
    name,
    displayName,
    description: typeof value.description === 'string' && value.description.trim()
      ? value.description.trim()
      : undefined,
    schema: normalizeCollectionSchema(value.schema),
  };
}

function validateFieldValue(field: ProvisionableFieldSchema, value: unknown, fieldPath: string): ValidationIssue[] {
  if (value === undefined || value === null) {
    return [];
  }

  if (field.type === 'number' && (typeof value !== 'number' || !Number.isFinite(value))) {
    return [{ code: 'schema_invalid', severity: 'error', fieldPath, message: 'Expected a finite number' }];
  }

  if ((field.type === 'boolean' || field.type === 'checkbox') && typeof value !== 'boolean') {
    return [{ code: 'schema_invalid', severity: 'error', fieldPath, message: 'Expected a boolean value' }];
  }

  if (field.type === 'multiselect') {
    if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
      return [{ code: 'schema_invalid', severity: 'error', fieldPath, message: 'Expected an array of strings' }];
    }
    return [];
  }

  if (field.type === 'array') {
    if (!Array.isArray(value)) {
      return [{ code: 'schema_invalid', severity: 'error', fieldPath, message: 'Expected an array value' }];
    }

    if (!field.items) {
      return [];
    }

    return value.flatMap((item, index) => validateFieldValue(field.items as ProvisionableFieldSchema, item, `${fieldPath}[${index}]`));
  }

  if (field.type === 'object') {
    if (!isObject(value)) {
      return [{ code: 'schema_invalid', severity: 'error', fieldPath, message: 'Expected an object value' }];
    }

    const objectIssues: ValidationIssue[] = [];
    for (const [propertyName, propertySchema] of Object.entries(field.properties ?? {})) {
      const propertyValue = value[propertyName];
      if ((propertySchema.required || false) && (propertyValue === undefined || propertyValue === null)) {
        objectIssues.push({
          code: 'schema_invalid',
          severity: 'error',
          fieldPath: `${fieldPath}.${propertyName}`,
          message: 'Missing required object field',
        });
        continue;
      }

      objectIssues.push(...validateFieldValue(propertySchema, propertyValue, `${fieldPath}.${propertyName}`));
    }

    return objectIssues;
  }

  if (field.enum && typeof value === 'string' && !field.enum.includes(value)) {
    return [{ code: 'schema_invalid', severity: 'error', fieldPath, message: `Value must be one of: ${field.enum.join(', ')}` }];
  }

  if (field.type === 'json') {
    return [];
  }

  if (isStringLikeField(field.type) && typeof value !== 'string') {
    return [{ code: 'schema_invalid', severity: 'error', fieldPath, message: 'Expected a string value' }];
  }

  return [];
}

export function parseCollectionProvisioningPayload(value: unknown): CollectionProvisioningPayload {
  if (!isObject(value)) {
    throw new Error('Payload must be an object');
  }

  if (typeof value.siteType !== 'string' || !value.siteType.trim()) {
    throw new Error('siteType is required');
  }

  const collection = normalizeCollectionDefinition(value.collection);

  if (!Array.isArray(value.records) || value.records.length === 0) {
    throw new Error('records must be a non-empty array');
  }

  if (!isObject(value.provenance) || typeof value.provenance.sourceUrl !== 'string') {
    throw new Error('provenance.sourceUrl is required');
  }

  new URL(value.provenance.sourceUrl);

  const records = value.records.map((record, index) => {
    if (!isObject(record)) {
      throw new Error(`records[${index}] must be an object`);
    }

    const normalizedRecord = Object.fromEntries(
      Object.entries(record).map(([key, entryValue]) => [normalizeFieldName(key), entryValue]),
    );

    if (typeof normalizedRecord.title !== 'string' || !normalizedRecord.title.trim()) {
      throw new Error(`records[${index}].title is required`);
    }

    return normalizedRecord;
  });

  return {
    siteType: value.siteType.trim(),
    collection,
    records,
    provenance: {
      sourceUrl: value.provenance.sourceUrl,
    },
  };
}

export class CollectionProvisioningPayloadValidator implements StageEvaluator<CollectionProvisioningPayload> {
  evaluate(output: CollectionProvisioningPayload): StageValidationResult {
    const issues: ValidationIssue[] = [];

    try {
      new URL(output.provenance.sourceUrl);
    } catch {
      issues.push({
        code: 'missing_provenance',
        severity: 'error',
        fieldPath: 'provenance.sourceUrl',
        message: 'A valid provenance.sourceUrl is required',
      });
    }

    if (!output.collection.name) {
      issues.push({
        code: 'schema_invalid',
        severity: 'error',
        fieldPath: 'collection.name',
        message: 'Collection name is required',
      });
    }

    const schema = output.collection.schema;
    if (schema.type !== 'object') {
      issues.push({
        code: 'schema_invalid',
        severity: 'error',
        fieldPath: 'collection.schema.type',
        message: 'Collection schema must be an object',
      });
    }

    for (const [fieldName, fieldSchema] of Object.entries(schema.properties)) {
      if (!SUPPORTED_FIELD_TYPES.has(fieldSchema.type)) {
        issues.push({
          code: 'schema_invalid',
          severity: 'error',
          fieldPath: `collection.schema.properties.${fieldName}.type`,
          message: `Unsupported field type "${fieldSchema.type}"`,
        });
      }
    }

    const requiredFields = new Set(schema.required ?? []);
    for (const requiredField of requiredFields) {
      if (!schema.properties[requiredField]) {
        issues.push({
          code: 'schema_invalid',
          severity: 'error',
          fieldPath: `collection.schema.required.${requiredField}`,
          message: 'Required field is missing from schema.properties',
        });
      }
    }

    output.records.forEach((record, recordIndex) => {
      for (const requiredField of requiredFields) {
        if (record[requiredField] === undefined || record[requiredField] === null) {
          issues.push({
            code: 'schema_invalid',
            severity: 'error',
            fieldPath: `records[${recordIndex}].${requiredField}`,
            message: 'Record is missing a required field',
          });
        }
      }

      for (const [fieldName, fieldSchema] of Object.entries(schema.properties)) {
        issues.push(...validateFieldValue(fieldSchema, record[fieldName], `records[${recordIndex}].${fieldName}`));
      }
    });

    return {
      accepted: issues.every((issue) => issue.severity !== 'error'),
      issues,
    };
  }
}
