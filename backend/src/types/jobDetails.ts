import type { Job } from "../../../shared/types/Job";

export const MAX_DETAIL_EXTRACTION_JOBS = 20;

export type DetailExtractionStatus = "success" | "error";

export type DetailExtractionErrorCode =
  | "navigation_timeout"
  | "body_timeout"
  | "captcha_or_block"
  | "empty_text"
  | "unexpected_error";

export interface JobDetailExtractionRequestJob extends Job {}

export interface JobDetailExtractionItem {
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

export interface JobDetailExtractionResult {
  total: number;
  items: JobDetailExtractionItem[];
}
