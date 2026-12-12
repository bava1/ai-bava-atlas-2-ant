import { SrealitySearchPreviewCollector } from "../collectors/sreality/SrealitySearchPreviewCollector";
import type { SrealitySearchPreviewResult } from "../types/sreality";

export class SrealitySearchPreviewService {
  public constructor(
    private readonly collector = new SrealitySearchPreviewCollector(),
  ) {}

  public search(priceTo: number): Promise<SrealitySearchPreviewResult> {
    return this.collector.collect(priceTo);
  }
}
