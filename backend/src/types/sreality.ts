export const SREALITY_MAX_PRICE_TO = 1_000_000_000;

export const SREALITY_LAYOUTS = ["1+kk", "1+1", "2+kk", "2+1"] as const;

export type SrealityLayout = (typeof SREALITY_LAYOUTS)[number];

export interface SrealitySearchPreviewRequest {
  priceTo: number;
}

export interface SrealityAppliedFilters {
  propertyType: "Byty";
  offerType: "Prodej";
  layouts: SrealityLayout[];
  priceTo: number;
}

export interface SrealityListing {
  title: string;
  price: string;
  location: string;
  url: string;
  page: number;
}

export type SrealityCollectionStatus = "complete" | "partial";

export type SrealityCollectionStoppedBy =
  | "no_next_page"
  | "safety_page_limit"
  | "pagination_cycle_detected"
  | "pagination_error";

export interface SrealityResultsScrapeResult {
  listings: SrealityListing[];
  pagesVisited: number;
  advertisementsSkipped: number;
  duplicatesRemoved: number;
  status: SrealityCollectionStatus;
  stoppedBy: SrealityCollectionStoppedBy;
  error?: string;
}

export interface SrealitySearchPreviewResult {
  source: "sreality.cz";
  reportedTotal: number;
  reportedTotalText: string;
  requestedUrl: string;
  resultUrl: string;
  pagesVisited: number;
  collectedTotal: number;
  listings: SrealityListing[];
  status: SrealityCollectionStatus;
  stoppedBy: SrealityCollectionStoppedBy;
  error?: string;
  filters: SrealityAppliedFilters;
  meta: {
    status: "success";
    checkedAt: string;
    advertisementsSkipped: number;
    duplicatesRemoved: number;
  };
}

export type SrealitySearchErrorCode =
  | "filter_page_timeout"
  | "filter_not_found"
  | "filter_state_failed"
  | "price_input_failed"
  | "result_count_timeout"
  | "result_count_parse_failed"
  | "search_submission_failed"
  | "result_page_timeout"
  | "result_parse_failed"
  | "pagination_failed"
  | "captcha_or_block"
  | "unexpected_error";

export class SrealitySearchError extends Error {
  public constructor(
    public readonly errorCode: SrealitySearchErrorCode,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "SrealitySearchError";
  }
}
