// Site-wide colors for every page except the home page, set from the editor's
// Colors card (the theme* keys in root site.json). When on, each page's
// content sits in a box on a colored background — see html.themed in
// calender/assets/style.css. Loaded in <head>; the last colors seen are
// cached in localStorage and applied right away so the page doesn't flash
// white while site.json loads.
(function () {
  const CACHE_KEY = "club-site-theme";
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

  try {
    apply(JSON.parse(localStorage.getItem(CACHE_KEY)));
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
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(theme));
      } catch {}
    })
    .catch(() => {}); // keep whatever the cache applied
})();
