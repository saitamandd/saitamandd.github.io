(() => {
  const archive = document.querySelector("[data-publication-archive]");
  const filterRoot = document.querySelector("[data-publication-filters]");
  const controlRoots = [...document.querySelectorAll("[data-publication-pagination]")];
  if (!archive || !filterRoot || controlRoots.length === 0) return;

  const pageSize = Number.parseInt(archive.dataset.pageSize || "10", 10);
  if (!Number.isFinite(pageSize) || pageSize < 1) return;

  const topicRules = [
    {
      id: "3d-spatial",
      label: "3D Vision & Spatial Intelligence",
      pattern: /\b3d\b|monocular|depth|stereo|scene|spatial|localization|lane mapping|point cloud|gaussian|disparity|optical flow|motion estimation/i,
    },
    {
      id: "speech-audio",
      label: "Speech & Audio",
      pattern: /speech|voice|audio|music|sound|acoustic|speaker|source separation/i,
    },
    {
      id: "generative-ai",
      label: "Generative AI",
      pattern: /diffusion|generative|\bgan\b|foundation model/i,
    },
    {
      id: "reinforcement-learning",
      label: "Reinforcement Learning & Autonomous Systems",
      pattern: /reinforcement|autonomous driving|robot navigation|intelligent agents/i,
    },
    {
      id: "multimodal-language",
      label: "Multimodal & Language",
      pattern: /multimodal|language|linguistic|text-to-speech|translation|cross-modal/i,
    },
    {
      id: "vision-image-video",
      label: "Computer Vision, Image & Video",
      pattern:
        /image|video|vision|object detection|segmentation|super-resolution|inpainting|recognition|fingertip|finger|gesture|camera|tracking|optical flow|motion|pattern/i,
    },
    {
      id: "efficient-systems",
      label: "Efficient AI & Intelligent Systems",
      pattern: /efficient|embedded|real-time|fpga|hardware|pipelined|edge|optimization|lightweight/i,
    },
  ];

  const normalize = (value) =>
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[đĐ]/g, "d")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();

  const records = [...archive.querySelectorAll("ol.bibliography > li")].map((entry, index) => {
    const list = entry.closest("ol.bibliography");
    const previousElement = list?.previousElementSibling;
    const heading = previousElement?.matches("h2.bibliography") ? previousElement : null;
    const title = entry.querySelector(".title")?.textContent.replace(/\s+/g, " ").trim() || "";
    const year = heading?.textContent.trim() || "";
    const matchingTopics = topicRules.filter((rule) => rule.pattern.test(title)).map((rule) => rule.id);

    entry.querySelectorAll(".links a.btn").forEach((link) => {
      const action = link.classList.contains("bibtex") ? "citation" : link.textContent.trim().toLowerCase().replace(/\s+/g, "-");
      link.dataset.publicationAction = action;
      if (!link.classList.contains("bibtex")) return;

      link.textContent = "BibTeX";
      link.tabIndex = 0;
      link.setAttribute("aria-label", `Show BibTeX citation for ${title}`);
      const panel = entry.querySelector("div.bibtex");
      if (panel) {
        panel.id = `publication-citation-${index + 1}`;
        link.setAttribute("aria-controls", panel.id);
        link.setAttribute("aria-expanded", "false");
        link.addEventListener("click", () => {
          window.setTimeout(() => link.setAttribute("aria-expanded", String(panel.classList.contains("open"))), 0);
        });
      }
      link.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        link.click();
      });
    });

    entry.querySelectorAll(".more-authors").forEach((button) => {
      button.tabIndex = 0;
      button.setAttribute("role", "button");
      button.setAttribute("aria-label", `${button.textContent.trim()}. Toggle full author list`);
      button.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        button.click();
      });
    });

    return {
      entry,
      list,
      heading,
      year,
      topics: matchingTopics.length ? matchingTopics : ["general"],
      searchText: normalize(`${title} ${entry.textContent} ${year}`),
    };
  });
  if (records.length === 0) return;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const years = [...new Set(records.map((record) => record.year).filter(Boolean))];
  const availableTopics = topicRules.filter((rule) => records.some((record) => record.topics.includes(rule.id)));
  if (records.some((record) => record.topics.includes("general"))) availableTopics.push({ id: "general", label: "Other AI & Computing" });
  const state = { query: "", year: "all", topic: "all", page: 1 };

  const form = document.createElement("form");
  form.className = "publication-filters__form";
  form.setAttribute("role", "search");
  form.setAttribute("aria-label", "Filter publications");
  form.addEventListener("submit", (event) => event.preventDefault());

  const createField = (labelText, control) => {
    const field = document.createElement("div");
    field.className = "publication-filters__field";
    const label = document.createElement("label");
    label.textContent = labelText;
    label.setAttribute("for", control.id);
    field.append(label, control);
    return field;
  };

  const search = document.createElement("input");
  search.id = "publication-search";
  search.type = "search";
  search.name = "q";
  search.placeholder = "Title, author, venue…";
  search.autocomplete = "off";
  search.spellcheck = false;
  search.setAttribute("aria-controls", archive.id);
  const searchField = createField("Search publications", search);
  searchField.classList.add("publication-filters__field--search");

  const year = document.createElement("select");
  year.id = "publication-year";
  year.name = "year";
  year.setAttribute("aria-controls", archive.id);
  year.append(new Option("All years", "all"));
  years.forEach((value) => year.append(new Option(value, value)));

  const topic = document.createElement("select");
  topic.id = "publication-topic";
  topic.name = "topic";
  topic.setAttribute("aria-controls", archive.id);
  topic.append(new Option("All topics", "all"));
  availableTopics.forEach((rule) => topic.append(new Option(rule.label, rule.id)));

  const reset = document.createElement("button");
  reset.type = "button";
  reset.className = "publication-filters__reset";
  reset.textContent = "Reset filters";
  reset.disabled = true;

  form.append(searchField, createField("Publication year", year), createField("Research topic", topic), reset);
  filterRoot.append(form);

  const emptyState = document.createElement("section");
  emptyState.className = "publication-empty";
  emptyState.hidden = true;
  const emptyHeading = document.createElement("h2");
  emptyHeading.textContent = "No matching publications";
  const emptyText = document.createElement("p");
  emptyText.textContent = "Try a broader keyword, another year, or a different research topic.";
  const emptyReset = document.createElement("button");
  emptyReset.type = "button";
  emptyReset.textContent = "Clear all filters";
  emptyState.append(emptyHeading, emptyText, emptyReset);
  archive.after(emptyState);

  const createButton = (label, className, accessibleLabel) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = label;
    button.setAttribute("aria-label", accessibleLabel || label);
    return button;
  };

  const controls = controlRoots.map((root, index) => {
    const status = document.createElement("p");
    status.className = "publication-pagination__status";
    status.tabIndex = -1;
    if (index === 0) {
      status.setAttribute("role", "status");
      status.setAttribute("aria-live", "polite");
      status.setAttribute("aria-atomic", "true");
    }

    const nav = document.createElement("nav");
    nav.className = "publication-pagination__nav";
    nav.setAttribute("aria-label", "Publication pages");
    const previous = createButton("Previous", "publication-pagination__direction", "Go to previous publication page");
    const pages = document.createElement("div");
    pages.className = "publication-pagination__pages";
    const next = createButton("Next", "publication-pagination__direction", "Go to next publication page");
    previous.addEventListener("click", () => {
      state.page -= 1;
      render({ historyAction: "push", moveFocus: true });
    });
    next.addEventListener("click", () => {
      state.page += 1;
      render({ historyAction: "push", moveFocus: true });
    });
    nav.append(previous, pages, next);
    root.append(status, nav);
    return { status, nav, previous, pages, next };
  });

  function readUrlState() {
    const parameters = new URLSearchParams(window.location.search);
    const requestedYear = parameters.get("year") || "all";
    const requestedTopic = parameters.get("topic") || "all";
    const parsedPage = Number.parseInt(parameters.get("page") || "1", 10);
    return {
      query: parameters.get("q") || "",
      year: years.includes(requestedYear) ? requestedYear : "all",
      topic: availableTopics.some((rule) => rule.id === requestedTopic) ? requestedTopic : "all",
      page: Number.isFinite(parsedPage) ? Math.max(parsedPage, 1) : 1,
    };
  }

  function syncForm() {
    search.value = state.query;
    year.value = state.year;
    topic.value = state.topic;
  }

  function updateUrl(action) {
    const url = new URL(window.location.href);
    for (const key of ["q", "year", "topic", "page"]) url.searchParams.delete(key);
    if (state.query.trim()) url.searchParams.set("q", state.query.trim());
    if (state.year !== "all") url.searchParams.set("year", state.year);
    if (state.topic !== "all") url.searchParams.set("topic", state.topic);
    if (state.page > 1) url.searchParams.set("page", String(state.page));
    window.history[action === "push" ? "pushState" : "replaceState"]({}, "", `${url.pathname}${url.search}${url.hash}`);
  }

  function changeFilters(patch, historyAction = "replace") {
    Object.assign(state, patch, { page: 1 });
    syncForm();
    render({ historyAction });
  }

  search.addEventListener("input", () => changeFilters({ query: search.value }));
  year.addEventListener("change", () => changeFilters({ year: year.value }));
  topic.addEventListener("change", () => changeFilters({ topic: topic.value }));

  const resetFilters = (moveFocus = true) => {
    changeFilters({ query: "", year: "all", topic: "all" }, "push");
    if (moveFocus) search.focus();
  };
  reset.addEventListener("click", () => resetFilters());
  emptyReset.addEventListener("click", () => resetFilters());

  function render({ historyAction = null, moveFocus = false } = {}) {
    const query = normalize(state.query);
    const filteredRecords = records.filter(
      (record) =>
        (!query || record.searchText.includes(query)) &&
        (state.year === "all" || record.year === state.year) &&
        (state.topic === "all" || record.topics.includes(state.topic))
    );
    const pageCount = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
    state.page = Math.min(Math.max(state.page, 1), pageCount);
    const start = (state.page - 1) * pageSize;
    const visibleRecords = new Set(filteredRecords.slice(start, start + pageSize));
    const visibleLists = new Set([...visibleRecords].map((record) => record.list));
    const visibleHeadings = new Set([...visibleRecords].map((record) => record.heading).filter(Boolean));
    const hasFilters = Boolean(state.query.trim()) || state.year !== "all" || state.topic !== "all";

    records.forEach((record) => {
      record.entry.hidden = !visibleRecords.has(record);
    });
    new Set(records.map((record) => record.list)).forEach((list) => {
      list.hidden = !visibleLists.has(list);
    });
    new Set(records.map((record) => record.heading).filter(Boolean)).forEach((heading) => {
      heading.hidden = !visibleHeadings.has(heading);
    });

    archive.hidden = filteredRecords.length === 0;
    emptyState.hidden = filteredRecords.length !== 0;
    reset.disabled = !hasFilters;
    const end = Math.min(start + pageSize, filteredRecords.length);
    const statusText = filteredRecords.length
      ? `Showing ${start + 1}–${end} of ${filteredRecords.length} ${hasFilters ? "matching " : ""}publications`
      : "No publications match the current filters";

    for (const control of controls) {
      control.status.textContent = statusText;
      control.nav.hidden = filteredRecords.length <= pageSize;
      control.previous.disabled = state.page === 1;
      control.next.disabled = state.page === pageCount;
      control.pages.replaceChildren();
      for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
        const button = createButton(String(pageNumber), "publication-pagination__page", `Go to publication page ${pageNumber}`);
        button.dataset.pageNumber = String(pageNumber);
        if (pageNumber === state.page) {
          button.classList.add("is-current");
          button.setAttribute("aria-current", "page");
          button.setAttribute("aria-label", `Publication page ${pageNumber}, current page`);
        }
        button.addEventListener("click", () => {
          state.page = pageNumber;
          render({ historyAction: "push", moveFocus: true });
        });
        control.pages.append(button);
      }
    }

    if (historyAction) updateUrl(historyAction);
    if (moveFocus) {
      controlRoots[0].scrollIntoView({ behavior: reducedMotion.matches ? "auto" : "smooth", block: "start" });
      controls[0].status.focus({ preventScroll: true });
    }
  }

  window.addEventListener("popstate", () => {
    Object.assign(state, readUrlState());
    syncForm();
    render({ moveFocus: true });
  });

  Object.assign(state, readUrlState());
  syncForm();
  render();
  if (window.location.search) updateUrl("replace");
})();
