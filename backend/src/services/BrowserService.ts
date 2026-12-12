import { chromium } from "playwright";
import type { Browser, BrowserContext, Page } from "playwright";

export interface BrowserSession {
  browser: Browser;
  context: BrowserContext;
  page: Page;
}

export class BrowserService {
  public async createSession(): Promise<BrowserSession> {
    const browser = await chromium.launch({
      headless: true,
    });
    const context = await browser.newContext();
    const page = await context.newPage();

    return {
      browser,
      context,
      page,
    };
  }

  public async closeSession(session?: BrowserSession): Promise<void> {
    await session?.browser.close();
  }
}
