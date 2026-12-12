import type { JobsCzCategory, JobsCzLocationId } from "../../../shared/config/jobsCz";
import type { CategoryCollectionMode, CollectMode } from "../../../shared/types/CollectResult";

export { maxJobsCzPages as SAFETY_MAX_PAGES } from "../../../shared/config/jobsCz";
export type { CollectMeta, CollectResult, CollectStoppedBy } from "../../../shared/types/CollectResult";

export interface JobsCzSearchParams {
  keyword: string;
  location: string;
  radius: number;
}

export interface CollectInput {
  searchUrl: string;
  searchParams?: JobsCzSearchParams;
  maxPages?: number;
  mode: Exclude<CollectMode, "categories">;
  safetyMaxPages?: number;
  categoryMode?: CategoryCollectionMode;
}

export type CategoryCollectInput = {
  categories: JobsCzCategory[];
  location: JobsCzLocationId;
  radius: number;
} & (
  | { mode: "limited"; maxPages: number }
  | { mode: "all"; maxPages?: never }
);
