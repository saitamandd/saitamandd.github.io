# Duc Dung Nguyen — Academic Profile

A blue-white AI research profile based on [al-folio](https://github.com/alshedivat/al-folio), with an abstract neural-network background and pages for publications, research, teaching, and a data-driven CV. The included GitHub Actions workflow deploys the site to GitHub Pages.

**Current status:** published at [saitamandd.github.io](https://saitamandd.github.io/). Academic content comes from the owner's public LinkedIn profile and AITechLab · ML4U website. Course titles and schedules, language proficiency, and a downloadable CV PDF still require the owner's input.

## Edit your content

| Content                                   | File                                                      |
| ----------------------------------------- | --------------------------------------------------------- |
| Site name, description, URL, and features | `_config.yml`                                             |
| Biography and profile details             | `_pages/about.md`                                         |
| Profile photo                             | `assets/img/prof_pic.webp`                                |
| Blue-white theme and AI background        | `assets/css/ai-research.css`                              |
| Publications and selected homepage papers | `_bibliography/papers.bib`                                |
| Research projects                         | `_projects/1_project.md` through `_projects/3_project.md` |
| Teaching and supervision                  | `_pages/teaching.md`                                      |
| CV entries                                | `_data/cv.yml`                                            |
| Academic and social links                 | `_data/socials.yml`                                       |
| Content manager and GitHub repository     | `admin/config.yml`                                        |

Set `selected: {true}` on a BibTeX entry to feature it on the homepage. Add real `doi`, `url`, `pdf`, or `code` fields only when those resources exist. To enable a downloadable CV, add the PDF to `assets/pdf/` and set `cv_pdf` in `_pages/cv.md`.

Unused template demos remain in the source for reference but are excluded from the generated site. The profile photo comes from the owner's public AITechLab team page, and the favicon was created locally. The al-folio license remains in `LICENSE`.

## Browser-based content manager

The site includes [Sveltia CMS](https://sveltiacms.app/) at `/admin/`. It provides forms for the homepage, teaching, research projects, publications, CV, general site settings, and academic links. No database or separate CMS server is required; content remains in this Git repository.

### Edit locally

1. Start the site with `npm run dev`.
2. In a Chromium-based browser such as Chrome or Edge, open `http://localhost:7100/admin/index.html`.
3. Click **Work with Local Repository** and select this project's root directory (`app`). The browser will ask for permission to read and save files.
4. Choose a collection, edit the content, and click **Save**. Changes are written directly to the local source files.
5. To replace the portrait, open **Pages & Settings → Homepage & Biography → Profile Card → Profile Photo**, then choose or upload an image. The hexagonal frame is applied automatically; keep the existing `image_circular: false` setting unchanged.
6. Use the live preview beside the homepage, teaching, research, and page-settings fields. Homepage and research previews update as you type, including newly selected images. Click a highlighted preview region (or focus it and press Enter) to locate the matching editor field; editing still happens in the form beside the preview.
7. Review the updated public pages and the Git diff, then commit and push when ready.

Local folder access requires a Chromium-based browser. The CMS does not push or pull Git changes automatically. Optional local Git commits can be enabled under **Settings → Developer → Commit Changes to Git**; leave this off if you prefer to review and commit changes yourself.

### Edit online with GitHub

Before deploying, replace `YOUR_USERNAME/YOUR_USERNAME.github.io` in `admin/config.yml` with your actual repository and update `site_url` in the same file. Also update `url` in `_config.yml` as described under deployment.

After publishing:

1. Open `https://YOUR_USERNAME.github.io/admin/`.
2. Click **Sign In Using Access Token**. The sign-in dialog links to GitHub's token-generation page with the required permissions preselected.
3. Use a fine-grained personal access token restricted to this repository, with **Contents: Read and write** permission. Pull-request permission is only needed if you later enable the editorial workflow.
4. Edit and save. Each save creates a GitHub commit on `main`, which triggers the Pages deployment workflow.

The token stays in your browser's local storage and is never added to the repository. Sign out on shared devices. For multiple non-technical editors, configure Sveltia's authorization-code flow instead of sharing a token.

The Publications collection intentionally uses a multiline BibTeX editor. Keep the two `---` front-matter lines at the top of `_bibliography/papers.bib`. Other collections use structured fields or rich-text editing.

For a project site, also prefix `site_url`, `logo_url`, and `public_folder` in `admin/config.yml` with `/REPOSITORY` as appropriate.

## Local development

Requirements: Ruby 3.3 or newer, Bundler, and Node.js. On this machine, `npm run dev` automatically uses the isolated Ruby installation in the workspace when available.

```bash
npm ci
bundle install
npm run dev
```

Open `http://localhost:7100/`. Additional Jekyll arguments are forwarded, for example:

```bash
npm run dev -- --port 7101
```

Create a production build with:

```bash
npm run build
```

The generated site is written to `_site/`.

## Browser verification

With the preview running, install Chromium and run the checks:

```bash
npx playwright install chromium
npm run test:site
```

The checks cover all five pages at desktop and mobile widths, tablet layouts, navigation, mobile menus, search, dark mode, publication panels, console errors, missing resources, and horizontal overflow. Screenshots and metrics are written to `../.tools/verification/`.

To test the content manager separately, run:

```bash
npm run test:cms
```

The CMS test opens the real admin interface and verifies homepage, research, BibTeX, and CV editing against an isolated in-memory repository. It also checks live homepage and research previews, click-to-highlight, the hexagonal portrait, and portrait upload/replacement. It does not modify your source files, automate the native folder picker, or test GitHub authentication.

## Deploy to GitHub Pages

1. Create a **public** repository named `YOUR_USERNAME.github.io`, replacing `YOUR_USERNAME` with your GitHub username.
2. In `_config.yml`, set:

   ```yaml
   url: https://YOUR_USERNAME.github.io
   baseurl:
   ```

   In `admin/config.yml`, set `backend.repo` to `YOUR_USERNAME/YOUR_USERNAME.github.io` and `site_url` to `https://YOUR_USERNAME.github.io`.

3. Point this copy at your repository, commit your changes, and push the `main` branch:

   ```bash
   git remote set-url origin git@github.com:YOUR_USERNAME/YOUR_USERNAME.github.io.git
   git add .
   git commit -m "Set up academic profile"
   git push -u origin main
   ```

4. In the GitHub repository, open **Settings → Actions → General → Workflow permissions** and select **Read and write permissions**.
5. Wait for the **Deploy site** workflow to finish under **Actions**.
6. Open **Settings → Pages**. Choose **Deploy from a branch**, select **gh-pages**, and save.
7. After the Pages deployment finishes, visit `https://YOUR_USERNAME.github.io`.

For a project site at `https://YOUR_USERNAME.github.io/REPOSITORY/`, use a different repository name and set `baseurl: /REPOSITORY` instead. See `docs/INSTALL.md` and `docs/CUSTOMIZE.md` for the full al-folio documentation.
