import type { JobsCzCategory, JobsCzLocationId } from "../../../shared/config/jobsCz";

const DEFAULT_LOCATION = "Praha";
const DEFAULT_RADIUS = 0;
const JOBS_CZ_BASE_URL = "https://www.jobs.cz/";

export interface JobsCzSearchParamsInput {
  keyword: string;
  location?: string;
  radius?: number;
}

export function normalizeJobsCzLocation(location?: string): string {
  const trimmedLocation = location?.trim() ?? "";

  return trimmedLocation === "" ? DEFAULT_LOCATION : trimmedLocation;
}

export function normalizeJobsCzRadius(radius?: number): number {
  if (typeof radius !== "number" || Number.isNaN(radius) || radius < 0) {
    return DEFAULT_RADIUS;
  }

  return Math.trunc(radius);
}

export function buildJobsCzSearchUrl({
  keyword,
  location,
  radius,
}: JobsCzSearchParamsInput): string {
  const normalizedKeyword = keyword.trim();

  if (normalizedKeyword === "") {
    throw new Error("keyword is required");
  }

  const normalizedLocation = normalizeJobsCzLocation(location);
  const normalizedRadius = normalizeJobsCzRadius(radius);
  const encodedLocation = encodeURIComponent(normalizedLocation.toLowerCase());
  const encodedKeyword = encodeURIComponent(normalizedKeyword);

  return `${JOBS_CZ_BASE_URL}prace/${encodedLocation}/?q[]=${encodedKeyword}&locality[radius]=${normalizedRadius}`;
}

export function buildJobsCzCategoryUrl(
  category: JobsCzCategory,
  location: JobsCzLocationId,
  radius: number,
): string {
  const url = new URL(category.url);
  if (location !== "all") {
    url.pathname = `/prace/${location}/`;
    url.searchParams.set("locality[radius]", String(radius));
  }
  return url.toString();
}

export function normalizeJobsCzJobUrl(value: string): string {
  try {
    const url = new URL(value);
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return value;
  }
}
