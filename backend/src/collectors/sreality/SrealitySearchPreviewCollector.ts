import type { Locator, Page } from "playwright";

import { BrowserService } from "../../services/BrowserService";
import {
  SrealitySearchError,
  type SrealitySearchPreviewResult,
} from "../../types/sreality";
import {
  DEFAULT_SREALITY_FILTERS,
  SREALITY_FILTER_URL,
  SREALITY_OFFER_TYPES,
  SREALITY_PROPERTY_TYPES,
} from "./srealityConfig";
import { SREALITY_SELECTORS } from "./srealitySelectors";
import { SrealityResultsScraper } from "./SrealityResultsScraper";

const NAVIGATION_TIMEOUT_MS = 45_000;
const FILTER_TIMEOUT_MS = 20_000;
const RESULT_COUNT_TIMEOUT_MS = 10_000;
const SUBMISSION_TIMEOUT_MS = 30_000;
const CONSENT_BUTTON_NAMES = [
  "Souhlasím",
  "I agree",
  "Соглашаюсь",
  "Accept",
  "Accept all",
] as const;

export class SrealitySearchPreviewCollector {
  public constructor(
    private readonly browserService: BrowserService = new BrowserService(),
    private readonly resultsScraper = new SrealityResultsScraper(),
  ) {}

  public async collect(priceTo: number): Promise<SrealitySearchPreviewResult> {
    const startedAt = Date.now();
    const session = await this.browserService.createSession();

    try {
      await this.openFilterPage(session.page);
      await this.applyFixedFilters(session.page);

      const submitButton = session.page.locator(
        SREALITY_SELECTORS.submitButton,
      );
      const previousTotalText = (await submitButton.innerText()).trim();
      await this.applyMaximumPrice(session.page, priceTo);
      const reportedTotalText = await this.waitForUpdatedReportedTotal(
        session.page,
        submitButton,
        previousTotalText,
      );
      const reportedTotal = this.parseReportedTotal(reportedTotalText);

      this.log(`Reported total text: ${reportedTotalText}`);
      this.log(`Reported total: ${reportedTotal}`);

      const resultUrl = await this.submitSearch(session.page, submitButton);
      this.log(`Result URL: ${resultUrl}`);
      const scrapedResults = await this.resultsScraper.scrape(session.page);

      return {
        source: "sreality.cz",
        reportedTotal,
        reportedTotalText,
        requestedUrl: SREALITY_FILTER_URL,
        resultUrl,
        pagesVisited: scrapedResults.pagesVisited,
        collectedTotal: scrapedResults.listings.length,
        listings: scrapedResults.listings,
        status: scrapedResults.status,
        stoppedBy: scrapedResults.stoppedBy,
        ...(scrapedResults.error ? { error: scrapedResults.error } : {}),
        filters: {
          ...DEFAULT_SREALITY_FILTERS,
          layouts: [...DEFAULT_SREALITY_FILTERS.layouts],
          priceTo,
        },
        meta: {
          status: "success",
          checkedAt: new Date().toISOString(),
          advertisementsSkipped: scrapedResults.advertisementsSkipped,
          duplicatesRemoved: scrapedResults.duplicatesRemoved,
        },
      };
    } catch (error) {
      throw this.normalizeError(error);
    } finally {
      await this.browserService.closeSession(session);
      this.log(
        `Collection completed in ${((Date.now() - startedAt) / 1_000).toFixed(1)} s`,
      );
    }
  }

  private async openFilterPage(page: Page): Promise<void> {
    try {
      await page.goto(SREALITY_FILTER_URL, {
        waitUntil: "domcontentloaded",
        timeout: NAVIGATION_TIMEOUT_MS,
      });
      await this.acceptConsentIfRedirected(page);
      await page.locator(SREALITY_SELECTORS.form).waitFor({
        state: "visible",
        timeout: FILTER_TIMEOUT_MS,
      });
      await page.locator(SREALITY_SELECTORS.submitButton).waitFor({
        state: "visible",
        timeout: FILTER_TIMEOUT_MS,
      });
      await this.dismissInterferingDialog(page);
      this.log("Opened filter page");
    } catch (error) {
      if (error instanceof SrealitySearchError) {
        throw error;
      }

      if (await this.isBlocked(page)) {
        throw new SrealitySearchError(
          "captcha_or_block",
          "Sreality returned a CAPTCHA or block page",
        );
      }

      throw new SrealitySearchError(
        "filter_page_timeout",
        "Timed out while opening the Sreality filter page",
        { cause: this.toMessage(error) },
      );
    }
  }

  private async dismissInterferingDialog(page: Page): Promise<void> {
    const dialog = page.getByRole("dialog").first();

    if (!(await dialog.isVisible().catch(() => false))) {
      return;
    }

    await page.keyboard.press("Escape");

    try {
      await dialog.waitFor({ state: "hidden", timeout: 5_000 });
    } catch (error) {
      throw new SrealitySearchError(
        "filter_state_failed",
        "Could not dismiss a dialog covering the Sreality filters",
        { cause: this.toMessage(error) },
      );
    }
  }

  private async acceptConsentIfRedirected(page: Page): Promise<void> {
    if (!new URL(page.url()).hostname.endsWith("seznam.cz")) {
      return;
    }

    await page.locator("button:visible").first().waitFor({
      state: "visible",
      timeout: FILTER_TIMEOUT_MS,
    });

    for (const name of CONSENT_BUTTON_NAMES) {
      const roleButton = page.getByRole("button", { name, exact: true }).first();
      const button = (await roleButton.isVisible().catch(() => false))
        ? roleButton
        : page.locator("button").filter({ hasText: name }).first();

      if (await button.isVisible().catch(() => false)) {
        await Promise.all([
          page.waitForURL((url) => url.hostname.includes("sreality.cz"), {
            timeout: FILTER_TIMEOUT_MS,
          }),
          button.click(),
        ]);
        return;
      }
    }

    throw new SrealitySearchError(
      "filter_not_found",
      "Could not find the consent action before the Sreality filter page",
      { currentUrl: page.url() },
    );
  }

  private async applyFixedFilters(page: Page): Promise<void> {
    await this.resetPropertyTypes(page);
    await this.ensureChecked(
      await this.findCheckbox(
        page,
        SREALITY_SELECTORS.propertyType(DEFAULT_SREALITY_FILTERS.propertyType),
        DEFAULT_SREALITY_FILTERS.propertyType,
      ),
      DEFAULT_SREALITY_FILTERS.propertyType,
    );
    this.log(`Property type: ${DEFAULT_SREALITY_FILTERS.propertyType}`);

    await this.resetOfferTypes(page);
    await this.ensureChecked(
      await this.findCheckbox(
        page,
        SREALITY_SELECTORS.offerType(DEFAULT_SREALITY_FILTERS.offerType),
        DEFAULT_SREALITY_FILTERS.offerType,
      ),
      DEFAULT_SREALITY_FILTERS.offerType,
    );
    this.log(`Offer type: ${DEFAULT_SREALITY_FILTERS.offerType}`);

    await this.resetLayouts(page);
    for (const layout of DEFAULT_SREALITY_FILTERS.layouts) {
      await this.ensureChecked(
        await this.findCheckbox(
          page,
          SREALITY_SELECTORS.layout(layout),
          layout,
        ),
        layout,
      );
    }
    this.log(`Layouts: ${DEFAULT_SREALITY_FILTERS.layouts.join(", ")}`);
  }

  private async resetPropertyTypes(page: Page): Promise<void> {
    for (const propertyType of SREALITY_PROPERTY_TYPES) {
      await this.ensureUnchecked(
        await this.findCheckbox(
          page,
          SREALITY_SELECTORS.propertyType(propertyType),
          propertyType,
        ),
        propertyType,
      );
    }
  }

  private async resetOfferTypes(page: Page): Promise<void> {
    for (const offerType of SREALITY_OFFER_TYPES) {
      await this.ensureUnchecked(
        await this.findCheckbox(
          page,
          SREALITY_SELECTORS.offerType(offerType),
          offerType,
        ),
        offerType,
      );
    }
  }

  private async resetLayouts(page: Page): Promise<void> {
    const layoutInputs = page.locator(
      'input[data-e2e^="checkbox-group-item-category_sub_cb-"]',
    );
    const layoutIdentifiers = await layoutInputs.evaluateAll((inputs) =>
      inputs.flatMap((input) => {
        const dataE2e = input.getAttribute("data-e2e");
        return dataE2e
          ? [{
              dataE2e,
              label:
                input.getAttribute("aria-label") ??
                input.getAttribute("name") ??
                dataE2e,
            }]
          : [];
      }),
    );

    if (layoutIdentifiers.length === 0) {
      throw new SrealitySearchError(
        "filter_not_found",
        "Could not find Sreality layout filters",
      );
    }

    for (const { dataE2e, label } of layoutIdentifiers) {
      const locator = page.locator(
        `input[data-e2e="${dataE2e}"]`,
      ).first();

      if ((await locator.count()) === 0) {
        continue;
      }

      await this.ensureUnchecked(
        locator,
        label,
      );
    }
  }

  private async findCheckbox(
    page: Page,
    primarySelector: string,
    accessibleName: string,
  ): Promise<Locator> {
    const primary = page.locator(primarySelector).first();

    try {
      await primary.waitFor({ state: "attached", timeout: 2_000 });
      return primary;
    } catch {
      const fallback = page.getByRole("checkbox", {
        name: accessibleName,
        exact: true,
      }).first();

      try {
        await fallback.waitFor({ state: "attached", timeout: 2_000 });
        return fallback;
      } catch {
        throw new SrealitySearchError(
          "filter_not_found",
          `Could not find Sreality filter: ${accessibleName}`,
          { accessibleName, primarySelector },
        );
      }
    }
  }

  private async ensureChecked(locator: Locator, label: string): Promise<void> {
    try {
      if (!(await locator.isChecked())) {
        await locator.check();
      }
      if (!(await locator.isChecked())) {
        throw new Error("Checkbox remained unchecked");
      }
    } catch (error) {
      throw new SrealitySearchError(
        "filter_state_failed",
        `Could not select Sreality filter: ${label}`,
        { label, cause: this.toMessage(error) },
      );
    }
  }

  private async ensureUnchecked(locator: Locator, label: string): Promise<void> {
    try {
      if (await locator.isChecked()) {
        await locator.uncheck();
      }
      if (await locator.isChecked()) {
        throw new Error("Checkbox remained checked");
      }
    } catch (error) {
      throw new SrealitySearchError(
        "filter_state_failed",
        `Could not clear Sreality filter: ${label}`,
        { label, cause: this.toMessage(error) },
      );
    }
  }

  private async applyMaximumPrice(page: Page, priceTo: number): Promise<void> {
    const input = page.locator(SREALITY_SELECTORS.priceTo).first();

    try {
      await input.waitFor({ state: "visible", timeout: FILTER_TIMEOUT_MS });
      await input.fill("");
      await input.fill(String(priceTo));
      await input.press("Tab");

      const appliedValue = await input.inputValue();

      if (appliedValue.replace(/\s/g, "") !== String(priceTo)) {
        throw new Error("Maximum price input did not retain the requested value");
      }
      this.log(`Maximum price field value: ${appliedValue}`);
    } catch (error) {
      throw new SrealitySearchError(
        "price_input_failed",
        "Could not set the maximum price",
        { priceTo, cause: this.toMessage(error) },
      );
    }
  }

  private async waitForUpdatedReportedTotal(
    page: Page,
    submitButton: Locator,
    previousTotalText: string,
  ): Promise<string> {
    try {
      await page.waitForFunction(
        ({ selector, previousText }) => {
          const button = document.querySelector<HTMLElement>(selector);
          const currentText = button?.innerText.trim() ?? "";

          return currentText !== previousText && /\d/.test(currentText);
        },
        {
          selector: SREALITY_SELECTORS.submitButton,
          previousText: previousTotalText,
        },
        { timeout: RESULT_COUNT_TIMEOUT_MS },
      );

      await page.waitForTimeout(500);

      return (await submitButton.innerText()).trim();
    } catch (error) {
      if (await this.isBlocked(page)) {
        throw new SrealitySearchError(
          "captcha_or_block",
          "Sreality returned a CAPTCHA or block page",
        );
      }

      throw new SrealitySearchError(
        "result_count_timeout",
        "Timed out while waiting for the listing count to update after applying the maximum price",
        {
          previousButtonText: previousTotalText,
          buttonText: (await submitButton.innerText().catch(() => "")).trim(),
          cause: this.toMessage(error),
        },
      );
    }
  }

  private parseReportedTotal(buttonText: string): number {
    const digits = buttonText.replace(/\D/g, "");
    const reportedTotal = Number(digits);

    if (digits === "" || !Number.isSafeInteger(reportedTotal)) {
      throw new SrealitySearchError(
        "result_count_parse_failed",
        "Could not parse listing count from the submit button",
        { buttonText },
      );
    }

    return reportedTotal;
  }

  private async submitSearch(
    page: Page,
    submitButton: Locator,
  ): Promise<string> {
    const previousUrl = page.url();

    try {
      await Promise.all([
        page.waitForURL((url) => url.toString() !== previousUrl, {
          timeout: SUBMISSION_TIMEOUT_MS,
        }),
        submitButton.click(),
      ]);
    } catch (error) {
      if (await this.isBlocked(page)) {
        throw new SrealitySearchError(
          "captcha_or_block",
          "Sreality returned a CAPTCHA or block page",
        );
      }

      throw new SrealitySearchError(
        "search_submission_failed",
        "Sreality search did not navigate to a result URL",
        { previousUrl, currentUrl: page.url(), cause: this.toMessage(error) },
      );
    }

    return page.url();
  }

  private async isBlocked(page: Page): Promise<boolean> {
    const content = await page.locator("body").innerText().catch(() => "");
    const normalized = content.toLowerCase();

    return [
      "captcha",
      "access denied",
      "verify you are human",
      "ověřte, že nejste",
      "robot",
    ].some((marker) => normalized.includes(marker));
  }

  private normalizeError(error: unknown): SrealitySearchError {
    if (error instanceof SrealitySearchError) {
      return error;
    }

    return new SrealitySearchError(
      "unexpected_error",
      "Unexpected error while checking Sreality search results",
      { cause: this.toMessage(error) },
    );
  }

  private toMessage(error: unknown): string {
    return error instanceof Error ? error.message : "Unknown error";
  }

  private log(message: string): void {
    console.log(`[SrealitySearchPreview] ${message}`);
  }
}
