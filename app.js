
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

    count.textContent = String(regularGames.length).padStart(2, "0");
    const academicCount = $("academic-count");
    if (academicCount) academicCount.textContent = String(academicGames.length).padStart(2, "0");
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
    if (!exploreButton || !librarySection) return;
    const TOUR_KEY = "arcade-alfred-tour-completed-v1";
    const SKIP_KEY = "arcade-alfred-tour-skipped-v1";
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

    const finishAtExplore = (message, persistSkip) => {
      dialog.remove();
      if (persistSkip) { try { localStorage.setItem(SKIP_KEY, "yes"); } catch (_) {} }
      const robot = makeAlfred(message, "ALFRED SAYS...");
      robot.classList.add("alfred-tour-visible");
      document.body.classList.add("alfred-scroll-locked");
      window.setTimeout(() => {
        const rect = exploreButton.getBoundingClientRect();
        const startLeft = window.innerWidth - 24 - 82;
        const startTop = window.innerHeight - 24 - 82;
        robot.style.setProperty("--alfred-fly-x", `${rect.left + rect.width / 2 - 41 - startLeft}px`);
        robot.style.setProperty("--alfred-fly-y", `${rect.top + rect.height / 2 - 41 - startTop}px`);
        requestAnimationFrame(() => requestAnimationFrame(() => robot.classList.add("alfred-home-flying")));
        window.setTimeout(() => {
          robot.classList.add("alfred-home-clicking");
          exploreButton.classList.add("alfred-button-press");
          exploreButton.click();
          document.body.classList.remove("alfred-scroll-locked");
          window.setTimeout(() => {
            robot.classList.remove("alfred-home-flying");
            robot.classList.add("alfred-home-flying-out");
            window.setTimeout(() => robot.remove(), 950);
          }, 700);
        }, 1750);
      }, 2100);
    };

    dialog.querySelector("#alfred-tour-no").addEventListener("click", () => {
      const skip = dialog.querySelector("#alfred-tour-skip").checked;
      finishAtExplore("Have a good day!", skip);
    });
    dialog.querySelector("#alfred-tour-yes").addEventListener("click", () => {
      dialog.remove();
      const steps = [
        { target: ".search-wrap", title: "FIND A GAME", text: "Use the search bar to quickly find a game by name." },
        { target: ".hero-button", title: "EXPLORE GAMES", text: "Click here to jump down to the game collection." },
        { target: "#academic-section", title: "ACADEMIC GAMES", text: "Educational games appear in their own section below the regular games." },
        { target: "#theme-toggle", title: "MAKE IT YOURS", text: "Use this button to switch between light and dark themes." }
      ];
      let index = 0;
      const robot = makeAlfred(steps[0].text, steps[0].title);
      const next = robot.querySelector(".alfred-tour-next");
      next.hidden = false;

      // Alfred starts at the lower-right corner, then flies to each item he explains.
      const flyToTarget = (target) => {
        if (!target) return;
        const rect = target.getBoundingClientRect();
        // The robot's fixed starting anchor is the lower-right corner. Always
        // calculate transforms from that anchor, not its already-transformed box.
        // This prevents the teleport that occurred after the first tour stop.
        const anchorLeft = window.innerWidth - 24 - 82;
        const anchorTop = window.innerHeight - 24 - 82;
        const endLeft = Math.max(24, Math.min(window.innerWidth - 106, rect.left + rect.width / 2 - 41));
        const endTop = Math.max(24, Math.min(window.innerHeight - 106, rect.top + rect.height / 2 - 41));
        const bubble = robot.querySelector(".robot-home-bubble");
        bubble.classList.toggle("alfred-bubble-below", endTop < 190);
        robot.classList.remove("alfred-home-flying", "alfred-home-flying-out", "alfred-tour-positioned");
        robot.classList.add("alfred-tour-visible");
        robot.style.setProperty("--alfred-fly-x", `${endLeft - anchorLeft}px`);
        robot.style.setProperty("--alfred-fly-y", `${endTop - anchorTop}px`);
        void robot.offsetWidth;
        requestAnimationFrame(() => robot.classList.add("alfred-home-flying"));
        window.setTimeout(() => {
          robot.classList.remove("alfred-home-flying");
          robot.classList.add("alfred-tour-positioned");
        }, 1450);
      };

      const showStep = () => {
        const step = steps[index];
        robot.querySelector(".robot-heading").textContent = step.title;
        robot.querySelector(".robot-message").textContent = step.text;
        next.textContent = index === steps.length - 1 ? "FINISH TOUR →" : "NEXT →";
        document.querySelectorAll(".alfred-tour-highlight").forEach(el => el.classList.remove("alfred-tour-highlight"));
        const target = document.querySelector(step.target);
        if (target) {
          target.classList.add("alfred-tour-highlight");
          if (step.target === "#academic-section") target.classList.remove("hidden");
          target.scrollIntoView({ behavior: "smooth", block: "center" });
          // Wait for scrolling to settle before calculating the flight destination.
          window.setTimeout(() => flyToTarget(target), 650);
          // Alfred physically presses Explore so the game cards are revealed during the tour.
          if (step.target === ".hero-button") {
            window.setTimeout(() => {
              exploreButton.classList.add("alfred-button-press");
              exploreButton.click();
              window.setTimeout(() => exploreButton.classList.remove("alfred-button-press"), 550);
            }, 2200);
          }
        }
      };
      showStep();
      next.addEventListener("click", () => {
        index++;
        if (index >= steps.length) {
          document.querySelectorAll(".alfred-tour-highlight").forEach(el => el.classList.remove("alfred-tour-highlight"));
          try { localStorage.setItem(TOUR_KEY, "yes"); } catch (_) {}
          // Finish from the current location. Do not send Alfred back to the
          // lower-right corner or leave the Explore button highlighted.
          robot.querySelector(".robot-heading").textContent = "TOUR COMPLETE!";
          robot.querySelector(".robot-message").textContent = "Thanks for taking the tour! Enjoy exploring ARCADE.";
          next.hidden = true;
          window.setTimeout(() => {
            robot.classList.remove("alfred-home-flying", "alfred-tour-positioned");
            robot.classList.add("alfred-home-flying-out");
            window.setTimeout(() => robot.remove(), 950);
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
