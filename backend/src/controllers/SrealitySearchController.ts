import type { Request, Response } from "express";

import { SrealitySearchPreviewService } from "../services/SrealitySearchPreviewService";
import {
  SREALITY_MAX_PRICE_TO,
  SrealitySearchError,
} from "../types/sreality";

interface SrealitySearchRequestBody {
  priceTo?: unknown;
}

class RequestValidationError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "RequestValidationError";
  }
}

export class SrealitySearchController {
  public constructor(
    private readonly searchService = new SrealitySearchPreviewService(),
  ) {}

  public searchPreview = async (
    req: Request<unknown, unknown, SrealitySearchRequestBody>,
    res: Response,
  ): Promise<void> => {
    try {
      const priceTo = this.parsePriceTo(req.body);
      const result = await this.searchService.search(priceTo);
      res.json(result);
    } catch (error) {
      if (error instanceof RequestValidationError) {
        res.status(400).json({
          error: "Validation error",
          errorCode: "validation_error",
          message: error.message,
        });
        return;
      }

      const normalizedError =
        error instanceof SrealitySearchError
          ? error
          : new SrealitySearchError(
              "unexpected_error",
              "Unexpected error while checking Sreality search results",
            );

      res.status(500).json({
        error: "Sreality search preview failed",
        errorCode: normalizedError.errorCode,
        message: normalizedError.message,
        ...(normalizedError.details
          ? { details: normalizedError.details }
          : {}),
      });
    }
  };

  private parsePriceTo(body: SrealitySearchRequestBody): number {
    if (body === null || typeof body !== "object" || body.priceTo === undefined) {
      throw new RequestValidationError("priceTo is required");
    }

    if (
      typeof body.priceTo !== "number" ||
      !Number.isInteger(body.priceTo) ||
      body.priceTo <= 0
    ) {
      throw new RequestValidationError("priceTo must be a positive integer");
    }

    if (body.priceTo > SREALITY_MAX_PRICE_TO) {
      throw new RequestValidationError(
        `priceTo must not exceed ${SREALITY_MAX_PRICE_TO}`,
      );
    }

    return body.priceTo;
  }
}
