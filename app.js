
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const grid = $("game-grid");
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

    grid.replaceChildren();
    grid.classList.toggle("games-locked", !hasExplored);

    filtered.forEach((row, index) => {
      const card = makeCard(row, index);
      card.classList.add("game-card-enter");
      card.style.setProperty("--card-index", index);
      grid.append(card);
    });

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

      // Filter BEFORE making cards or calculating genres.
      games = (data || []).filter(isVisible);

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
      grid.classList.remove("games-locked");
      grid.querySelectorAll(".game-card").forEach((card, index) => {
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
    if (!exploreButton || document.getElementById("alfred-home-tour")) return;

    const robot = document.createElement("div");
    robot.id = "alfred-home-tour";
    robot.className = "alfred-home-tour";
    robot.innerHTML = `
      <div class="robot-bubble robot-home-bubble">
        <div class="robot-heading">ALFRED HERE!</div>
        <p class="robot-message">Ready to play? I'll take you to the games!</p>
      </div>
      <div class="robot-character" aria-label="Alfred the game guide">
        <span class="robot-antenna"></span>
        <span class="robot-face" aria-hidden="true">
          <span class="robot-eyes"><i></i><i></i></span>
          <span class="robot-mouth"></span>
        </span>
        <span class="robot-name-tag">ALFRED</span>
      </div>`;
    document.body.append(robot);

    // Start just off the right edge, then fly toward the Explore button.
    window.setTimeout(() => {
      const rect = exploreButton.getBoundingClientRect();
      const startLeft = window.innerWidth - 24 - 82;
      const startTop = window.innerHeight - 24 - 82;
      const targetX = rect.left + rect.width / 2 - 41;
      const targetY = rect.top + rect.height / 2 - 41;
      const dx = targetX - startLeft;
      const dy = targetY - startTop;
      robot.style.setProperty("--alfred-fly-x", `${dx}px`);
      robot.style.setProperty("--alfred-fly-y", `${dy}px`);
      robot.classList.add("alfred-home-flying");

      window.setTimeout(() => {
        robot.classList.add("alfred-home-clicking");
        exploreButton.classList.add("alfred-button-press");
        // Trigger the same Explore handler a real click would use.
        exploreButton.click();

        window.setTimeout(() => {
          robot.classList.remove("alfred-home-flying");
          robot.classList.add("alfred-home-flying-out");
          window.setTimeout(() => robot.remove(), 900);
        }, 450);
      }, 1450);
    }, 900);
  }

  init();
  launchAlfredTour();
})();
