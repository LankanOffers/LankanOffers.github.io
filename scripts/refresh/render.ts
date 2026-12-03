/**
 * Headless-browser reading for pages that only show their offers after JavaScript
 * runs (e.g. Sampath Bank's offer tabs, HNB's card promotions). The page is opened
 * in Chromium the way a visitor's browser opens it: no internal APIs are called.
 *
 * Same rules as politeFetch(): https only, robots.txt respected, at least 2 seconds
 * between page loads on the same site, a clear User-Agent, no logins. Images, fonts
 * and media are not downloaded.
 *
 * To cover tabbed or paged listings, the renderer clicks the page's tabs (role="tab"
 * or tab-like buttons/links in the main content) and "Load more"/"View more" buttons,
 * and returns every state it saw, one after another, as a single HTML document.
 */
import type { Browser, BrowserContext, Page } from "playwright";
import { isAllowed, rateLimit, USER_AGENT, type FetchedPage } from "./http";

const NAV_TIMEOUT_MS = 45_000;
const MAX_TABS = 30;
const MAX_LOAD_MORE = 30;

export interface Renderer {
  render(url: string): Promise<FetchedPage>;
  close(): Promise<void>;
}

// "View more" usually opens one card's details, so it is not treated as "load more".
const LOAD_MORE = /^\s*(?:load|show)\s+more\b|^\s*see\s+more\s+(?:offers|promotions|deals)\b|^\s*more\s+(?:offers|promotions|deals)\b/i;

async function settle(page: Page) {
  await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
  // Lists that fill in after the network goes quiet: wait until the text stops growing.
  let last = -1;
  for (let i = 0; i < 20; i++) {
    const size = await page.evaluate(() => document.body?.innerText.length ?? 0).catch(() => last);
    if (size === last) return;
    last = size;
    await page.waitForTimeout(750);
  }
}

async function scrollToEnd(page: Page) {
  for (let i = 0; i < 25; i++) {
    const done = await page.evaluate(() => {
      window.scrollBy(0, window.innerHeight);
      return window.scrollY + window.innerHeight >= document.body.scrollHeight - 4;
    });
    await page.waitForTimeout(250);
    if (done) break;
  }
  await settle(page);
}

async function clickLoadMore(page: Page) {
  for (let i = 0; i < MAX_LOAD_MORE; i++) {
    const button = page
      .locator("button, [role=button], a:not([href]), a[href='#'], a[href^='javascript'], div, span")
      .filter({ hasText: LOAD_MORE })
      .filter({ hasNotText: /\n/ })
      .last();
    if (!(await button.isVisible().catch(() => false))) return;
    await button.click({ timeout: 5_000 }).catch(() => {});
    await settle(page);
    await scrollToEnd(page);
  }
}

const TAB_SELECTOR = [
  "[role=tab]",
  ".nav-tabs a",
  ".nav-tabs button",
  ".tabs a",
  ".tabs button",
  "[class*='tab'] > button",
  "[class*='Tab'] > button",
  "[class*='tab'] > a[href^='?']",
  "[class*='category'] > button",
  "[class*='Category'] > button",
  "[class*='filter'] > button",
].join(", ");

async function bodyHtml(page: Page): Promise<string> {
  return page.evaluate(() => document.body?.innerHTML ?? "");
}

/** Opens the URL, then every tab and "load more" state; returns all states as one HTML document. */
async function renderPage(context: BrowserContext, url: string, log?: (line: string) => void): Promise<FetchedPage> {
  const page = await context.newPage();
  try {
    const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: NAV_TIMEOUT_MS });
    const status = response?.status() ?? 0;
    if ([401, 403, 429].includes(status)) throw new Error(`${new URL(url).host} answered ${status}. Stopping: do not try to bypass access controls.`);
    if (status >= 400) throw new Error(`${url} answered ${status}`);
    await settle(page);
    await scrollToEnd(page);
    await clickLoadMore(page);
    const snapshots = [await bodyHtml(page)];

    // Tabs: click each one in turn (re-querying, since a tab may re-render or navigate).
    const tabCount = Math.min(await page.locator(TAB_SELECTOR).count(), MAX_TABS);
    for (let i = 0; i < tabCount; i++) {
      const tab = page.locator(TAB_SELECTOR).nth(i);
      if (!(await tab.isVisible().catch(() => false))) continue;
      const label = ((await tab.innerText().catch(() => "")) || "").trim().slice(0, 40);
      if (!label || /^(?:all|home|menu)$/i.test(label)) continue;
      await rateLimit(new URL(page.url()).host);
      await tab.click({ timeout: 5_000 }).catch(() => {});
      await settle(page);
      await scrollToEnd(page);
      await clickLoadMore(page);
      snapshots.push(`<h2>${label.replace(/[<>&]/g, "")}</h2>${await bodyHtml(page)}`);
    }
    if (tabCount > 0) log?.(`    rendered ${url}: ${snapshots.length - 1} tab(s)`);
    const unique = [...new Set(snapshots)];
    return {
      url: page.url(),
      contentType: "text/html",
      body: `<html><body>${unique.join("\n<hr>\n")}</body></html>`,
    };
  } finally {
    await page.close().catch(() => {});
  }
}

/** Starts Chromium, or returns null (with a reason) when Playwright or the browser isn't installed. */
export async function createRenderer(
  log: (line: string) => void = () => {},
  options: { allowLocalHttpForTests?: boolean } = {},
): Promise<Renderer | null> {
  let browser: Browser;
  try {
    const { chromium } = await import("playwright");
    browser = await chromium.launch();
  } catch (error) {
    log(`Headless browser unavailable (${(error as Error).message.split("\n")[0]}); pages that need JavaScript are read without it.`);
    return null;
  }
  const context = await browser.newContext({ userAgent: USER_AGENT, viewport: { width: 1280, height: 1600 }, locale: "en-LK" });
  // Text is all that's needed: skip images, fonts and media.
  await context.route("**/*", (route) =>
    ["image", "font", "media"].includes(route.request().resourceType()) ? route.abort() : route.continue(),
  );
  return {
    async render(url: string) {
      const target = new URL(url);
      const localTest = options.allowLocalHttpForTests && target.protocol === "http:" && target.hostname === "127.0.0.1";
      if (target.protocol !== "https:" && !localTest) throw new Error(`Refusing non-https URL: ${url}`);
      if (!(await isAllowed(target))) throw new Error(`robots.txt disallows ${target.pathname} on ${target.host}`);
      await rateLimit(target.host);
      return renderPage(context, url, log);
    },
    async close() {
      await browser.close().catch(() => {});
    },
  };
}
