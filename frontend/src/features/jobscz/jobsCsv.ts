import type { Job } from "../../../../shared/types/Job";
import type { CollectMeta } from "../../../../shared/types/CollectResult";
import { getCollectionReport } from "./collectionReport";

const headers = ["title", "company", "location", "url", "page", "source", "category"];

function escapeCsvValue(value: string | number): string {
  const normalized = String(value).replace(/"/g, '""');
  return `"${normalized}"`;
}

export function createJobsCsv(items: readonly Job[], source: string, meta: CollectMeta | null): string {
  const report = getCollectionReport(meta, items.length);
  const info: (string | number)[][] = [
    ["Source", source],
    ["Collection started (UTC)", meta?.startedAt ?? "Unknown"],
    ["Categories", report.categories.map(({ name }) => name).join(", ") || "—"],
    ["Location", meta?.location ?? "Unknown"],
    ["Radius (km)", meta?.location === "All Czechia" ? "—" : meta?.radiusKm ?? "Unknown"],
    ["Collection mode", report.mode],
    ["Reported vacancies", report.reported ?? "Unknown"],
    ["Collected unique vacancies", items.length],
    ["Approximate coverage", report.coverage.label],
    ["Pages successfully processed", meta?.pagesVisited ?? "Unknown"],
    ["Total pages", report.totalPages ?? "Unknown"],
    ["Completion status", report.completion],
    ["Natural pagination end", report.paginationEnd],
    ["Stop reason", report.reason],
    ["Duration", report.duration],
  ];
  if (report.coverage.warning) info.push(["Warning", report.coverage.warning]);
  if (report.categoryRows.length > 1) {
    info.push(
      ["Reported total note", "Jobs.cz reports each category separately. Categories may overlap."],
      [],
      ["Category", "Reported", "Collected unique", "Approximate coverage", "Pages successfully processed",
        "Total pages", "Status", "Natural pagination end", "Stop reason", "Warning"],
      ...report.categoryRows.map((row) => [
        row.name, row.reported ?? "Unknown", row.received, row.coverage.label,
        row.pagesVisited, row.totalPages ?? "Unknown", row.completion, row.paginationEnd, row.reason,
        row.coverage.warning ?? "",
      ]),
    );
  }
  const rows = items.map((item) =>
    [
      item.title,
      item.company,
      item.location,
      item.url,
      item.page,
      item.source,
      item.categories?.join(", ") ?? "",
    ],
  );

  return `\uFEFF${[
    ...info.map((row) => row.map(escapeCsvValue).join(";")),
    "",
    headers.join(";"),
    ...rows.map((row) => row.map(escapeCsvValue).join(";")),
  ].join("\r\n")}`;
}
