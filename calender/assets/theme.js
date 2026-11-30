// Site-wide settings for every page except the home page (which does the
// same inline in index.html), read from root site.json:
// - Colors (the editor's Colors card, theme* keys): when on, each page's
//   content sits in a box on a colored background — see html.themed in
//   calender/assets/style.css.
// - App icon (Home Page card, appIcon key): the browser tab icon and the icon
//   used when someone adds the site to their phone's home screen.
// - Feedback link (Home Page card, feedbackUrl / hideFeedback): nav links
//   marked data-feedback keep the default form in the HTML unless a URL
//   overrides it, and are hidden when hideFeedback is on.
// - Search engines: the tab/search title becomes "<page> | <site title>",
//   and the Home Page card's siteDescription becomes the meta description.
// Loaded in <head>; the last values seen are cached in localStorage and
// applied right away so nothing flashes while site.json loads.
(function () {
  const CACHE_KEY = "club-site-theme";
  const ICON_CACHE_KEY = "club-site-icon";
  const FEEDBACK_CACHE_KEY = "club-site-feedback";
  const isColor = (v) => typeof v === "string" && /^#[0-9a-f]{3,8}$/i.test(v);
  const root = document.documentElement;

  function apply(theme) {
    if (!theme) {
      root.classList.remove("themed");
      return;
    }
    root.style.setProperty("--page-bg", theme.page);
    root.style.setProperty("--box-bg", theme.box);
    root.style.setProperty("--text", theme.text);
    root.style.setProperty("--link", theme.link);
    root.classList.add("themed");
  }

  // site.json paths are relative to the site root; every page using this
  // lives one folder below it. Only relative paths and http(s) URLs.
  function iconUrl(path) {
    if (typeof path !== "string" || !path) return null;
    if (/^https?:\/\//i.test(path)) return path;
    if (/^[a-z][a-z0-9+.-]*:/i.test(path) || path.startsWith("/")) return null;
    return `../${path}`;
  }

  function applyIcon(href) {
    if (!href) return;
    for (const rel of ["icon", "apple-touch-icon"]) {
      let link = document.querySelector(`link[rel="${rel}"]`);
      if (!link) {
        link = document.createElement("link");
        link.rel = rel;
        document.head.append(link);
      }
      link.href = href;
    }
  }

  // `setting` is "hide", an override URL, or null for the default form in
  // the HTML. Waits for the DOM, since this script runs in <head>.
  function applyFeedback(setting) {
    const run = () => {
      for (const a of document.querySelectorAll("a[data-feedback]")) {
        // Remember the HTML's default so a later null can restore it (the
        // cached setting is applied first, then the fresh one from site.json).
        if (!a.dataset.defaultHref) a.dataset.defaultHref = a.getAttribute("href");
        a.hidden = setting === "hide";
        const url = setting && setting !== "hide" ? setting : a.dataset.defaultHref;
        a.href = url;
        if (/^https?:/i.test(url)) a.target = "_blank";
        else a.removeAttribute("target");
      }
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run);
    else run();
  }

  try {
    applyFeedback(localStorage.getItem(FEEDBACK_CACHE_KEY));
    apply(JSON.parse(localStorage.getItem(CACHE_KEY)));
    applyIcon(localStorage.getItem(ICON_CACHE_KEY));
  } catch {}

  // Every page using this lives one folder below the site root.
  fetch("../site.json")
    .then((r) => r.json())
    .then((site) => {
      const theme = site.themeColors ? {
        page: isColor(site.themePageBackground) ? site.themePageBackground : "#e8ecf4",
        box: isColor(site.themeBoxBackground) ? site.themeBoxBackground : "#ffffff",
        text: isColor(site.themeTextColor) ? site.themeTextColor : "#000000",
        link: isColor(site.themeLinkColor) ? site.themeLinkColor : "#0645ad",
      } : null;
      apply(theme);
      if (site.title && !document.title.endsWith(` | ${site.title}`)) {
        document.title = `${document.title} | ${site.title}`;
      }
      if (site.siteDescription) {
        let meta = document.querySelector('meta[name="description"]');
        if (!meta) {
          meta = document.createElement("meta");
          meta.name = "description";
          document.head.append(meta);
        }
        meta.content = site.siteDescription;
      }
      const feedback = site.hideFeedback ? "hide"
        : typeof site.feedbackUrl === "string" && /^(https?:\/\/|mailto:)/i.test(site.feedbackUrl) ? site.feedbackUrl
        : null;
      applyFeedback(feedback);
      const icon = iconUrl(site.appIcon);
      applyIcon(icon);
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(theme));
        if (feedback) localStorage.setItem(FEEDBACK_CACHE_KEY, feedback);
        else localStorage.removeItem(FEEDBACK_CACHE_KEY);
        if (icon) localStorage.setItem(ICON_CACHE_KEY, icon);
        else localStorage.removeItem(ICON_CACHE_KEY);
      } catch {}
    })
    .catch(() => {}); // keep whatever the cache applied
})();
