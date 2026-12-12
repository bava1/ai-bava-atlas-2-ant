export type { Job } from "../../../shared/types/Job";
export type {
  CollectMeta,
  CollectResult as CollectResponse,
  CollectStoppedBy,
} from "../../../shared/types/CollectResult";

export interface SearchHistoryResponse {
  items: string[];
}

export type DetailExtractionStatus = "success" | "error";

export type DetailExtractionErrorCode =
  | "navigation_timeout"
  | "body_timeout"
  | "captcha_or_block"
  | "empty_text"
  | "unexpected_error";

export interface DetailExtractionItem {
  title: string;
  company: string;
  location: string;
  originalUrl: string;
  finalUrl: string;
  source?: string;
  status: DetailExtractionStatus;
  detailText: string;
  errorCode?: DetailExtractionErrorCode;
  error?: string;
}

export interface DetailExtractionResponse {
  total: number;
  items: DetailExtractionItem[];
}
