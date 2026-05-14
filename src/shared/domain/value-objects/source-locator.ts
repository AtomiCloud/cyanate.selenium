export interface SourceLocatorProps {
  sourceId: string;
  pointer: string;
}

export class SourceLocator {
  private constructor(
    public readonly sourceId: string,
    public readonly pointer: string,
  ) {}

  static create(props: SourceLocatorProps): SourceLocator {
    if (!props.sourceId.trim()) {
      throw new Error('Source locator requires a sourceId');
    }
    if (!props.pointer.trim()) {
      throw new Error('Source locator requires a pointer');
    }

    return new SourceLocator(props.sourceId, props.pointer);
  }

  toString(): string {
    return `${this.sourceId}#${this.pointer}`;
  }
}
