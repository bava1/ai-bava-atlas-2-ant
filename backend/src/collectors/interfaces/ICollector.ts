import type { CollectInput, CollectResult } from "../../types/collector";

export interface ICollector {
  readonly source: string;
  collect(input: CollectInput): Promise<CollectResult>;
  supports(searchUrl: string): boolean;
}
