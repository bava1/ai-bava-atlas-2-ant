import type { Job } from "./Job";

export type CollectMode = "searchUrl" | "searchParams" | "categories";
export type CategoryCollectionMode = "limited" | "all";
export type CollectCompletion = "completed" | "incomplete" | "limit_reached" | "unknown";

export type CollectStoppedBy =
  | "empty_results"
  | "no_next_page"
  | "max_pages"
  | "safety_max_pages"
  | "captcha_or_block"
  | "no_new_items"
  | "pagination_cycle_detected"
  | "pagination_unconfirmed"
  | "navigation_error"
  | "result_cards_timeout"
  | "results_not_loaded"
  | "ui_search_failed"
  | "categories_finished"
  | "error";

export interface CollectRunMeta {
  searchUrl: string;
  pagesVisited: number;
  stoppedBy: CollectStoppedBy;
  partial: boolean;
  errorCode?: CollectStoppedBy;
  errorMessage?: string;
  lastPageUrl?: string;
  nextPageUrl?: string;
  durationMs?: number;
  reportedTotal?: number;
  totalPages?: number;
}

export interface CategoryCollectMeta extends CollectRunMeta {
  categoryId: string;
  categoryName: string;
  completion: CollectCompletion;
  collectedTotal: number;
}

export interface CollectMeta extends CollectRunMeta {
  mode: CollectMode;
  categoryRuns?: CategoryCollectMeta[];
  skippedCategoryIds?: string[];
  completion?: CollectCompletion;
  startedAt?: string;
  location?: string;
  radiusKm?: number;
  categorySearch?: {
    mode: CategoryCollectionMode;
    categories: { id: string; name: string }[];
    maxPages?: number;
  };
}

export function getCollectCompletion(reason: CollectStoppedBy): CollectCompletion {
  switch (reason) {
    case "empty_results":
    case "no_next_page":
    case "categories_finished":
      return "completed";
    case "max_pages":
      return "limit_reached";
    case "no_new_items":
    case "pagination_cycle_detected":
    case "pagination_unconfirmed":
      return "unknown";
    default:
      return "incomplete";
  }
}

export interface CollectResult {
  source: string;
  total: number;
  items: Job[];
  meta: CollectMeta;
}
