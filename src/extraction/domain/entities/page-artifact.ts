export interface PageArtifactMetaTag {
  name: string;
  content: string;
}

export interface JsonLdArtifact {
  raw: string;
  parsed: unknown;
}

export interface PageTextBlock {
  label: string;
  text: string;
}

export interface PageImageArtifact {
  /** Raw `src` attribute value as found in the HTML (may be relative or a placeholder). */
  src: string;
  alt?: string;
  /** Resolved absolute URL (handles lazy-load attributes and `srcset`). */
  url?: string;
  /** Trimmed text of the smallest meaningful enclosing element — i.e. the "card" the image sits in. */
  context?: string;
  /** Text of the nearest preceding heading, if any. */
  nearestHeading?: string;
}

export interface PageRecordBlockImage {
  url: string;
  alt?: string;
}

/** A repeated DOM substructure that likely corresponds to one content record (e.g. a menu-item card). */
export interface PageRecordBlock {
  index: number;
  heading?: string;
  text: string;
  images: PageRecordBlockImage[];
}

export interface PageArtifact {
  url: string;
  html: string;
  title: string;
  metaTags: PageArtifactMetaTag[];
  jsonLdBlocks: JsonLdArtifact[];
  textBlocks: PageTextBlock[];
  images: PageImageArtifact[];
  /** Detected repeated record-like blocks; omitted/empty when no obvious repeated structure exists. */
  recordBlocks?: PageRecordBlock[];
  /** True when `recordBlocks` was truncated to a cap. */
  recordBlocksTruncated?: boolean;
}
