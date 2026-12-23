(() => {
  const scriptUrl = document.currentScript?.src;
  const designs = ["observation-field", "reasoning-lattice", "dialogue-waves", "grounded-reality"];
  const millisecondsPerDay = 86400000;
  let activeDate = "";

  function calendarDate(date) {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Saigon",
      year: "numeric",
      month: "numeric",
      day: "numeric",
    }).formatToParts(date);
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return { year: Number(values.year), month: Number(values.month), day: Number(values.day) };
  }

  function applyDailyBackground() {
    const rotation = getComputedStyle(document.body).getPropertyValue("--ai-background-rotation").trim().replace(/["']/g, "");
    if (rotation !== "true") return;

    const { year, month, day } = calendarDate(new Date());
    const dateKey = `${year}-${month}-${day}`;
    if (dateKey === activeDate) return;

    const dayNumber = Math.floor(Date.UTC(year, month - 1, day) / millisecondsPerDay);
    const design = designs[dayNumber % designs.length];
    const backgrounds = new URL("../img/backgrounds/", scriptUrl || `${window.location.origin}/assets/js/background-rotation.js`);
    const image = new URL(`${design}.svg`, backgrounds).href;

    document.body.style.setProperty("--ai-background-image", `url("${image}")`);
    document.body.dataset.backgroundDesign = design;
    activeDate = dateKey;
  }

  applyDailyBackground();
  window.setInterval(applyDailyBackground, 60000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) applyDailyBackground();
  });
})();
