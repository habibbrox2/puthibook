/*
 * Runs before first paint (loaded from <head>): resolve the theme from the
 * saved preference or the OS setting and stamp it on <html data-theme>, so
 * CSS shows the correct splash colors and logo variant immediately with no
 * flash of the wrong appearance. renderer.js (src/branding.js) owns the
 * fuller logic afterwards; keep the storage key in sync with it.
 */
(function () {
  var STORAGE_KEY = "puthibook:theme";
  var LEGACY_KEY = "puthiflow:theme";
  var SLOW_MS = 12000;
  var theme = "light";

  try {
    var saved = window.localStorage && window.localStorage.getItem(STORAGE_KEY);
    if (saved !== "dark" && saved !== "light" && window.localStorage) {
      // Migrate the old preference once; keep the old key for rollback.
      saved = window.localStorage.getItem(LEGACY_KEY);
      if (saved === "dark" || saved === "light") {
        window.localStorage.setItem(STORAGE_KEY, saved);
      }
    }
    if (saved === "dark" || saved === "light") {
      theme = saved;
    } else if (
      window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: dark)").matches
    ) {
      theme = "dark";
    }
  } catch (_) {
    /* storage unavailable (rare): keep the light default */
  }

  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  window.__puthibookInitialTheme = theme;
  window.__puthibookSplashStartedAt = Date.now();
  // Legacy globals retained for one release so an older renderer module can
  // still find the pre-paint theme and splash timestamp.
  window.__puthiflowInitialTheme = theme;
  window.__puthiflowSplashStartedAt = window.__puthibookSplashStartedAt;

  /*
   * If the renderer module ever fails to load, the splash must not spin
   * forever: after a grace period, swap in a calm failure message. The
   * splash is display-only (pointer-events: none), so the app underneath is
   * never blocked by this timer.
   */
  window.setTimeout(function () {
    var splash = document.getElementById("splash");
    var status = document.getElementById("splash-status");
    if (splash && status && !splash.classList.contains("is-hidden")) {
      status.textContent =
        "This is taking longer than usual. If PuthiBook does not respond, please close and reopen it.";
    }
  }, SLOW_MS);
})();
