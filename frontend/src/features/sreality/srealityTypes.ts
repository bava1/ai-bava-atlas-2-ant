export const SREALITY_MAX_PRICE_TO = 1_000_000_000;

export interface SrealitySearchPreviewRequest {
  priceTo: number;
}

export interface SrealitySearchPreviewResponse {
  source: "sreality.cz";
  reportedTotal: number;
  reportedTotalText: string;
  requestedUrl: string;
  resultUrl: string;
  pagesVisited: number;
  collectedTotal: number;
  status: "complete" | "partial";
  stoppedBy:
    | "no_next_page"
    | "safety_page_limit"
    | "pagination_cycle_detected"
    | "pagination_error";
  error?: string;
  listings: Array<{
    title: string;
    price: string;
    location: string;
    url: string;
    page: number;
  }>;
  filters: {
    propertyType: "Byty";
    offerType: "Prodej";
    layouts: string[];
    priceTo: number;
  };
  meta: {
    status: "success";
    checkedAt: string;
    advertisementsSkipped: number;
    duplicatesRemoved: number;
  };
}

export interface SrealityApiError {
  error?: string;
  errorCode?: string;
  message?: string;
  details?: Record<string, unknown>;
}
