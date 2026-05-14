export type ProvisionableFieldType =
  | 'string'
  | 'number'
  | 'boolean'
  | 'date'
  | 'datetime'
  | 'email'
  | 'url'
  | 'richtext'
  | 'markdown'
  | 'mdxeditor'
  | 'easymde'
  | 'quill'
  | 'tinymce'
  | 'json'
  | 'array'
  | 'object'
  | 'reference'
  | 'media'
  | 'select'
  | 'multiselect'
  | 'checkbox'
  | 'radio'
  | 'textarea'
  | 'slug'
  | 'color'
  | 'file';

export interface ProvisionableFieldSchema {
  type: ProvisionableFieldType;
  title?: string;
  description?: string;
  required?: boolean;
  default?: unknown;
  placeholder?: string;
  helpText?: string;
  min?: number;
  max?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  enum?: string[];
  enumLabels?: string[];
  collection?: string | string[];
  items?: ProvisionableFieldSchema;
  itemTitle?: string;
  properties?: Record<string, ProvisionableFieldSchema>;
  format?: string;
  widget?: string;
}

export interface ProvisionableCollectionSchema {
  type: 'object';
  properties: Record<string, ProvisionableFieldSchema>;
  required?: string[];
}

export interface ProvisionableCollectionDefinition {
  name: string;
  displayName: string;
  description?: string;
  schema: ProvisionableCollectionSchema;
}

export interface CollectionProvisioningPayload {
  siteType: string;
  collection: ProvisionableCollectionDefinition;
  records: Array<Record<string, unknown>>;
  provenance: {
    sourceUrl: string;
  };
}
