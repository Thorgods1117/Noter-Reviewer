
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
  let hasExplored = false;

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

    if (academicGrid) {
      academicGrid.replaceChildren();
      academicGrid.classList.toggle("games-locked", !hasExplored);
      academicGames.forEach((row, index) => {
        const card = makeCard(row, index);
        card.classList.add("game-card-enter");
        card.style.setProperty("--card-index", index);
        academicGrid.append(card);
      });
      const hasAcademicGames = games.some(isAcademic);
      academicSection?.classList.toggle("hidden", !hasAcademicGames);
      academicEmpty?.classList.toggle("hidden", academicGames.length !== 0);
    }

    count.textContent = String(games.length).padStart(2, "0");
    empty.classList.toggle("hidden", filtered.length !== 0);

    if (filtered.length === 0) {
      empty.querySelector("h3").textContent = "No games found";
      empty.querySelector("p").textContent =
        "Try another search or choose a different genre.";
    }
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
      const client = window.supabase.createClient(cfg.url, cfg.anonKey);

      const { data, error } = await client
        .from(cfg.table || "Games")
        .select("*")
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
    if (!exploreButton || !librarySection || document.getElementById("alfred-home-tour")) return;

    const robot = document.createElement("div");
    robot.id = "alfred-home-tour";
    robot.className = "alfred-home-tour";
    robot.innerHTML = `
      <div class="robot-bubble robot-home-bubble">
        <div class="robot-heading">ALFRED HERE!</div>
        <p class="robot-message">Ready to play? Follow me! I'm flying over to EXPLORE GAMES now!</p>
      </div>
      <div class="robot-character" aria-label="Alfred the game guide">
        <span class="robot-antenna"></span>
        <span class="robot-face" aria-hidden="true">
          <span class="robot-eyes"><i></i><i></i></span>
          <span class="robot-mouth"></span>
        </span>
        <span class="robot-name-tag">ALFRED</span>
      </div>`;
    document.body.classList.add("alfred-scroll-locked");
    document.body.append(robot);

    // Keep the page still while Alfred guides the visitor to Explore.
    window.setTimeout(() => document.body.classList.remove("alfred-scroll-locked"), 12000);

    // Animate from the lower-right corner toward Explore, then press it.
    window.setTimeout(() => {
      const rect = exploreButton.getBoundingClientRect();
      const startLeft = window.innerWidth - 24 - 82;
      const startTop = window.innerHeight - 24 - 82;
      const targetX = rect.left + rect.width / 2 - 41;
      const targetY = rect.top + rect.height / 2 - 41;
      robot.style.setProperty("--alfred-fly-x", `${targetX - startLeft}px`);
      robot.style.setProperty("--alfred-fly-y", `${targetY - startTop}px`);
      requestAnimationFrame(() => requestAnimationFrame(() => robot.classList.add("alfred-home-flying")));

      window.setTimeout(() => {
        robot.classList.add("alfred-home-clicking");
        exploreButton.classList.add("alfred-button-press");
        exploreButton.click();
        window.setTimeout(() => {
          robot.classList.remove("alfred-home-flying");
          robot.classList.add("alfred-home-flying-out");
          window.setTimeout(() => robot.remove(), 1000);
        }, 900);
      }, 1800);
    }, 450);
  }

  init();
  launchAlfredTour();
})();
