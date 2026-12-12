import type { NextFunction, Request, Response } from "express";
import {
  defaultJobsCzCategoryLocation,
  jobsCzCategories,
  jobsCzLocations,
} from "../../../shared/config/jobsCz";

import { CollectorService } from "../services/CollectorService";
import {
  normalizeJobsCzLocation,
  normalizeJobsCzRadius,
} from "../utils";
import {
  SAFETY_MAX_PAGES,
  type CategoryCollectInput,
  type CollectInput,
} from "../types/collector";

interface CollectRequestBody {
  maxPages?: unknown;
  searchUrl?: unknown;
  searchParams?: unknown;
  categorySearch?: unknown;
}

interface SearchParamsPayload {
  keyword?: unknown;
  location?: unknown;
  radius?: unknown;
}

interface CategorySearchPayload {
  categoryIds?: unknown;
  location?: unknown;
  radius?: unknown;
  maxPages?: unknown;
  mode?: unknown;
}

class RequestValidationError extends Error {}

export class CollectorController {
  public constructor(
    private readonly collectorService: CollectorService = new CollectorService(),
  ) {}

  public collect = async (
    req: Request<unknown, unknown, CollectRequestBody>,
    res: Response,
    _next: NextFunction,
  ): Promise<void> => {
    try {
      if (req.body === null || typeof req.body !== "object" || Array.isArray(req.body)) {
        throw new RequestValidationError("A JSON request object is required");
      }

      const result = req.body.categorySearch === undefined
        ? await this.collectorService.collect(this.parseCollectInput(req.body))
        : await this.collectorService.collectCategories(this.parseCategorySearch(req.body.categorySearch));

      res.json(result);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unable to collect jobs";
      const isValidationError =
        error instanceof RequestValidationError;

      res.status(isValidationError ? 400 : 500).json({
        error: isValidationError ? "Validation error" : "Collector error",
        message,
      });
    }
  };

  private parseCategorySearch(value: unknown): CategoryCollectInput {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      throw new RequestValidationError("categorySearch must be an object");
    }

    const { categoryIds, location, radius = 0, maxPages, mode = "limited" } = value as CategorySearchPayload;
    if (!Array.isArray(categoryIds) || categoryIds.length === 0) {
      throw new RequestValidationError("Select at least one Jobs.cz category");
    }

    const categories = [...new Set(categoryIds)].map((id) => {
      const category = jobsCzCategories.find((item) => item.id === id);
      if (!category) {
        throw new RequestValidationError("Unknown Jobs.cz category");
      }
      return category;
    });
    const locationId = location === undefined ? defaultJobsCzCategoryLocation : location;
    const selectedLocation = jobsCzLocations.find((item) => item.id === locationId);
    if (!selectedLocation) {
      throw new RequestValidationError("Unknown Jobs.cz location");
    }
    if (typeof radius !== "number" || !Number.isSafeInteger(radius) || radius < 0) {
      throw new RequestValidationError("radius must be a non-negative integer");
    }
    if (mode === "all") {
      return { categories, location: selectedLocation.id, radius, mode };
    }
    if (mode !== "limited") {
      throw new RequestValidationError("Category collection mode must be limited or all");
    }
    if (typeof maxPages !== "number" || !Number.isInteger(maxPages) || maxPages < 1 || maxPages > SAFETY_MAX_PAGES) {
      throw new RequestValidationError(`maxPages must be between 1 and ${SAFETY_MAX_PAGES}`);
    }

    return { categories, location: selectedLocation.id, radius, mode, maxPages };
  }

  private parseCollectInput(body: CollectRequestBody): CollectInput {
    if (body.searchParams !== undefined) {
      return this.parseSearchParamsMode(body.searchParams);
    }

    if (body.searchUrl !== undefined) {
      return this.parseLegacyMode(body.searchUrl, body.maxPages);
    }

    throw new RequestValidationError("Either searchUrl or searchParams is required");
  }

  private parseLegacyMode(searchUrl: unknown, maxPages: unknown): CollectInput {
    if (typeof searchUrl !== "string" || searchUrl.trim() === "") {
      throw new RequestValidationError("searchUrl is required");
    }

    const parsedMaxPages = this.parseOptionalPositiveNumber(maxPages);

    return {
      searchUrl: searchUrl.trim(),
      maxPages: parsedMaxPages,
      mode: "searchUrl",
      safetyMaxPages: SAFETY_MAX_PAGES,
    };
  }

  private parseSearchParamsMode(searchParams: unknown): CollectInput {
    if (searchParams === null || typeof searchParams !== "object") {
      throw new RequestValidationError("keyword is required");
    }

    const payload = searchParams as SearchParamsPayload;

    if (typeof payload.keyword !== "string" || payload.keyword.trim() === "") {
      throw new RequestValidationError("keyword is required");
    }

    if (
      payload.location !== undefined &&
      typeof payload.location !== "string"
    ) {
      throw new RequestValidationError("location must be a string");
    }

    const parsedRadius = this.parseOptionalNonNegativeNumber(payload.radius);
    const normalizedLocation = normalizeJobsCzLocation(payload.location);
    const normalizedRadius = normalizeJobsCzRadius(parsedRadius);

    return {
      searchUrl: "https://www.jobs.cz/",
      searchParams: {
        keyword: payload.keyword.trim(),
        location: normalizedLocation,
        radius: normalizedRadius,
      },
      mode: "searchParams",
      safetyMaxPages: SAFETY_MAX_PAGES,
    };
  }

  private parseOptionalPositiveNumber(value: unknown): number | undefined {
    if (value === undefined || value === null || value === "") {
      return undefined;
    }

    if (typeof value !== "number" || !Number.isFinite(value) || value < 1) {
      throw new RequestValidationError("maxPages must be a positive number");
    }

    return Math.trunc(value);
  }

  private parseOptionalNonNegativeNumber(value: unknown): number | undefined {
    if (value === undefined || value === null || value === "") {
      return undefined;
    }

    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
      throw new RequestValidationError("radius must be a non-negative number");
    }

    return Math.trunc(value);
  }
}
