import { chromium } from "playwright";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { updateBibliography } from "./sync-publication-previews.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.resolve(root, "../.tools/verification");
const base = process.env.SITE_URL || "http://127.0.0.1:7100";
const fixturePaths = [
  ".git/config",
  "_config.yml",
  "_pages/about.md",
  "_pages/teaching.md",
  "_pages/cv.md",
  "_pages/projects.md",
  "_pages/publications.md",
  "_projects/1_project.md",
  "_projects/2_project.md",
  "_projects/3_project.md",
  "_bibliography/papers.bib",
  "_data/publication_previews.json",
  "_data/cv.yml",
  "_data/socials.yml",
];
const fixture = Object.fromEntries(await Promise.all(fixturePaths.map(async (file) => [file, await readFile(path.join(root, file), "utf8")])));
const issues = [];
const metrics = {};

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.on("pageerror", (error) => issues.push(`page error: ${error.message}`));
page.on("console", (message) => {
  if (message.type() === "error") issues.push(`console error: ${message.text()}`);
});
page.on("response", (response) => {
  if (response.status() === 404) issues.push(`404 ${response.url()}`);
});

await page.addInitScript((initialFiles) => {
  const files = { ...initialFiles };
  window.__cmsTestFiles = files;

  const normalize = (base, name) => `${base ? `${base}/` : ""}${name}`.replace(/\/+/g, "/").replace(/^\//, "").replace(/\/$/, "");
  const notFound = (name) => new DOMException(`Not found: ${name}`, "NotFoundError");

  class MemoryFileHandle {
    constructor(filePath) {
      this.kind = "file";
      this.path = filePath;
      this.name = filePath.split("/").pop();
    }

    async queryPermission() {
      return "granted";
    }

    async requestPermission() {
      return "granted";
    }

    async isSameEntry(other) {
      return other?.kind === this.kind && other?.path === this.path;
    }

    async move(directoryOrName, maybeName) {
      const targetDirectory = typeof directoryOrName === "string" ? this.path.split("/").slice(0, -1).join("/") : directoryOrName.path;
      const targetName = typeof directoryOrName === "string" ? directoryOrName : maybeName || this.name;
      const targetPath = normalize(targetDirectory, targetName);
      if (!(this.path in files)) throw notFound(this.path);
      files[targetPath] = files[this.path];
      if (targetPath !== this.path) delete files[this.path];
      this.path = targetPath;
      this.name = targetName;
    }

    async getFile() {
      if (!(this.path in files)) throw notFound(this.path);
      return new File([files[this.path]], this.name, { lastModified: Date.now() });
    }

    async createWritable() {
      const chunks = [];
      const fileHandle = this;
      return {
        async write(data) {
          const value = data?.data ?? data;
          chunks.push(value);
        },
        async close() {
          const parts = [];
          for (const chunk of chunks) {
            if (typeof chunk === "string") parts.push(chunk);
            else if (chunk instanceof Blob) parts.push(await chunk.text());
            else if (chunk instanceof ArrayBuffer) parts.push(new TextDecoder().decode(chunk));
            else if (ArrayBuffer.isView(chunk)) parts.push(new TextDecoder().decode(chunk));
          }
          files[fileHandle.path] = parts.join("");
        },
      };
    }
  }

  class MemoryDirectoryHandle {
    constructor(directoryPath = "") {
      this.kind = "directory";
      this.path = directoryPath;
      this.name = directoryPath.split("/").pop() || "app";
    }

    async queryPermission() {
      return "granted";
    }

    async requestPermission() {
      return "granted";
    }

    async isSameEntry(other) {
      return other?.kind === this.kind && other?.path === this.path;
    }

    hasDirectory(directoryPath) {
      const prefix = `${directoryPath}/`;
      return directoryPath === "" || Object.keys(files).some((file) => file.startsWith(prefix));
    }

    async getDirectoryHandle(name, options = {}) {
      const directoryPath = normalize(this.path, name);
      if (!this.hasDirectory(directoryPath)) {
        if (!options.create) throw notFound(directoryPath);
        files[`${directoryPath}/.keep`] = "";
      }
      return new MemoryDirectoryHandle(directoryPath);
    }

    async getFileHandle(name, options = {}) {
      const filePath = normalize(this.path, name);
      if (!(filePath in files)) {
        if (!options.create) throw notFound(filePath);
        files[filePath] = "";
      }
      return new MemoryFileHandle(filePath);
    }

    async removeEntry(name, options = {}) {
      const target = normalize(this.path, name);
      if (target in files) {
        delete files[target];
        return;
      }
      const prefix = `${target}/`;
      const matches = Object.keys(files).filter((file) => file.startsWith(prefix));
      if (!matches.length) throw notFound(target);
      if (!options.recursive && matches.length) throw new DOMException("Directory is not empty", "InvalidModificationError");
      matches.forEach((file) => delete files[file]);
    }

    async *entries() {
      const directories = new Set();
      const children = [];
      const prefix = this.path ? `${this.path}/` : "";
      for (const file of Object.keys(files)) {
        if (!file.startsWith(prefix)) continue;
        const remainder = file.slice(prefix.length);
        const [name, ...rest] = remainder.split("/");
        if (rest.length) directories.add(name);
        else children.push([name, new MemoryFileHandle(file)]);
      }
      for (const name of directories) children.push([name, new MemoryDirectoryHandle(normalize(this.path, name))]);
      yield* children;
    }

    async *keys() {
      for await (const [name] of this.entries()) yield name;
    }

    async *values() {
      for await (const [, handle] of this.entries()) yield handle;
    }
  }

  Object.defineProperty(window, "showDirectoryPicker", {
    configurable: true,
    value: async () => new MemoryDirectoryHandle(),
  });
}, fixture);

try {
  const response = await page.goto(`${base}/admin/index.html`, { waitUntil: "networkidle", timeout: 120000 });
  if (!response || response.status() !== 200) issues.push(`Admin status was ${response?.status()}`);
  metrics.adminDesktop = await page.evaluate(() => ({
    viewportMeta: document.querySelector('meta[name="viewport"]')?.content || "",
    requests: performance.getEntriesByType("resource").length,
    transferredBytes: performance.getEntriesByType("resource").reduce((sum, entry) => sum + (entry.transferSize || 0), 0),
    horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
  }));
  if (!metrics.adminDesktop.viewportMeta) issues.push("Admin viewport meta is missing");
  if (metrics.adminDesktop.horizontalOverflow) issues.push("Admin desktop has horizontal overflow");
  await page.screenshot({ path: path.join(output, "admin-login-1440.png"), fullPage: true });

  await page.getByRole("button", { name: "Sign In Using Access Token" }).click();
  const tokenDialog = page.getByRole("alertdialog");
  if (!(await tokenDialog.isVisible())) issues.push("GitHub access-token dialog did not open");
  await page.screenshot({ path: path.join(output, "admin-token-dialog-1440.png"), fullPage: true });
  await tokenDialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await tokenDialog.waitFor({ state: "hidden", timeout: 5000 }).catch(() => issues.push("GitHub access-token dialog did not close with Cancel"));

  await page.getByRole("button", { name: "Work with Local Repository" }).click();
  await page.waitForTimeout(4000);
  await page.screenshot({ path: path.join(output, "admin-content-1440.png"), fullPage: true });
  await page.getByText("Homepage & Biography", { exact: true }).click();
  const preview = page.frameLocator("iframe");
  await preview.locator(".preview-post").waitFor({ timeout: 15000 });
  await page.waitForTimeout(1000);
  const previewPortrait = preview.locator('[data-key-path="profile.image"] img');
  const previewClipPath = await previewPortrait.evaluate((image) => getComputedStyle(image).clipPath);
  if (!previewClipPath.includes("polygon")) issues.push("Homepage preview portrait is not hexagonal");
  if (!(await previewPortrait.evaluate((image) => image.complete && image.naturalWidth > 0))) issues.push("Homepage preview portrait did not load");
  await page.screenshot({ path: path.join(output, "admin-home-editor-1440.png"), fullPage: true });
  const subtitle = page.getByLabel("Subtitle", { exact: true });
  await subtitle.fill("Head of AITech Lab · CMS save verification");
  await preview.getByText("Head of AITech Lab · CMS save verification", { exact: true }).waitFor({ timeout: 5000 });
  await preview.locator('[data-key-path="subtitle"]').click();
  await page.waitForTimeout(300);
  if (!(await subtitle.evaluate((field) => field === document.activeElement))) issues.push("Preview click did not focus the matching subtitle field");

  await page.getByText("Replace", { exact: true }).click();
  const imageDialog = page.getByRole("dialog");
  const fileChooserPromise = page.waitForEvent("filechooser");
  await imageDialog.getByRole("button", { name: "Upload", exact: true }).click();
  const fileChooser = await fileChooserPromise;
  await fileChooser.setFiles({
    name: "cms-portrait.webp",
    mimeType: "image/webp",
    buffer: await readFile(path.join(root, "assets/img/prof_pic.webp")),
  });
  await imageDialog.getByText("cms-portrait.webp", { exact: true }).waitFor({ timeout: 10000 });
  await imageDialog.getByRole("button", { name: "Insert", exact: true }).click();
  await page.waitForTimeout(800);
  const replacementSource = await previewPortrait.getAttribute("src");
  if (!replacementSource || replacementSource.includes("prof_pic.webp")) issues.push("Selected portrait did not update the live preview");
  if (!(await previewPortrait.evaluate((image) => image.complete && image.naturalWidth > 0))) issues.push("Replacement portrait did not load");
  await page.screenshot({ path: path.join(output, "admin-home-image-replaced-1440.png"), fullPage: true });

  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForTimeout(1200);
  const savedHome = await page.evaluate(() => window.__cmsTestFiles["_pages/about.md"]);
  if (!savedHome.includes("CMS save verification")) issues.push("Homepage edit was not saved");
  if (!savedHome.includes("layout: about") || !savedHome.includes("permalink: /")) issues.push("Homepage front matter was not preserved");
  if (!savedHome.includes("I founded")) issues.push("Homepage body was not preserved");
  if (!savedHome.includes("ai-research.css")) issues.push("Homepage theme stylesheet was not preserved");
  if (!savedHome.includes("image: cms-portrait.webp")) issues.push("Homepage portrait filename was not saved correctly");
  const uploadedPortrait = await page.evaluate(() => window.__cmsTestFiles["assets/img/cms-portrait.webp"]);
  if (!uploadedPortrait) issues.push("Replacement portrait was not saved to assets/img");

  await page.getByText("Pages & Settings", { exact: true }).first().click();
  await page.waitForTimeout(500);
  await page.getByText("General Site Settings", { exact: true }).click();
  const rotationSwitch = page.getByRole("switch", { name: "Rotate Background Every Day", exact: true });
  if ((await rotationSwitch.getAttribute("aria-checked")) !== "true") issues.push("Daily background rotation was not enabled by default");
  await rotationSwitch.click();
  await page.getByRole("radio", { name: "Dialogue Waves (Converse)", exact: true }).click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(output, "admin-background-setting-1440.png"), fullPage: true });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForTimeout(1000);
  const savedConfig = await page.evaluate(() => window.__cmsTestFiles["_config.yml"]);
  if (!savedConfig.includes("background_design: dialogue-waves")) issues.push("Background design selection was not saved");
  if (!savedConfig.includes("background_auto_rotate: false")) issues.push("Daily background rotation was not disabled");
  if (!savedConfig.includes("title: Duc Dung Nguyen") || !savedConfig.includes("al_folio:")) issues.push("General site settings were not preserved");

  await page.getByText("Pages & Settings", { exact: true }).first().click();
  await page.waitForTimeout(500);
  await page.getByText("Research Projects", { exact: true }).click();
  await page.waitForTimeout(500);
  await page.getByText("3D Vision & Spatial Intelligence", { exact: true }).click();
  await preview.locator(".preview-research").waitFor({ timeout: 10000 });
  await page.getByLabel("Project Title", { exact: true }).fill("3D Vision & Spatial Intelligence — CMS verified");
  await preview.getByRole("heading", { name: "3D Vision & Spatial Intelligence — CMS verified", exact: true }).waitFor({ timeout: 5000 });
  if ((await preview.locator(".preview-project-methods li").count()) !== 3) issues.push("Research preview did not render all methods");
  if (!(await preview.locator(".preview-project-highlights").isVisible())) issues.push("Research preview did not render selected work");
  await page.getByLabel("Research Role", { exact: true }).fill("Research leadership · CMS verified");
  await page.getByLabel("Selected Work or Venues", { exact: true }).fill("ACCV 2026 · CMS verified");
  await preview.getByText("Research leadership · CMS verified", { exact: true }).waitFor({ timeout: 5000 });
  await preview.getByText("ACCV 2026 · CMS verified", { exact: true }).waitFor({ timeout: 5000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(output, "admin-research-preview-1440.png"), fullPage: true });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForTimeout(1000);
  const savedProject = await page.evaluate(() => window.__cmsTestFiles["_projects/1_project.md"]);
  if (!savedProject.includes("3D Vision & Spatial Intelligence — CMS verified")) issues.push("Research project edit was not saved");
  if (!savedProject.includes("layout: page") || !savedProject.includes("category: research"))
    issues.push("Research project metadata was not preserved");
  if (!savedProject.includes("role: Research leadership · CMS verified") || !savedProject.includes("highlights: ACCV 2026 · CMS verified"))
    issues.push("Research role or selected work was not saved");
  if (!savedProject.includes("- Monocular 3D object detection") || !savedProject.includes("importance: 1"))
    issues.push("Research methods or display order were not preserved");
  if (!savedProject.includes("ai-research.css")) issues.push("Research theme stylesheet was not preserved");
  await page.screenshot({ path: path.join(output, "admin-research-editor-1440.png"), fullPage: true });

  await page.getByText("Research Projects", { exact: true }).first().click();
  await page.waitForTimeout(500);
  await page.getByText("Publications (BibTeX)", { exact: true }).click();
  await page.waitForTimeout(500);
  await page.getByText("Publication Library", { exact: true }).click();
  await page.waitForTimeout(800);
  const publicationEditor = page.locator("textarea").first();
  const bibtex = await publicationEditor.inputValue();
  if (!bibtex.includes("@inproceedings{vu2026monoladn")) issues.push("Existing BibTeX content did not load");
  await publicationEditor.fill(bibtex.replace("MonoLaDN", "MonoLaDN — CMS verified"));
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForTimeout(1000);
  const savedBibliography = await page.evaluate(() => window.__cmsTestFiles["_bibliography/papers.bib"]);
  if (!savedBibliography.includes("MonoLaDN — CMS verified")) issues.push("Publication edit was not saved");
  if (!savedBibliography.startsWith("---\n---\n") || !savedBibliography.includes("@inproceedings{pham2026mage")) {
    issues.push("BibTeX front matter or records were not preserved");
  }
  await page.screenshot({ path: path.join(output, "admin-publications-editor-1440.png"), fullPage: true });

  await page.getByText("Publications (BibTeX)", { exact: true }).first().click();
  await page.waitForTimeout(400);
  await page.getByText("Publication Thumbnails", { exact: true }).click();
  await page.waitForTimeout(1000);
  await page.getByRole("button", { name: "Expand", exact: true }).first().click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(output, "admin-publication-thumbnail-item-1440.png"), fullPage: true });
  await page.getByText("Replace", { exact: true }).click();
  const thumbnailDialog = page.getByRole("dialog");
  const thumbnailChooserPromise = page.waitForEvent("filechooser");
  await thumbnailDialog.getByRole("button", { name: "Upload", exact: true }).click();
  const thumbnailChooser = await thumbnailChooserPromise;
  await thumbnailChooser.setFiles({
    name: "cms-publication.webp",
    mimeType: "image/webp",
    buffer: await readFile(path.join(root, "assets/img/publication_preview/tan2026ucan.webp")),
  });
  await thumbnailDialog.getByText("cms-publication.webp", { exact: true }).waitFor({ timeout: 10000 });
  await thumbnailDialog.getByRole("button", { name: "Insert", exact: true }).click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(output, "admin-publication-thumbnail-1440.png"), fullPage: true });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForTimeout(1200);
  const savedPreviewData = await page.evaluate(() => window.__cmsTestFiles["_data/publication_previews.json"]);
  const savedPreviews = JSON.parse(savedPreviewData);
  if (!Array.isArray(savedPreviews.previews) || savedPreviews.previews.length !== 58) issues.push("Publication thumbnail list was not preserved");
  if (savedPreviews.previews?.[0]?.preview !== "cms-publication.webp") issues.push("Publication thumbnail selection was not saved");
  if (savedPreviews.previews?.[0]?.key !== "vu2026monoladn") issues.push("Publication thumbnail key was changed unexpectedly");
  const uploadedThumbnail = await page.evaluate(() => window.__cmsTestFiles["assets/img/publication_preview/cms-publication.webp"]);
  if (!uploadedThumbnail) issues.push("Publication thumbnail was not uploaded to publication_preview");
  try {
    const synchronized = updateBibliography(savedBibliography, savedPreviews.previews);
    if (!/@inproceedings\{vu2026monoladn,[\s\S]*?preview\s*= \{cms-publication\.webp\}/.test(synchronized)) {
      issues.push("Thumbnail synchronization did not update the matching BibTeX entry");
    }
    if (!synchronized.includes("MonoLaDN — CMS verified") || !synchronized.includes("preview      = {tan2026ucan.webp}")) {
      issues.push("Thumbnail synchronization did not preserve unrelated publication content");
    }
    if (updateBibliography(synchronized, savedPreviews.previews) !== synchronized) issues.push("Thumbnail synchronization is not idempotent");
  } catch (error) {
    issues.push(`Thumbnail synchronization failed: ${error.message}`);
  }

  await page.getByText("Publications (BibTeX)", { exact: true }).first().click();
  await page.waitForTimeout(500);
  await page.getByText("CV Content", { exact: true }).click();
  await page.waitForTimeout(500);
  await page.getByText("Education, Experience & Skills", { exact: true }).click();
  await page.waitForTimeout(800);
  await page.getByLabel("Full Name", { exact: true }).fill("Duc Dung Nguyen CMS Verified");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForTimeout(1000);
  const savedCv = await page.evaluate(() => window.__cmsTestFiles["_data/cv.yml"]);
  if (!savedCv.includes("name: Duc Dung Nguyen CMS Verified")) issues.push("CV edit was not saved");
  if (!savedCv.includes("Education:") || !savedCv.includes("Experience:") || !savedCv.includes("Skills:"))
    issues.push("CV sections were not preserved");
  await page.screenshot({ path: path.join(output, "admin-cv-editor-1440.png"), fullPage: true });

  await page.setViewportSize({ width: 375, height: 812 });
  await page.waitForTimeout(500);
  metrics.adminMobile = await page.evaluate(() => ({
    horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
  }));
  if (metrics.adminMobile.horizontalOverflow) issues.push("Admin mobile has horizontal overflow");
  await page.screenshot({ path: path.join(output, "admin-content-375.png"), fullPage: true });

  console.log(JSON.stringify({ metrics, issues }, null, 2));
} finally {
  await browser.close();
}

await writeFile(path.join(output, "cms-metrics.json"), JSON.stringify({ metrics, issues }, null, 2));
if (issues.length) process.exit(1);
