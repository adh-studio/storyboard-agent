/**
 * Captures the UI screenshots in docs/screenshots from a running server
 * (npm run dev). Generates one run through the UI, then shoots each tab on
 * desktop and mobile. Usage: npm run screenshots [-- http://127.0.0.1:3200]
 */
import { chromium, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const BASE = process.argv[2] ?? "http://127.0.0.1:3200";
const OUT = join(process.cwd(), "docs/screenshots");
const BRIEF = "30s product teaser for a coffee app, playful, 9:16";

async function tab(page: Page, name: string) {
  await page.getByRole("tab", { name }).click();
  await page.waitForTimeout(400);
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 2 });
  await desktop.goto(BASE);
  await desktop.waitForSelector("textarea");
  await desktop.screenshot({ path: join(OUT, "empty.png") });

  await desktop.fill("textarea", BRIEF);
  await desktop.getByRole("button", { name: "Generate video" }).click();
  // While rendering: live composition + progress.
  await desktop.waitForSelector(".progress-card", { timeout: 60_000 });
  const failed = desktop.waitForSelector(".alert", { timeout: 300_000 }).then(async (el) => {
    throw new Error(`run failed in the UI: ${await el.textContent()}`);
  });
  failed.catch(() => undefined);
  await desktop.waitForFunction(() => {
    const t = document.querySelector(".progress-label span:last-child")?.textContent ?? "";
    return parseInt(t, 10) >= 35;
  }, undefined, { timeout: 180_000 });
  await desktop.screenshot({ path: join(OUT, "rendering.png") });

  await Promise.race([desktop.waitForSelector(".verdict", { timeout: 300_000 }), failed]);
  await desktop.waitForTimeout(2500);
  await desktop.screenshot({ path: join(OUT, "preview.png") });
  await tab(desktop, "Shot list");
  await desktop.screenshot({ path: join(OUT, "shot-list.png") });
  await tab(desktop, "Guardrails & QA");
  await desktop.screenshot({ path: join(OUT, "checks.png") });
  await tab(desktop, "Trace");
  await desktop.screenshot({ path: join(OUT, "trace.png") });
  const url = desktop.url();

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  await mobile.goto(url);
  await mobile.waitForSelector(".verdict", { timeout: 60_000 });
  await mobile.waitForTimeout(1500);
  await mobile.screenshot({ path: join(OUT, "mobile-form.png") });
  await mobile.locator(".tabs").scrollIntoViewIfNeeded();
  await mobile.evaluate(() => window.scrollTo(0, (document.querySelector(".tabs") as HTMLElement).offsetTop - 70));
  await mobile.waitForTimeout(800);
  await mobile.screenshot({ path: join(OUT, "mobile-preview.png") });
  await tab(mobile, "Shot list");
  await mobile.evaluate(() => window.scrollTo(0, (document.querySelector(".tabs") as HTMLElement).offsetTop - 70));
  await mobile.screenshot({ path: join(OUT, "mobile-shot-list.png") });

  await browser.close();
  console.log(`screenshots written to ${OUT}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
