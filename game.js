<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#090d16">
  <title>Loading game — Arcade</title>

  <link rel="stylesheet" href="styles.css?v=20261215b">

  <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
  <script defer src="config.js"></script>
  <script defer src="game.js?v=20261215b"></script>
</head>

<body class="game-page">

  <header class="topbar">
    <a class="brand" href="./">
      <span class="brand-mark">✦</span>
      ARCADE<span class="brand-dot">.</span>
    </a>

    <a class="back-link" href="./">← BACK TO GAMES</a>

    <div class="topbar-right">
      <span class="live-dot"></span>
      <span class="topbar-label">NOW PLAYING</span>
    <button class="theme-toggle" id="theme-toggle" type="button" aria-label="Switch to light mode" title="Switch theme">☀ LIGHT</button></div>
  </header>

  <main class="player-shell">

    <div class="player-heading">
      <div>
        <p class="eyebrow">GAME PREVIEW</p>
        <h1 id="game-title">Loading game...</h1>
        <p id="game-genre" class="game-genre"></p>
      </div>

      <div class="player-actions">
        <button
          id="open-game-tab-button"
          class="secondary-button"
          type="button"
          disabled>
          ↗ OPEN GAME IN NEW TAB
        </button>

        <button
          id="fullscreen-button"
          class="secondary-button"
          type="button">
          ⛶ FULLSCREEN
        </button>
      </div>
    </div>

    <section class="preview-window">

      <div class="preview-toolbar">
        <div class="preview-dots">
          <span></span>
          <span></span>
          <span></span>
        </div>

        <div class="preview-address">
          <span class="preview-status-dot"></span>
          GAME PREVIEW
        </div>

        <div class="preview-label">LIVE</div>
      </div>

      <div class="player-frame-wrap" id="player-wrap">

        <div class="player-loading" id="player-loading">
          <span class="loader"></span>
          <p>Preparing your game...</p>
        </div>

        <iframe
          id="game-frame"
          title="Game preview"
          class="game-frame"
          allow="fullscreen; autoplay; gamepad; clipboard-read; clipboard-write"
          allowfullscreen>
        </iframe>

      </div>
    </section>

    <div id="game-message" class="game-message hidden"></div>

    <div class="player-bottom">
      <span>Having trouble? Try refreshing the page.</span>
      <a href="./">Browse more games →</a>
    </div>

  </main>

  <footer class="footer">
    <a class="brand footer-brand" href="./">
      <span class="brand-mark">✦</span>
      ARCADE<span class="brand-dot">.</span>
    </a>

    <span class="footer-credit">Vibe Coder: Thorgods (Daniel) · AI Used: ChatGPT</span>
    <a class="footer-credits-link" href="credits.html">CREDITS ↗</a>
  </footer>

  <div class="site-version" aria-label="Website version 17.2.0">ARCADE <span>v17.2.0</span></div>

<script id="arcade-theme-script">
(() => {
  const key = "arcade-theme";
  const button = document.getElementById("theme-toggle");
  const apply = (theme) => { document.documentElement.dataset.theme = theme; if (button) { button.textContent = theme === "dark" ? "☀ LIGHT" : "☾ DARK"; button.setAttribute("aria-label", theme === "dark" ? "Switch to light mode" : "Switch to dark mode"); } };
  let saved = "dark"; try { saved = localStorage.getItem(key) || "dark"; } catch (_) {}
  apply(saved);
  button?.addEventListener("click", () => { const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark"; try { localStorage.setItem(key, next); } catch (_) {} apply(next); });
})();
</script>
</body>
</html>
