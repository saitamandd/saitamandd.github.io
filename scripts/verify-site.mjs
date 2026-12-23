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
const backgroundDesigns = ["observation-field", "reasoning-lattice", "dialogue-waves", "grounded-reality"];

function expectedDailyDesign(date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Saigon",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const dayNumber = Math.floor(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day)) / 86400000);
  return backgroundDesigns[dayNumber % backgroundDesigns.length];
}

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
const expectedBackground = expectedDailyDesign(new Date());
const dailyBackground = await page.evaluate(() => ({
  design: document.body.dataset.backgroundDesign,
  image: getComputedStyle(document.body).backgroundImage,
}));
if (dailyBackground.design !== expectedBackground || !dailyBackground.image.includes(`/backgrounds/${expectedBackground}.svg`)) {
  issues.push(`backgrounds: daily rotation selected ${dailyBackground.design}, expected ${expectedBackground}`);
}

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
  const entries = [...document.querySelectorAll(".publications ol.bibliography > li")];
  const current = document.querySelector("[data-publication-pagination] [aria-current='page']");
  return entries.length === 58 && current?.dataset.pageNumber === "1";
});
const publicationLibrary = await page.evaluate(() => {
  const entries = [...document.querySelectorAll(".publications ol.bibliography > li")];
  const images = [...document.querySelectorAll(".publications img.preview")];
  return {
    entries: entries.length,
    previews: images.length,
    uniquePreviews: new Set(images.map((image) => image.currentSrc)).size,
    localPreviews: images.every((image) => image.currentSrc.includes("/assets/img/publication_preview/")),
  };
});
const loadedPreviewUrls = new Set();
const paginationPages = [];
for (let pageNumber = 1; pageNumber <= 6; pageNumber += 1) {
  if (pageNumber > 1) {
    await page.locator(`[data-publication-pagination] [data-page-number="${pageNumber}"]`).first().click();
  }
  const expectedCount = Math.min(10, 58 - (pageNumber - 1) * 10);
  await page.waitForFunction(
    ({ expectedPage, expectedEntries }) => {
      const current = document.querySelector("[data-publication-pagination] [aria-current='page']");
      const entries = [...document.querySelectorAll(".publications ol.bibliography > li:not([hidden])")];
      const images = entries.flatMap((entry) => [...entry.querySelectorAll("img.preview")]);
      return (
        current?.dataset.pageNumber === String(expectedPage) &&
        entries.length === expectedEntries &&
        images.every((image) => image.complete && image.naturalWidth > 0)
      );
    },
    { expectedPage: pageNumber, expectedEntries: expectedCount }
  );
  const pageState = await page.evaluate(() => {
    const entries = [...document.querySelectorAll(".publications ol.bibliography > li:not([hidden])")];
    const controls = [...document.querySelectorAll("[data-publication-pagination]")];
    return {
      visibleEntries: entries.length,
      visibleImages: entries.flatMap((entry) => [...entry.querySelectorAll("img.preview")].map((image) => image.currentSrc)),
      status: controls[0]?.querySelector(".publication-pagination__status")?.textContent,
      statusesMatch: controls.every(
        (control) =>
          control.querySelector(".publication-pagination__status")?.textContent ===
          controls[0]?.querySelector(".publication-pagination__status")?.textContent
      ),
      previousDisabled: controls.every((control) => control.querySelector(".publication-pagination__direction")?.disabled),
      nextDisabled: controls.every((control) => [...control.querySelectorAll(".publication-pagination__direction")].at(-1)?.disabled),
      overflow: document.documentElement.scrollWidth > window.innerWidth,
      url: window.location.href,
    };
  });
  pageState.visibleImages.forEach((url) => loadedPreviewUrls.add(url));
  paginationPages.push({ page: pageNumber, entries: pageState.visibleEntries, status: pageState.status });
  const expectedStatus = `Showing ${(pageNumber - 1) * 10 + 1}–${Math.min(pageNumber * 10, 58)} of 58 publications`;
  if (pageState.status !== expectedStatus || !pageState.statusesMatch) issues.push(`publications: incorrect status on page ${pageNumber}`);
  if (pageState.previousDisabled !== (pageNumber === 1) || pageState.nextDisabled !== (pageNumber === 6)) {
    issues.push(`publications: incorrect Previous/Next state on page ${pageNumber}`);
  }
  if (pageState.overflow) issues.push(`publications: horizontal overflow on page ${pageNumber}`);
  if (!pageState.url.endsWith(pageNumber === 1 ? "/publications/" : `/publications/?page=${pageNumber}`)) {
    issues.push(`publications: incorrect shareable URL on page ${pageNumber}: ${pageState.url}`);
  }
  if (pageNumber === 2) await page.screenshot({ path: path.join(output, "publications-page-2-1440.png"), fullPage: true });
}
metrics.publicationLibrary = {
  ...publicationLibrary,
  loadedPreviews: loadedPreviewUrls.size === 58,
  loadedUniquePreviews: loadedPreviewUrls.size,
  paginationPages,
};
if (publicationLibrary.entries !== 58 || publicationLibrary.previews !== 58 || publicationLibrary.uniquePreviews !== 58) {
  issues.push(`publications: expected 58 entries with 58 unique previews, received ${JSON.stringify(publicationLibrary)}`);
}
if (!publicationLibrary.localPreviews || loadedPreviewUrls.size !== 58)
  issues.push("publications: one or more local previews did not load across the pages");

await page.goto(`${base}/publications/?page=3`, { waitUntil: "networkidle" });
await page.waitForFunction(() => document.querySelector("[data-publication-pagination] [aria-current='page']")?.dataset.pageNumber === "3");
await page.locator('[data-publication-pagination] [data-page-number="4"]').first().focus();
await page.keyboard.press("Enter");
await page.waitForURL(`${base}/publications/?page=4`);
await page.goBack();
await page.waitForFunction(() => document.querySelector("[data-publication-pagination] [aria-current='page']")?.dataset.pageNumber === "3");
metrics.publicationPaginationHistory = true;

await page.goto(`${base}/publications/`, { waitUntil: "networkidle" });
const citationToggle = page.locator(".publications li:not([hidden]) .links a.bibtex").first();
await citationToggle.click();
await page.waitForTimeout(200);
if (!(await page.locator(".publications li:not([hidden]) div.bibtex").first().isVisible())) issues.push("publications: BibTeX did not expand");
if ((await citationToggle.getAttribute("aria-expanded")) !== "true") issues.push("publications: BibTeX aria-expanded did not become true");
await citationToggle.focus();
await page.keyboard.press("Enter");
await page.waitForTimeout(200);
if ((await citationToggle.getAttribute("aria-expanded")) !== "false") issues.push("publications: BibTeX did not collapse with Enter");

const moreAuthors = page.locator(".publications li:not([hidden]) .more-authors").first();
const authorsBefore = await moreAuthors.textContent();
await moreAuthors.focus();
await page.keyboard.press("Enter");
await page.waitForTimeout(500);
const authorsAfter = await moreAuthors.textContent();
if (authorsBefore === authorsAfter) issues.push("publications: additional authors did not expand with Enter");
if ((await moreAuthors.getAttribute("role")) !== "button") issues.push("publications: additional authors are missing button semantics");

const searchPublications = page.getByLabel("Search publications", { exact: true });
const yearFilter = page.getByLabel("Publication year", { exact: true });
const topicFilter = page.getByLabel("Research topic", { exact: true });
await searchPublications.fill("MonoLaDN");
await page.waitForFunction(() => document.querySelectorAll(".publications ol.bibliography > li:not([hidden])").length === 1);
let filterState = await page.evaluate(() => ({
  title: document.querySelector(".publications li:not([hidden]) .title")?.textContent,
  status: document.querySelector(".publication-pagination__status")?.textContent,
  url: window.location.href,
}));
if (
  !filterState.title?.includes("MonoLaDN") ||
  filterState.status !== "Showing 1–1 of 1 matching publications" ||
  !filterState.url.includes("q=MonoLaDN")
) {
  issues.push(`publications: search failed ${JSON.stringify(filterState)}`);
}
await yearFilter.selectOption("2026");
await topicFilter.selectOption("3d-spatial");
await page.waitForTimeout(150);
filterState = await page.evaluate(() => ({
  visible: document.querySelectorAll(".publications ol.bibliography > li:not([hidden])").length,
  url: window.location.href,
}));
if (filterState.visible !== 1 || !filterState.url.includes("year=2026") || !filterState.url.includes("topic=3d-spatial")) {
  issues.push(`publications: combined filters failed ${JSON.stringify(filterState)}`);
}
await page.screenshot({ path: path.join(output, "publications-filtered-1440.png"), fullPage: true });

await page.getByRole("button", { name: "Reset filters", exact: true }).click();
await page.waitForFunction(() => document.querySelectorAll(".publications ol.bibliography > li:not([hidden])").length === 10);
filterState = await page.evaluate(() => ({
  query: document.querySelector("#publication-search")?.value,
  year: document.querySelector("#publication-year")?.value,
  topic: document.querySelector("#publication-topic")?.value,
  page: document.querySelector("[data-publication-pagination] [aria-current='page']")?.dataset.pageNumber,
  status: document.querySelector(".publication-pagination__status")?.textContent,
}));
if (
  filterState.query ||
  filterState.year !== "all" ||
  filterState.topic !== "all" ||
  filterState.page !== "1" ||
  filterState.status !== "Showing 1–10 of 58 publications"
) {
  issues.push(`publications: reset failed ${JSON.stringify(filterState)}`);
}

await yearFilter.selectOption("2026");
await page.waitForFunction(() => document.querySelectorAll(".publications ol.bibliography > li:not([hidden])").length === 5);
const yearEntries = await page.locator(".publications li:not([hidden])").evaluateAll((entries) => entries.map((entry) => entry.textContent));
if (yearEntries.some((entry) => !entry.includes("2026"))) issues.push("publications: year filter returned an entry outside 2026");
await topicFilter.selectOption("speech-audio");
await page.waitForFunction(() => document.querySelectorAll(".publications ol.bibliography > li:not([hidden])").length === 1);
if (!(await page.locator(".publications li:not([hidden]) .title").textContent()).includes("MAGE"))
  issues.push("publications: topic and year filtering did not find MAGE");

await searchPublications.fill("No Such Research 987654");
await page.locator(".publication-empty").waitFor({ state: "visible" });
if ((await page.locator(".publication-pagination__status").first().textContent()) !== "No publications match the current filters") {
  issues.push("publications: empty-result status is incorrect");
}
await page.screenshot({ path: path.join(output, "publications-empty-1440.png"), fullPage: true });
await page.getByRole("button", { name: "Clear all filters", exact: true }).click();
await page.waitForFunction(() => document.querySelectorAll(".publications ol.bibliography > li:not([hidden])").length === 10);
await page.goBack();
await page.waitForFunction(() => document.querySelector("#publication-search")?.value.includes("No Such Research"));
await page.locator(".publication-empty").waitFor({ state: "visible" });
await page.goForward();
await page.waitForFunction(
  () =>
    document.querySelector("#publication-search")?.value === "" &&
    document.querySelectorAll(".publications ol.bibliography > li:not([hidden])").length === 10
);
metrics.publicationFilterHistory = true;

await page.goto(`${base}/publications/?q=MonoLaDN&year=2026&topic=3d-spatial`, { waitUntil: "networkidle" });
await page.waitForFunction(() => document.querySelectorAll(".publications ol.bibliography > li:not([hidden])").length === 1);
const deepLinkState = await page.evaluate(() => ({
  query: document.querySelector("#publication-search")?.value,
  year: document.querySelector("#publication-year")?.value,
  topic: document.querySelector("#publication-topic")?.value,
}));
if (deepLinkState.query !== "MonoLaDN" || deepLinkState.year !== "2026" || deepLinkState.topic !== "3d-spatial") {
  issues.push(`publications: filter deep link failed ${JSON.stringify(deepLinkState)}`);
}

await page.goto(`${base}/research/`, { waitUntil: "networkidle" });
const researchState = await page.evaluate(() => {
  const cards = [...document.querySelectorAll(".project-grid .project-card")];
  return {
    cards: cards.length,
    complete: cards.every(
      (card) =>
        card.querySelectorAll(".project-card__methods li").length === 3 &&
        card.querySelector(".project-card__role")?.textContent.trim() &&
        card.querySelector(".project-card__highlights")?.textContent.trim()
    ),
    links: [...document.querySelectorAll(".project-card-link")].map((link) => link.getAttribute("href")),
    horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
  };
});
if (
  researchState.cards !== 3 ||
  !researchState.complete ||
  researchState.links.some((link) => !link?.startsWith("/projects/")) ||
  researchState.horizontalOverflow
) {
  issues.push(`research: project summaries failed ${JSON.stringify(researchState)}`);
}
await page.locator(".project-card-link").first().click();
await page.waitForURL(`${base}${researchState.links[0]}`);
if (!(await page.getByRole("heading", { name: "Research directions", exact: true }).isVisible()))
  issues.push("research: project detail link did not open useful content");
metrics.researchCards = researchState;

for (const design of ["observation-field", "reasoning-lattice", "dialogue-waves", "grounded-reality"]) {
  const backgroundPage = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  observe(backgroundPage, `background-${design}`);
  await backgroundPage.route("**/assets/css/ai-research.css", async (route) => {
    const response = await route.fetch();
    const body = (await response.text())
      .replaceAll("observation-field.svg", `${design}.svg`)
      .replace(/--ai-background-rotation:\s*["']?true["']?/, "--ai-background-rotation:false");
    await route.fulfill({ response, body });
  });
  await backgroundPage.goto(base, { waitUntil: "networkidle" });
  const backgroundImage = await backgroundPage.evaluate(() => getComputedStyle(document.body).backgroundImage);
  if (!backgroundImage.includes(`/backgrounds/${design}.svg`)) issues.push(`backgrounds: ${design} was not applied`);
  await backgroundPage.screenshot({ path: path.join(output, `background-${design}-1440.png`), fullPage: true });
  await backgroundPage.close();
}

const rotationPage = await browser.newPage({ viewport: { width: 1024, height: 768 } });
observe(rotationPage, "background-rotation");
await rotationPage.clock.install({ time: new Date("2026-01-01T16:59:30Z") });
await rotationPage.goto(base, { waitUntil: "networkidle" });
const rotationSequence = [await rotationPage.locator("body").getAttribute("data-background-design")];
await rotationPage.clock.setSystemTime(new Date("2026-01-01T17:00:30Z"));
await rotationPage.clock.runFor(60000);
rotationSequence.push(await rotationPage.locator("body").getAttribute("data-background-design"));
for (const date of ["2026-01-03T12:00:00Z", "2026-01-04T12:00:00Z"]) {
  await rotationPage.clock.setSystemTime(new Date(date));
  await rotationPage.clock.runFor(60000);
  rotationSequence.push(await rotationPage.locator("body").getAttribute("data-background-design"));
}
const expectedSequence = ["2026-01-01T12:00:00Z", "2026-01-02T12:00:00Z", "2026-01-03T12:00:00Z", "2026-01-04T12:00:00Z"].map((date) =>
  expectedDailyDesign(new Date(date))
);
metrics.backgroundRotation = { rotationSequence, expectedSequence };
if (rotationSequence.some((design, index) => design !== expectedSequence[index]) || new Set(rotationSequence).size !== 4) {
  issues.push(`backgrounds: daily sequence failed ${JSON.stringify(metrics.backgroundRotation)}`);
}
await rotationPage.close();

const mobile = await browser.newPage({ viewport: { width: 375, height: 812 } });
observe(mobile, "mobile-navigation");
await mobile.goto(base, { waitUntil: "networkidle" });
await mobile.locator(".navbar-toggler-main").click();
if ((await mobile.locator(".navbar-toggler-main").getAttribute("aria-expanded")) !== "true") {
  issues.push("mobile-navigation: menu did not expand");
}
await mobile.locator("#navbar a.nav-link", { hasText: "publications" }).first().click();
await mobile.waitForURL(`${base}/publications/`);
await mobile.locator('[data-publication-pagination] [data-page-number="6"]').first().click();
await mobile.waitForFunction(() => {
  const current = document.querySelector("[data-publication-pagination] [aria-current='page']");
  return current?.dataset.pageNumber === "6" && document.querySelectorAll(".publications ol.bibliography > li:not([hidden])").length === 8;
});
const mobilePagination = await mobile.evaluate(() => {
  const buttons = [...document.querySelectorAll("[data-publication-pagination] button")];
  return {
    horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
    touchTargets: buttons.every((button) => button.getBoundingClientRect().width >= 44 && button.getBoundingClientRect().height >= 44),
    finalStatus: document.querySelector(".publication-pagination__status")?.textContent,
  };
});
metrics.mobilePagination = mobilePagination;
if (mobilePagination.horizontalOverflow || !mobilePagination.touchTargets || mobilePagination.finalStatus !== "Showing 51–58 of 58 publications") {
  issues.push(`publications: mobile pagination check failed ${JSON.stringify(mobilePagination)}`);
}
await mobile.screenshot({ path: path.join(output, "publications-page-6-375.png"), fullPage: true });
await mobile.getByLabel("Search publications", { exact: true }).fill("MonoLaDN");
await mobile.waitForFunction(() => document.querySelectorAll(".publications ol.bibliography > li:not([hidden])").length === 1);
const mobileFilters = await mobile.evaluate(() => ({
  horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
  touchTargets: [...document.querySelectorAll(".publication-filters input, .publication-filters select, .publication-filters button")].every(
    (control) => control.getBoundingClientRect().height >= 44
  ),
}));
if (mobileFilters.horizontalOverflow || !mobileFilters.touchTargets)
  issues.push(`publications: mobile filters failed ${JSON.stringify(mobileFilters)}`);
await mobile.locator(".publications li:not([hidden]) .links a.bibtex").click();
await mobile.waitForTimeout(200);
if (await mobile.evaluate(() => document.documentElement.scrollWidth > window.innerWidth))
  issues.push("publications: expanded mobile BibTeX caused horizontal overflow");
await mobile.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
await mobile.screenshot({ path: path.join(output, "publications-filtered-citation-375.png"), fullPage: true });

const noJavaScript = await browser.newPage({ javaScriptEnabled: false });
await noJavaScript.goto(`${base}/publications/`, { waitUntil: "networkidle" });
const noJavaScriptState = await noJavaScript.evaluate(() => ({
  visibleEntries: document.querySelectorAll(".publications ol.bibliography > li:not([hidden])").length,
  emptyControls: [...document.querySelectorAll("[data-publication-pagination]")].every((control) => control.childElementCount === 0),
  emptyFilters: document.querySelector("[data-publication-filters]")?.childElementCount === 0,
  backgroundImage: getComputedStyle(document.body).backgroundImage,
}));
metrics.publicationNoJavaScript = noJavaScriptState;
if (!noJavaScriptState.backgroundImage.includes("/backgrounds/observation-field.svg")) issues.push("backgrounds: no-JavaScript fallback failed");
if (noJavaScriptState.visibleEntries !== 58 || !noJavaScriptState.emptyControls || !noJavaScriptState.emptyFilters) {
  issues.push(`publications: no-JavaScript fallback failed ${JSON.stringify(noJavaScriptState)}`);
}

await browser.close();
await writeFile(path.join(output, "metrics.json"), JSON.stringify({ metrics, issues }, null, 2));
console.log(JSON.stringify({ metrics, issues }, null, 2));
if (issues.length) process.exit(1);
