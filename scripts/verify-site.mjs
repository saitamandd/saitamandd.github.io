import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.resolve(root, "../.tools/verification");
const base = process.env.SITE_URL || "http://127.0.0.1:7100";
const routes = [
  ["home", "/"],
  ["publications", "/publications/"],
  ["research", "/research/"],
  ["teaching", "/teaching/"],
  ["cv", "/cv/"],
];
const issues = [];
const metrics = {};

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });

function observe(page, label) {
  page.on("pageerror", (error) => issues.push(`${label}: page error: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") {
      const location = message.location();
      issues.push(`${label}: console error: ${message.text()} (${location.url}:${location.lineNumber}:${location.columnNumber})`);
    }
  });
  page.on("response", (response) => {
    if (response.status() === 404) issues.push(`${label}: 404 ${response.url()}`);
  });
}

async function capture(name, route, viewport) {
  const label = `${name}-${viewport.width}`;
  const page = await browser.newPage({ viewport });
  observe(page, label);
  const response = await page.goto(`${base}${route}`, { waitUntil: "networkidle" });
  if (!response || response.status() !== 200) issues.push(`${label}: unexpected page status ${response?.status()}`);
  await page.evaluate(() => document.fonts.ready);
  const state = await page.evaluate(() => ({
    title: document.title.trim(),
    viewportMeta: document.querySelector('meta[name="viewport"]')?.content || "",
    horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
    requests: performance.getEntriesByType("resource").length,
    transferredBytes: performance.getEntriesByType("resource").reduce((sum, entry) => sum + (entry.transferSize || 0), 0),
    domContentLoadedMs: Math.round(performance.getEntriesByType("navigation")[0]?.domContentLoadedEventEnd || 0),
  }));
  if (!state.viewportMeta) issues.push(`${label}: viewport meta missing`);
  if (state.horizontalOverflow) issues.push(`${label}: horizontal overflow detected`);
  metrics[label] = state;
  await page.screenshot({ path: path.join(output, `${label}.png`), fullPage: true });
  await page.close();
}

for (const [name, route] of routes) {
  await capture(name, route, { width: 1440, height: 1000 });
}
for (const [name, route] of routes) {
  await capture(name, route, { width: 375, height: 812 });
}
await capture("home", "/", { width: 768, height: 1024 });
await capture("home", "/", { width: 1024, height: 768 });

const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
observe(page, "interactions");
await page.goto(base, { waitUntil: "networkidle" });

for (const [label, route] of [
  ["publications", "/publications/"],
  ["research", "/research/"],
  ["teaching", "/teaching/"],
  ["CV", "/cv/"],
  ["about", "/"],
]) {
  await page.locator("#navbar a.nav-link", { hasText: label }).first().click();
  await page.waitForURL(`${base}${route}`);
}

await page.goto(base, { waitUntil: "networkidle" });
const themeBefore = await page.evaluate(() => document.documentElement.getAttribute("data-theme-setting"));
await page.locator("#light-toggle").click();
const themeAfter = await page.evaluate(() => document.documentElement.getAttribute("data-theme-setting"));
if (themeBefore === themeAfter) issues.push("interactions: dark-mode control did not change the theme setting");
if (themeAfter !== "dark") await page.locator("#light-toggle").click();
await page.waitForTimeout(250);
if ((await page.evaluate(() => document.documentElement.getAttribute("data-theme"))) !== "dark") {
  issues.push("interactions: dark theme was not applied");
}
await page.screenshot({ path: path.join(output, "home-dark-1440.png"), fullPage: true });

await page.locator("#search-toggle").click();
const search = page.locator("ninja-keys");
if (!(await search.count()) || !(await search.evaluate((element) => element.visible))) {
  issues.push("interactions: search dialog did not open");
}
await page.keyboard.press("Escape");
if ((await search.count()) && (await search.evaluate((element) => element.visible))) {
  issues.push("interactions: search dialog did not close with Escape");
}

await page.goto(`${base}/publications/`, { waitUntil: "networkidle" });
await page.waitForFunction(() => {
  const images = [...document.querySelectorAll(".publications img.preview")];
  return images.length === 58 && images.every((image) => image.complete && image.naturalWidth > 0);
});
const publicationLibrary = await page.evaluate(() => {
  const entries = [...document.querySelectorAll(".publications ol.bibliography > li")];
  const images = [...document.querySelectorAll(".publications img.preview")];
  return {
    entries: entries.length,
    previews: images.length,
    uniquePreviews: new Set(images.map((image) => image.currentSrc)).size,
    localPreviews: images.every((image) => image.currentSrc.includes("/assets/img/publication_preview/")),
    loadedPreviews: images.every((image) => image.complete && image.naturalWidth > 0),
  };
});
metrics.publicationLibrary = publicationLibrary;
if (publicationLibrary.entries !== 58 || publicationLibrary.previews !== 58 || publicationLibrary.uniquePreviews !== 58) {
  issues.push(`publications: expected 58 entries with 58 unique previews, received ${JSON.stringify(publicationLibrary)}`);
}
if (!publicationLibrary.localPreviews || !publicationLibrary.loadedPreviews) issues.push("publications: one or more local previews did not load");
await page.locator(".links a.bibtex").first().click();
await page.waitForTimeout(200);
if (!(await page.locator("div.bibtex").first().isVisible())) issues.push("publications: BibTeX did not expand");

const mobile = await browser.newPage({ viewport: { width: 375, height: 812 } });
observe(mobile, "mobile-navigation");
await mobile.goto(base, { waitUntil: "networkidle" });
await mobile.locator(".navbar-toggler-main").click();
if ((await mobile.locator(".navbar-toggler-main").getAttribute("aria-expanded")) !== "true") {
  issues.push("mobile-navigation: menu did not expand");
}
await mobile.locator("#navbar a.nav-link", { hasText: "publications" }).first().click();
await mobile.waitForURL(`${base}/publications/`);

await browser.close();
await writeFile(path.join(output, "metrics.json"), JSON.stringify({ metrics, issues }, null, 2));
console.log(JSON.stringify({ metrics, issues }, null, 2));
if (issues.length) process.exit(1);
