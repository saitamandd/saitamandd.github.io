/* global CMS */

(() => {
  const h = CMS.React.createElement;

  const editable = (keyPath, className) => ({
    className,
    "data-key-path": keyPath,
    tabIndex: 0,
  });

  const html = (value) => ({ dangerouslySetInnerHTML: { __html: value || "" } });

  const portraitUrl = (image, getAsset) => {
    if (!image) return "";
    const asset = getAsset(image);
    if (asset?.url) return asset.url;
    if (/^(https?:|data:|blob:|\/)/.test(image)) return image;
    return `/assets/img/${image.replace(/^assets\/img\//, "")}`;
  };

  const portrait = (entry, getAsset) => {
    const image = entry.getIn(["data", "profile", "image"]);
    const source = portraitUrl(image, getAsset);
    if (!source) return null;

    return h(
      "aside",
      { className: "preview-profile", "aria-label": "Profile details" },
      h("figure", editable("profile.image", "preview-portrait"), h("picture", null, h("img", { src: source, alt: "Duc Dung Nguyen" }))),
      h("div", {
        ...editable("profile.more_info", "preview-more-info"),
        ...html(entry.getIn(["data", "profile", "more_info"])),
      })
    );
  };

  const HomePreview = ({ entry, widgetFor, getAsset }) =>
    h(
      "main",
      { className: "preview-shell" },
      h(
        "article",
        { className: "preview-post" },
        h(
          "header",
          { className: "preview-header" },
          h("p", { className: "preview-kicker" }, "AI research · HCMUT"),
          h("h1", null, "Duc Dung Nguyen"),
          h("p", {
            ...editable("subtitle", "preview-subtitle"),
            ...html(entry.getIn(["data", "subtitle"])),
          })
        ),
        h("div", { className: "preview-home-grid" }, h("div", editable("body", "preview-body"), widgetFor("body")), portrait(entry, getAsset))
      )
    );

  const ResearchPreview = ({ entry, widgetFor, getAsset }) => {
    const image = entry.getIn(["data", "img"]);
    const source = portraitUrl(image, getAsset);
    const methods = entry.getIn(["data", "methods"]);

    return h(
      "main",
      { className: "preview-shell" },
      h(
        "article",
        { className: "preview-post preview-research" },
        h("p", { className: "preview-kicker" }, "Research at AITech Lab · ML4U"),
        h("h1", editable("title"), entry.getIn(["data", "title"])),
        h("p", editable("description", "preview-description"), entry.getIn(["data", "description"])),
        h("p", editable("role", "preview-project-role"), entry.getIn(["data", "role"])),
        methods?.size
          ? h(
              "ul",
              editable("methods", "preview-project-methods"),
              methods.toArray().map((method, index) => h("li", { key: index }, method))
            )
          : null,
        h("p", editable("highlights", "preview-project-highlights"), entry.getIn(["data", "highlights"])),
        source
          ? h(
              "figure",
              editable("img", "preview-project-image"),
              h("img", { src: source, alt: entry.getIn(["data", "title"]) || "Research project" })
            )
          : null,
        h("div", editable("body", "preview-body"), widgetFor("body"))
      )
    );
  };

  CMS.registerPreviewStyle("/admin/preview.css");
  CMS.registerPreviewTemplate("home", HomePreview);
  CMS.registerPreviewTemplate("research", ResearchPreview);
})();
