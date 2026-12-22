/* Keep every page's displayed website version tied to the homepage badge. */
(async () => {
  const badge = document.querySelector(".site-version");
  if (!badge) return;

  const applyVersion = (version) => {
    if (!/^\\d+\\.\\d+\\.\\d+$/.test(version || "")) return;
    const label = badge.querySelector("span");
    if (label) label.textContent = "v" + version;
    badge.setAttribute("aria-label", "Website version " + version);

    const staffLabel = document.querySelector(".footer-credit");
    if (staffLabel && /^STAFF ANALYTICS(?: · |$)/.test(staffLabel.textContent.trim())) {
      staffLabel.textContent = "STAFF ANALYTICS · " + version;
    }
  };

  // On the homepage, its own badge is the single source of truth.
  const current = badge.querySelector("span")?.textContent.trim().replace(/^v/, "");
  const isHome = /(?:^|\\/)index\\.html?$/.test(location.pathname) || location.pathname.endsWith("/");
  if (isHome) {
    applyVersion(current);
    return;
  }

  // Other pages read the canonical version from the homepage, bypassing stale caches.
  try {
    const response = await fetch("./index.html?version-check=" + Date.now(), { cache: "no-store" });
    if (!response.ok) return;
    const html = await response.text();
    const doc = new DOMParser().parseFromString(html, "text/html");
    const source = doc.querySelector(".site-version span")?.textContent.trim().replace(/^v/, "");
    applyVersion(source);
  } catch (_) {
    // Keep the page's embedded fallback label if the homepage cannot be reached.
  }
})();