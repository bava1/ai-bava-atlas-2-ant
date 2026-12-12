import type { Request, Response } from "express";

import type { Job } from "../../../shared/types/Job";
import { JobDetailExtractionService } from "../services/JobDetailExtractionService";
import { MAX_DETAIL_EXTRACTION_JOBS } from "../types";

interface ExtractDetailsRequestBody {
  jobs?: unknown;
}

class RequestValidationError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "RequestValidationError";
  }
}

export class JobDetailExtractionController {
  private readonly extractionService = new JobDetailExtractionService();

  public extract = async (
    req: Request<unknown, unknown, ExtractDetailsRequestBody>,
    res: Response,
  ): Promise<void> => {
    try {
      const jobs = this.parseJobs(req.body);
      const result = await this.extractionService.extractDetails(jobs);

      res.json(result);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Unable to extract selected job details";

      res
        .status(error instanceof RequestValidationError ? 400 : 500)
        .json({
          error:
            error instanceof RequestValidationError
              ? "Validation error"
              : "Detail extraction error",
          message,
        });
    }
  };

  private parseJobs(body: ExtractDetailsRequestBody): Job[] {
    if (body === null || typeof body !== "object") {
      throw new RequestValidationError("jobs is required");
    }

    if (!("jobs" in body)) {
      throw new RequestValidationError("jobs is required");
    }

    if (!Array.isArray(body.jobs)) {
      throw new RequestValidationError("jobs must be an array");
    }

    if (body.jobs.length === 0) {
      throw new RequestValidationError("jobs must not be empty");
    }

    if (body.jobs.length > MAX_DETAIL_EXTRACTION_JOBS) {
      throw new RequestValidationError(
        `jobs must contain at most ${MAX_DETAIL_EXTRACTION_JOBS} items`,
      );
    }

    return body.jobs.map((job, index) => this.parseJob(job, index));
  }

  private parseJob(job: unknown, index: number): Job {
    if (job === null || typeof job !== "object" || Array.isArray(job)) {
      throw new RequestValidationError(`jobs[${index}] must be an object`);
    }

    const payload = job as Partial<Record<keyof Job, unknown>>;

    if (typeof payload.url !== "string") {
      throw new RequestValidationError(`jobs[${index}].url must be a string`);
    }

    if (payload.url.trim() === "") {
      throw new RequestValidationError(
        `jobs[${index}].url must not be empty`,
      );
    }

    return {
      title: typeof payload.title === "string" ? payload.title : "",
      company: typeof payload.company === "string" ? payload.company : "",
      location: typeof payload.location === "string" ? payload.location : "",
      url: payload.url.trim(),
      page: typeof payload.page === "number" ? payload.page : 0,
      source: typeof payload.source === "string" ? payload.source : "jobs.cz",
    };
  }
}
