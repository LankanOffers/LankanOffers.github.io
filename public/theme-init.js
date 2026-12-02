/* Runs before first paint (loaded synchronously in <head>) so the page never flashes the wrong theme. */
(function () {
  var root = document.documentElement;
  var theme = null;
  var locale = null;
  try {
    theme = window.localStorage.getItem("lo:theme");
    locale = window.localStorage.getItem("lo:locale");
  } catch (_error) {
    /* storage blocked: fall back to the system preference */
  }
  var prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  if (theme === "dark" || (theme !== "light" && prefersDark)) root.classList.add("dark");
  if (locale === "si" || locale === "ta") root.lang = locale;
})();
