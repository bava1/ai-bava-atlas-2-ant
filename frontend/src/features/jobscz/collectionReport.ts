import { getCollectCompletion, type CollectCompletion, type CollectMeta, type CollectStoppedBy } from "../../../../shared/types/CollectResult";

const completionLabels: Record<CollectCompletion, string> = {
  completed: "Completed",
  incomplete: "Incomplete",
  limit_reached: "Limit reached",
  unknown: "Unknown",
};

const paginationEndLabels: Record<CollectCompletion, string> = {
  completed: "Reached",
  incomplete: "Interrupted",
  limit_reached: "Interrupted",
  unknown: "Unknown",
};

function getPaginationEnd(completion: CollectCompletion, reason?: CollectStoppedBy): string {
  if (reason === "pagination_cycle_detected" || reason === "no_new_items") return "Interrupted";
  return paginationEndLabels[completion];
}

const reasonLabels: Record<CollectStoppedBy, string> = {
  empty_results: "Jobs.cz displayed an empty result page",
  no_next_page: "Reached the end of available pagination",
  categories_finished: "Pagination ended naturally for each selected category",
  max_pages: "Reached the selected page limit for a category",
  safety_max_pages: "Reached the total page limit in Limited mode",
  captcha_or_block: "Jobs.cz blocked or rate-limited the request",
  no_new_items: "The page contained no new vacancies",
  pagination_cycle_detected: "Pagination repeated a page or its results",
  pagination_unconfirmed: "A next page or the end of pagination could not be verified",
  navigation_error: "Could not open a results page",
  result_cards_timeout: "Result cards did not appear before the timeout",
  results_not_loaded: "Results could not be read",
  ui_search_failed: "Jobs.cz search failed",
  error: "Collection failed",
};

export function getCoverage(reported?: number, received?: number) {
  const percent = reported && received !== undefined ? (received / reported) * 100 : undefined;
  const formatted = percent === undefined ? "Unknown" : `${Number(percent.toFixed(2))}%`;
  return {
    label: formatted === "100%" && percent !== undefined && percent > 100
      ? `${received}/${reported} (>100%)`
      : formatted,
    warning: reported !== undefined && received !== undefined && received > reported
      ? "Collected count exceeds the Jobs.cz count"
      : undefined,
  };
}

function formatDuration(durationMs?: number): string {
  if (durationMs === undefined) return "Unknown";
  const seconds = durationMs / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  return `${Math.floor(seconds / 60)} min ${Math.floor(seconds % 60)} s`;
}

export function getCollectionReport(meta: CollectMeta | null, total: number) {
  const categories = meta?.categorySearch?.categories ?? [];
  const runs = new Map(meta?.categoryRuns?.map((run) => [run.categoryId, run]));
  const reported = categories.length > 1 ? undefined : meta?.reportedTotal;
  const completion = meta ? meta.completion ?? getCollectCompletion(meta.stoppedBy) : "unknown";
  const mode = meta?.categorySearch
    ? meta.categorySearch.mode === "all" ? "All" : `Limited · ${meta.categorySearch.maxPages ?? "Unknown"} page(s) per category`
    : meta?.mode === "searchParams" ? "Search by keyword"
      : meta?.mode === "searchUrl" ? "Search by URL" : "Unknown";
  return {
    categories,
    mode,
    reported,
    coverage: getCoverage(reported, total),
    completion: completionLabels[completion],
    paginationEnd: getPaginationEnd(completion, meta?.stoppedBy),
    totalPages: meta?.totalPages,
    reason: meta ? [reasonLabels[meta.stoppedBy], meta.errorMessage].filter(Boolean).join(" · ") : "Unknown",
    duration: formatDuration(meta?.durationMs),
    categoryRows: categories.map(({ id, name }) => {
      const run = runs.get(id);
      const completion = run?.completion ?? "incomplete";
      return {
        id,
        name,
        reported: run?.reportedTotal,
        received: run?.collectedTotal ?? 0,
        coverage: getCoverage(run?.reportedTotal, run?.collectedTotal),
        pagesVisited: run?.pagesVisited ?? 0,
        totalPages: run?.totalPages,
        completion: completionLabels[completion],
        paginationEnd: getPaginationEnd(completion, run?.stoppedBy),
        reason: run ? [reasonLabels[run.stoppedBy], run.errorMessage].filter(Boolean).join(" · ") : "Not started",
      };
    }),
  };
}
