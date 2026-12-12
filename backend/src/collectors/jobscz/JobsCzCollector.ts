import type { Locator, Page, Response } from "playwright";

import type { ICollector } from "../interfaces/ICollector";
import type {
  CollectInput,
  CollectResult,
  CollectStoppedBy,
  JobsCzSearchParams,
} from "../../types/collector";
import { BrowserService } from "../../services/BrowserService";
import { randomDelay } from "../../utils";
import { normalizeJobsCzJobUrl } from "../../utils/buildJobsCzSearchUrl";
import type { Job } from "../../../../shared/types/Job";
import { getCollectCompletion } from "../../../../shared/types/CollectResult";

const JOBS_CZ_HOME_URL = "https://www.jobs.cz/";
const UI_DELAY_MIN_MS = 300;
const UI_DELAY_MAX_MS = 800;
const NAVIGATION_DELAY_MIN_MS = 1_500;
const NAVIGATION_DELAY_MAX_MS = 3_500;
const NAVIGATION_RETRY_DELAY_MIN_MS = 1_500;
const NAVIGATION_RETRY_DELAY_MAX_MS = 3_000;
const RESULTS_SETTLE_DELAY_MIN_MS = 300;
const RESULTS_SETTLE_DELAY_MAX_MS = 800;
const LOAD_TIMEOUT_MS = 120_000;
const SELECTOR_TIMEOUT_MS = 30_000;
const RESULT_CARDS_TIMEOUT_MS = 15_000;
const RESULTS_STATE_POLL_MS = 250;
const NEXT_PAGE_TIMEOUT_MS = 5_000;
const MAX_NAVIGATION_ATTEMPTS = 2;

const COOKIE_ACCEPT_SELECTORS = [
  'button:has-text("Souhlasím")',
  'button:has-text("Přijmout")',
  'button:has-text("Accept")',
  '[data-testid="cookie-accept"]',
];

const KEYWORD_INPUT_SELECTORS = [
  "#interest-select",
  'input[name="q"]',
  'input[placeholder*="Pozice"]',
  'input[placeholder*="pozice"]',
  'input[placeholder*="Profese"]',
  'input[placeholder*="profese"]',
  'input[aria-label*="Pozice"]',
  'input[aria-label*="profese"]',
];

const LOCATION_INPUT_SELECTORS = [
  "#locality-select",
  'input[name="locality"]',
  'input[placeholder*="Lokalita"]',
  'input[placeholder*="lokalita"]',
  'input[placeholder*="Město"]',
  'input[aria-label*="Lokalita"]',
  'input[aria-label*="Město"]',
];

const SEARCH_BUTTON_SELECTORS = [
  'button[type="submit"]',
  'button:has-text("Hledat")',
  'button:has-text("Najít")',
  "form button",
];

const RESULT_CARD_SELECTORS = [
  "article.SearchResultCard",
  '[data-test="search-result-card"]',
  'article:has(a.SearchResultCard__titleLink)',
  'article:has(h2[data-testid="job-card-title"] a[data-testid="advert-link"])',
];

const EMPTY_RESULT_SELECTORS = [
  'body:has-text("Žádné nabídky")',
  'body:has-text("Nebyla nalezena žádná nabídka")',
  '#search-result-container .SearchHeader strong:text-is("0")',
  'text="0 nabídek"',
];

const NEXT_PAGE_SELECTORS = [
  "a.Pagination__button--next",
  'a[rel="next"]',
  'a:has-text("Následující")',
  'a:has-text("Další")',
  'a:has-text("Next")',
];

interface UsedSelectors {
  keywordInput?: string;
  locationInput?: string;
  searchButton?: string;
}

interface ResultsPageState {
  kind: "results" | "empty" | "blocked";
  cardSelector?: string;
}

interface NextPageState {
  url?: string;
  endConfirmed: boolean;
}

class CollectorError extends Error {
  public constructor(
    public readonly stoppedBy: CollectStoppedBy,
    message: string,
    public readonly errorCode: CollectStoppedBy = stoppedBy,
    public readonly retryable = false,
  ) {
    super(message);
    this.name = "CollectorError";
  }
}

export class JobsCzCollector implements ICollector {
  public readonly source = "jobs.cz";

  public constructor(
    private readonly browserService: BrowserService = new BrowserService(),
  ) {}

  public async collect(input: CollectInput): Promise<CollectResult> {
    const startedAt = Date.now();
    const categorySearch = input.categoryMode !== undefined;
    const categoryUrl = categorySearch ? new URL(input.searchUrl) : undefined;
    this.log(`collection started ${JSON.stringify({
      mode: input.categoryMode ?? input.mode, searchUrl: this.diagnosticUrl(input.searchUrl),
      maxPages: input.maxPages, safetyMaxPages: input.safetyMaxPages,
    })}`);
    const session = await this.browserService.createSession().catch((error: unknown) => {
      const message = `Playwright Chromium startup failed: ${this.toErrorMessage(error)}`;
      this.log(message);
      throw new CollectorError("error", message);
    });
    this.log(`Playwright Chromium ready after ${Date.now() - startedAt} ms`);
    const collectedItems = new Map<string, Job>();
    const processedPageUrls = new Set<string>();
    const processedPageSignatures = new Set<string>();
    const usedSelectors: UsedSelectors = {};
    let currentPage = 1;
    let pagesVisited = 0;
    let stoppedBy: CollectStoppedBy = "error";
    let searchUrl = input.searchUrl;
    let partial = false;
    let errorCode: CollectStoppedBy | undefined;
    let errorMessage: string | undefined;
    let lastPageUrl: string | undefined;
    let nextPageUrl: string | undefined;
    let currentPageState: ResultsPageState | undefined;
    let reportedTotal: number | undefined;
    let totalPages: number | undefined;

    try {
      if (input.mode === "searchParams" && input.searchParams) {
        searchUrl = await this.openSearchResultsViaUi(
          session.page,
          input.searchParams,
          usedSelectors,
        );
        currentPageState = await this.waitForResultsPageState(session.page);
      } else {
        currentPageState = await this.navigateToResultsPage(
          session.page,
          input.searchUrl,
          categoryUrl,
        );
        searchUrl = session.page.url();
      }

      while (true) {
        const pageUrl = session.page.url();
        if (categorySearch && !this.isPublicResultsUrl(new URL(pageUrl))) {
          throw new CollectorError("navigation_error", `Jobs.cz left the results page: ${this.diagnosticUrl(pageUrl)}`);
        }
        const pageKey = this.normalizePaginationUrl(pageUrl);
        if (processedPageUrls.has(pageKey)) {
          stoppedBy = "pagination_cycle_detected";
          partial = true;
          break;
        }
        nextPageUrl = undefined;
        this.log(`processing page ${currentPage}: ${pageUrl}`);

        const pageState =
          currentPageState ?? (await this.waitForResultsPageState(session.page));
        currentPageState = undefined;

        if (pageState.kind === "blocked") {
          throw await this.describeResultsFailure(
            session.page,
            "captcha_or_block",
            "Jobs.cz returned a block or CAPTCHA page",
          );
        }

        if (pageState.kind === "empty") {
          if (currentPage === 1) {
            [reportedTotal, totalPages] = await Promise.all([
              this.readReportedTotal(session.page), this.readLastPageNumber(session.page),
            ]);
          }
          pagesVisited += 1;
          lastPageUrl = pageUrl;
          stoppedBy = "empty_results";
          break;
        }

        await this.waitForCardsToSettle(session.page, pageState.cardSelector);
        if (currentPage === 1) {
          [reportedTotal, totalPages] = await Promise.all([
            this.readReportedTotal(session.page), this.readLastPageNumber(session.page),
          ]);
        }
        const pageItems = await this.extractJobsFromPage(
          session.page,
          currentPage,
          pageState.cardSelector,
        );

        if (pageItems.length === 0) {
          throw await this.describeResultsFailure(
            session.page,
            "results_not_loaded",
            "Result cards were visible but no jobs matched the required title, company, location and URL fields",
          );
        }

        if (categorySearch) {
          const urls = new Set(pageItems.map((item) => normalizeJobsCzJobUrl(item.url)));
          const signature = [...urls].sort().join("\n");
          if (processedPageSignatures.has(signature)) {
            stoppedBy = "pagination_cycle_detected";
            partial = true;
            break;
          }
          processedPageSignatures.add(signature);
        }

        pagesVisited += 1;
        lastPageUrl = pageUrl;
        processedPageUrls.add(pageKey);
        const itemsBeforePage = collectedItems.size;
        for (const item of pageItems) {
          collectedItems.set(normalizeJobsCzJobUrl(item.url), item);
        }

        this.log(
          `page ${currentPage} collected ${pageItems.length} jobs (unique total ${collectedItems.size})`,
        );

        const nextPage = await this.findNextPage(session.page, categorySearch, currentPage, pageItems.length);
        nextPageUrl = nextPage.url;
        if (nextPage.endConfirmed) {
          stoppedBy = "no_next_page";
          totalPages ??= this.pageNumberFromUrl(new URL(pageUrl))
            ?? ((this.pageNumberFromUrl(new URL(searchUrl)) ?? 1) === 1 ? pagesVisited : undefined);
          break;
        }

        if (!categorySearch && collectedItems.size === itemsBeforePage) {
          stoppedBy = "no_new_items";
          partial = true;
          break;
        }

        if (input.maxPages !== undefined && currentPage >= input.maxPages) {
          stoppedBy = "max_pages";
          partial = true;
          break;
        }

        if (input.safetyMaxPages !== undefined && currentPage >= input.safetyMaxPages) {
          stoppedBy = "safety_max_pages";
          partial = true;
          break;
        }

        if (!nextPageUrl) {
          stoppedBy = "pagination_unconfirmed";
          partial = true;
          break;
        }

        if (processedPageUrls.has(this.normalizePaginationUrl(nextPageUrl))) {
          stoppedBy = "pagination_cycle_detected";
          partial = true;
          break;
        }

        this.log(`next URL: ${nextPageUrl}`);
        await randomDelay(NAVIGATION_DELAY_MIN_MS, NAVIGATION_DELAY_MAX_MS);
        currentPageState = await this.navigateToNextResultsPage(
          session.page,
          nextPageUrl,
          categoryUrl,
        );
        currentPage += 1;
      }
    } catch (error) {
      const normalizedError = this.normalizeCollectorError(error);
      stoppedBy = normalizedError.stoppedBy;
      partial = true;
      errorCode = normalizedError.errorCode;
      errorMessage = normalizedError.message;
    } finally {
      try {
        await this.browserService.closeSession(session);
      } catch (error) {
        this.log(`unable to close browser session: ${this.toErrorMessage(error)}`);
      }
    }

    const durationMs = Date.now() - startedAt;
    this.log(`stop reason: ${stoppedBy}${errorMessage ? ` (${errorMessage})` : ""}`);
    this.log(`collection stopped after ${(durationMs / 1_000).toFixed(1)} s`);
    const items = Array.from(collectedItems.values());

    return {
      source: this.source,
      total: items.length,
      items,
      meta: {
        mode: input.mode,
        searchUrl,
        pagesVisited,
        stoppedBy,
        partial,
        errorCode,
        errorMessage,
        lastPageUrl,
        nextPageUrl,
        durationMs,
        reportedTotal,
        totalPages,
        startedAt: new Date(startedAt).toISOString(),
        location: input.searchParams?.location,
        radiusKm: input.searchParams?.radius,
        completion: getCollectCompletion(stoppedBy),
      },
    };
  }

  public supports(searchUrl: string): boolean {
    try {
      const url = new URL(searchUrl);
      return (url.protocol === "https:" || url.protocol === "http:") &&
        (url.hostname === "jobs.cz" || url.hostname.endsWith(".jobs.cz"));
    } catch {
      return false;
    }
  }

  private async openSearchResultsViaUi(
    page: Page,
    searchParams: JobsCzSearchParams,
    usedSelectors: UsedSelectors,
  ): Promise<string> {
    try {
      await this.navigateToDocument(page, JOBS_CZ_HOME_URL);
      this.log("opened Jobs.cz home page");

      await page.waitForLoadState("domcontentloaded");
      await this.acceptCookiesIfPresent(page);

      const keywordSelector = await this.findFirstVisibleSelector(
        page,
        KEYWORD_INPUT_SELECTORS,
        SELECTOR_TIMEOUT_MS,
      );
      if (!keywordSelector) {
        throw new Error("Unable to find the Jobs.cz keyword input");
      }

      usedSelectors.keywordInput = keywordSelector;
      this.log(`keyword input found: ${keywordSelector}`);
      await this.typeIntoSearchField(page, keywordSelector, searchParams.keyword);
      this.log("keyword filled");
      await randomDelay(UI_DELAY_MIN_MS, UI_DELAY_MAX_MS);

      const locationSelector = await this.findFirstVisibleSelector(
        page,
        LOCATION_INPUT_SELECTORS,
        SELECTOR_TIMEOUT_MS,
      );
      if (!locationSelector) {
        throw new Error("Unable to find the Jobs.cz location input");
      }

      usedSelectors.locationInput = locationSelector;
      this.log(`location input found: ${locationSelector}`);
      await this.typeIntoSearchField(page, locationSelector, searchParams.location);
      this.log("location filled");
      await randomDelay(UI_DELAY_MIN_MS, UI_DELAY_MAX_MS);

      const searchButtonSelector = await this.findFirstVisibleSelector(
        page,
        SEARCH_BUTTON_SELECTORS,
        SELECTOR_TIMEOUT_MS,
      );
      if (!searchButtonSelector) {
        throw new Error("Unable to find the Jobs.cz search button");
      }

      usedSelectors.searchButton = searchButtonSelector;
      this.log(`search button found: ${searchButtonSelector}`);
      await randomDelay(UI_DELAY_MIN_MS, UI_DELAY_MAX_MS);

      const waitForResultsUrl = page
        .waitForURL((url) => url.pathname.includes("/prace/"), {
          timeout: SELECTOR_TIMEOUT_MS,
        })
        .catch(() => undefined);

      await page.locator(searchButtonSelector).first().click();
      this.log("search submitted");

      await Promise.allSettled([
        waitForResultsUrl,
        page.waitForLoadState("domcontentloaded"),
      ]);

      const pageState = await this.waitForResultsPageState(page);
      if (pageState.kind === "blocked") {
        throw new CollectorError(
          "captcha_or_block",
          "Jobs.cz returned a block or CAPTCHA page",
        );
      }

      const resultUrl = await this.ensureRadius(page, searchParams.radius);

      this.log(`search result URL: ${resultUrl}`);

      return resultUrl;
    } catch (error) {
      if (error instanceof CollectorError) {
        if (error.stoppedBy === "captcha_or_block") {
          throw error;
        }

        throw new CollectorError(
          "ui_search_failed",
          `Unable to execute Jobs.cz UI search: ${error.message}`,
        );
      }

      throw new CollectorError(
        "ui_search_failed",
        `Unable to execute Jobs.cz UI search: ${this.toErrorMessage(error)}`,
      );
    }
  }

  private async ensureRadius(page: Page, radius: number): Promise<string> {
    const currentUrl = new URL(page.url());
    const radiusValue = String(radius);

    if (currentUrl.searchParams.get("locality[radius]") === radiusValue) {
      return currentUrl.toString();
    }

    currentUrl.searchParams.set("locality[radius]", radiusValue);
    const adjustedUrl = currentUrl.toString();

    this.log(`adjusting search result URL to enforce radius ${radius}: ${adjustedUrl}`);
    await this.navigateToResultsPage(page, adjustedUrl);

    return page.url();
  }

  private async navigateToResultsPage(
    page: Page,
    url: string,
    categoryUrl?: URL,
  ): Promise<ResultsPageState> {
    let lastError: unknown;

    for (let attempt = 1; attempt <= MAX_NAVIGATION_ATTEMPTS; attempt += 1) {
      try {
        this.log(
          `navigating to ${url} (attempt ${attempt}/${MAX_NAVIGATION_ATTEMPTS})`,
        );
        await this.navigateToDocument(page, url, categoryUrl);
        return await this.waitForResultsPageState(page);
      } catch (error) {
        lastError = error;

        if (
          error instanceof CollectorError &&
          error.stoppedBy === "captcha_or_block"
        ) {
          throw error;
        }

        const retryable = this.isRetryableNavigationError(error);
        const message = this.toErrorMessage(error);

        this.log(
          `navigation attempt ${attempt} failed for ${url}: ${message}`,
        );

        if (!retryable || attempt === MAX_NAVIGATION_ATTEMPTS) {
          break;
        }

        await randomDelay(
          NAVIGATION_RETRY_DELAY_MIN_MS,
          NAVIGATION_RETRY_DELAY_MAX_MS,
        );
      }
    }

    if (lastError instanceof CollectorError) {
      throw lastError;
    }

    throw new CollectorError(
      "navigation_error",
      `Unable to open ${url}: ${this.toErrorMessage(lastError)}`,
    );
  }

  private async navigateToNextResultsPage(
    page: Page,
    url: string,
    categoryUrl?: URL,
  ): Promise<ResultsPageState> {
    let lastError: unknown;

    for (let attempt = 1; attempt <= MAX_NAVIGATION_ATTEMPTS; attempt += 1) {
      try {
        this.log(
          `navigating to next page ${url} (attempt ${attempt}/${MAX_NAVIGATION_ATTEMPTS})`,
        );
        await this.navigateToDocument(page, url, categoryUrl);
        const cardSelector = await this.waitForResultCardsAfterPagination(page, url);

        return {
          kind: "results",
          cardSelector,
        };
      } catch (error) {
        lastError = error;

        if (
          error instanceof CollectorError &&
          error.stoppedBy === "captcha_or_block"
        ) {
          throw error;
        }

        const retryable = this.isRetryableNavigationError(error);
        const message = this.toErrorMessage(error);

        this.log(
          `next page navigation attempt ${attempt} failed for ${url}: ${message}`,
        );

        if (!retryable || attempt === MAX_NAVIGATION_ATTEMPTS) {
          break;
        }

        await randomDelay(
          NAVIGATION_RETRY_DELAY_MIN_MS,
          NAVIGATION_RETRY_DELAY_MAX_MS,
        );
      }
    }

    if (lastError instanceof CollectorError) {
      throw lastError;
    }

    throw new CollectorError(
      "navigation_error",
      `Unable to open ${url}: ${this.toErrorMessage(lastError)}`,
    );
  }

  private async waitForResultsPageState(page: Page): Promise<ResultsPageState> {
    const deadline = Date.now() + SELECTOR_TIMEOUT_MS;

    await page.waitForLoadState("domcontentloaded");

    while (Date.now() < deadline) {
      if (await this.isBlocked(page)) {
        return {
          kind: "blocked",
        };
      }

      const resultSelector = await this.findVisibleResultCardSelector(page);
      if (resultSelector) {
        await page.locator(resultSelector).first().waitFor({
          state: "visible",
          timeout: 1_000,
        });
        this.log(`results loaded with selector: ${resultSelector}`);
        return {
          kind: "results",
          cardSelector: resultSelector,
        };
      }

      const emptySelector = await this.findVisibleEmptyResultSelector(page);
      if (emptySelector) {
        this.log(`results page is empty (${emptySelector})`);
        return {
          kind: "empty",
        };
      }

      await page.waitForTimeout(RESULTS_STATE_POLL_MS);
    }

    if (await this.isBlocked(page)) {
      return {
        kind: "blocked",
      };
    }

    throw await this.describeResultsFailure(
      page,
      "results_not_loaded",
      `No result cards or confirmed empty page appeared within ${SELECTOR_TIMEOUT_MS / 1000} s`,
    );
  }

  private async waitForResultCardsAfterPagination(
    page: Page,
    url: string,
  ): Promise<string> {
    const deadline = Date.now() + RESULT_CARDS_TIMEOUT_MS;

    while (Date.now() < deadline) {
      if (await this.isBlocked(page)) {
        throw await this.describeResultsFailure(
          page,
          "captcha_or_block",
          "Jobs.cz returned a block or CAPTCHA page",
        );
      }

      const resultSelector = await this.findVisibleResultCardSelector(page);
      if (resultSelector) {
        await page.waitForSelector(resultSelector, {
          state: "visible",
          timeout: RESULT_CARDS_TIMEOUT_MS,
        });
        return resultSelector;
      }

      await page.waitForTimeout(RESULTS_STATE_POLL_MS);
    }

    throw await this.describeResultsFailure(
      page,
      "result_cards_timeout",
      `No result cards appeared within ${RESULT_CARDS_TIMEOUT_MS / 1000} s after opening ${this.diagnosticUrl(url)}`,
    );
  }

  private async waitForCardsToSettle(
    page: Page,
    cardSelector?: string,
  ): Promise<void> {
    if (!cardSelector) {
      return;
    }

    await page.locator(cardSelector).first().waitFor({
      state: "visible",
      timeout: 1_000,
    });
    await randomDelay(RESULTS_SETTLE_DELAY_MIN_MS, RESULTS_SETTLE_DELAY_MAX_MS);
  }

  private async acceptCookiesIfPresent(page: Page): Promise<void> {
    const selector = await this.findFirstVisibleSelector(
      page,
      COOKIE_ACCEPT_SELECTORS,
      3_000,
    );

    if (!selector) {
      return;
    }

    try {
      await page.locator(selector).first().click();
      this.log(`cookie banner accepted with selector: ${selector}`);
    } catch {
      // Cookie overlays can be transient, so a failed click should not stop collection.
    }
  }

  private async typeIntoSearchField(
    page: Page,
    selector: string,
    value: string,
  ): Promise<void> {
    const locator = page.locator(selector).first();

    await locator.focus();
    await locator.press("ControlOrMeta+A").catch(() => undefined);
    await locator.press("Backspace").catch(() => undefined);
    await locator.pressSequentially(value, { delay: 80 });
    await randomDelay(UI_DELAY_MIN_MS, UI_DELAY_MAX_MS);
    await locator.press("Enter");
  }

  private async extractJobsFromPage(
    page: Page,
    pageNumber: number,
    cardSelector?: string,
  ): Promise<Job[]> {
    const resolvedCardSelector =
      cardSelector ?? (await this.findVisibleResultCardSelector(page));

    if (!resolvedCardSelector) {
      return [];
    }

    const cardLocator = page.locator(resolvedCardSelector);

    return cardLocator.evaluateAll(
      (cards, payload) => {
        return cards
          .map((card) => {
            const titleLink = card.querySelector<HTMLAnchorElement>(
              'a.SearchResultCard__titleLink, h2[data-testid="job-card-title"] a[data-testid="advert-link"]',
            );
            const locationElement = card.querySelector<HTMLElement>(
              'li[data-test="serp-locality"]',
            );
            const footerItems = Array.from(
              card.querySelectorAll<HTMLElement>(
                ".SearchResultCard__footerItem",
              ),
            );
            const betaFields = new Map(
              [...card.querySelectorAll("li > .accessibility-hidden")].map((label) => [
                label.textContent?.trim(),
                label.parentElement?.querySelector(":scope > span:not(.accessibility-hidden)")?.textContent?.trim(),
              ]),
            );
            const companyText =
              footerItems
                .find((item) => item.getAttribute("data-test") !== "serp-locality")
                ?.textContent?.trim() ?? betaFields.get("Název firmy:") ?? "";

            if (!titleLink) {
              return null;
            }

            const url = new URL(titleLink.href, window.location.href);
            url.search = "";
            url.hash = "";

            return {
              title: titleLink.textContent?.trim() ?? "",
              company: companyText,
              location: locationElement?.textContent?.trim() ?? betaFields.get("Lokalita:") ?? "",
              url: url.toString(),
              page: payload.currentPage,
              source: payload.source,
            };
          })
          .filter((item): item is Job => {
            return (
              item !== null &&
              item.title.length > 0 &&
              item.company.length > 0 &&
              item.location.length > 0 &&
              item.url.length > 0
            );
          });
      },
      { source: this.source, currentPage: pageNumber },
    );
  }

  private async readReportedTotal(page: Page): Promise<number | undefined> {
    return page.evaluate(() => {
      const classic = document.querySelector("#search-result-container .SearchHeader strong");
      const betaHeader = document.querySelector('[data-testid="search-results-section-stack"]')
        ?.previousElementSibling;
      const betaCount = [...(betaHeader?.querySelectorAll("strong") ?? [])].find((element) =>
        /^Našli jsme\s+[\d.\s]+\s+nab(?:ídek|ídku|ídky)$/i.test(element.parentElement?.textContent?.trim() ?? ""),
      );
      const value = (classic ?? betaCount)?.textContent?.trim();
      if (!value || !/^(?:\d+|\d{1,3}(?:[.\s]+\d{3})+)$/.test(value)) return undefined;
      const total = Number(value.replace(/[.\s]/g, ""));
      return Number.isSafeInteger(total) ? total : undefined;
    }).catch(() => undefined);
  }

  private async readLastPageNumber(page: Page): Promise<number | undefined> {
    const lastUrl = await page.evaluate(() => {
      const links = document.querySelectorAll<HTMLLinkElement | HTMLAnchorElement>(
        'link[rel~="last"][href], a[rel~="last"][href]',
      );
      return [...links].map((link) => link.href).find((href) => {
        const url = new URL(href);
        return url.origin === location.origin && url.pathname === location.pathname;
      });
    }).catch(() => undefined);
    return lastUrl ? this.pageNumberFromUrl(new URL(lastUrl)) : undefined;
  }

  private pageNumberFromUrl(url: URL): number | undefined {
    const value = url.searchParams.get("page");
    const pageNumber = Number(value);
    return value && /^\d+$/.test(value) && Number.isSafeInteger(pageNumber) && pageNumber > 0
      ? pageNumber
      : undefined;
  }

  private async findNextPage(
    page: Page,
    categorySearch: boolean,
    currentPage: number,
    itemsOnPage: number,
  ): Promise<NextPageState> {
    const deadline = Date.now() + NEXT_PAGE_TIMEOUT_MS;

    while (Date.now() < deadline) {
      let unusableNextControl = false;
      for (const selector of NEXT_PAGE_SELECTORS) {
        const scopedSelector = categorySearch && selector.startsWith("a:has-text")
          ? `.Pagination ${selector}`
          : selector;
        const locator = page.locator(scopedSelector).first();

        try {
          if (!(await locator.isVisible())) {
            continue;
          }

          if (await this.isPaginationControlDisabled(locator)) {
            return { endConfirmed: true };
          }

          const href = await locator.getAttribute("href");
          if (!href?.trim() || (categorySearch && href.trim().startsWith("#"))) {
            unusableNextControl = true;
            continue;
          }

          const url = new URL(href, page.url());
          if (categorySearch && !this.isPublicResultsUrl(url)) {
            unusableNextControl = true;
            continue;
          }
          return { url: url.toString(), endConfirmed: false };
        } catch {
          unusableNextControl = true;
        }
      }

      const numberedPage = await this.inspectNumberedPagination(page, currentPage, itemsOnPage);
      if (categorySearch && numberedPage.url && this.isPublicResultsUrl(new URL(numberedPage.url))) {
        return numberedPage;
      }
      if (numberedPage.endConfirmed && !unusableNextControl) {
        return numberedPage;
      }

      await page.waitForTimeout(200);
    }

    return { endConfirmed: false };
  }

  private async inspectNumberedPagination(
    page: Page,
    currentPage: number,
    itemsOnPage: number,
  ): Promise<NextPageState> {
    return page.evaluate(({ currentPage, itemsOnPage }) => {
      const current = document.querySelector<HTMLAnchorElement>('.Pagination .Pagination__link[aria-current="page"]');
      if (current?.getClientRects().length) {
        const currentItem = current.parentElement;
        const next = currentItem?.nextElementSibling?.querySelector<HTMLAnchorElement>(".Pagination__link[href]");
        if (next?.getClientRects().length) {
          const currentNumber = Number(new URL(current.href).searchParams.get("page") ?? 1);
          const nextNumber = Number(new URL(next.href).searchParams.get("page"));
          if (nextNumber === currentNumber + 1) {
            return { url: next.href, endConfirmed: false };
          }
        }
        return { endConfirmed: currentItem?.matches(".Pagination__item:last-child") ?? false };
      }

      const resultCount = document.querySelector("#search-result-container .SearchHeader strong");
      const countText = resultCount?.textContent?.replace(/\s/g, "") ?? "";
      return {
        endConfirmed: currentPage === 1 && !document.querySelector(".Pagination") &&
          Boolean(resultCount?.getClientRects().length) &&
          /^\d+$/.test(countText) && Number(countText) === itemsOnPage,
      };
    }, { currentPage, itemsOnPage });
  }

  private isPublicResultsUrl(url: URL): boolean {
    return (url.protocol === "https:" || url.protocol === "http:") &&
      ["www.jobs.cz", "jobs.cz", "beta.jobs.cz"].includes(url.hostname) &&
      url.pathname.startsWith("/prace/");
  }

  private normalizePaginationUrl(value: string): string {
    const url = new URL(value);
    url.hash = "";
    if (url.searchParams.get("page") === "1") {
      url.searchParams.delete("page");
    }
    url.searchParams.sort();
    return url.toString();
  }

  private async isPaginationControlDisabled(locator: Locator): Promise<boolean> {
    try {
      return await locator.evaluate((element) => {
        const htmlElement = element as HTMLElement;
        const className =
          typeof htmlElement.className === "string"
            ? htmlElement.className.toLowerCase()
            : "";

        return (
          element.getAttribute("aria-disabled") === "true" ||
          element.getAttribute("data-disabled") === "true" ||
          element.hasAttribute("disabled") ||
          className.includes("disabled")
        );
      });
    } catch {
      return false;
    }
  }

  private async findVisibleResultCardSelector(page: Page): Promise<string | null> {
    for (const selector of RESULT_CARD_SELECTORS) {
      const locator = page.locator(selector).first();

      try {
        if (await locator.isVisible()) {
          return selector;
        }
      } catch {
        // Ignore transient selector failures and keep probing the page.
      }
    }

    return null;
  }

  private async findVisibleEmptyResultSelector(
    page: Page,
  ): Promise<string | null> {
    for (const selector of EMPTY_RESULT_SELECTORS) {
      const locator = page.locator(selector).first();

      try {
        if (await locator.isVisible()) {
          return selector;
        }
      } catch {
        // Ignore transient selector failures and keep probing the page.
      }
    }

    return null;
  }

  private async findFirstVisibleSelector(
    page: Page,
    selectors: string[],
    timeoutMs: number,
  ): Promise<string | null> {
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
      for (const selector of selectors) {
        const locator = page.locator(selector).first();

        try {
          if (await locator.isVisible()) {
            return selector;
          }
        } catch {
          // Keep trying the remaining selectors until the timeout expires.
        }
      }

      await page.waitForTimeout(200);
    }

    return null;
  }

  private async isBlocked(page: Page): Promise<boolean> {
    try {
      const [title, bodyText] = await Promise.all([
        page.title().catch(() => ""),
        page.locator("body").innerText().catch(() => ""),
      ]);
      const content = `${title}\n${bodyText}`.toLowerCase();

      return [
        "captcha",
        "robot check",
        "nejste robot",
        "verify you are human",
        "access denied",
        "request blocked",
        "too many requests",
        "security check",
        "ověřte, že nejste",
      ].some((marker) => content.includes(marker)) ||
        /^(blocked|ověření)$/i.test(title.trim());
    } catch {
      return false;
    }
  }

  private isRetryableNavigationError(error: unknown): boolean {
    if (error instanceof CollectorError) {
      return (
        error.retryable ||
        error.stoppedBy === "results_not_loaded" ||
        error.stoppedBy === "result_cards_timeout"
      );
    }

    if (!(error instanceof Error)) {
      return false;
    }

    const message = error.message.toLowerCase();

    return (
      error.name === "TimeoutError" ||
      message.includes("timeout") ||
      message.includes("net::err") ||
      message.includes("navigation") ||
      message.includes("target page, context or browser has been closed")
    );
  }

  private normalizeCollectorError(error: unknown): CollectorError {
    if (error instanceof CollectorError) {
      return error;
    }

    return new CollectorError("error", this.toErrorMessage(error), "error");
  }

  private async navigateToDocument(page: Page, url: string, categoryUrl?: URL): Promise<void> {
    const startedAt = Date.now();
    const documents: { status: number; url: string }[] = [];
    const recordDocument = (response: Response) => {
      try {
        if (response.request().isNavigationRequest() && response.frame() === page.mainFrame()) {
          documents.push({ status: response.status(), url: this.diagnosticUrl(response.url()) });
        }
      } catch {
        // A canceled navigation may no longer have an associated frame.
      }
    };

    page.on("response", recordDocument);
    let response: Response | null;
    try {
      response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: LOAD_TIMEOUT_MS });
    } catch (error) {
      this.log(`document navigation failed ${JSON.stringify({
        requestedUrl: this.diagnosticUrl(url), finalUrl: this.diagnosticUrl(page.url()),
        durationMs: Date.now() - startedAt, documents, error: this.toErrorMessage(error),
      })}`);
      throw error;
    } finally {
      page.off("response", recordDocument);
    }

    const finalUrl = this.diagnosticUrl(page.url());
    const status = response?.status();
    const retryAfter = response?.headers()["retry-after"];
    this.log(`document navigation ${JSON.stringify({
      requestedUrl: this.diagnosticUrl(url), finalUrl, status, durationMs: Date.now() - startedAt,
      documents, contentType: response?.headers()["content-type"], retryAfter,
      dom: categoryUrl ? await this.inspectResultsDom(page) : undefined,
    })}`);
    if (status === undefined) {
      throw new CollectorError("navigation_error", `Jobs.cz navigation returned no HTTP response at ${finalUrl}`);
    }
    if ([401, 403, 429, 451].includes(status) || (status >= 400 && await this.isBlocked(page))) {
      throw new CollectorError("captcha_or_block",
        `Jobs.cz denied access or displayed a challenge (HTTP ${status}) at ${finalUrl}`);
    }
    if (status >= 400) {
      if (retryAfter) {
        throw new CollectorError(
          "captcha_or_block",
          `Jobs.cz requested a pause at ${finalUrl} (HTTP ${status}, Retry-After: ${retryAfter})`,
        );
      }
      throw new CollectorError(
        "navigation_error",
        `Jobs.cz returned HTTP ${status} at ${finalUrl}`,
        "navigation_error",
        [502, 503, 504].includes(status),
      );
    }
    if (!categoryUrl) return;

    const destination = new URL(page.url());
    if (!this.isPublicResultsUrl(destination)) {
      const requiresSignIn = (destination.hostname === "jobs.cz" || destination.hostname.endsWith(".jobs.cz")) &&
        /^\/(?:prihlasit|prihlaseni|muj)(?:[-/]|$)/i.test(destination.pathname);
      throw new CollectorError(
        requiresSignIn ? "captcha_or_block" : "navigation_error",
        `Jobs.cz redirected the search to ${finalUrl} (HTTP ${status})${requiresSignIn ? " and requires sign-in" : " outside the public results pages"}`,
      );
    }

    if (destination.hostname === "beta.jobs.cz") {
      const expectedCategory = categoryUrl.searchParams.get("field[]");
      const categoryIds = [...destination.searchParams]
        .filter(([name]) => /^workAreaIds\[\d*\]$/.test(name))
        .map(([, value]) => value);
      if (destination.pathname !== categoryUrl.pathname ||
          categoryIds.length !== 1 || categoryIds[0] !== expectedCategory) {
        throw new CollectorError(
          "navigation_error",
          `Jobs.cz beta did not preserve the requested category or location at ${finalUrl}`,
        );
      }

      const radius = categoryUrl.searchParams.get("locality[radius]");
      if (radius && radius !== "0") {
        throw new CollectorError(
          "navigation_error",
          `The requested radius of ${radius} km could not be verified on Jobs.cz beta at ${finalUrl}`,
        );
      }
    }
  }

  private async inspectResultsDom(page: Page) {
    return page.evaluate((selectors) => {
      const dom = {
        visible(element: Element) {
          return element.getClientRects().length > 0 && getComputedStyle(element).visibility === "visible";
        },
      };
      const dialogs = [...document.querySelectorAll('dialog[open], [role="dialog"]')].filter(dom.visible);
      const betaLabels = [...document.querySelectorAll(
        'article:has(h2[data-testid="job-card-title"]) li > .accessibility-hidden',
      )].map((label) => label.textContent?.trim());
      return {
        title: document.title.slice(0, 160),
        readyState: document.readyState,
        cardsBySelector: Object.fromEntries(selectors.map((selector) => {
          const cards = [...document.querySelectorAll(selector)];
          return [selector, { found: cards.length, visible: cards.filter(dom.visible).length }];
        })),
        titleLinks: document.querySelectorAll(
          'a.SearchResultCard__titleLink, h2[data-testid="job-card-title"] a[data-testid="advert-link"]',
        ).length,
        locationFields: document.querySelectorAll('li[data-test="serp-locality"]').length +
          betaLabels.filter((label) => label === "Lokalita:").length,
        companyFields: document.querySelectorAll(".SearchResultCard__footerItem:not([data-test=serp-locality])").length +
          betaLabels.filter((label) => label === "Název firmy:").length,
        visibleDialogs: dialogs.length,
        cookieDialog: dialogs.some((dialog) => /cookie|souhlas/i.test(dialog.textContent ?? "")),
        challengeFrame: [...document.querySelectorAll("iframe[title], iframe[src]")]
          .some((frame) => dom.visible(frame) && /captcha|challenge/i.test(
            `${frame.getAttribute("title") ?? ""} ${frame.getAttribute("src") ?? ""}`,
          )),
      };
    }, RESULT_CARD_SELECTORS).catch((error: unknown) => {
      this.log(`DOM diagnostics unavailable: ${this.toErrorMessage(error)}`);
      return undefined;
    });
  }

  private async describeResultsFailure(
    page: Page,
    reason: CollectStoppedBy,
    message: string,
  ): Promise<CollectorError> {
    const url = this.diagnosticUrl(page.url());
    const dom = await this.inspectResultsDom(page);
    if (dom?.challengeFrame && dom.titleLinks === 0) {
      reason = "captcha_or_block";
      message = "Jobs.cz displayed a browser challenge instead of results";
    }
    this.log(`results inspection failed ${JSON.stringify({ url, reason, message, dom })}`);
    const hints = dom ? [
      dom.title ? `page title: "${dom.title}"` : "",
      `${dom.cardsBySelector[RESULT_CARD_SELECTORS[0]]?.found ?? 0} standard cards and ${dom.titleLinks} title links`,
      dom.cookieDialog ? "visible cookie dialog" : "",
      dom.challengeFrame ? "visible challenge frame" : "",
    ].filter(Boolean) : [];
    return new CollectorError(reason, `${message} at ${url}${hints.length ? ` (${hints.join(", ")})` : ""}`);
  }

  private diagnosticUrl(value: string): string {
    const url = new URL(value);
    url.username = "";
    url.password = "";
    url.hash = "";
    if (!this.isPublicResultsUrl(url)) url.search = "";
    return url.toString();
  }

  private toErrorMessage(error: unknown): string {
    if (error instanceof Error && error.message.trim() !== "") {
      return error.message;
    }

    return "Unknown collector error";
  }

  private log(message: string): void {
    console.log(`[jobs.cz] ${message}`);
  }
}
