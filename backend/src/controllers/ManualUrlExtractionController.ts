import type { Request, Response } from "express";

import { ManualUrlExtractionService } from "../services/ManualUrlExtractionService";
import { MAX_DETAIL_EXTRACTION_JOBS } from "../types";

interface ExtractManualUrlsRequestBody {
  urls?: unknown;
}

class RequestValidationError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "RequestValidationError";
  }
}

export class ManualUrlExtractionController {
  private readonly manualUrlExtractionService = new ManualUrlExtractionService();

  public extract = async (
    req: Request<unknown, unknown, ExtractManualUrlsRequestBody>,
    res: Response,
  ): Promise<void> => {
    try {
      const urls = this.parseUrls(req.body);
      const result = await this.manualUrlExtractionService.extractUrls(urls);

      res.json(result);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Unable to extract details for manual URLs";

      res
        .status(error instanceof RequestValidationError ? 400 : 500)
        .json({
          error:
            error instanceof RequestValidationError
              ? "Validation error"
              : "Manual URL extraction error",
          message,
        });
    }
  };

  private parseUrls(body: ExtractManualUrlsRequestBody): string[] {
    if (body === null || typeof body !== "object") {
      throw new RequestValidationError("urls is required");
    }

    if (!("urls" in body)) {
      throw new RequestValidationError("urls is required");
    }

    if (!Array.isArray(body.urls)) {
      throw new RequestValidationError("urls must be an array");
    }

    const uniqueUrls: string[] = [];
    const seenUrls = new Set<string>();

    for (const [index, url] of body.urls.entries()) {
      if (typeof url !== "string") {
        throw new RequestValidationError(`urls[${index}] must be a string`);
      }

      const normalizedUrl = url.trim();

      if (normalizedUrl === "") {
        continue;
      }

      if (!this.isSupportedHttpUrl(normalizedUrl)) {
        throw new RequestValidationError(
          `urls[${index}] must start with http:// or https://`,
        );
      }

      if (!seenUrls.has(normalizedUrl)) {
        seenUrls.add(normalizedUrl);
        uniqueUrls.push(normalizedUrl);
      }
    }

    if (uniqueUrls.length === 0) {
      throw new RequestValidationError("urls must contain at least one valid URL");
    }

    if (uniqueUrls.length > MAX_DETAIL_EXTRACTION_JOBS) {
      throw new RequestValidationError(
        `urls must contain at most ${MAX_DETAIL_EXTRACTION_JOBS} items`,
      );
    }

    return uniqueUrls;
  }

  private isSupportedHttpUrl(value: string): boolean {
    try {
      const url = new URL(value);

      return url.protocol === "http:" || url.protocol === "https:";
    } catch {
      return false;
    }
  }
}
