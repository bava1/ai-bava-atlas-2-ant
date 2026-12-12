import { JobsCzCollector } from "../collectors/jobscz/JobsCzCollector";
import type { ICollector } from "../collectors/interfaces/ICollector";
import {
  SAFETY_MAX_PAGES,
  type CategoryCollectInput,
  type CollectInput,
  type CollectResult,
} from "../types/collector";
import { buildJobsCzCategoryUrl, normalizeJobsCzJobUrl } from "../utils/buildJobsCzSearchUrl";
import {
  getCollectCompletion,
  type CategoryCollectMeta,
  type CollectStoppedBy,
} from "../../../shared/types/CollectResult";
import { jobsCzLocations } from "../../../shared/config/jobsCz";
import type { Job } from "../../../shared/types/Job";

export class CollectorService {
  public constructor(
    private readonly collectors: readonly ICollector[] = [new JobsCzCollector()],
  ) {}

  public async collect(input: CollectInput): Promise<CollectResult> {
    const collector = this.collectors.find((item) =>
      item.supports(input.searchUrl),
    );

    if (!collector) {
      throw new Error("No collector available for the provided search URL");
    }

    return collector.collect(input);
  }

  public async collectCategories(input: CategoryCollectInput): Promise<CollectResult> {
    const startedAt = Date.now();
    const jobsByUrl = new Map<string, Job>();
    const categoryRuns: CategoryCollectMeta[] = [];
    let pagesVisited = 0;
    let lastPageUrl: string | undefined;
    let batchStop: CollectStoppedBy | undefined;

    for (const category of input.categories) {
      if (input.mode === "limited" && pagesVisited >= SAFETY_MAX_PAGES) {
        batchStop = "safety_max_pages";
        break;
      }

      const searchUrl = buildJobsCzCategoryUrl(category, input.location, input.radius);
      const categoryStartedAt = Date.now();
      try {
        const result = await this.collect({
          searchUrl,
          mode: "searchUrl",
          categoryMode: input.mode,
          maxPages: input.maxPages,
          safetyMaxPages: input.mode === "limited" ? SAFETY_MAX_PAGES - pagesVisited : undefined,
        });
        categoryRuns.push({
          ...result.meta,
          categoryId: category.id,
          categoryName: category.name,
          completion: result.meta.completion ?? getCollectCompletion(result.meta.stoppedBy),
          collectedTotal: result.total,
        });
        pagesVisited += result.meta.pagesVisited;
        lastPageUrl = result.meta.lastPageUrl ?? lastPageUrl;

        for (const job of result.items) {
          const url = normalizeJobsCzJobUrl(job.url);
          const existing = jobsByUrl.get(url);
          if (existing?.categories && !existing.categories.includes(category.name)) {
            existing.categories.push(category.name);
          } else if (!existing) {
            jobsByUrl.set(url, { ...job, url, categories: [category.name] });
          }
        }

        if (result.meta.stoppedBy === "captcha_or_block") {
          batchStop = "captcha_or_block";
          break;
        }
        if (result.meta.stoppedBy === "safety_max_pages" && result.meta.partial) {
          batchStop = "safety_max_pages";
          break;
        }
      } catch (error) {
        batchStop = "error";
        categoryRuns.push({
          searchUrl,
          categoryId: category.id,
          categoryName: category.name,
          pagesVisited: 0,
          collectedTotal: 0,
          stoppedBy: batchStop,
          completion: "incomplete",
          partial: true,
          errorCode: batchStop,
          errorMessage: error instanceof Error ? error.message : "Unable to collect jobs",
          durationMs: Date.now() - categoryStartedAt,
        });
        break;
      }
    }

    const skippedCategoryIds = input.categories
      .slice(categoryRuns.length)
      .map((category) => category.id);
    const items = [...jobsByUrl.values()];
    const decisiveRun = categoryRuns.find((run) => run.stoppedBy === batchStop)
      ?? categoryRuns.find((run) => run.completion === "incomplete")
      ?? categoryRuns.find((run) => run.completion === "limit_reached")
      ?? categoryRuns.find((run) => run.completion === "unknown")
      ?? (categoryRuns.length === 1 ? categoryRuns[0] : undefined);
    const stoppedBy = batchStop ?? decisiveRun?.stoppedBy ?? "categories_finished";
    const completion = getCollectCompletion(stoppedBy);
    const totalPages = categoryRuns.length === input.categories.length &&
      categoryRuns.every((run) => run.totalPages !== undefined)
      ? categoryRuns.reduce((sum, run) => sum + (run.totalPages ?? 0), 0)
      : undefined;
    return {
      source: "jobs.cz",
      total: items.length,
      items,
      meta: {
        mode: "categories",
        searchUrl: categoryRuns[0]?.searchUrl ?? "",
        pagesVisited,
        totalPages,
        stoppedBy,
        completion,
        partial: completion !== "completed",
        errorCode: decisiveRun?.errorCode,
        errorMessage: decisiveRun?.errorMessage,
        lastPageUrl,
        durationMs: Date.now() - startedAt,
        startedAt: new Date(startedAt).toISOString(),
        reportedTotal: input.categories.length === 1 ? categoryRuns[0]?.reportedTotal : undefined,
        location: jobsCzLocations.find(({ id }) => id === input.location)?.name,
        radiusKm: input.location === "all" ? undefined : input.radius,
        categoryRuns,
        skippedCategoryIds,
        categorySearch: {
          mode: input.mode,
          categories: input.categories.map(({ id, name }) => ({ id, name })),
          maxPages: input.maxPages,
        },
      },
    };
  }
}
