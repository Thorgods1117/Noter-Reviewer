(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);

  const titleEl = $("game-title");
  const genreEl = $("game-genre");
  const frame = $("game-frame");
  const loading = $("player-loading");
  const gameMessage = $("game-message");
  const wrap = $("player-wrap");
  const openTabButton = $("open-game-tab-button");

  let currentGame = null;

  function field(row, names) {
    for (const name of names) {
      if (row[name] !== undefined && row[name] !== null && row[name] !== "") {
        return row[name];
      }
    }
    return "";
  }

  function showError(message) {
    gameMessage.textContent = message;
    gameMessage.classList.remove("hidden");
    loading.classList.add("hidden");
    console.error(message);
  }

  function getRandomPopupMessage(row) {
    const messages = [];

    for (let i = 1; i <= 4; i++) {
      const value = row[`Popup Message ${i}`];
      if (value === null || value === undefined) continue;

      const text = String(value).trim();
      if (text && text.toLowerCase() !== "null") messages.push(text);
    }

    return messages.length
      ? messages[Math.floor(Math.random() * messages.length)]
      : null;
  }

  function showRobot(message) {
    const oldRobot = $("pregame-robot");
    if (oldRobot) oldRobot.remove();
    if (!message) return;

    const robot = document.createElement("div");
    robot.id = "pregame-robot";
    robot.className = "pregame-robot";

    const bubble = document.createElement("div");
    bubble.className = "robot-bubble";

    const heading = document.createElement("div");
    heading.className = "robot-heading";
    heading.textContent = "GAME GUIDE";

    const text = document.createElement("p");
    text.className = "robot-message";
    text.textContent = message;
    bubble.append(heading, text);

    const character = document.createElement("div");
    character.className = "robot-character is-talking";
    character.setAttribute("aria-label", "Alfred the game guide");
    character.innerHTML = `
      <span class="robot-antenna"></span>
      <span class="robot-face" aria-hidden="true">
        <span class="robot-eyes"><i></i><i></i></span>
        <span class="robot-mouth"></span>
      </span>
      <span class="robot-name-tag">ALFRED</span>
    `;

    robot.append(bubble, character);
    document.body.append(robot);

    window.setTimeout(() => {
      robot.classList.add("robot-fade-out");
      window.setTimeout(() => robot.remove(), 500);
    }, 8000);
  }

  function extractGamePayload(value) {
    if (value && typeof value === "object") return value;
    if (typeof value !== "string") return {};

    const text = value.trim();
    if (!text) return {};

    if (/^https?:\/\/\S+$/i.test(text)) return { url: text };

    if (text.startsWith("{") || text.startsWith('"')) {
      try {
        const parsed = JSON.parse(text);
        if (typeof parsed === "string") return extractGamePayload(parsed);
        if (parsed && typeof parsed === "object") return parsed;
      } catch (_) {
        // Treat non-JSON text as raw HTML below.
      }
    }

    return { html: value };
  }

  function prepareHtml(source) {
    const marker = "/* ARCADE-JS-GAME */";

    if (source.trimStart().startsWith(marker)) {
      const js = source.slice(source.indexOf(marker) + marker.length);
      const encodedCode = JSON.stringify(js).replace(/<\/script/gi, "<\\/script");

      return `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
</head>
<body>
  <div id="game-root"></div>
  <script>
    const gameScript = document.createElement("script");
    gameScript.textContent = ${encodedCode};
    document.body.appendChild(gameScript);
  <\/script>
</body>
</html>`;
    }
  function openGameInNewTab() {
    if (!currentGame) return;

    const newTab = window.open("about:blank", "_blank");

    if (!newTab) {
      alert("Pop-up blocked. Allow pop-ups for this website.");
      return;
    }

    if (currentGame.html.trim()) {
      newTab.document.open();
      newTab.document.write(prepareHtml(currentGame.html));
      newTab.document.close();
    } else if (currentGame.url.trim()) {
      newTab.location.href = currentGame.url;
    }
  }
    if (/<html[\s>]/i.test(source)) return source;
    return "<!doctype html><html><head><meta charset=\"utf-8\"></head><body>" +
      source + "</body></html>";
  }
  function openGameInNewTab() {
    if (!currentGame) return;

    // Open the blank tab immediately so Chrome doesn't block it.
    const newTab = window.open("about:blank", "_blank");

    if (!newTab) {
      alert("Pop-up blocked! Please allow pop-ups for this website.");
      return;
    }

    newTab.document.title = currentGame.name || "Arcade Game";

    if (currentGame.html.trim()) {
      newTab.document.open();
      newTab.document.write(prepareHtml(currentGame.html));
      newTab.document.close();
      return;
    }

    if (currentGame.url.trim()) {
      const iframe = newTab.document.createElement("iframe");

      newTab.document.documentElement.style.cssText =
        "width:100%;height:100%;margin:0;overflow:hidden;";

      newTab.document.body.style.cssText =
        "width:100%;height:100%;margin:0;overflow:hidden;";

      iframe.src = currentGame.url;
      iframe.allow = "fullscreen; autoplay; gamepad";
      iframe.allowFullscreen = true;
      iframe.style.cssText =
        "width:100%;height:100%;border:0;";

      newTab.document.body.appendChild(iframe);
    }
  }


  function loadGame(row) {
    const rawCode = field(row, [
      "Game Code HTML",
      "Game Code",
      "Game Code JSON",
      "Game URL",
      "URL",
      "game_code_html",
      "game_code",
      "gameCode",
      "code",
      "html",
      "url"
    ]);

    const payload = extractGamePayload(rawCode);

    const html = payload.html || payload.htmlCode || payload.gameHtml || payload.content || "";
    const url = payload.url || payload.src || payload.gameUrl || payload.iframeUrl || "";

    currentGame = {
      html: typeof html === "string" ? html : "",
      url: typeof url === "string" ? url : "",
      name: titleEl.textContent
    };

    if (openTabButton) openTabButton.disabled = !(currentGame.html.trim() || currentGame.url.trim());

    loading.classList.remove("hidden");
    gameMessage.classList.add("hidden");

    frame.onload = () => loading.classList.add("hidden");
    frame.onerror = () => showError("The game preview could not be loaded. Try opening it in a new tab.");

    frame.setAttribute("allow", "fullscreen; autoplay; gamepad; clipboard-read; clipboard-write");
    frame.setAttribute("allowfullscreen", "");

    if (currentGame.html.trim()) {
      frame.removeAttribute("sandbox");
      frame.srcdoc = prepareHtml(currentGame.html);
      return;
    }

    if (currentGame.url.trim()) {
      let parsed;
      try {
        parsed = new URL(currentGame.url.trim());
      } catch (_) {
        showError("The game URL in Supabase is invalid.");
        if (openTabButton) openTabButton.disabled = true;
        return;
      }

      if (!["http:", "https:"].includes(parsed.protocol)) {
        showError("Only HTTP and HTTPS game links are supported.");
        if (openTabButton) openTabButton.disabled = true;
        return;
      }

      currentGame.url = parsed.href;
      frame.removeAttribute("sandbox");
      frame.src = parsed.href;
      return;
    }

    showError('No game HTML or URL was found. Check the "Game Code HTML" column in Supabase.');
    if (openTabButton) openTabButton.disabled = true;
  }

  async function init() {
    const cfg = window.SUPABASE_CONFIG || {};
    const id = new URLSearchParams(location.search).get("id");

    if (!id) {
      showError("No game was selected. Return to the game library.");
      return;
    }

    if (!window.supabase || !cfg.url || !cfg.anonKey) {
      showError("Supabase is not configured. Check config.js.");
      return;
    }

    try {
      const client = window.supabase.createClient(cfg.url, cfg.anonKey);
      const { data, error } = await client
        .from(cfg.table || "Games")
        .select("*")
        .eq("id", id)
        .maybeSingle();

      if (error) throw error;
      if (!data) {
        showError("This game could not be found in Supabase.");
        return;
      }

      const name = field(data, ["Name of Game", "name", "Name", "title", "game_name"]) || "Untitled game";
      const genre = field(data, ["Genre", "genre", "category"]) || "Other";

      titleEl.textContent = name;
      genreEl.textContent = genre;
      document.title = `${name} — Arcade`;

      showRobot(getRandomPopupMessage(data));
      loadGame(data);
    } catch (error) {
      console.error(error);
      showError(`Could not load this game: ${error.message || "Unknown error"}`);
    }
  }

  if (openTabButton) {
    openTabButton.addEventListener("click", openGameInNewTab);
  }

  $("fullscreen-button").addEventListener("click", async () => {
    try {
      if (!document.fullscreenElement) {
        await wrap.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch (error) {
      console.error("Fullscreen failed:", error);
    }
  });

  init();
})();
  if (openTabButton) {
    openTabButton.addEventListener("click", openGameInNewTab);
  }
