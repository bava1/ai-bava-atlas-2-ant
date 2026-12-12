import type { Page } from "playwright";

import {
  SrealitySearchError,
  type SrealityListing,
  type SrealityResultsScrapeResult,
} from "../../types/sreality";
import { SREALITY_SELECTORS } from "./srealitySelectors";

const RESULTS_TIMEOUT_MS = 30_000;
const MAX_SREALITY_PAGES = 100;

export class SrealityResultsScraper {
  public async scrape(page: Page): Promise<SrealityResultsScrapeResult> {
    const listingsByUrl = new Map<string, SrealityListing>();
    let pagesVisited = 0;
    let advertisementsSkipped = 0;
    let duplicatesRemoved = 0;
    let status: SrealityResultsScrapeResult["status"] = "complete";
    let stoppedBy: SrealityResultsScrapeResult["stoppedBy"] = "no_next_page";
    let errorMessage: string | undefined;
    const visitedPageUrls = new Set<string>();

    while (true) {
      const currentUrl = page.url();

      if (visitedPageUrls.has(currentUrl)) {
        status = "partial";
        stoppedBy = "pagination_cycle_detected";
        errorMessage = `Pagination returned to an already visited URL: ${currentUrl}`;
        break;
      }
      visitedPageUrls.add(currentUrl);

      if (pagesVisited >= MAX_SREALITY_PAGES) {
        status = "partial";
        stoppedBy = "safety_page_limit";
        errorMessage = `Sreality safety limit of ${MAX_SREALITY_PAGES} pages was reached`;
        break;
      }

      try {
        await this.waitForResults(page);
        const pageNumber = pagesVisited + 1;
        const pageListings = await this.extractListings(page, pageNumber);

        if (pageListings.length === 0) {
          throw new SrealitySearchError(
            "result_parse_failed",
            `No Sreality listings could be extracted from ${page.url()}`,
          );
        }

        pagesVisited += 1;
        advertisementsSkipped += await this.countAdvertisements(page);

        for (const listing of pageListings) {
          if (listingsByUrl.has(listing.url)) {
            duplicatesRemoved += 1;
          }
          listingsByUrl.set(listing.url, listing);
        }

        this.log(
          `Page ${pagesVisited}: ${pageListings.length} listings ` +
            `(${listingsByUrl.size} unique total)`,
        );

        const nextPageButton = page
          .locator(SREALITY_SELECTORS.pagination)
          .locator(SREALITY_SELECTORS.nextPageButton);

        if (
          !(await nextPageButton.isVisible().catch(() => false)) ||
          (await nextPageButton.isDisabled().catch(() => true))
        ) {
          break;
        }

        await this.openNextPage(page, nextPageButton);
      } catch (error) {
        if (listingsByUrl.size === 0) {
          throw error;
        }

        status = "partial";
        stoppedBy = "pagination_error";
        errorMessage = this.toMessage(error);
        this.log(`Partial collection: ${errorMessage}`);
        break;
      }
    }

    return {
      listings: Array.from(listingsByUrl.values()),
      pagesVisited,
      advertisementsSkipped,
      duplicatesRemoved,
      status,
      stoppedBy,
      ...(errorMessage ? { error: errorMessage } : {}),
    };
  }

  private async waitForResults(page: Page): Promise<void> {
    try {
      await page.locator(SREALITY_SELECTORS.resultsList).waitFor({
        state: "visible",
        timeout: RESULTS_TIMEOUT_MS,
      });
      await page.locator(SREALITY_SELECTORS.resultCards).first().waitFor({
        state: "visible",
        timeout: RESULTS_TIMEOUT_MS,
      });
    } catch (error) {
      throw new SrealitySearchError(
        "result_page_timeout",
        `Timed out while waiting for Sreality results on ${page.url()}`,
        { cause: this.toMessage(error) },
      );
    }
  }

  private async extractListings(
    page: Page,
    pageNumber: number,
  ): Promise<SrealityListing[]> {
    return page.locator(SREALITY_SELECTORS.resultCards).evaluateAll((cards, currentPage) =>
      cards.flatMap((card) => {
        const link = card.querySelector<HTMLAnchorElement>('a[href^="/detail/"]');
        const fields = Array.from(card.querySelectorAll("p"))
          .map((element) =>
            element.textContent
              ?.replace(/\u00a0/g, " ")
              .replace(/\s+/g, " ")
              .trim() ?? "",
          )
          .filter((value) => value !== "");

        if (!link || fields.length < 3) {
          return [];
        }

        return [{
          title: fields[0],
          location: fields[1],
          price: fields[2],
          url: new URL(link.getAttribute("href") ?? "", "https://www.sreality.cz").toString(),
          page: currentPage,
        }];
      }),
      pageNumber,
    );
  }

  private async countAdvertisements(page: Page): Promise<number> {
    return page.locator(SREALITY_SELECTORS.nativeAdvertisements).evaluateAll((elements) => {
      const advertisementRoots = new Set<Element>();

      for (const element of elements) {
        advertisementRoots.add(element.closest("li") ?? element);
      }

      return advertisementRoots.size;
    });
  }

  private async openNextPage(
    page: Page,
    nextPageButton: ReturnType<Page["getByRole"]>,
  ): Promise<void> {
    const previousUrl = page.url();
    const previousFirstCardId = await page
      .locator(SREALITY_SELECTORS.resultCards)
      .first()
      .getAttribute("id");

    try {
      await Promise.all([
        page.waitForFunction(
          ({ oldUrl, oldFirstCardId, cardSelector }) => {
            const firstCardId = document
              .querySelector(cardSelector)
              ?.getAttribute("id");

            return (
              window.location.href !== oldUrl ||
              (typeof firstCardId === "string" &&
                firstCardId !== "" &&
                firstCardId !== oldFirstCardId)
            );
          },
          {
            oldUrl: previousUrl,
            oldFirstCardId: previousFirstCardId,
            cardSelector: SREALITY_SELECTORS.resultCards,
          },
          { timeout: RESULTS_TIMEOUT_MS },
        ),
        nextPageButton.click(),
      ]);
      await page.waitForLoadState("domcontentloaded");
    } catch (error) {
      throw new SrealitySearchError(
        "pagination_failed",
        `Could not open the next Sreality results page from ${previousUrl}`,
        { currentUrl: page.url(), cause: this.toMessage(error) },
      );
    }
  }

  private toMessage(error: unknown): string {
    return error instanceof Error ? error.message : "Unknown error";
  }

  private log(message: string): void {
    console.log(`[SrealityResultsScraper] ${message}`);
  }
}
