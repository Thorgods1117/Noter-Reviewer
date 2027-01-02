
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
  let canManageGames = false;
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

    let showDeleteButtons = true;
    try { showDeleteButtons = localStorage.getItem("arcade-show-game-delete-buttons") !== "no"; } catch (_) {}
    if (canManageGames && showDeleteButtons) {
      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className = "game-card-delete";
      deleteButton.textContent = "DELETE";
      deleteButton.setAttribute("aria-label", "Delete " + getName(row));
      deleteButton.addEventListener("click", async (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!window.confirm('Permanently delete "' + getName(row) + '" from ARCADE? This cannot be undone.')) return;
        deleteButton.disabled = true;
        deleteButton.textContent = "DELETING…";
        const { error } = await supabaseClient.rpc("delete_game_from_library", { p_game_id: row.id });
        if (error) {
          deleteButton.disabled = false;
          deleteButton.textContent = "DELETE";
          window.alert(error.message || "Could not delete this game.");
          return;
        }
        games = games.filter((game) => String(game.id) !== String(row.id));
        render();
        await renderFavorites();
        await renderPopularGames();
      });
      link.append(deleteButton);
    }

    return link;
  }



  let originalArtworkId = 0;
  function createOriginalArtwork(kind) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const uid = "arcade-art-" + (++originalArtworkId);
    svg.setAttribute("viewBox", "0 0 160 160");
    svg.setAttribute("class", "original-game-artwork original-game-artwork-" + kind);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", ({pawn:"Chess knight piece", "eight-ball":"Pool eight ball", dice:"Pair of dice", coin:"Coin", drive:"Roadline 3D car"})[kind] || "Arcade game artwork");
    if (kind === "pawn") {
      svg.setAttribute("aria-label", "Chess knight piece matching the in-game knight");
      svg.innerHTML = '<defs><filter id="' + uid + '-knight-shadow" x="-35%" y="-35%" width="170%" height="170%"><feGaussianBlur in="SourceAlpha" stdDeviation="2.5" result="blur"/><feOffset dy="3" result="offset"/><feComponentTransfer><feFuncA type="linear" slope=".55"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><text x="80" y="80" text-anchor="middle" dominant-baseline="central" font-family="Segoe UI Symbol, Noto Sans Symbols 2, serif" font-size="126" font-weight="normal" fill="#fffdf4" stroke="#252a35" stroke-width="2" paint-order="stroke" filter="url(#' + uid + '-knight-shadow)">♘</text></svg>';
    } else if (kind === "dice") {
      svg.innerHTML = '<defs><linearGradient id="' + uid + '-die" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#b9c7d8"/></linearGradient><filter id="' + uid + '-shadow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="4"/></filter></defs><ellipse cx="80" cy="137" rx="57" ry="9" fill="#000" opacity=".4" filter="url(#' + uid + '-shadow)"/><g transform="rotate(-13 59 83)"><rect x="15" y="38" width="83" height="83" rx="13" fill="url(#' + uid + '-die)" stroke="#fff" stroke-width="2"/><g fill="#182337"><circle cx="36" cy="59" r="7"/><circle cx="77" cy="59" r="7"/><circle cx="56" cy="79" r="7"/><circle cx="36" cy="100" r="7"/><circle cx="77" cy="100" r="7"/></g></g><g transform="rotate(12 105 80)"><rect x="67" y="22" width="78" height="78" rx="13" fill="#f0a34b" stroke="#ffd49b" stroke-width="2"/><g fill="#482c1c"><circle cx="88" cy="43" r="6.5"/><circle cx="124" cy="43" r="6.5"/><circle cx="106" cy="61" r="6.5"/><circle cx="88" cy="79" r="6.5"/><circle cx="124" cy="79" r="6.5"/></g></g></svg>';
    } else if (kind === "coin") {
      svg.innerHTML = '<defs><radialGradient id="' + uid + '-coin" cx="30%" cy="22%" r="78%"><stop stop-color="#fff0a8"/><stop offset=".45" stop-color="#f4c65e"/><stop offset="1" stop-color="#a66a20"/></radialGradient><filter id="' + uid + '-shadow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="4"/></filter></defs><ellipse cx="81" cy="139" rx="48" ry="8" fill="#000" opacity=".4" filter="url(#' + uid + '-shadow)"/><circle cx="80" cy="78" r="60" fill="#a66a20" stroke="#ffe7a0" stroke-width="3"/><circle cx="80" cy="75" r="53" fill="url(#' + uid + '-coin)" stroke="#fff0b8" stroke-width="2"/><circle cx="80" cy="75" r="43" fill="none" stroke="#b17b2e" stroke-width="2"/><text x="80" y="96" text-anchor="middle" font-family="Georgia,serif" font-size="61" font-weight="700" fill="#9a641e">¢</text></svg>';
    } else if (kind === "drive") {
      svg.innerHTML = '<defs><linearGradient id="' + uid + '-road" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#53677e"/><stop offset="1" stop-color="#182638"/></linearGradient><filter id="' + uid + '-shadow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="4"/></filter></defs><ellipse cx="80" cy="137" rx="55" ry="8" fill="#000" opacity=".38" filter="url(#' + uid + '-shadow)"/><path d="M80 18 20 138h120Z" fill="url(#' + uid + '-road)" stroke="#8fa8c1" stroke-width="2"/><path d="M80 30v20m0 15v20m0 15v20" stroke="#f4d77b" stroke-width="5" stroke-linecap="round"/><path d="M42 99h76l10 24H32Z" fill="#36b8e8" stroke="#d9f5ff" stroke-width="3"/><path d="m54 99 9-19h34l9 19" fill="#b9e9f8" stroke="#d9f5ff" stroke-width="3"/><circle cx="49" cy="124" r="8" fill="#101822" stroke="#cbd5e1" stroke-width="3"/><circle cx="111" cy="124" r="8" fill="#101822" stroke="#cbd5e1" stroke-width="3"/></svg>';
    } else if (kind === "beyblade") {
      svg.innerHTML = '<defs><radialGradient id="' + uid + '-metal"><stop stop-color="#fff"/><stop offset=".45" stop-color="#aab7c8"/><stop offset="1" stop-color="#334155"/></radialGradient><filter id="' + uid + '-glow"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><circle cx="80" cy="80" r="58" fill="#172232" stroke="#f45a70" stroke-width="5"/><path d="M80 16 96 52 135 45 111 78 137 109 97 105 80 144 62 105 23 109 49 78 25 45 64 52Z" fill="url(#' + uid + '-metal)" stroke="#f8d8df" stroke-width="3" filter="url(#' + uid + '-glow)"/><circle cx="80" cy="80" r="19" fill="#111827" stroke="#ff647d" stroke-width="5"/><circle cx="80" cy="80" r="7" fill="#fff"/>';
    } else {
      svg.innerHTML = '<defs><radialGradient id="' + uid + '-ball" cx="30%" cy="22%" r="78%"><stop stop-color="#667386"/><stop offset=".3" stop-color="#202b3c"/><stop offset=".72" stop-color="#070b12"/><stop offset="1" stop-color="#000"/></radialGradient><radialGradient id="' + uid + '-gloss"><stop stop-color="#fff" stop-opacity=".7"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient><filter id="' + uid + '-shadow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="4"/></filter></defs><ellipse cx="82" cy="139" rx="48" ry="8" fill="#03060b" opacity=".6" filter="url(#' + uid + '-shadow)"/><circle cx="80" cy="76" r="59" fill="url(#' + uid + '-ball)" stroke="#9aa8b9" stroke-width="2"/><ellipse cx="58" cy="45" rx="35" ry="24" fill="url(#' + uid + '-gloss)" transform="rotate(-28 58 45)"/><circle cx="80" cy="78" r="25" fill="#f4f5f7" stroke="#cbd2dc" stroke-width="2"/><text x="80" y="91" text-anchor="middle" font-family="Arial,sans-serif" font-size="39" font-weight="900" fill="#080b11">8</text><path d="M36 112c15 15 41 23 66 12" fill="none" stroke="#6b7788" stroke-width="2" opacity=".45"/></svg>';
    }
    return svg;
  }

  function makeOriginalLibraryCard(original) {
    const card = document.createElement("a");
    card.className = "game-card arcade-original-card";
    card.href = original.href;
    const art = document.createElement("div");
    art.className = "game-art tile-green";
    const symbol = createOriginalArtwork(original.artwork);
    const play = document.createElement("span");
    play.className = "play-overlay";
    play.textContent = "PLAY " + original.name.toUpperCase() + " ↗";
    art.append(symbol, play);
    const details = document.createElement("div");
    details.className = "game-card-details";
    const title = document.createElement("h3");
    title.textContent = original.displayName || ("ARCADE " + original.name.toUpperCase());
    const genre = document.createElement("span");
    genre.className = "genre-tag";
    genre.textContent = original.genre;
    const tag = document.createElement("span");
    tag.className = "arcade-original-tag";
    tag.textContent = "ARCADE ORIGINAL";
    details.append(title, genre, tag);
    card.append(art, details);
    return card;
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
    const originalResult = await supabaseClient.from("arcade_original_favorites")
      .select("game_slug").eq("user_id", user.id);
    if (originalResult.error) {
      console.warn("Could not load Arcade Original favorites:", originalResult.error.message);
    } else if (renderSequence === favoritesRenderSequence) {
      const originalCatalog = [
        {slug:"chess",name:"Chess",href:"chess.html",artwork:"pawn",genre:"STRATEGY · MULTIPLAYER"},
        {slug:"pool",name:"Pool",href:"poker.html",artwork:"eight-ball",genre:"CUE SPORTS · MULTIPLAYER"},
        {slug:"dice",name:"Dice",href:"dice.html",artwork:"dice",genre:"CHANCE · DICE ROLLER"},
        {slug:"coin-flip",name:"Coin Flip",href:"coin-flip.html",artwork:"coin",genre:"COIN TOSS · HEADS OR TAILS"},
        {slug:"drive",name:"Drive",displayName:"Roadline 3D",href:"drive.html",artwork:"drive",genre:"3D DRIVING · SIMULATOR"},
        {slug:"beyblade",name:"Beyblade",href:"beyblade.html",artwork:"beyblade",genre:"BATTLE · MULTIPLAYER"}
      ];
      const originalsBySlug = new Map(originalCatalog.map(item => [item.slug,item]));
      (originalResult.data || []).forEach(item => {
        const original = originalsBySlug.get(item.game_slug);
        if (original) favoritesGrid.append(makeOriginalPopularCard(original));
      });
    }
    const emptyFavorites = $("favorites-empty");
    if (emptyFavorites) emptyFavorites.classList.toggle("hidden", favoritesGrid.children.length > 0);
  }

  function makeOriginalPopularCard(original) {
    const card = document.createElement("a");
    card.className = "game-card chess-home-card";
    card.href = original.href;
    const art = document.createElement("div");
    art.className = "game-art tile-green";
    const symbol = createOriginalArtwork(original.artwork);
    const play = document.createElement("span");
    play.className = "play-overlay";
    play.textContent = "PLAY " + original.name.toUpperCase() + " ↗";
    art.append(symbol, play);
    const details = document.createElement("div");
    details.className = "game-card-details";
    const title = document.createElement("h3");
    title.textContent = "ARCADE " + original.name.toUpperCase();
    const genre = document.createElement("span");
    genre.className = "genre-tag";
    genre.textContent = original.genre;
    details.append(title, genre);
    card.append(art, details);
    return card;
  }

  let popularRenderSequence = 0;
  async function renderPopularGames() {
    if (!popularGrid || !supabaseClient) return;
    const renderSequence = ++popularRenderSequence;
    popularGrid.replaceChildren();
    const {data: popularityEvents, error} = await supabaseClient.rpc("get_arcade_popularity_events");
    // If another render started while this request was in flight, discard this
    // older result so the same popular cards cannot be appended twice.
    if (renderSequence !== popularRenderSequence) return;
    if (error) {
      console.warn("Could not load filtered game popularity:", error.message);
      return;
    }

    const counts = new Map();
    const addVisitor = (key, visitorId) => {
      if (!counts.has(key)) counts.set(key, new Set());
      counts.get(key).add(String(visitorId));
    };
    (popularityEvents || []).forEach(item => addVisitor(item.popularity_key, item.visitor_id));

    const ranked = games
      .map(row => ({
        key: "game:" + row.id,
        name: getName(row),
        row,
        count: counts.get("game:" + row.id)?.size || 0
      }))
      .filter(item => item.count > 0);

    const originals = [
      {slug:"chess",name:"Chess",href:"chess.html",artwork:"pawn",genre:"STRATEGY · MULTIPLAYER"},
      {slug:"dice",name:"Dice",href:"dice.html",artwork:"dice",genre:"CHANCE · DICE ROLLER"},
      {slug:"coin-flip",name:"Coin Flip",href:"coin-flip.html",artwork:"coin",genre:"COIN TOSS · HEADS OR TAILS"},
      {slug:"drive",name:"Drive",displayName:"Roadline 3D",href:"drive.html",artwork:"drive",genre:"3D DRIVING · SIMULATOR"},
      {slug:"beyblade",name:"Beyblade",href:"beyblade.html",artwork:"beyblade",genre:"BATTLE · MULTIPLAYER"}
    ];
    originals.forEach(original => {
      const count = counts.get("original:" + original.slug)?.size || 0;
      if (count > 0) ranked.push({key:"original:"+original.slug,name:original.name,original,count});
    });

    ranked.sort((a,b) => b.count-a.count || a.name.localeCompare(b.name));
    // Deduplicate by stable game/original key before building the Popular grid.
    // This protects the section if the source list contains repeated rows.
    const uniqueRanked = [...new Map(ranked.map(item => [item.key, item])).values()];
    const topEight = uniqueRanked.slice(0,8);
    topEight.forEach((item,index) => {
      const card = item.row ? makeCard(item.row,index) : makeOriginalPopularCard(item.original);
      const badge = document.createElement("span");
      badge.className = "popular-play-count";
      badge.textContent = item.count.toLocaleString() + (item.count === 1 ? " PLAYER PLAYED" : " PLAYERS PLAYED");
      card.querySelector(".game-card-details")?.append(badge);
      popularGrid.append(card);
    });
    const noPopular = $("popular-empty");
    if (noPopular) noPopular.classList.toggle("hidden", topEight.length > 0);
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

    // Arcade Originals live in the main library and are identified by a tag.
    const originals = [
      {name:"Chess",href:"chess.html",artwork:"pawn",genre:"STRATEGY · MULTIPLAYER"},
      {name:"Pool",href:"poker.html",artwork:"eight-ball",genre:"BILLIARDS · PLAY NOW"},
      {name:"Dice",href:"dice.html",artwork:"dice",genre:"CHANCE · DICE ROLLER"},
      {name:"Coin Flip",href:"coin-flip.html",artwork:"coin",genre:"COIN TOSS · HEADS OR TAILS"},
      {name:"Drive",displayName:"Roadline 3D",href:"drive.html",artwork:"drive",genre:"3D DRIVING · SIMULATOR"},
      {name:"Beyblade",href:"beyblade.html",artwork:"beyblade",genre:"BATTLE · MULTIPLAYER"}
    ];
    originals.forEach((original, index) => {
      const matchesName = original.name.toLowerCase().includes(term);
      const matchesGenre = selectedGenre === "all" || original.genre === selectedGenre;
      if (!matchesName || !matchesGenre) return;
      const card = makeOriginalLibraryCard(original);
      card.classList.add("game-card-enter");
      card.style.setProperty("--card-index", regularGames.length + index);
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
      // The GPA Calculator and external math tools are always available in Academic.
      const gpaCard = document.createElement("a");
      gpaCard.className = "game-card calculator-tool-card game-card-enter";
      gpaCard.href = "calculator.html#gpa-calculator";
      gpaCard.style.setProperty("--card-index", academicGames.length);
      gpaCard.setAttribute("aria-label", "Open GPA Calculator");
      gpaCard.innerHTML = `<div class="game-art tile-blue"><span class="calculator-tool-symbol" aria-hidden="true">GPA</span><span class="play-overlay">OPEN GPA CALCULATOR ↗</span></div><div class="game-card-details"><h3>GPA CALCULATOR</h3><span class="genre-tag">ACADEMIC TOOL · v1.1.0</span></div>`;
      academicGrid.append(gpaCard);
      const calculatorCard = document.createElement("a");
      calculatorCard.className = "game-card calculator-tool-card game-card-enter";
      calculatorCard.href = "calculator.html#other-math-calculators";
      calculatorCard.style.setProperty("--card-index", academicGames.length + 1);
      calculatorCard.setAttribute("aria-label", "Open other math calculators");
      calculatorCard.innerHTML = `<div class="game-art tile-blue"><span class="calculator-tool-symbol" aria-hidden="true">∑</span><span class="play-overlay">CHOOSE A CALCULATOR ↗</span></div><div class="game-card-details"><h3>OTHER MATH TOOLS</h3><span class="genre-tag">MATH TOOLS</span></div>`;
      academicGrid.append(calculatorCard);

      academicSection?.classList.remove("hidden");
      academicEmpty?.classList.toggle("hidden", academicGames.length !== 0 || term.length === 0);
    }

    count.textContent = String(regularGames.length).padStart(2, "0");
    const academicCount = $("academic-count");
    if (academicCount) academicCount.textContent = String(academicGames.length + 2).padStart(2, "0");
    empty.classList.toggle("hidden", filtered.length !== 0);

    if (filtered.length === 0) {
      empty.querySelector("h3").textContent = "No games found";
      empty.querySelector("p").textContent =
        "Try another search or choose a different genre.";
    }
  }


  async function setupStaffGameAdd(client){
    const {data:sessionData}=await client.auth.getSession();
    const user=sessionData?.session?.user;if(!user)return;
    const {data:profile}=await client.from("profiles").select("role").eq("id",user.id).maybeSingle();
    if(!["owner","admin","moderator","co-designer"].includes(profile?.role))return;
    canManageGames = true;
    // The staff role check can finish after the first library render. Rebuild
    // every card collection now so delete controls appear in the main and
    // Academic grids as well as Favorites and Popular.
    render();
    renderFavorites();
    renderPopularGames();
    grid.addEventListener("click",event=>{
      const tile=event.target.closest(".coming-soon-card");if(!tile)return;
      event.preventDefault();
      if(document.getElementById("staff-add-game-dialog"))return;
      const dialog=document.createElement("dialog");dialog.id="staff-add-game-dialog";dialog.className="profile-view-dialog";
      dialog.innerHTML='<form method="dialog" class="staff-add-game-form"><h2>Add a game to ARCADE</h2><label>Game name<input id="staff-game-name" maxlength="80" required></label><label>Genre<input id="staff-game-genre" maxlength="50" required placeholder="Action, Puzzle, etc."></label><label>Game HTML code, game URL, or SWF file<textarea id="staff-game-source" rows="12" maxlength="1000000" placeholder="Paste complete HTML or an https:// game link"></textarea></label><label>Or choose an HTML or Flash SWF file<input id="staff-game-file" type="file" accept=".html,.htm,.swf,text/html,application/x-shockwave-flash"></label><small>HTML files: up to 1 MB. SWF files: up to 8 MB.</small><label>Preview image URL (optional)<input id="staff-game-preview" type="url" placeholder="https://..."></label><label class="settings-check"><input id="staff-game-academic" type="checkbox"><span>Academic / educational game</span></label><p id="staff-game-status" class="settings-status" role="status"></p><div class="profile-view-actions"><button type="button" class="secondary-button" id="staff-game-cancel">CANCEL</button><button type="button" class="hero-button" id="staff-game-save">ADD GAME</button></div></form>';
      document.body.append(dialog);dialog.showModal();
      const source=dialog.querySelector("#staff-game-source"),file=dialog.querySelector("#staff-game-file"),status=dialog.querySelector("#staff-game-status");
      let selectedSwf=null;
      file.addEventListener("change",async()=>{const f=file.files?.[0];if(!f)return;selectedSwf=null;source.value="";
        if(/\.swf$/i.test(f.name)){
          if(f.size>8*1024*1024){status.textContent="SWF files must be 8 MB or smaller.";file.value="";return;}
          selectedSwf=f;status.textContent=f.name+" selected ("+(f.size/1024/1024).toFixed(2)+" MB).";return;
        }
        if(!/\.html?$/i.test(f.name)||f.size>1000000){status.textContent=f.size>1000000?"HTML files must be 1 MB or smaller.":"Choose an .html, .htm, or .swf file.";file.value="";return;}
        source.value=await f.text();status.textContent=f.name+" loaded.";
      });
      source.addEventListener("input",()=>{selectedSwf=null;file.value="";});
      dialog.querySelector("#staff-game-cancel").addEventListener("click",()=>{dialog.close();dialog.remove();});
      dialog.querySelector("#staff-game-save").addEventListener("click",async buttonEvent=>{
        const button=buttonEvent.currentTarget;const name=dialog.querySelector("#staff-game-name").value.trim(),genre=dialog.querySelector("#staff-game-genre").value.trim(),gameSource=source.value.trim(),preview=dialog.querySelector("#staff-game-preview").value.trim();
        if(!name||!genre||(!gameSource&&!selectedSwf)){status.textContent="Complete the name, genre, and provide game HTML, a URL, or an SWF file.";return;}
        if(gameSource.length>1000000){status.textContent="Game code must be 1 MB or smaller.";return;}
        if(!selectedSwf&&gameSource&&!/^https?:\/\//i.test(gameSource)&&!/<html[\s>]|<!doctype html|<body[\s>]/i.test(gameSource)){status.textContent="Paste a complete HTML game or a valid http(s) game link.";return;}
        if(preview&&!/^https?:\/\//i.test(preview)){status.textContent="Preview must be a valid http(s) URL.";return;}
        button.disabled=true;
        try{
          let finalSource=gameSource;
          if(selectedSwf){
            status.textContent="Uploading SWF file...";
            const path="games/"+crypto.randomUUID()+".swf";
            const {error:uploadError}=await client.storage.from("arcade-game-files").upload(path,selectedSwf,{contentType:"application/x-shockwave-flash",cacheControl:"3600",upsert:false});
            if(uploadError)throw uploadError;
            finalSource=client.storage.from("arcade-game-files").getPublicUrl(path).data.publicUrl;
          }
          status.textContent="Adding game...";
          const {data,error}=await client.rpc("add_game_to_library",{p_game_name:name,p_genre:genre,p_game_source:finalSource,p_preview:preview||null,p_academic:dialog.querySelector("#staff-game-academic").checked});
          if(error)throw error;
          status.textContent="Game added successfully (ID "+data+"). Refresh the homepage to see it.";
          button.textContent="ADDED";
        }catch(error){status.textContent=error.message||"Could not add the game.";button.disabled=false;}
      });
    });
  }


  async function setupTesterStreakTools(client, session) {
    const button=document.getElementById("tester-streak-manager-button");
    if(!button)return;
    button.classList.add("hidden");
    if(!session?.user)return;
    const {data:profile}=await client.from("profiles").select("role").eq("id",session.user.id).maybeSingle();
    if(profile?.role!=="tester")return;
    button.classList.remove("hidden");
    button.onclick=async()=>{
      if(document.getElementById("tester-streak-manager"))return;
      button.disabled=true;
      const {data:rows,error}=await client.rpc("get_tester_streaks");
      button.disabled=false;
      if(error){alert(error.message||"Could not load tester streaks.");return;}
      const dialog=document.createElement("dialog");
      dialog.id="tester-streak-manager";
      dialog.className="tester-streak-dialog";
      const heading=document.createElement("h2");heading.textContent="Tester streak manager";
      const intro=document.createElement("p");intro.textContent="Set the exact daily streak for yourself or another tester. Only tester accounts are listed.";
      const list=document.createElement("div");list.className="tester-streak-list";
      (rows||[]).forEach(row=>{
        const item=document.createElement("div");item.className="tester-streak-row";
        const info=document.createElement("div");info.className="tester-streak-user";
        const name=document.createElement("strong");name.textContent=row.username||"Tester";
        const current=document.createElement("small");current.textContent="Current: "+(Number(row.streak_count)||0)+" days";
        info.append(name,current);
        const input=document.createElement("input");input.type="number";input.min="0";input.max="100000";input.step="1";input.value=String(Number(row.streak_count)||0);input.setAttribute("aria-label","New streak for "+(row.username||"tester"));
        const save=document.createElement("button");save.type="button";save.className="secondary-button";save.textContent="SAVE";
        const status=document.createElement("small");status.className="tester-streak-status";status.setAttribute("role","status");
        save.addEventListener("click",async()=>{
          const value=Number(input.value);
          if(!Number.isInteger(value)||value<0||value>100000){status.textContent="Enter a whole number from 0 to 100000.";return;}
          save.disabled=true;status.textContent="Saving…";
          const {error:saveError}=await client.rpc("set_tester_streak",{p_target_user_id:row.user_id,p_streak_count:value});
          save.disabled=false;
          if(saveError){status.textContent=saveError.message||"Could not save.";return;}
          current.textContent="Current: "+value+" days";
          status.textContent="Saved";
          if(row.user_id===session.user.id){
            const valueNode=document.getElementById("my-streak-value");
            if(valueNode)valueNode.textContent=value+" "+(value===1?"DAY":"DAYS");
            const caption=document.getElementById("my-streak-caption");
            if(caption)caption.textContent=value>0?"Your tester-adjusted streak is active.":"Your streak is set to zero.";
            await loadArcadeActivity(client,session);
          }
        });
        item.append(info,input,save,status);list.append(item);
      });
      const close=document.createElement("button");close.type="button";close.className="secondary-button";close.textContent="CLOSE";close.addEventListener("click",()=>dialog.close());
      dialog.append(heading,intro,list,close);document.body.append(dialog);
      dialog.addEventListener("close",()=>dialog.remove(),{once:true});
      dialog.showModal();
    };
  }

  async function setupAdminStreakTools(client, session) {
    const button = document.getElementById("admin-streak-manager-button");
    if (!button) return;
    button.classList.add("hidden");
    if (!session?.user) return;
    const { data: profile } = await client.from("profiles").select("role").eq("id", session.user.id).maybeSingle();
    if (!["owner", "admin"].includes(profile?.role)) return;
    button.classList.remove("hidden");
    button.onclick = async () => {
      if (document.getElementById("admin-streak-manager")) return;
      button.disabled = true;
      const { data: rows, error } = await client.rpc("get_admin_streaks");
      button.disabled = false;
      if (error) { alert(error.message || "Could not load player streaks."); return; }
      const dialog = document.createElement("dialog");
      dialog.id = "admin-streak-manager";
      dialog.className = "tester-streak-dialog";
      const heading = document.createElement("h2"); heading.textContent = "Player streak manager";
      const intro = document.createElement("p"); intro.textContent = "Review every account's latest streak. Restore a broken streak only when you decide to; leaving it unchanged does not affect the account.";
      const search = document.createElement("input"); search.type = "search"; search.placeholder = "Search usernames…"; search.setAttribute("aria-label", "Search player streaks");
      search.style.cssText = "width:100%;padding:10px;border:1px solid var(--line);border-radius:7px;background:var(--panel2);color:var(--text)";
      const list = document.createElement("div"); list.className = "tester-streak-list";
      const renderRows = (filter = "") => {
        list.replaceChildren();
        const filtered = (rows || []).filter(row => String(row.username || "").toLowerCase().includes(filter.toLowerCase()));
        if (!filtered.length) { const empty = document.createElement("p"); empty.textContent = "No accounts match that search."; list.append(empty); return; }
        filtered.forEach(row => {
          const item = document.createElement("div"); item.className = "tester-streak-row"; item.style.gridTemplateColumns = "minmax(0,1fr) auto";
          const info = document.createElement("div"); info.className = "tester-streak-user";
          const name = document.createElement("strong"); name.textContent = row.username || "User";
          const detail = document.createElement("small");
          const dateText = row.activity_date ? new Date(row.activity_date + "T00:00:00").toLocaleDateString() : "No activity recorded";
          detail.textContent = row.is_active ? "Active · " + (Number(row.streak_count)||0) + " days · " + dateText + " · " + (row.role||"member") : "Broken · last streak " + (Number(row.streak_count)||0) + " days · " + dateText + " · " + (row.role||"member");
          info.append(name, detail); item.append(info);
          if (!row.is_active && Number(row.streak_count) > 0) {
            const restore = document.createElement("button"); restore.type = "button"; restore.className = "secondary-button"; restore.textContent = "RESTORE";
            restore.setAttribute("aria-label", "Restore " + row.username + "'s " + row.streak_count + " day streak");
            const status = document.createElement("small"); status.className = "tester-streak-status"; status.style.gridColumn = "1/-1";
            restore.addEventListener("click", async () => {
              if (!confirm("Restore " + row.username + "'s " + row.streak_count + "-day streak?")) return;
              restore.disabled = true; status.textContent = "Restoring…";
              const { data: restored, error: restoreError } = await client.rpc("restore_admin_streak", { p_target_user_id: row.user_id });
              restore.disabled = false;
              if (restoreError) { status.textContent = restoreError.message || "Could not restore streak."; return; }
              row.is_active = true; row.activity_date = new Date().toISOString().slice(0,10); row.streak_count = Number(restored) || Number(row.streak_count);
              detail.textContent = "Active · " + row.streak_count + " days · restored today · " + (row.role||"member");
              restore.remove(); status.textContent = "Streak restored.";
            });
            item.append(restore, status);
          }
          list.append(item);
        });
      };
      search.addEventListener("input", () => renderRows(search.value)); renderRows();
      const close = document.createElement("button"); close.type = "button"; close.className = "secondary-button"; close.textContent = "CLOSE"; close.addEventListener("click", () => dialog.close());
      dialog.append(heading, intro, search, list, close); document.body.append(dialog);
      dialog.addEventListener("close", () => dialog.remove(), { once: true }); dialog.showModal();
    };
  }

  function formatActivityTime(seconds) {
    const total = Math.max(0, Number(seconds) || 0);
    if (total < 3600) return Math.floor(total / 60) + "m";
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    return hours + "h " + minutes + "m";
  }

  function localDateString(date = new Date()) {
    return date.getFullYear() + "-" + String(date.getMonth()+1).padStart(2,"0") + "-" + String(date.getDate()).padStart(2,"0");
  }

  async function refreshDailyCheck(client,user) {
    const status=$("daily-check-status");
    if(!status||!user?.id)return;
    const {data:latest,error}=await client.from("user_activity_daily").select("activity_date").eq("user_id",user.id).order("activity_date",{ascending:false}).limit(1).maybeSingle();
    status.classList.remove("daily-check-done","daily-check-pending","daily-check-error");
    if(error){
      console.warn("Could not check today's activity:",error.message);
      status.textContent="DAILY STATUS UNAVAILABLE";
      status.classList.add("daily-check-error");
      return;
    }
    const completed=latest?.activity_date===localDateString();
    status.textContent=completed?"✓ DAILY DONE TODAY":"○ DAILY NOT DONE TODAY";
    status.classList.add(completed?"daily-check-done":"daily-check-pending");
    status.setAttribute("aria-label",completed?"You have completed your daily activity today.":"You have not completed your daily activity today.");
  }

  async function loadArcadeActivity(client, session) {
    const signInNote = $("activity-signin-note");
    const streakCard = $("my-streak-card");
    const recapButton = $("monthly-recap-open");
    if (signInNote) signInNote.classList.toggle("hidden", !!session?.user);
    if (streakCard) streakCard.classList.toggle("hidden", !session?.user);
    if (recapButton) recapButton.classList.add("hidden");
    if (!session?.user) return;
    let {data:latest,error}=await client.from("user_activity_daily").select("activity_date,streak_count").eq("user_id",session.user.id).order("activity_date",{ascending:false}).limit(1).maybeSingle();
    if(error)console.warn("Could not load your daily streak:",error.message);
    const {data:streakProgress,error:progressError}=await client.from("arcade_streak_progress").select("highest_streak,hole_streak_count,black_hole").eq("user_id",session.user.id).maybeSingle();
    if(progressError)console.warn("Could not load permanent streak milestone:",progressError.message);
    const highestStreak=Number(streakProgress?.highest_streak)||0;
    const holeStreak=Number(streakProgress?.hole_streak_count)||0;
    const holeMode=streakProgress?.black_hole===true?"black":"white";
    const {data:ownProfile}=await client.from("profiles").select("role").eq("id",session.user.id).maybeSingle();
    if(ownProfile?.role==="tester"){
      const {data:testerStreaks, error:streakError}=await client.rpc("get_tester_streaks");
      if(!streakError){
        const ownStreak=(testerStreaks||[]).find(row=>row.user_id===session.user.id);
        if(ownStreak) latest={activity_date:ownStreak.activity_date,streak_count:ownStreak.streak_count};
      } else console.warn("Could not load tester streak override:",streakError.message);
    }
    await refreshDailyCheck(client,session.user);
    if(streakCard){
      const yesterday=new Date();yesterday.setDate(yesterday.getDate()-1);
      const isCurrent=latest && latest.activity_date>=localDateString(yesterday);
      const activeStreak=isCurrent?(Number(latest.streak_count)||0):0;
      const protectedHoleUnlocked=holeStreak>=200;
      const displayedStreak=protectedHoleUnlocked?holeStreak:activeStreak;
      $("my-streak-value").textContent=displayedStreak+" "+(displayedStreak===1?"DAY":"DAYS");
      const streakLabel=streakCard.querySelector(".eyebrow");
      if(streakLabel)streakLabel.textContent=protectedHoleUnlocked?"YOUR PROTECTED HOLE STREAK":"YOUR DAILY STREAK";
      $("my-streak-caption").textContent=protectedHoleUnlocked
        ?"Your 200-day Hole streak is protected. Missed days pause it; each new active day adds one."
        :isCurrent?"Keep playing on consecutive days to grow your streak.":"Play a game while signed in today to start a new streak.";
      const streak=isCurrent?(Number(latest.streak_count)||0):0;
      const startDate=streak>0?(()=>{const d=new Date(latest.activity_date+"T00:00:00");d.setDate(d.getDate()-(streak-1));return localDateString(d);})():null;
      const detailsButton=$("streak-details-button");
      if(detailsButton){detailsButton.onclick=()=>openStreakDetails(startDate,streak,highestStreak,holeMode,holeStreak);detailsButton.onkeydown=(event)=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();openStreakDetails(startDate,streak,highestStreak,holeMode,holeStreak);}};}
      const flame=document.querySelector(".streak-flame");
      if(flame){
        const tier=holeStreak>=200?200:streak>=100?100:streak>=60?60:streak>=30?30:streak>=14?14:streak>=7?7:streak>=3?3:streak>=1?1:0;
        const symbols={0:"✧",1:"✦",3:"★",7:"✷",14:"✹",30:"✴",60:"★",100:"★",200:"●"};
        const sizes={0:30,1:32,3:36,7:40,14:44,30:48,60:52,100:56,200:56};
        if(tier===200 && holeMode==="black"){
          flame.innerHTML=`<svg class="streak-black-hole-svg" viewBox="0 0 640 360" role="img" aria-label="Custom animated orange and gold black hole with a realistic glowing accretion disk and gravitationally lensed ring">
          <defs>
            <linearGradient id="bh-disk-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="#8b3208" stop-opacity=".12"/>
              <stop offset=".22" stop-color="#ff9a25" stop-opacity=".8"/>
              <stop offset=".43" stop-color="#fff0a0"/>
              <stop offset=".52" stop-color="#fffbdc"/>
              <stop offset=".64" stop-color="#ffbd43"/>
              <stop offset=".84" stop-color="#e87512" stop-opacity=".78"/>
              <stop offset="1" stop-color="#4a1704" stop-opacity=".05"/>
            </linearGradient>
            <linearGradient id="bh-disk-hot" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stop-color="#ff8b19" stop-opacity=".12"/>
              <stop offset=".18" stop-color="#ffc04d"/>
              <stop offset=".38" stop-color="#fff3b2"/>
              <stop offset=".5" stop-color="#fffef0"/>
              <stop offset=".68" stop-color="#ffe08a"/>
              <stop offset=".88" stop-color="#ffae32"/>
              <stop offset="1" stop-color="#ff8b19" stop-opacity=".12"/>
            </linearGradient>
            <linearGradient id="bh-photon" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stop-color="#ff941e"/>
              <stop offset=".25" stop-color="#ffd16b"/>
              <stop offset=".5" stop-color="#fff8d5"/>
              <stop offset=".75" stop-color="#ffd16b"/>
              <stop offset="1" stop-color="#ff941e"/>
            </linearGradient>
            <radialGradient id="bh-shadow">
              <stop offset=".78" stop-color="#000"/>
              <stop offset=".94" stop-color="#030100"/>
              <stop offset="1" stop-color="#160800"/>
            </radialGradient>
            <filter id="bh-soft-glow" x="-30%" y="-80%" width="160%" height="260%">
              <feGaussianBlur stdDeviation="9"/>
            </filter>
            <filter id="bh-tight-glow" x="-30%" y="-80%" width="160%" height="260%">
              <feGaussianBlur stdDeviation="3" result="blur"/>
              <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
            </filter>
            <filter id="bh-disk-glow" x="-20%" y="-100%" width="140%" height="300%">
              <feGaussianBlur stdDeviation="10"/>
            </filter>
            <style>
              .bh-live-glow{animation:bh-soft-breathe 5s ease-in-out infinite}
              .bh-live-filament{stroke-dasharray:46 22;animation:bh-filament-drift 3.2s linear infinite}
              .bh-live-filament.reverse{stroke-dasharray:34 19;animation-direction:reverse;animation-duration:2.35s}
              .bh-orbit-flash{filter:url(#bh-tight-glow);opacity:.95}
              .bh-orbit-flash.lower{opacity:.8}
              @keyframes bh-soft-breathe{0%,100%{opacity:.78}50%{opacity:1}}
              @keyframes bh-filament-drift{to{stroke-dashoffset:-136}}
              @media(prefers-reduced-motion:reduce){.bh-live-glow,.bh-live-filament{animation:none!important}}
            </style>
          </defs>

          <!-- Far-side light bends upward around the shadow. -->
          <g fill="none" stroke-linecap="round">
            <path d="M 142 202 C 205 199 220 181 238 132 C 259 73 298 48 350 48 C 404 48 442 76 463 133 C 482 183 498 198 558 202"
              stroke="#ff8c1b" stroke-width="30" opacity=".62" filter="url(#bh-soft-glow)"/>
            <path d="M 142 202 C 205 199 220 181 238 132 C 259 73 298 48 350 48 C 404 48 442 76 463 133 C 482 183 498 198 558 202"
              stroke="url(#bh-photon)" stroke-width="8" filter="url(#bh-tight-glow)" class="bh-live-glow"/>
            <path d="M 150 199 C 211 194 228 172 247 127 C 269 77 304 58 350 58 C 397 58 432 79 453 128 C 472 174 490 194 550 199"
              stroke="#fff2b4" stroke-width="2" opacity=".8"/>
            <path d="M 175 199 C 224 190 240 165 258 126 C 279 87 310 70 350 70 C 391 70 421 89 441 129 C 460 167 478 190 526 199"
              stroke="#ffb94b" stroke-width="1.4" opacity=".7"/>
          </g>

          <!-- The event-horizon shadow sits behind the luminous disk. -->
          <circle cx="350" cy="184" r="79" fill="url(#bh-shadow)"/>
          <ellipse cx="350" cy="184" rx="75" ry="77" fill="none" stroke="#ffb64b" stroke-width="1.5" opacity=".24"/>

          <!-- Thin, broad accretion disk: tapered silhouette, layered heat and fine turbulent strands. -->
          <path d="M 0 205 C 92 193 174 181 246 183 C 295 184 321 192 350 193 C 390 194 437 181 500 178 C 554 176 602 174 640 166
                   C 598 191 552 207 500 216 C 442 227 392 225 350 218 C 306 211 277 207 240 211 C 162 218 78 239 0 237 Z"
            fill="#f18418" opacity=".38" filter="url(#bh-disk-glow)"/>
          <path d="M 0 207 C 92 194 174 184 246 185 C 295 186 321 194 350 195 C 390 196 437 184 500 181 C 554 179 602 177 640 169
                   C 598 190 552 204 500 212 C 442 221 392 220 350 214 C 306 208 277 204 240 208 C 162 216 78 233 0 232 Z"
            fill="url(#bh-disk-fill)" opacity=".93"/>
          <path d="M 0 207 C 92 194 174 184 246 185 C 295 186 321 194 350 195 C 390 196 437 184 500 181 C 554 179 602 177 640 169"
            fill="none" stroke="#ffb33d" stroke-width="5" opacity=".72" filter="url(#bh-tight-glow)"/>
          <path d="M 0 211 C 92 199 174 190 246 190 C 295 191 321 198 350 199 C 390 200 437 189 500 186 C 554 184 602 182 640 175"
            fill="none" stroke="#fff4bf" stroke-width="2.4" opacity=".95" filter="url(#bh-tight-glow)"/>
          <g fill="none" stroke-linecap="round">
            <path class="bh-live-filament" d="M 0 201 C 91 190 174 180 246 181 C 295 182 321 190 350 191 C 390 192 438 180 500 177 C 555 175 602 173 640 165" stroke="#ffe7a0" stroke-width="1.7" opacity=".85"/>
            <path class="bh-live-filament reverse" d="M 0 214 C 92 201 174 191 246 192 C 295 193 321 201 350 202 C 390 203 438 191 500 188 C 555 186 602 184 640 176" stroke="#fff8d9" stroke-width="1.35" opacity=".92"/>
            <path d="M 0 218 C 92 205 174 196 246 197 C 295 198 321 205 350 206 C 390 207 438 196 500 193 C 555 191 602 188 640 181" stroke="#ffcf69" stroke-width="1.1" opacity=".9"/>
            <path d="M 0 196 C 92 185 174 176 246 177 C 295 178 321 186 350 187 C 390 188 438 176 500 173 C 555 171 602 169 640 161" stroke="#ffb43e" stroke-width="1" opacity=".78"/>
            <path d="M 0 224 C 92 211 174 202 246 203 C 295 204 321 211 350 212 C 390 213 438 202 500 199 C 555 197 602 194 640 187" stroke="#ffe5a0" stroke-width=".85" opacity=".78"/>
            <path d="M 0 190 C 92 180 174 171 246 172 C 295 173 321 181 350 182 C 390 183 438 171 500 168 C 555 166 602 164 640 157" stroke="#ff9826" stroke-width=".8" opacity=".66"/>
            <path d="M 0 230 C 92 217 174 208 246 209 C 295 210 321 216 350 217 C 390 218 438 208 500 205 C 555 203 602 200 640 194" stroke="#ffad35" stroke-width=".75" opacity=".72"/>
            <path d="M 0 204 C 92 193 174 184 246 185 C 295 186 321 194 350 195 C 390 196 438 184 500 181 C 555 179 602 177 640 169" stroke="#fffde8" stroke-width=".65" opacity=".88"/>
            <path d="M 0 216 C 92 204 174 194 246 195 C 295 196 321 204 350 205 C 390 206 438 194 500 191 C 555 189 602 186 640 179" stroke="#ff9e2d" stroke-width=".75" opacity=".82"/>
            <path d="M 0 225 C 92 212 174 203 246 204 C 295 205 321 212 350 213 C 390 214 438 203 500 200 C 555 198 602 195 640 188" stroke="#fff0b1" stroke-width=".55" opacity=".85"/>
          </g>
          <path d="M 0 208 C 105 196 184 186 246 188 C 298 190 324 198 350 199 C 390 200 441 188 500 185 C 557 183 604 180 640 173"
            fill="none" stroke="url(#bh-disk-hot)" stroke-width="2.8" filter="url(#bh-tight-glow)" class="bh-live-glow"/>
          <g class="bh-orbit-flash">
            <ellipse rx="20" ry="1.8" fill="#fff8d5">
              <animateMotion dur="3.1s" repeatCount="indefinite" rotate="auto" path="M 4 204 C 105 192 184 182 246 184 C 298 186 324 194 350 195 C 390 196 441 184 500 181 C 557 179 604 176 636 169"/>
            </ellipse>
            <ellipse rx="13" ry="1.35" fill="#ffb43e">
              <animateMotion dur="2.25s" repeatCount="indefinite" rotate="auto" path="M 636 220 C 557 209 476 204 410 208 C 382 210 366 215 350 215 C 320 215 294 207 246 207 C 174 206 91 222 4 233"/>
            </ellipse>
          </g>

          <!-- Near-side lensed light appears below the disk, in front of it. -->
          <g fill="none" stroke-linecap="round">
            <path d="M 266 216 C 280 270 310 294 350 294 C 390 294 420 270 434 216"
              stroke="#ff8c1b" stroke-width="20" opacity=".58" filter="url(#bh-soft-glow)"/>
            <path d="M 266 216 C 280 270 310 294 350 294 C 390 294 420 270 434 216"
              stroke="url(#bh-photon)" stroke-width="7" filter="url(#bh-tight-glow)" class="bh-live-glow"/>
            <path d="M 276 218 C 290 263 316 282 350 282 C 384 282 410 263 424 218"
              stroke="#fff2b4" stroke-width="1.8" opacity=".82"/>
            <path d="M 258 219 C 274 278 308 306 350 306 C 392 306 426 278 442 219"
              stroke="#ffb13b" stroke-width="1.1" opacity=".65"/>
          </g>
        </svg>`;
        }else{
          flame.textContent=symbols[tier];
        }
        flame.style.setProperty("--flame-size",sizes[tier]+"px");
        flame.className="streak-flame streak-star streak-tier-"+tier+(tier===200?" streak-hole-"+holeMode:"");
        const tierNames={1:"First Spark",3:"Kindled",7:"Blazing",14:"Inferno",30:"Flamekeeper",60:"Solar",100:"Legendary",200:holeMode==="black"?"Black Hole":"White Hole"};
        flame.setAttribute("aria-label",(tier===200?holeStreak:streak)+" day streak"+(tier?", "+tierNames[tier]+" tier":""));
      }
    }
    if(!window.__arcadeDailyCheckTimer){
      window.__arcadeDailyCheckTimer=window.setInterval(()=>{if(document.visibilityState==="visible")refreshDailyCheck(client,session.user);},30000);
      document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")refreshDailyCheck(client,session.user);});
    }
    await maybeShowMonthlyRecap(client,session);
  }

  function openStreakDetails(startDate, streak, highestStreak=streak, holeMode="white", holeStreak=0) {
    document.getElementById("streak-info-backdrop")?.remove();
    const tiers=[
      {days:1,name:"First Spark",symbol:"✦",detail:"Your streak has begun."},
      {days:3,name:"Kindled",symbol:"★",detail:"Three consecutive active days."},
      {days:7,name:"Blazing",symbol:"✷",detail:"One full week of consistency."},
      {days:14,name:"Inferno",symbol:"✹",detail:"Two weeks of activity."},
      {days:30,name:"Flamekeeper",symbol:"✴",detail:"A full month of consistency."},
      {days:60,name:"Solar",symbol:"★",detail:"Two months of dedication."},
      {days:100,name:"Legendary",symbol:"★",detail:"The 100-day milestone."},
      {days:200,name:holeMode==="black"?"Black Hole":"White Hole",symbol:"●",detail:"A permanent reward. Once earned, it stays unlocked even if you miss a day."}
    ];
    const currentTier=[...tiers].filter(t=>t.days<200).reverse().find(t=>streak>=t.days);
    const holeName=holeMode==="black"?"Black Hole":"White Hole";
    const dateLabel=startDate?new Date(startDate+"T00:00:00").toLocaleDateString(undefined,{year:"numeric",month:"long",day:"numeric"}):"Not started yet";
    const backdrop=document.createElement("div");
    backdrop.id="streak-info-backdrop";backdrop.className="streak-info-backdrop";
    backdrop.innerHTML='<section class="streak-info-card" role="dialog" aria-modal="true" aria-labelledby="streak-info-title"><div class="streak-info-head"><h2 id="streak-info-title">Your streak &amp; star tiers</h2><button class="streak-info-close" type="button" aria-label="Close">CLOSE ✕</button></div><div class="streak-start-date"><strong>Streak started:</strong> '+dateLabel+'<br><strong>Current streak:</strong> '+streak+' '+(streak===1?"day":"days")+(currentTier?' · '+currentTier.name+' tier':'')+'<br><strong>Best consecutive streak:</strong> '+highestStreak+' days<br><strong>Protected '+holeName+' streak:</strong> '+holeStreak+' days</div><p>Your regular streak resets if you miss a day. After reaching 200 consecutive days, your '+holeName+' streak is protected: missed days pause its count, and each new active day adds one.</p><h3>Streak tiers</h3><div class="streak-tier-list">'+tiers.map(t=>{const unlocked=t.days===200?holeStreak>=200:streak>=t.days;return '<div class="streak-tier-row '+(unlocked?'streak-tier-current':'streak-tier-locked')+'"><span class="streak-tier-symbol" aria-hidden="true">'+t.symbol+'</span><span class="streak-tier-info"><strong>'+t.name+' · '+t.days+' '+(t.days===1?'day':'days')+'</strong><small>'+t.detail+(unlocked?' · Unlocked':' · Locked')+'</small></span><span class="streak-tier-lock" aria-label="'+(unlocked?'Unlocked':'Locked')+'">'+(unlocked?'✓':'🔒')+'</span></div>';}).join("")+'</div></section>';
    document.body.append(backdrop);
    const close=()=>backdrop.remove();
    backdrop.querySelector(".streak-info-close").addEventListener("click",close);
    backdrop.addEventListener("click",e=>{if(e.target===backdrop)close();});
    document.addEventListener("keydown",function onKey(e){if(e.key==="Escape"){close();document.removeEventListener("keydown",onKey);}});
    backdrop.querySelector(".streak-info-close").focus();
  }

  async function maybeShowMonthlyRecap(client,session) {
    const now=new Date(),tomorrow=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1);
    const monthEnded=tomorrow.getMonth()!==now.getMonth();
    const {data:profile}=await client.from("profiles").select("role").eq("id",session.user.id).maybeSingle();
    const isOwner=profile?.role==="owner";
    const button=$("monthly-recap-open");
    if(button && (monthEnded||isOwner)){
      button.classList.remove("hidden");
      button.textContent=isOwner&&!monthEnded?"PREVIEW CURRENT WRAPPED ↗":"VIEW MY MONTHLY RECAP ↗";
      button.onclick=()=>openMonthlyRecap(client,session,now.getFullYear(),now.getMonth()+1,"arcade-wrapped-seen-"+now.getFullYear()+"-"+String(now.getMonth()+1).padStart(2,"0"),{preview:isOwner&&!monthEnded});
    }
    if(!monthEnded||!button)return;
    const monthKey="arcade-wrapped-seen-"+now.getFullYear()+"-"+String(now.getMonth()+1).padStart(2,"0");
    let seen=false;try{seen=localStorage.getItem(monthKey)==="yes";}catch(_){}
    if(seen)return;
    await openMonthlyRecap(client,session,now.getFullYear(),now.getMonth()+1,monthKey);
  }

  async function openMonthlyRecap(client,session,year,month,monthKey,options={}) {
    if(document.getElementById("arcade-wrapped-backdrop"))return;
    const {data,error}=await client.rpc("get_my_arcade_monthly_recap",{p_year:year,p_month:month});
    if(error){console.warn("Monthly recap unavailable:",error.message);return;}
    const stats=Array.isArray(data)?data[0]:data;
    if(!stats)return;
    const minutes=Math.floor((Number(stats.play_seconds)||0)/60);
    const hours=Math.floor(minutes/60),remaining=minutes%60;
    const {data:profile}=await client.from("profiles").select("username,avatar_url").eq("id",session.user.id).maybeSingle();
    const monthStart=new Date(year,month-1,1).toISOString(),monthEnd=new Date(year,month,1).toISOString();
    const {data:quotes,error:quotesError}=await client.from("chat_messages").select("content,created_at").eq("sender_id",session.user.id).gte("created_at",monthStart).lt("created_at",monthEnd).order("created_at",{ascending:false}).limit(3);
    if(quotesError)console.warn("Could not load your Wrapped message highlights:",quotesError.message);
    const {data:playEvents,error:playEventsError}=await client.from("game_play_events").select("game_id").eq("user_id",session.user.id).gte("created_at",monthStart).lt("created_at",monthEnd).limit(10000);
    if(playEventsError)console.warn("Could not load most-played games for Wrapped:",playEventsError.message);
    const playCounts=new Map();
    (playEvents||[]).forEach(event=>{const id=String(event.game_id);playCounts.set(id,(playCounts.get(id)||0)+1);});
    const mostPlayedGames=[...(games||[])].map(row=>({id:String(row.id),name:getName(row),url:String(field(row,["Game Preview","Game Preview URL","Preview Image","Preview URL","game_preview","preview_url"])||"").trim(),plays:playCounts.get(String(row.id))||0})).filter(item=>item.plays>0).sort((a,b)=>b.plays-a.plays).slice(0,5);
    const slides=[
      {label:"YOUR ARCADE RECAP",title:"YOUR MONTH.<br>YOUR HIGHLIGHTS.",value:"✦",caption:"Here’s what you got up to on ARCADE in "+new Date(year,month-1,1).toLocaleString(undefined,{month:"long",year:"numeric"})+"."},
      {label:"TIME PLAYED",title:"YOU SPENT",value:hours?hours+"h "+remaining+"m":minutes+"m",caption:"of active game time. Only time with a game page visible is counted."},
      {label:"DAYS ACTIVE",title:"YOU SHOWED UP",value:(Number(stats.active_days)||0)+" days",caption:"with tracked game activity."},
      {label:"GAMES STARTED",title:"YOU PRESSED PLAY",value:(Number(stats.games_started)||0)+" times",caption:"you started a tracked game this month."},
      {label:"LONGEST SESSION",title:"YOUR LONGEST RUN",value:formatActivityTime(stats.longest_session_seconds),caption:"was your longest continuous active game session."},
      {label:"DAILY STREAK",title:"CONSISTENCY COUNTS",value:(Number(stats.best_streak)||0)+" days",caption:"was your longest streak during the month."},
      {label:"COMMUNITY",title:"YOU HAD A VOICE",value:(Number(stats.messages_sent)||0)+" community messages",caption:"sent this month. Thanks for being part of ARCADE."},
      {label:"YOUR PROFILE",title:(profile?.username||"PLAYER").toUpperCase(),value:"",caption:"Your ARCADE profile picture and the games that were part of your month.",profileImage:profile?.avatar_url||""},
      {label:"MOST PLAYED",title:mostPlayedGames.length?"YOUR TOP GAMES":"READY FOR YOUR NEXT FAVORITE?",value:mostPlayedGames.length?mostPlayedGames.length+" games":"0 plays",caption:mostPlayedGames.length?"Ranked by the number of tracked game launches this month.": "No game launches were recorded for this month.",mostPlayed:mostPlayedGames},
      ...(quotes||[]).filter(item=>String(item.content||"").trim()).map(item=>({label:"YOU SAID",title:"A COMMUNITY MOMENT",value:"",caption:"“"+String(item.content).trim().slice(0,180)+"”"}))
    ];
    let current=0;
    const backdrop=document.createElement("div");backdrop.id="arcade-wrapped-backdrop";backdrop.className="arcade-wrapped-backdrop";
    backdrop.innerHTML='<section class="arcade-wrapped-card" role="dialog" aria-modal="true" aria-label="Your monthly Arcade recap"><div><div class="arcade-wrapped-kicker" id="wrapped-label"></div><div class="arcade-wrapped-progress"><span id="wrapped-progress"></span></div><h2 id="wrapped-title"></h2><div class="arcade-wrapped-value" id="wrapped-value"></div><div class="wrapped-visuals" id="wrapped-visuals"></div><p class="arcade-wrapped-caption" id="wrapped-caption"></p></div><div class="arcade-wrapped-actions"><button type="button" class="secondary-button" id="wrapped-close">CLOSE</button><button type="button" class="secondary-button" id="wrapped-music" aria-pressed="false">♫ PLAY MUSIC</button><button type="button" class="hero-button" id="wrapped-next">PLAY RECAP →</button></div></section>';
    document.body.append(backdrop);
    const show=()=>{const slide=slides[current];$("wrapped-label").textContent=slide.label;$("wrapped-title").innerHTML=slide.title;$("wrapped-value").textContent=slide.value;$("wrapped-caption").textContent=slide.caption;const visuals=$("wrapped-visuals");visuals.replaceChildren();const addImage=(src,alt,cls)=>{if(!src)return;const img=document.createElement("img");img.src=src;img.alt=alt;img.className=cls;img.loading="lazy";img.onerror=()=>img.remove();visuals.append(img);};if(slide.profileImage)addImage(slide.profileImage,"Your profile picture","wrapped-profile-image");if(slide.image)addImage(slide.image,slide.title,"wrapped-game-image");if(slide.mostPlayed?.length){slide.mostPlayed.forEach((item,index)=>{const card=document.createElement("div");card.className="wrapped-most-played-item";const rank=document.createElement("strong");rank.textContent="#"+(index+1);card.append(rank);if(item.url)addImage(item.url,item.name,"wrapped-game-thumb");const info=document.createElement("span");info.className="wrapped-most-played-info";const name=document.createElement("strong");name.textContent=item.name;const count=document.createElement("small");count.textContent=item.plays+" times played";info.append(name,count);card.append(info);visuals.append(card);});}$("wrapped-progress").style.width=((current+1)/slides.length*100)+"%";$("wrapped-next").textContent=current===slides.length-1?"FINISH ↗":"NEXT →";};
    let musicContext=null,musicTimer=0,musicNodes=[];
    const stopMusic=()=>{if(musicTimer)window.clearInterval(musicTimer);musicTimer=0;musicNodes.forEach(node=>{try{node.stop();}catch(_){}try{node.disconnect();}catch(_){}});musicNodes=[];if(musicContext){musicContext.close().catch(()=>{});musicContext=null;}const control=$("wrapped-music");if(control){control.textContent="♫ PLAY MUSIC";control.setAttribute("aria-pressed","false");}};
    const startMusic=async()=>{const AudioContextClass=window.AudioContext||window.webkitAudioContext;if(!AudioContextClass)return;try{if(!musicContext)musicContext=new AudioContextClass();await musicContext.resume();const ctx=musicContext;const master=ctx.createGain();master.gain.value=.055;master.connect(ctx.destination);[130.81,164.81,196].forEach((frequency,index)=>{const osc=ctx.createOscillator(),gain=ctx.createGain();osc.type="sine";osc.frequency.value=frequency;gain.gain.value=index===0?.34:.2;osc.connect(gain);gain.connect(master);osc.start();musicNodes.push(osc,gain);});const notes=[261.63,329.63,392,329.63,293.66,349.23,440,349.23];let noteIndex=0;const playNote=()=>{if(!musicContext)return;const osc=ctx.createOscillator(),gain=ctx.createGain();osc.type="triangle";osc.frequency.value=notes[noteIndex++%notes.length];gain.gain.setValueAtTime(.0001,ctx.currentTime);gain.gain.exponentialRampToValueAtTime(.18,ctx.currentTime+.08);gain.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+.58);osc.connect(gain);gain.connect(master);osc.start();osc.stop(ctx.currentTime+.62);osc.onended=()=>{osc.disconnect();gain.disconnect();};};playNote();musicTimer=window.setInterval(playNote,650);const control=$("wrapped-music");control.textContent="♫ MUSIC ON";control.setAttribute("aria-pressed","true");}catch(error){console.warn("Wrapped music could not start:",error);const control=$("wrapped-music");control.textContent="♫ TAP TO PLAY";}};
    const close=()=>{stopMusic();try{localStorage.setItem(monthKey,"yes");}catch(_){}backdrop.remove();};
    $("wrapped-music").addEventListener("click",()=>{if(musicContext){stopMusic();return;}startMusic();});
    $("wrapped-close").addEventListener("click",close);
    $("wrapped-next").addEventListener("click",()=>{if(current<slides.length-1){current++;show();}else close();});
    show();
    startMusic();
  }

  function setupRandomNotes() {
    if (document.getElementById("arcade-notes-toggle")) return;

    const notes = [
      { section: "GAME LIBRARY", text: "Use the search bar to find a game by name, or choose a genre to narrow the collection." },
      { section: "YOUR FAVORITES", text: "Signed-in players can save games with the favorite button and find them later in Your Favorites." },
      { section: "MOST POPULAR", text: "Popular games are ranked using play activity, so the list can change as people discover new games." },
      { section: "ACADEMIC", text: "Educational games are grouped in their own section, separate from the regular game library." },
      { section: "ARCADE ORIGINALS", text: "Chess, Pool, Dice, Coin Flip, Roadline 3D, and Beyblade are made as Arcade Originals." },
      { section: "COMMUNITY", text: "Create an account to access community features, including chats and your player profile." },
      { section: "SETTINGS", text: "The Settings page includes options for personalizing parts of the Arcade experience." },
      { section: "SUBMIT A GAME", text: "You can send a game suggestion through Submit Game for the staff team to review." },
      { section: "ARCADE NEWS", text: "Check News for release notes covering new features, changes, and fixes." },
      { section: "ALFRED AI", text: "Alfred AI is available from the navigation menu if you want help with the website." }
    ];

    const style = document.createElement("style");
    style.id = "arcade-random-notes-style";
    style.textContent = `
      #arcade-notes-toggle{position:fixed;right:18px;bottom:18px;z-index:12000;min-width:58px;min-height:48px;padding:11px 15px;border:1px solid var(--cyan,#64e7e0);border-radius:999px;background:var(--panel,#111827);color:var(--text,#fff);font:800 12px/1 var(--mono,monospace);letter-spacing:.7px;box-shadow:0 8px 28px #0006;cursor:pointer}
      #arcade-notes-toggle:hover{transform:translateY(-2px);box-shadow:0 11px 32px #0008}
      #arcade-notes-panel{position:fixed;right:18px;bottom:78px;z-index:11999;width:min(340px,calc(100vw - 28px));max-height:min(62vh,520px);overflow:auto;padding:17px;border:1px solid var(--line,#ffffff30);border-radius:13px;background:var(--panel,#111827);color:var(--text,#fff);box-shadow:0 18px 55px #0009}
      #arcade-notes-panel[hidden]{display:none}
      #arcade-notes-panel h2{margin:0 0 5px;font-size:17px}
      #arcade-notes-panel .arcade-notes-subtitle{margin:0 0 13px;color:var(--muted,#aab4c5);font-size:11px}
      #arcade-notes-panel .arcade-note{padding:11px;margin-top:8px;border:1px solid var(--line,#ffffff24);border-radius:8px;background:var(--panel2,#ffffff08)}
      #arcade-notes-panel .arcade-note strong{display:block;margin-bottom:5px;color:var(--cyan,#64e7e0);font:800 10px var(--mono,monospace);letter-spacing:.7px}
      #arcade-notes-panel .arcade-note p{margin:0;font-size:12px;line-height:1.5;color:var(--text,#fff)}
      @media(max-width:520px){#arcade-notes-toggle{right:12px;bottom:12px}#arcade-notes-panel{right:12px;bottom:68px}}
    `;
    document.head.append(style);

    const panel = document.createElement("aside");
    panel.id = "arcade-notes-panel";
    panel.hidden = true;
    panel.setAttribute("aria-label", "Random notes about Arcade sections");
    const heading = document.createElement("h2");
    heading.textContent = "ARCADE NOTES";
    const subtitle = document.createElement("p");
    subtitle.className = "arcade-notes-subtitle";
    subtitle.textContent = "A few things to know about different sections";
    const list = document.createElement("div");
    list.id = "arcade-notes-list";
    panel.append(heading, subtitle, list);

    const button = document.createElement("button");
    button.id = "arcade-notes-toggle";
    button.type = "button";
    button.textContent = "NOTES";
    button.setAttribute("aria-controls", panel.id);
    button.setAttribute("aria-expanded", "false");
    button.addEventListener("click", () => {
      const opening = panel.hidden;
      panel.hidden = !opening;
      button.setAttribute("aria-expanded", String(opening));
      button.textContent = opening ? "HIDE NOTES" : "NOTES";
      if (opening) {
        const shuffled = [...notes].sort(() => Math.random() - 0.5);
        list.replaceChildren();
        shuffled.slice(0, 4).forEach((note) => {
          const item = document.createElement("section");
          item.className = "arcade-note";
          const label = document.createElement("strong");
          label.textContent = note.section;
          const body = document.createElement("p");
          body.textContent = note.text;
          item.append(label, body);
          list.append(item);
        });
      }
    });

    document.body.append(panel, button);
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
        loadArcadeActivity(client, currentSession);
        setupTesterStreakTools(client, currentSession);
        setupAdminStreakTools(client, currentSession);
      };
      client.auth.getSession().then(({ data }) => applySession(data?.session || null));
      client.auth.onAuthStateChange((_event, session) => applySession(session));

      const { data, error } = await client
        .from(cfg.table || "Games")
        // Keep large game source HTML out of the home-page request. The
        // game page loads source from GitHub when a game is opened.
        .select('id, "Name of Game", "Genre", "On Home Page?", "Game Preview", academic')
        .order("id", { ascending: true });

      if (error) throw error;

      // Academic rows belong in the Academic section when academic = Yes.
      // They should not disappear just because "On Home Page?" is blank/No.
      // Regular games still require the existing home-page visibility flag.
      games = (data || []).filter((row) =>
        (isVisible(row) || isAcademic(row))
      );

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

    dialog.querySelector("#alfred-tour-no").addEventListener("click", () => {
      const skip = dialog.querySelector("#alfred-tour-skip").checked;
      if (skip) { try { localStorage.setItem(SKIP_KEY, "yes"); } catch (_) {} }
      dialog.remove();
      // Declining the tour only closes the prompt; Alfred does not move or
      // activate the Explore Games button.
    });

    dialog.querySelector("#alfred-tour-yes").addEventListener("click", () => {
      dialog.remove();
      const steps = [
        { target: ".search-wrap", title: "FIND A GAME", text: "Use the search bar to quickly find a game by name." },
        { target: ".hero-button", title: "EXPLORE GAMES", text: "I'll click this button to reveal the game collection." },
        { target: "#library", title: "YOUR FAVORITES", text: "Sign in, open any game, and press its star button. Your saved games will appear in the Your Favorites section on this page." },
        { target: "#popular-section", title: "MOST POPULAR", text: "These games are ranked by visitors who spend at least 30 seconds actively playing. You don't need an account to count." },
        { target: "#academic-section", title: "ACADEMIC GAMES", text: "Educational games appear in their own section below the regular games." },
        { target: "#library", title: "ARCADE ORIGINALS", text: "Chess and Pool are Arcade Originals. They appear in the main game library with an Arcade Original tag." },
        { target: "#theme-toggle", title: "MAKE IT YOURS", text: "Use this button to switch between light and dark themes." },
        { target: "#community-nav", title: "JOIN THE COMMUNITY", text: "When you're signed out, this link lets you create an account or sign in. Once you're signed in, it becomes the Community tab where you can chat with other players." },
        { target: '.settings-nav[href="submit-game.html"]', title: "SUBMIT A GAME", text: "Have a game you'd like to share? Open Submit Game to send it to the staff team. It stays out of the library until a staff member reviews and approves it." },
        { target: '.settings-nav[href="settings.html"]', title: "YOUR SETTINGS", text: "Visit Settings to customize the site's appearance and sounds, review your recently played games, update your username, or manage your account." },
        { target: '.settings-nav[href="alfred.html"]', title: "ALFRED AI", text: "Open Alfred AI to chat with the Arcade assistant and get help with the website." },
        { target: '.settings-nav[href="news.html"]', title: "ARCADE NEWS", text: "Visit News to read release notes, new features, and fixes from each Arcade update." }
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

  setupRandomNotes();
  init();
  launchAlfredTour();
})();
