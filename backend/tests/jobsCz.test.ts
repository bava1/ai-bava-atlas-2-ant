import assert from "node:assert/strict";
import { test } from "node:test";
import express from "express";
import type { AddressInfo } from "node:net";

import { jobsCzCategories } from "../../shared/config/jobsCz";
import { createJobsCsv } from "../../frontend/src/features/jobscz/jobsCsv";
import { getCoverage } from "../../frontend/src/features/jobscz/collectionReport";
import { CollectorController } from "../src/controllers/CollectorController";
import { JobsCzCollector } from "../src/collectors/jobscz/JobsCzCollector";
import { BrowserService } from "../src/services/BrowserService";
import { CollectorService } from "../src/services/CollectorService";
import type { CollectInput, CollectResult } from "../src/types/collector";
import { buildJobsCzCategoryUrl } from "../src/utils/buildJobsCzSearchUrl";

const home = "https://www.jobs.cz/";
const administration = jobsCzCategories[0];
const automotive = jobsCzCategories[1];

type Fixture = string | number | null | { status: number; headers: Record<string, string> };

class FixtureBrowser extends BrowserService {
  public readonly requests: URL[] = [];

  public constructor(private readonly resolve: (url: URL) => Fixture) {
    super();
  }

  public override async createSession() {
    const session = await super.createSession();
    const protocol = await session.context.newCDPSession(session.page);
    await protocol.send("Fetch.enable");
    protocol.on("Fetch.requestPaused", async ({ requestId, request, resourceType }) => {
      if (resourceType !== "Document") {
        await protocol.send("Fetch.failRequest", { requestId, errorReason: "Aborted" });
        return;
      }

      const url = new URL(request.url);
      this.requests.push(url);
      const fixture = this.resolve(url);
      if (fixture === null) {
        await protocol.send("Fetch.failRequest", { requestId, errorReason: "Failed" });
        return;
      }

      const headers = typeof fixture === "object" ? fixture.headers : { "Content-Type": "text/html; charset=utf-8" };
      await protocol.send("Fetch.fulfillRequest", {
        requestId,
        responseCode: typeof fixture === "object" ? fixture.status : typeof fixture === "number" ? fixture : 200,
        responseHeaders: Object.entries(headers).map(([name, value]) => ({ name, value })),
        body: Buffer.from(typeof fixture === "string" ? fixture : "").toString("base64"),
      });
    });
    return session;
  }
}

function card(id: number, suffix = ""): string {
  return `<article data-test="search-result-card">
    <a class="SearchResultCard__titleLink" href="/rpd/${id}/${suffix}">Job "${id}"</a>
    <ul>
      <li class="SearchResultCard__footerItem">Employer</li>
      <li class="SearchResultCard__footerItem" data-test="serp-locality">Praha</li>
    </ul>
  </article>`;
}

function results(cards: string, next?: string): string {
  const link = next
    ? `<a rel="next" href="${next.replace(/&/g, "&amp;")}">Next</a>`
    : '<a rel="next" aria-disabled="true" href="#">Next</a>';
  return `<!doctype html><main>${cards}${link}</main>`;
}

function classicCount(value: string): string {
  return `<div id="search-result-container"><div class="SearchHeader">Našli jsme <strong>${value}</strong> nabídek</div></div>`;
}

async function usingCollectApi(
  browser: FixtureBrowser,
  run: (post: (body: object) => Promise<Response>) => Promise<void>,
): Promise<void> {
  const controller = new CollectorController(new CollectorService([new JobsCzCollector(browser)]));
  const app = express();
  app.use(express.json());
  app.post("/api/collect", controller.collect);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const { port } = server.address() as AddressInfo;

  try {
    await run((body) => fetch(`http://127.0.0.1:${port}/api/collect`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }));
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
      server.closeAllConnections();
    });
  }
}

test("the Obory catalog has the 39 official links and preserves geography in search URLs", () => {
  assert.equal(jobsCzCategories.length, 39);
  assert.equal(new Set(jobsCzCategories.map(({ id }) => id)).size, 39);
  for (const { id, url } of jobsCzCategories) {
    const parsed = new URL(url);
    assert.equal(parsed.origin, "https://www.jobs.cz");
    assert.equal(parsed.searchParams.get("field[]"), id);
  }
  const prague = new URL(buildJobsCzCategoryUrl(administration, "praha", 25));
  assert.equal(prague.pathname, "/prace/praha/");
  assert.equal(prague.searchParams.get("locality[radius]"), "25");
  assert.equal(buildJobsCzCategoryUrl(administration, "all", 25), administration.url);
});

test("the existing keyword form collects jobs and applies a nonzero radius", async () => {
  const browser = new FixtureBrowser((url) => url.pathname === "/"
    ? `<form action="/prace/praha/">
         <input id="interest-select" name="q[]" onkeydown="if(event.key==='Enter') event.preventDefault()">
         <input id="locality-select" onkeydown="if(event.key==='Enter') event.preventDefault()">
         <button type="submit">Hledat</button>
       </form>`
    : results(card(10)));

  await usingCollectApi(browser, async (post) => {
    const response = await post({ searchParams: { keyword: "Tester", location: "Praha", radius: 25 } });
    assert.equal(response.status, 200);
    const result = await response.json() as CollectResult;
    assert.equal(result.total, 1);
    assert.equal(result.meta.mode, "searchParams");
    assert.equal(result.meta.partial, false);
    const url = new URL(result.meta.searchUrl);
    assert.equal(url.searchParams.get("q[]"), "Tester");
    assert.equal(url.searchParams.get("locality[radius]"), "25");
  });
});

test("direct URL follows the next link and deduplicates canonical URLs across pages", async () => {
  const browser = new FixtureBrowser((url) => url.searchParams.has("page")
    ? results(classicCount("999") + card(1, "?tracking=other#job") + card(2))
    : results(classicCount("1\u202f234") + card(1, "?tracking=first"), "?page=2"));

  await usingCollectApi(browser, async (post) => {
    const response = await post({ searchUrl: home + "prace/administrativa/" });
    assert.equal(response.status, 200);
    const result = await response.json() as CollectResult;
    assert.equal(result.total, 2);
    assert.equal(result.meta.pagesVisited, 2);
    assert.equal(result.meta.totalPages, 2);
    assert.equal(result.meta.reportedTotal, 1234);
    assert.equal(result.meta.stoppedBy, "no_next_page");
    assert.equal(result.meta.partial, false);
    assert.deepEqual(result.items.map((job) => job.url), [home + "rpd/1/", home + "rpd/2/"]);
  });
});

test("an interrupted next-page request reports partial results for a navigation error", async () => {
  const browser = new FixtureBrowser((url) => url.searchParams.has("page")
    ? null
    : results(card(1), "?page=2"));
  const result = await new CollectorService([new JobsCzCollector(browser)]).collect({
    searchUrl: administration.url,
    mode: "searchUrl",
    safetyMaxPages: 100,
  });
  assert.equal(result.total, 1);
  assert.equal(result.meta.stoppedBy, "navigation_error");
  assert.equal(result.meta.partial, true);
  assert.equal(result.meta.pagesVisited, 1);
  assert.equal(result.meta.lastPageUrl, administration.url);
  assert.equal(result.meta.nextPageUrl, home + "prace/?page=2");
  assert.equal(browser.requests.filter((url) => url.searchParams.has("page")).length, 2);
});

test("one category defaults to Praha and a page limit marks an unvisited next page", async () => {
  const browser = new FixtureBrowser(() => results(
    '<link rel="last" href="?field%5B%5D=200900001&amp;locality%5Bradius%5D=0&amp;page=8">' + card(1),
    "?page=2",
  ));
  await usingCollectApi(browser, async (post) => {
    const response = await post({ categorySearch: { categoryIds: [administration.id], maxPages: 1 } });
    assert.equal(response.status, 200);
    const result = await response.json() as CollectResult;
    assert.equal(result.total, 1);
    assert.equal(result.meta.partial, true);
    assert.equal(result.meta.completion, "limit_reached");
    assert.equal(result.meta.totalPages, 8);
    assert.equal(result.meta.categoryRuns?.[0].stoppedBy, "max_pages");
    assert.deepEqual(result.items[0].categories, [administration.name]);
    assert.equal(browser.requests.length, 1);
    assert.equal(browser.requests[0].pathname, "/prace/praha/");
    assert.equal(browser.requests[0].searchParams.get("locality[radius]"), "0");

    const csv = createJobsCsv(result.items, result.source, result.meta);
    assert.ok(csv.includes('"Pages successfully processed";"1"\r\n"Total pages";"8"'));
    assert.ok(csv.includes('"Completion status";"Limit reached"\r\n"Natural pagination end";"Interrupted"'));
  });
});

test("multiple categories run in input order and merge category names in results and CSV", async () => {
  const browser = new FixtureBrowser((url) => url.searchParams.get("field[]") === administration.id
    ? results(classicCount("4") + card(1, "?tracking=first"))
    : results(classicCount("1") + card(1, "?tracking=second#job") + card(2)));

  await usingCollectApi(browser, async (post) => {
    const response = await post({ categorySearch: {
      categoryIds: [administration.id, administration.id, automotive.id],
      location: "all",
      radius: 25,
      maxPages: 1,
    } });
    assert.equal(response.status, 200);
    const result = await response.json() as CollectResult;
    assert.equal(result.total, 2);
    assert.equal(result.meta.partial, false);
    assert.equal(result.meta.completion, "completed");
    assert.equal(result.meta.pagesVisited, 2);
    assert.equal(result.meta.totalPages, 2);
    assert.equal(result.meta.reportedTotal, undefined);
    assert.equal(result.meta.location, "All Czechia");
    assert.deepEqual(result.meta.categoryRuns?.map((run) => [run.reportedTotal, run.collectedTotal]), [[4, 1], [1, 2]]);
    assert.deepEqual(browser.requests.map((url) => url.href), [administration.url, automotive.url]);
    assert.deepEqual(result.items[0].categories, [administration.name, automotive.name]);

    const csv = createJobsCsv(result.items, result.source, result.meta);
    assert.ok(csv.startsWith('\uFEFF"Source";"jobs.cz"\r\n"Collection started (UTC)";'));
    assert.ok(csv.includes('\r\n"Reported vacancies";"Unknown"\r\n"Collected unique vacancies";"2"\r\n'));
    assert.ok(csv.includes(`"${automotive.name}";"1";"2";"200%";"1";"1";"Completed";"Reached"`));
    assert.ok(csv.includes('"Pages successfully processed";"2"\r\n"Total pages";"2"'));
    assert.ok(csv.includes('"Completion status";"Completed"\r\n"Natural pagination end";"Reached"'));
    assert.ok(csv.includes("Collected count exceeds the Jobs.cz count"));
    assert.ok(csv.includes("\r\n\r\ntitle;company;location;url;page;source;category\r\n"));
    assert.ok(csv.includes(`"Job ""1""";"Employer";"Praha";"${home}rpd/1/";"1";"jobs.cz";"${administration.name}, ${automotive.name}"`));
  });
});

test("invalid category selections are rejected and HTTP 429 stops the batch without retrying", async () => {
  const browser = new FixtureBrowser(() => 429);
  await usingCollectApi(browser, async (post) => {
    for (const categorySearch of [
      { categoryIds: [], maxPages: 1 },
      { categoryIds: ["unknown"], maxPages: 1 },
      { categoryIds: [administration.id], location: "unknown", maxPages: 1 },
      { categoryIds: [administration.id], maxPages: 101 },
      { categoryIds: [administration.id], mode: "invalid", maxPages: 1 },
    ]) {
      assert.equal((await post({ categorySearch })).status, 400);
    }
    const response = await post({ categorySearch: { categoryIds: [administration.id, automotive.id], maxPages: 1 } });
    assert.equal(response.status, 200);
    const result = await response.json() as CollectResult;
    assert.equal(result.meta.stoppedBy, "captcha_or_block");
    assert.equal(result.meta.completion, "incomplete");
    assert.equal(result.meta.partial, true);
    assert.deepEqual(result.meta.skippedCategoryIds, [automotive.id]);
    assert.equal(browser.requests.length, 1);
    const csv = createJobsCsv(result.items, result.source, result.meta);
    assert.ok(csv.includes('"Collected unique vacancies";"0"'));
    assert.ok(csv.includes('"Pages successfully processed";"0"\r\n"Total pages";"Unknown"'));
    assert.ok(csv.includes('"Completion status";"Incomplete"\r\n"Natural pagination end";"Interrupted"'));
    assert.ok(csv.includes(`"${automotive.name}";"Unknown";"0";"Unknown";"0";"Unknown";"Incomplete";"Interrupted";"Not started"`));
    assert.ok(csv.endsWith("\r\n\r\ntitle;company;location;url;page;source;category"));
  });
});

test("the total page budget carries across categories", async () => {
  const budgets: (number | undefined)[] = [];
  const collector = {
    source: "jobs.cz",
    supports: () => true,
    collect: async (input: CollectInput): Promise<CollectResult> => {
      budgets.push(input.safetyMaxPages);
      return {
        source: "jobs.cz",
        items: [],
        total: 0,
        meta: {
          mode: input.mode,
          searchUrl: input.searchUrl,
          pagesVisited: Math.min(input.maxPages ?? 0, input.safetyMaxPages ?? Infinity),
          stoppedBy: "max_pages",
          partial: true,
        },
      };
    },
  };
  const result = await new CollectorService([collector]).collectCategories({
    categories: jobsCzCategories.slice(0, 3),
    mode: "limited",
    location: "all",
    radius: 0,
    maxPages: 60,
  });
  assert.deepEqual(budgets, [100, 40]);
  assert.equal(result.meta.pagesVisited, 100);
  assert.equal(result.meta.stoppedBy, "safety_max_pages");
  assert.equal(result.meta.partial, true);
  assert.deepEqual(result.meta.skippedCategoryIds, [jobsCzCategories[2].id]);
});

test("All ignores the per-category limit and confirms the last page from Jobs.cz pagination", async () => {
  const browser = new FixtureBrowser((url) => url.searchParams.has("page")
    ? `<!doctype html><main>${card(1, "?duplicate=1")}${card(2).replace("Job", "Industrial robot technician")}
        <ul class="Pagination">
          <li class="Pagination__item"><a class="Pagination__link" href="?page=1">1</a></li>
          <li class="Pagination__item"><a class="Pagination__link" aria-current="page" href="?page=2">2</a></li>
        </ul>
      </main>`
    : `<!doctype html><main>${card(1)}
        <ul class="Pagination">
          <li class="Pagination__item"><a class="Pagination__link" aria-current="page" href="?page=1">1</a></li>
          <li class="Pagination__item"><a class="Pagination__link" href="?page=2">2</a></li>
        </ul>
      </main>`);

  await usingCollectApi(browser, async (post) => {
    const response = await post({ categorySearch: {
      categoryIds: [administration.id],
      mode: "all",
      maxPages: 1,
      location: "all",
    } });
    assert.equal(response.status, 200);
    const result = await response.json() as CollectResult;
    assert.equal(result.total, 2);
    assert.equal(result.meta.pagesVisited, 2);
    assert.equal(result.meta.stoppedBy, "no_next_page");
    assert.equal(result.meta.completion, "completed");
    assert.equal(result.meta.categoryRuns?.[0].completion, "completed");
    assert.equal(result.meta.lastPageUrl, home + "prace/?page=2");
    assert.ok(typeof result.meta.durationMs === "number" && result.meta.durationMs > 0);
    assert.deepEqual(result.meta.categorySearch, {
      mode: "all",
      categories: [{ id: administration.id, name: administration.name }],
    });
  });
});

test("All continues past 100 processed pages across categories", async () => {
  const calls: CollectInput[] = [];
  const collector = {
    source: "jobs.cz",
    supports: () => true,
    collect: async (input: CollectInput): Promise<CollectResult> => {
      calls.push(input);
      return {
        source: "jobs.cz", items: [], total: 0,
        meta: {
          mode: input.mode, searchUrl: input.searchUrl, lastPageUrl: input.searchUrl,
          pagesVisited: 105, stoppedBy: "no_next_page", partial: false,
        },
      };
    },
  };
  const result = await new CollectorService([collector]).collectCategories({
    categories: [administration, automotive],
    mode: "all",
    location: "all",
    radius: 0,
  });
  assert.equal(calls.length, 2);
  for (const input of calls) {
    assert.equal(input.categoryMode, "all");
    assert.equal(input.maxPages, undefined);
    assert.equal(input.safetyMaxPages, undefined);
  }
  assert.equal(result.meta.pagesVisited, 210);
  assert.equal(result.meta.completion, "completed");
  assert.equal(result.meta.lastPageUrl, automotive.url);
  assert.deepEqual(result.meta.skippedCategoryIds, []);
});

test("an absent next link without end evidence gives Unknown and preserves the CSV rows", async () => {
  const browser = new FixtureBrowser(() => `<!doctype html><main>${card(1)}</main>`);
  const result = await new CollectorService([new JobsCzCollector(browser)]).collectCategories({
    categories: [administration],
    mode: "all",
    location: "all",
    radius: 0,
  });
  assert.equal(result.meta.completion, "unknown");
  assert.equal(result.meta.stoppedBy, "pagination_unconfirmed");
  assert.equal(result.meta.pagesVisited, 1);
  assert.equal(result.meta.totalPages, undefined);
  assert.equal(result.meta.lastPageUrl, administration.url);
  assert.equal(result.total, 1);
  const csv = createJobsCsv(result.items, result.source, result.meta);
  assert.match(csv, /Administrativa/);
  assert.ok(csv.includes('"Total pages";"Unknown"'));
  assert.ok(csv.includes('"Completion status";"Unknown"\r\n"Natural pagination end";"Unknown"'));
});

test("pagination cycles stop without following a previously processed href", async () => {
  const browser = new FixtureBrowser((url) => url.searchParams.has("page")
    ? results(card(2), `${administration.url}&page=1`)
    : results(card(1), `${administration.url}&page=2`));
  const result = await new CollectorService([new JobsCzCollector(browser)]).collectCategories({
    categories: [administration],
    mode: "all",
    location: "all",
    radius: 0,
  });
  assert.equal(result.meta.stoppedBy, "pagination_cycle_detected");
  assert.equal(result.meta.completion, "unknown");
  assert.equal(result.meta.pagesVisited, 2);
  assert.equal(result.total, 2);
  assert.equal(browser.requests.length, 2);
});

test("a category access failure retains completed category rows and skips subsequent categories", async () => {
  const browser = new FixtureBrowser((url) => url.searchParams.get("field[]") === administration.id
    ? results(card(1))
    : 429);
  const third = jobsCzCategories[2];
  const result = await new CollectorService([new JobsCzCollector(browser)]).collectCategories({
    categories: [administration, automotive, third],
    mode: "all",
    location: "all",
    radius: 0,
  });
  assert.equal(result.total, 1);
  assert.equal(result.meta.pagesVisited, 1);
  assert.equal(result.meta.lastPageUrl, administration.url);
  assert.equal(result.meta.stoppedBy, "captcha_or_block");
  assert.equal(result.meta.completion, "incomplete");
  assert.deepEqual(result.meta.categoryRuns?.map((run) => [run.pagesVisited, run.completion]), [
    [1, "completed"],
    [0, "incomplete"],
  ]);
  assert.deepEqual(result.meta.skippedCategoryIds, [third.id]);
  assert.match(createJobsCsv(result.items, result.source, result.meta), /Administrativa/);
});

test("category HTTP errors are reported without waiting for result cards or ignoring Retry-After", async () => {
  for (const [fixture, expected, reason] of [
    [404, /HTTP 404/, "navigation_error"],
    [{ status: 503, headers: { "Retry-After": "120" } }, /HTTP 503.*Retry-After: 120/, "captcha_or_block"],
  ] as const) {
    const browser = new FixtureBrowser(() => fixture);
    const result = await new CollectorService([new JobsCzCollector(browser)]).collectCategories({
      categories: [administration],
      mode: "limited",
      maxPages: 12,
      location: "praha",
      radius: 0,
    });
    assert.equal(result.meta.completion, "incomplete");
    assert.equal(result.meta.stoppedBy, reason);
    assert.equal(result.meta.pagesVisited, 0);
    assert.equal(result.meta.lastPageUrl, undefined);
    assert.match(result.meta.errorMessage ?? "", expected);
    assert.equal(browser.requests.length, 1);
    assert.equal(browser.requests[0].searchParams.get("locality[radius]"), "0");
  }
});

test("a category redirected to Jobs.cz sign-in reports the destination and stops the batch", async () => {
  const browser = new FixtureBrowser((url) => url.pathname === "/prihlasit-se/"
    ? "<html><title>Přihlášení</title><body>Sign in</body></html>"
    : { status: 302, headers: { location: home + "prihlasit-se/" } });
  const result = await new CollectorService([new JobsCzCollector(browser)]).collectCategories({
    categories: [administration, automotive],
    mode: "limited",
    maxPages: 12,
    location: "praha",
    radius: 0,
  });
  assert.equal(result.meta.completion, "incomplete");
  assert.equal(result.meta.stoppedBy, "captcha_or_block");
  assert.match(result.meta.errorMessage ?? "", /prihlasit-se\/.*HTTP 200.*requires sign-in/);
  assert.equal(result.meta.pagesVisited, 0);
  assert.deepEqual(result.meta.skippedCategoryIds, [automotive.id]);
  assert.equal(browser.requests.length, 2);
});

test("nonmatching category card fields are reported as a DOM failure rather than an empty search", async () => {
  const browser = new FixtureBrowser(() => `<!doctype html><title>Fixture category</title>
    <article class="SearchResultCard">
      <a class="SearchResultCard__titleLink" href="/rpd/1/">Vacancy with missing fields</a>
    </article>
    <dialog open>Cookie settings</dialog>`);
  const result = await new CollectorService([new JobsCzCollector(browser)]).collectCategories({
    categories: [administration],
    mode: "limited",
    maxPages: 12,
    location: "praha",
    radius: 0,
  });
  assert.equal(result.meta.completion, "incomplete");
  assert.equal(result.meta.stoppedBy, "results_not_loaded");
  assert.match(result.meta.errorMessage ?? "", /required title, company, location and URL fields/);
  assert.match(result.meta.errorMessage ?? "", /Fixture category.*1 standard cards and 1 title links.*visible cookie dialog/);
  assert.equal(result.meta.pagesVisited, 0);
});

test("category follows the Jobs.cz beta redirect, rewritten filters and beta pagination", async () => {
  const betaUrl = `https://beta.jobs.cz/prace/praha/?workAreaIds%5B%5D=${administration.id}`;
  const browser = new FixtureBrowser((url) => {
    if (url.hostname === "www.jobs.cz") {
      return { status: 302, headers: { location: url.href.replace("www.jobs.cz", "beta.jobs.cz") } };
    }
    if (url.searchParams.has("field[]")) {
      return { status: 308, headers: { location: betaUrl } };
    }
    const second = url.searchParams.has("page");
    const betaCard = `<article>
      <header><h2 data-testid="job-card-title"><a data-testid="advert-link" href="/nabidka/${second ? "beta-2" : "beta-1"}/">
        Fixture beta vacancy
      </a></h2></header>
      <ul>
        <li><span class="accessibility-hidden">Lokalita:</span><span>Praha-Libeň</span></li>
        <li><span class="accessibility-hidden">Název firmy:</span><span>Fixture Employer</span></li>
      </ul>
    </article>`;
    const betaCount = `<div><div>Našli jsme <strong>${second ? "999" : "937"}</strong> nabídek</div></div>`;
    return results(
      betaCount + `<div data-testid="search-results-section-stack">${betaCard}</div>`,
      second ? undefined : `?workAreaIds%5B%5D=${administration.id}&page=2`,
    );
  });
  const result = await new CollectorService([new JobsCzCollector(browser)]).collectCategories({
    categories: [administration],
    mode: "limited",
    maxPages: 12,
    location: "praha",
    radius: 0,
  });
  assert.equal(result.meta.completion, "completed");
  assert.equal(result.meta.pagesVisited, 2);
  assert.equal(result.meta.reportedTotal, 937);
  assert.equal(result.meta.categoryRuns?.[0].reportedTotal, 937);
  assert.equal(result.meta.lastPageUrl, betaUrl + "&page=2");
  assert.deepEqual(result.items.map(({ company, location, url }) => ({ company, location, url })), [
    { company: "Fixture Employer", location: "Praha-Libeň", url: "https://beta.jobs.cz/nabidka/beta-1/" },
    { company: "Fixture Employer", location: "Praha-Libeň", url: "https://beta.jobs.cz/nabidka/beta-2/" },
  ]);
  assert.equal(browser.requests[0].searchParams.get("locality[radius]"), "0");
  assert.equal(browser.requests.length, 4);
});

test("coverage preserves unknown and above-reported values and the CSV report preserves Czech text", () => {
  assert.deepEqual(getCoverage(undefined, 20), { label: "Unknown", warning: undefined });
  assert.deepEqual(getCoverage(0, 0), { label: "Unknown", warning: undefined });
  assert.equal(getCoverage(937, 960).label, "102.45%");
  assert.ok(getCoverage(937, 960).warning);
  assert.equal(getCoverage(100000, 100001).label, "100001/100000 (>100%)");
  const csv = createJobsCsv([{
    title: 'Řidič "B"; směny', company: "Žluťoučký kůň", location: "České Budějovice",
    url: home + "rpd/1/", page: 1, source: "jobs.cz",
  }], "jobs.cz", {
    mode: "searchParams", searchUrl: home, location: "České Budějovice", radiusKm: 0,
    startedAt: "2026-12-10T12:15:00.000Z", reportedTotal: 0, pagesVisited: 1,
    completion: "completed", stoppedBy: "no_next_page", partial: false, durationMs: 1250,
  });
  const bytes = Buffer.from(csv, "utf8");
  assert.equal(bytes.subarray(0, 3).toString("hex"), "efbbbf");
  assert.ok(csv.includes('"Collection started (UTC)";"2026-12-10T12:15:00.000Z"'));
  assert.ok(csv.includes('"Location";"České Budějovice"\r\n"Radius (km)";"0"'));
  assert.ok(csv.includes('"Reported vacancies";"0"\r\n"Collected unique vacancies";"1"'));
  assert.ok(csv.includes('"Řidič ""B""; směny";"Žluťoučký kůň";"České Budějovice"'));
});

test("category rejects beta redirects that drop the category or an unverified nonzero radius", async () => {
  for (const [radius, search, expected] of [
    [0, "", /did not preserve the requested category or location/],
    [25, `?workAreaIds%5B%5D=${administration.id}`, /radius of 25 km could not be verified/],
  ] as const) {
    const browser = new FixtureBrowser((url) => url.hostname === "www.jobs.cz"
      ? { status: 302, headers: { location: "https://beta.jobs.cz/prace/praha/" + search } }
      : "<!doctype html><title>Fixture beta category</title>");
    const result = await new CollectorService([new JobsCzCollector(browser)]).collectCategories({
      categories: [administration], mode: "limited", maxPages: 12, location: "praha", radius,
    });
    assert.equal(result.meta.completion, "incomplete");
    assert.equal(result.meta.pagesVisited, 0);
    assert.match(result.meta.errorMessage ?? "", expected);
    assert.equal(browser.requests.length, 2);
  }
});
