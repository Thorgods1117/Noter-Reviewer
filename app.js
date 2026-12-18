
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const grid = $("game-grid");
  const academicGrid = $("academic-grid");
  const academicSection = $("academic-section");
  const academicEmpty = $("academic-empty");
  const search = $("game-search");
  const genreFilter = $("genre-filter");
  const status = $("library-status");
  const count = $("game-count");
  const empty = $("empty-state");
  const errorBox = $("error-state");
  const suggestions = $("search-suggestions");
  const librarySection = $("library");
  const exploreButton = document.querySelector(".hero-button");

  let games = [];
  let supabaseClient = null;
  let currentSession = null;
  const favoritesSection = $("favorites-section");
  const favoritesGrid = $("favorites-grid");
  const popularSection = $("popular-section");
  const popularGrid = $("popular-grid");
  const TOUR_KEY = "arcade-alfred-tour-completed-v1";
  const SKIP_KEY = "arcade-alfred-tour-skipped-v1";
  // Returning visitors who completed or permanently skipped the tour should
  // see the game library immediately, without pressing Explore again.
  // Always show the game library immediately. Alfred's first-visit tour
  // remains available, but visitors do not have to finish it to see games.
  let hasExplored = true;

  function field(row, names) {
    for (const name of names) {
      if (row[name] !== undefined && row[name] !== null && row[name] !== "") {
        return row[name];
      }
    }
    return "";
  }

  function getName(row) {
    return String(field(row, ["Name of Game", "name", "Name", "title"]) || "Untitled game");
  }

  function getGenre(row) {
    return String(field(row, ["Genre", "genre", "category"]) || "Other");
  }

  function isAcademic(row) {
    // Match the Supabase column even if its capitalization, spacing, or
    // underscore formatting differs (for example "Academic", "academic ",
    // or "academic_status"). Prefer the exact academic column when present.
    const keys = Object.keys(row || {});
    const academicKey = keys.find((key) =>
      String(key).replace(/[\s_]/g, "").toLowerCase() === "academic"
    ) || keys.find((key) =>
      String(key).replace(/[\s_]/g, "").toLowerCase().startsWith("academic")
    );

    const value = academicKey ? row[academicKey] : field(row, ["academic", "Academic", "ACADEMIC"]);
    const normalized = String(value ?? "")
      .replace(/[\u200B-\u200D\uFEFF]/g, "")
      .trim()
      .toLowerCase();

    return value === true || value === 1 ||
      ["yes", "true", "1"].includes(normalized);
  }

  function isVisible(row) {
    const value = field(row, [
      "On Home Page?",
      "On Home Page",
      "on_home_page"
    ]);

    if (value === true || value === 1) return true;

    const text = String(value).trim().toLowerCase();
    return ["yes", "true", "1", "show", "visible"].includes(text);
  }

  function setStatus(text, isError = false) {
    status.innerHTML =
      `<span class="status-dot ${isError ? "status-error" : ""}"></span>${text}`;
  }

  function makeCard(row, index) {
    const colors = [
      "tile-purple", "tile-blue", "tile-pink",
      "tile-green", "tile-orange"
    ];

    const link = document.createElement("a");
    link.className = "game-card";
    link.href = `game.html?id=${encodeURIComponent(row.id)}`;

    const art = document.createElement("div");
    art.className = `game-art ${colors[index % colors.length]}`;

    const icon = document.createElement("span");
    icon.className = "game-art-icon";
    icon.textContent = getName(row).trim().charAt(0).toUpperCase() || "▶";

    const previewUrl = String(field(row, [
      "Game Preview",
      "Game Preview URL",
      "Preview Image",
      "Preview URL",
      "game_preview",
      "preview_url"
    ]) || "").trim();

    if (previewUrl) {
      const preview = document.createElement("img");
      preview.className = "game-preview-image";
      preview.src = previewUrl;
      preview.alt = `${getName(row)} preview`;
      preview.loading = "lazy";
      preview.decoding = "async";
      preview.onerror = () => preview.remove();
      art.append(preview);
    }

    const play = document.createElement("span");
    play.className = "play-overlay";
    play.textContent = "PLAY NOW ↗";

    art.append(icon, play);

    const details = document.createElement("div");
    details.className = "game-card-details";

    const title = document.createElement("h3");
    title.textContent = getName(row);

    const genre = document.createElement("span");
    genre.className = "genre-tag";
    genre.textContent = getGenre(row);

    details.append(title, genre);
    link.append(art, details);

    return link;
  }



  let favoritesRenderSequence = 0;
  async function renderFavorites() {
    const renderSequence = ++favoritesRenderSequence;
    if (!favoritesSection || !favoritesGrid || !supabaseClient) return;
    const user = currentSession?.user;
    favoritesSection.classList.toggle("hidden", !user);
    favoritesGrid.replaceChildren();
    if (!user) return;
    const { data, error } = await supabaseClient
      .from("game_favorites").select("game_id").eq("user_id", user.id);
    if (error) { console.warn("Could not load favorites:", error.message); return; }
    if (renderSequence !== favoritesRenderSequence) return;
    const ids = new Set((data || []).map((item) => String(item.game_id)));
    const uniqueGames = new Map(games.map(row => [String(row.id), row]));
    const rows = [...ids].map(id => uniqueGames.get(id)).filter(Boolean);
    rows.forEach((row, index) => favoritesGrid.append(makeCard(row, index)));
    const emptyFavorites = $("favorites-empty");
    if (emptyFavorites) emptyFavorites.classList.toggle("hidden", rows.length > 0);
  }

  async function renderPopularGames() {
    if (!popularGrid || !supabaseClient) return;
    popularGrid.replaceChildren();
    const { data, error } = await supabaseClient
      .from("game_play_events").select("game_id");
    if (error) { console.warn("Could not load popular games:", error.message); return; }
    const counts = new Map();
    (data || []).forEach((item) => {
      const key = String(item.game_id);
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    const ranked = games
      .filter((row) => (counts.get(String(row.id)) || 0) > 0)
      .sort((a, b) => (counts.get(String(b.id)) || 0) - (counts.get(String(a.id)) || 0))
      .slice(0, 6);
    ranked.forEach((row, index) => {
      const card = makeCard(row, index);
      const badge = document.createElement("span");
      badge.className = "popular-play-count";
      badge.textContent = (counts.get(String(row.id)) || 0) + " PLAYERS";
      card.querySelector(".game-card-details")?.append(badge);
      popularGrid.append(card);
    });
    const noPopular = $("popular-empty");
    if (noPopular) noPopular.classList.toggle("hidden", ranked.length > 0);
  }

  function renderSuggestions() {
    if (!suggestions) return;
    const term = search.value.trim().toLowerCase();
    if (!term) {
      suggestions.classList.add("hidden");
      suggestions.replaceChildren();
      return;
    }

    const matches = games
      .filter((row) => getName(row).toLowerCase().includes(term) ||
        getGenre(row).toLowerCase().includes(term))
      .slice(0, 7);

    suggestions.replaceChildren();
    if (!matches.length) {
      const none = document.createElement("div");
      none.className = "suggestion-empty";
      none.textContent = "No matching games";
      suggestions.append(none);
    } else {
      matches.forEach((row) => {
        const item = document.createElement("a");
        item.className = "search-suggestion";
        item.href = `game.html?id=${encodeURIComponent(row.id)}`;
        item.setAttribute("role", "option");

        const title = document.createElement("span");
        title.className = "suggestion-title";
        title.textContent = getName(row);
        const genre = document.createElement("span");
        genre.className = "suggestion-genre";
        genre.textContent = getGenre(row);
        const arrow = document.createElement("span");
        arrow.className = "suggestion-arrow";
        arrow.textContent = "↗";
        item.append(title, genre, arrow);
        suggestions.append(item);
      });
    }
    suggestions.classList.remove("hidden");
  }

  function render() {
    const term = search.value.trim().toLowerCase();
    const selectedGenre = genreFilter.value;

    const filtered = games.filter((row) => {
      const matchesName = getName(row).toLowerCase().includes(term);
      const matchesGenre =
        selectedGenre === "all" || getGenre(row) === selectedGenre;

      return matchesName && matchesGenre;
    });

    const regularGames = filtered.filter((row) => !isAcademic(row));
    const academicGames = filtered.filter(isAcademic);

    grid.replaceChildren();
    grid.classList.toggle("games-locked", !hasExplored);

    regularGames.forEach((row, index) => {
      const card = makeCard(row, index);
      card.classList.add("game-card-enter");
      card.style.setProperty("--card-index", index);
      grid.append(card);
    });

    // Keep the Coming Soon tile inside the actual game grid so it appears
    // immediately after the final regular game card, not at the page bottom.
    const comingSoon = document.createElement("div");
    comingSoon.className = "game-card coming-soon-card";
    comingSoon.setAttribute("role", "note");
    comingSoon.innerHTML = `<div class="game-art tile-purple"><span class="coming-soon-spark" aria-hidden="true">✦</span><span class="coming-soon-icon" aria-hidden="true">＋</span></div><div class="game-card-details"><h3>COMING SOON</h3><span class="genre-tag">MORE GAMES ON THE WAY</span></div>`;
    grid.append(comingSoon);

    if (academicGrid) {
      academicGrid.replaceChildren();
      academicGrid.classList.toggle("games-locked", !hasExplored);
      academicGames.forEach((row, index) => {
        const card = makeCard(row, index);
        card.classList.add("game-card-enter");
        card.style.setProperty("--card-index", index);
        academicGrid.append(card);
      });
      // The Desmos calculator tool is always available in Academic, even
      // when there are no academic game rows or a game search is active.
      const calculatorCard = document.createElement("a");
      calculatorCard.className = "game-card calculator-tool-card game-card-enter";
      calculatorCard.href = "calculator.html";
      calculatorCard.style.setProperty("--card-index", academicGames.length);
      calculatorCard.setAttribute("aria-label", "Open Desmos calculators");
      calculatorCard.innerHTML = `<div class="game-art tile-blue"><span class="calculator-tool-symbol" aria-hidden="true">∑</span><span class="play-overlay">CHOOSE A CALCULATOR ↗</span></div><div class="game-card-details"><h3>DESMOS CALCULATORS</h3><span class="genre-tag">MATH TOOLS</span></div>`;
      academicGrid.append(calculatorCard);

      academicSection?.classList.remove("hidden");
      academicEmpty?.classList.toggle("hidden", academicGames.length !== 0 || term.length === 0);
    }

    count.textContent = String(regularGames.length).padStart(2, "0");
    const academicCount = $("academic-count");
    if (academicCount) academicCount.textContent = String(academicGames.length + 1).padStart(2, "0");
    empty.classList.toggle("hidden", filtered.length !== 0);

    if (filtered.length === 0) {
      empty.querySelector("h3").textContent = "No games found";
      empty.querySelector("p").textContent =
        "Try another search or choose a different genre.";
    }
  }


  async function setupStaffGameAdd(client) {
    const { data: sessionData } = await client.auth.getSession();
    const user = sessionData?.session?.user;
    if (!user) return;
    const { data: profile } = await client.from("profiles").select("role").eq("id", user.id).maybeSingle();
    if (!["owner", "admin", "moderator", "co-designer"].includes(profile?.role)) return;

    const WORKER_UPLOAD_URL = "https://arcade-alfred-ai.danielmailum.workers.dev/upload";
    const MAX_FILE_BYTES = 57 * 1024 * 1024;
    const MAX_TOTAL_BYTES = 80 * 1024 * 1024;

    const loadZipLibrary = () => new Promise((resolve, reject) => {
      if (window.JSZip) return resolve(window.JSZip);
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js";
      script.onload = () => window.JSZip ? resolve(window.JSZip) : reject(new Error("ZIP support could not start."));
      script.onerror = () => reject(new Error("Could not load ZIP support. Try again or upload an HTML file."));
      document.head.append(script);
    });

    const toBase64 = async blob => {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = "";
      const chunkSize = 0x8000;
      for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
      }
      return btoa(binary);
    };

    grid.addEventListener("click", event => {
      const tile = event.target.closest(".coming-soon-card");
      if (!tile) return;
      event.preventDefault();
      if (document.getElementById("staff-add-game-dialog")) return;

      const dialog = document.createElement("dialog");
      dialog.id = "staff-add-game-dialog";
      dialog.className = "profile-view-dialog";
      dialog.innerHTML = '<form method="dialog" class="staff-add-game-form"><h2>Add a game to ARCADE</h2><label>Game name<input id="staff-game-name" maxlength="80" required></label><label>Genre<input id="staff-game-genre" maxlength="50" required placeholder="Action, Puzzle, etc."></label><label>Storage location<select id="staff-game-storage"><option value="supabase">Supabase (existing limit: 1 MB)</option><option value="github">GitHub Storage (larger HTML / ZIP games)</option></select></label><label id="staff-game-source-label">Game HTML code or game URL<textarea id="staff-game-source" rows="10" maxlength="1000000" required placeholder="Paste complete HTML or an https:// game link"></textarea></label><label id="staff-game-file-label">Or choose an HTML file<input id="staff-game-file" type="file" accept=".html,.htm,text/html"></label><label>Preview image URL (optional)<input id="staff-game-preview" type="url" placeholder="https://..."></label><label class="settings-check"><input id="staff-game-academic" type="checkbox"><span>Academic / educational game</span></label><p id="staff-game-status" class="settings-status" role="status"></p><div class="profile-view-actions"><button type="button" class="secondary-button" id="staff-game-cancel">CANCEL</button><button type="button" class="hero-button" id="staff-game-save">ADD GAME</button></div></form>';

      document.body.append(dialog);
      dialog.showModal();
      const source = dialog.querySelector("#staff-game-source");
      const file = dialog.querySelector("#staff-game-file");
      const fileLabel = dialog.querySelector("#staff-game-file-label");
      const sourceLabel = dialog.querySelector("#staff-game-source-label");
      const storage = dialog.querySelector("#staff-game-storage");
      const status = dialog.querySelector("#staff-game-status");

      storage.addEventListener("change", () => {
        const github = storage.value === "github";
        sourceLabel.querySelector("label");
        sourceLabel.firstChild.textContent = github ? "Game HTML code (or select an HTML/ZIP file below)" : "Game HTML code or game URL";
        source.maxLength = github ? 2000000 : 1000000;
        source.required = !github;
        file.accept = github ? ".html,.htm,.zip,text/html,application/zip" : ".html,.htm,text/html";
        fileLabel.firstChild.textContent = github ? "Or choose an HTML or ZIP file" : "Or choose an HTML file";
        file.value = "";
        source.value = "";
        source.placeholder = github ? "Paste complete HTML, or choose a ZIP containing index.html and its assets" : "Paste complete HTML or an https:// game link";
      });

      file.addEventListener("change", async () => {
        const chosen = file.files?.[0];
        if (!chosen) return;
        if (storage.value === "supabase") {
          if (chosen.size > 1000000) {
            status.textContent = "HTML files must be 1 MB or smaller for Supabase.";
            file.value = "";
            return;
          }
          source.value = await chosen.text();
        } else {
          source.value = "";
          status.textContent = chosen.name.toLowerCase().endsWith(".zip")
            ? "ZIP selected. It will be unpacked during upload."
            : "HTML file selected.";
        }
      });

      dialog.querySelector("#staff-game-cancel").addEventListener("click", () => {
        dialog.close();
        dialog.remove();
      });

      dialog.querySelector("#staff-game-save").addEventListener("click", async buttonEvent => {
        const button = buttonEvent.currentTarget;
        const name = dialog.querySelector("#staff-game-name").value.trim();
        const genre = dialog.querySelector("#staff-game-genre").value.trim();
        const gameSource = source.value.trim();
        const chosenFile = file.files?.[0] || null;
        const preview = dialog.querySelector("#staff-game-preview").value.trim();
        const githubMode = storage.value === "github";

        if (!name || !genre) {
          status.textContent = "Enter the game name and genre.";
          return;
        }
        if (githubMode) {
          if (!chosenFile && !gameSource) {
            status.textContent = "Paste the game's HTML or choose an HTML/ZIP file.";
            return;
          }
          if (!chosenFile && !/<html[\s>]|<!doctype html|<body[\s>]/i.test(gameSource)) {
            status.textContent = "Paste a complete HTML game, or choose an HTML/ZIP file.";
            return;
          }
          if (chosenFile && chosenFile.size > MAX_TOTAL_BYTES) {
            status.textContent = "The selected file is over the 80 MB upload limit.";
            return;
          }
        } else {
          if (!gameSource) {
            status.textContent = "Complete the game code or URL.";
            return;
          }
          if (gameSource.length > 1000000) {
            status.textContent = "Game code must be 1 MB or smaller for Supabase.";
            return;
          }
          if (!/^https?:\/\//i.test(gameSource) && !/<html[\s>]|<!doctype html|<body[\s>]/i.test(gameSource)) {
            status.textContent = "Paste a complete HTML game or a valid http(s) game link.";
            return;
          }
        }

        button.disabled = true;
        try {
          let gameSourceForDatabase = gameSource;
          if (githubMode) {
            status.textContent = "Preparing game files...";
            let filesToUpload = [];
            if (chosenFile && /\.zip$/i.test(chosenFile.name)) {
              const JSZip = await loadZipLibrary();
              const archive = await JSZip.loadAsync(chosenFile);
              const entries = Object.values(archive.files).filter(entry => !entry.dir);
              let totalBytes = 0;
              for (const entry of entries) {
                const relativePath = entry.name.replace(/\\/g, "/");
                if (!relativePath || relativePath.startsWith("/") || relativePath.split("/").some(part => !part || part === "." || part === "..")) {
                  throw new Error("The ZIP contains an unsafe file path.");
                }
                const blob = await entry.async("blob");
                totalBytes += blob.size;
                if (blob.size > MAX_FILE_BYTES) throw new Error("A file in the ZIP is larger than 57 MB.");
                if (totalBytes > MAX_TOTAL_BYTES) throw new Error("The unpacked ZIP is larger than the 80 MB total limit.");
                filesToUpload.push({ path: relativePath, blob });
              }
            } else {
              const htmlBlob = chosenFile || new Blob([gameSource], { type: "text/html" });
              if (htmlBlob.size > MAX_FILE_BYTES) throw new Error("The HTML file is larger than 57 MB.");
              filesToUpload = [{ path: "index.html", blob: htmlBlob }];
            }

            const indexFile = filesToUpload.find(item => item.path.toLowerCase() === "index.html");
            if (!indexFile) throw new Error("Your ZIP must contain index.html at its top level.");
            const totalBytes = filesToUpload.reduce((sum, item) => sum + item.blob.size, 0);
            if (totalBytes > MAX_TOTAL_BYTES) throw new Error("The game files exceed the 80 MB total upload limit.");

            const gameFolder = "games/" + crypto.randomUUID();
            const { data: sessionInfo } = await client.auth.getSession();
            const accessToken = sessionInfo?.session?.access_token;
            if (!accessToken) throw new Error("Your sign-in expired. Please sign in again.");

            for (let i = 0; i < filesToUpload.length; i++) {
              const item = filesToUpload[i];
              status.textContent = "Uploading file " + (i + 1) + " of " + filesToUpload.length + "...";
              const encoded = await toBase64(item.blob);
              const response = await fetch(WORKER_UPLOAD_URL, {
                method: "POST",
                headers: { "Content-Type": "application/json", "Authorization": "Bearer " + accessToken },
                body: JSON.stringify({ path: gameFolder + "/" + item.path, content: encoded, size: item.blob.size })
              });
              const result = await response.json().catch(() => ({}));
              if (!response.ok) throw new Error(result.error || "A game file could not be uploaded.");
            }
            gameSourceForDatabase = "https://thorgods1117.github.io/arcade-game-files/" + gameFolder + "/index.html";
          }

          status.textContent = "Saving game to the library...";
          const { data, error } = await client.rpc("add_game_to_library", {
            p_game_name: name,
            p_genre: genre,
            p_game_source: gameSourceForDatabase,
            p_preview: preview || null,
            p_academic: dialog.querySelector("#staff-game-academic").checked
          });
          if (error) throw error;
          status.textContent = "Game added successfully (ID " + data + "). Refresh the homepage to see it.";
          button.textContent = "ADDED";
        } catch (error) {
          console.error("Staff game upload failed:", error);
          status.textContent = error.message || "Could not add the game.";
          button.disabled = false;
        }
      });
    });
  }

  async function init() {
    const cfg = window.SUPABASE_CONFIG || {};

    if (!window.supabase || !cfg.url || !cfg.anonKey) {
      setStatus("SETUP REQUIRED", true);
      errorBox.textContent = "Check your Supabase settings in config.js.";
      errorBox.classList.remove("hidden");
      grid.replaceChildren();
      return;
    }

    try {
      supabaseClient = window.supabase.createClient(cfg.url, cfg.anonKey);
      const client = supabaseClient;
      setupStaffGameAdd(client);

      // The navigation label follows the current Supabase login session.
      const communityNav = $("community-nav");
      const updateCommunityNav = (session) => {
        if (!communityNav) return;
        communityNav.textContent = session?.user ? "COMMUNITY ↗" : "SIGN UP / SIGN IN ↗";
        communityNav.setAttribute("aria-label", session?.user ? "Open the community chat" : "Sign up or sign in to join the community");
      };
      const applySession = (session) => {
        currentSession = session || null;
        updateCommunityNav(currentSession);
        renderFavorites();
      };
      client.auth.getSession().then(({ data }) => applySession(data?.session || null));
      client.auth.onAuthStateChange((_event, session) => applySession(session));

      // Only download fields needed to build the homepage cards.
      // Selecting * also downloaded the full HTML game source for every row,
      // which can make the homepage extremely slow as the game library grows.
      const { data, error } = await client
        .from(cfg.table || "Games")
        .select('id, "Name of Game", Genre, "On Home Page?", Academic, "Game Preview"')
        .order("id", { ascending: true });

      if (error) throw error;

      // Academic rows belong in the Academic section when academic = Yes.
      // They should not disappear just because "On Home Page?" is blank/No.
      // Regular games still require the existing home-page visibility flag.
      games = (data || []).filter((row) => isVisible(row) || isAcademic(row));

      // Rebuild the genre options using only visible games.
      genreFilter.innerHTML = '<option value="all">All genres</option>';

      const genres = [...new Set(games.map(getGenre))]
        .sort((a, b) => a.localeCompare(b));

      genres.forEach((genre) => {
        const option = document.createElement("option");
        option.value = genre;
        option.textContent = genre;
        genreFilter.append(option);
      });

      setStatus("LIVE FROM SUPABASE");
      render();
      await renderFavorites();
      await renderPopularGames();

      if (games.length === 0) {
        empty.querySelector("h3").textContent = "No games to display";
        empty.querySelector("p").textContent =
          'Set "On Home Page?" to Yes for the games you want displayed.';
        empty.classList.remove("hidden");
      }
    } catch (err) {
      console.error(err);
      setStatus("CONNECTION ERROR", true);
      errorBox.textContent =
        `Could not load games: ${err.message || "Unknown error"}`;
      errorBox.classList.remove("hidden");
      grid.replaceChildren();
      if (academicGrid) academicGrid.replaceChildren();
    }
  }

  search.addEventListener("input", () => {
    render();
    renderSuggestions();
  });
  search.addEventListener("focus", renderSuggestions);
  search.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      suggestions?.classList.add("hidden");
      search.blur();
    }
    if (event.key === "Enter") {
      const first = suggestions?.querySelector(".search-suggestion");
      if (first) location.href = first.href;
    }
  });
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".header-search") &&
        !event.target.closest("#search-suggestions")) {
      suggestions?.classList.add("hidden");
    }
  });
  genreFilter.addEventListener("change", render);

  if (exploreButton && librarySection) {
    exploreButton.addEventListener("click", (event) => {
      event.preventDefault();
      hasExplored = true;
      document.body.classList.remove("alfred-scroll-locked");
      grid.classList.remove("games-locked");
      academicGrid?.classList.remove("games-locked");
      [...grid.querySelectorAll(".game-card"), ...(academicGrid?.querySelectorAll(".game-card") || [])].forEach((card, index) => {
        card.classList.remove("game-card-enter");
        card.style.setProperty("--card-index", index);
        void card.offsetWidth;
        card.classList.add("game-card-enter");
      });
      librarySection.scrollIntoView({ behavior: "smooth", block: "start" });
      librarySection.classList.remove("library-arrive");
      void librarySection.offsetWidth;
      librarySection.classList.add("library-arrive");
    });
  }



  function launchAlfredTour() {
    if (window.ArcadePreferences?.isAlfredEnabled?.() === false) return;
    if (!exploreButton || !librarySection) return;
    try {
      if (localStorage.getItem(TOUR_KEY) === "yes" || localStorage.getItem(SKIP_KEY) === "yes") return;
    } catch (_) {}
    if (document.getElementById("alfred-tour-dialog")) return;

    const dialog = document.createElement("div");
    dialog.id = "alfred-tour-dialog";
    dialog.className = "alfred-tour-backdrop";
    dialog.innerHTML = `
      <section class="alfred-tour-prompt" role="dialog" aria-modal="true" aria-labelledby="alfred-tour-title">
        <div class="alfred-tour-spark">✦</div>
        <h2 id="alfred-tour-title">Welcome to ARCADE!</h2>
        <p>Would you like Alfred to give you a quick tour of the website?</p>
        <label class="alfred-tour-skip"><input id="alfred-tour-skip" type="checkbox"> Don't ask me again</label>
        <div class="alfred-tour-actions"><button type="button" class="secondary-button" id="alfred-tour-no">No, thanks</button><button type="button" class="hero-button" id="alfred-tour-yes">Yes, show me!</button></div>
      </section>`;
    document.body.append(dialog);

    const makeAlfred = (message, heading = "ALFRED HERE!") => {
      let robot = document.getElementById("alfred-home-tour");
      if (!robot) {
        robot = document.createElement("div");
        robot.id = "alfred-home-tour";
        robot.className = "alfred-home-tour alfred-tour-visible";
        robot.innerHTML = `<div class="robot-bubble robot-home-bubble"><div class="robot-heading"></div><p class="robot-message"></p><button class="alfred-tour-next" type="button">NEXT →</button></div><div class="robot-character" aria-label="Alfred the game guide"><span class="robot-antenna"></span><span class="robot-face" aria-hidden="true"><span class="robot-eyes"><i></i><i></i></span><span class="robot-mouth"></span></span><span class="robot-name-tag">ALFRED</span></div>`;
        document.body.append(robot);
      }
      robot.querySelector(".robot-heading").textContent = heading;
      robot.querySelector(".robot-message").textContent = message;
      return robot;
    };

    const clearHighlights = () => document.querySelectorAll(".alfred-tour-highlight").forEach(el => el.classList.remove("alfred-tour-highlight"));

    const finishAtExplore = (message, persistSkip) => {
      dialog.remove();
      if (persistSkip) { try { localStorage.setItem(SKIP_KEY, "yes"); } catch (_) {} }
      hasExplored = true;
      grid?.classList.remove("games-locked");
      academicGrid?.classList.remove("games-locked");
      document.body.classList.remove("alfred-scroll-locked");
      const robot = makeAlfred(message, "ALFRED SAYS...");
      robot.classList.add("alfred-tour-visible");
      const startLeft = Math.max(12, window.innerWidth - 106);
      const startTop = Math.max(12, window.innerHeight - 106);
      robot.style.left = `${startLeft}px`;
      robot.style.top = `${startTop}px`;
      robot.classList.remove("alfred-home-flying-out");
      window.setTimeout(() => {
        const rect = exploreButton.getBoundingClientRect();
        const x = Math.max(165, Math.min(window.innerWidth - 165, rect.left + rect.width / 2));
        const y = Math.max(100, Math.min(window.innerHeight - 100, rect.top + rect.height / 2));
        robot.style.left = `${x - 41}px`;
        robot.style.top = `${y - 41}px`;
        window.setTimeout(() => {
          exploreButton.click();
          clearHighlights();
          window.setTimeout(() => {
            robot.classList.add("alfred-home-flying-out");
            window.setTimeout(() => robot.remove(), 1000);
          }, 650);
        }, 1350);
      }, 1800);
    };

    dialog.querySelector("#alfred-tour-no").addEventListener("click", () => {
      const skip = dialog.querySelector("#alfred-tour-skip").checked;
      finishAtExplore("Have a good day!", skip);
    });

    dialog.querySelector("#alfred-tour-yes").addEventListener("click", () => {
      dialog.remove();
      const steps = [
        { target: ".search-wrap", title: "FIND A GAME", text: "Use the search bar to quickly find a game by name." },
        { target: ".hero-button", title: "EXPLORE GAMES", text: "I'll click this button to reveal the game collection." },
        { target: "#library", title: "YOUR FAVORITES", text: "Sign in, open any game, and press its star button. Your saved games will appear in the Your Favorites section on this page." },
        { target: "#popular-section", title: "MOST POPULAR", text: "These games are ranked by visitors who spend at least 30 seconds actively playing. You don't need an account to count." },
        { target: "#academic-section", title: "ACADEMIC GAMES", text: "Educational games appear in their own section below the regular games." },
        { target: ".chess-feature-section", title: "ARCADE CHESS", text: "Chess is right below the Academic section. Play against the computer or challenge another player who is currently in the Chess room." },
        { target: "#theme-toggle", title: "MAKE IT YOURS", text: "Use this button to switch between light and dark themes." },
        { target: "#community-nav", title: "JOIN THE COMMUNITY", text: "When you're signed out, this link lets you create an account or sign in. Once you're signed in, it becomes the Community tab where you can chat with other players." },
        { target: '.settings-nav[href="submit-game.html"]', title: "SUBMIT A GAME", text: "Have a game you'd like to share? Open Submit Game to send it to the staff team. It stays out of the library until a staff member reviews and approves it." },
        { target: '.settings-nav[href="settings.html"]', title: "YOUR SETTINGS", text: "Visit Settings to customize the site's appearance and sounds, review your recently played games, update your username, or manage your account." }
      ];
      let index = 0;
      const robot = makeAlfred(steps[0].text, steps[0].title);
      const next = robot.querySelector(".alfred-tour-next");
      next.hidden = false;
      const bubble = robot.querySelector(".robot-home-bubble");
      let flightTimer = 0;

      const flyToTarget = (target, onArrive) => {
        if (!target) { if (onArrive) onArrive(); return; }
        const rect = target.getBoundingClientRect();
        const width = window.innerWidth;
        const centerX = Math.max(165, Math.min(width - 165, rect.left + rect.width / 2));
        const centerY = Math.max(105, Math.min(window.innerHeight - 105, rect.top + rect.height / 2));
        const endLeft = centerX - 41;
        const endTop = centerY - 41;
        // Move the fixed-position robot itself. This avoids transform-origin/stacked
        // transform calculations that previously snapped Alfred back to the corner.
        bubble.classList.toggle("alfred-bubble-below", centerY < 230);
        // Keep the bubble fully on-screen when Alfred visits the right-side theme control.
        bubble.classList.toggle("alfred-bubble-left", centerX > width - 340);
        robot.classList.remove("alfred-home-flying-out");
        robot.classList.add("alfred-tour-visible");
        robot.style.left = `${endLeft}px`;
        robot.style.top = `${endTop}px`;
        window.clearTimeout(flightTimer);
        flightTimer = window.setTimeout(() => {
          if (onArrive) onArrive();
        }, 1250);
      };

      const showStep = () => {
        const step = steps[index];
        robot.querySelector(".robot-heading").textContent = step.title;
        robot.querySelector(".robot-message").textContent = step.text;
        next.textContent = index === steps.length - 1 ? "FINISH TOUR →" : "NEXT →";
        clearHighlights();
        const target = document.querySelector(step.target);
        if (!target) return;
        if (step.target === "#academic-section") target.classList.remove("hidden");
        target.scrollIntoView({ behavior: "smooth", block: "center" });
        window.setTimeout(() => {
          flyToTarget(target, () => {
            target.classList.add("alfred-tour-highlight");
            if (step.target === ".hero-button") {
              // Alfred presses Explore only after reaching the button.
              exploreButton.classList.add("alfred-button-press");
              exploreButton.click();
              window.setTimeout(() => exploreButton.classList.remove("alfred-button-press"), 550);
            }
          });
        }, 700);
      };

      showStep();
      next.addEventListener("click", () => {
        clearHighlights();
        index++;
        if (index >= steps.length) {
          try { localStorage.setItem(TOUR_KEY, "yes"); } catch (_) {}
          hasExplored = true;
          grid?.classList.remove("games-locked");
          academicGrid?.classList.remove("games-locked");
          document.body.classList.remove("alfred-scroll-locked");
          robot.querySelector(".robot-heading").textContent = "TOUR COMPLETE!";
          robot.querySelector(".robot-message").textContent = "Thanks for taking the tour! Enjoy exploring ARCADE.";
          next.hidden = true;
          window.setTimeout(() => {
            robot.classList.add("alfred-home-flying-out");
            window.setTimeout(() => robot.remove(), 1000);
          }, 1700);
          return;
        }
        showStep();
      });
    });
  }

  init();
  launchAlfredTour();
})();
