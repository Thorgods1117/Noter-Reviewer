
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



  function makeOriginalLibraryCard(original) {
    const card = document.createElement("a");
    card.className = "game-card arcade-original-card";
    card.href = original.href;
    const art = document.createElement("div");
    art.className = "game-art tile-green";
    const symbol = document.createElement("span");
    symbol.className = "chess-home-symbol";
    symbol.textContent = original.symbol;
    symbol.setAttribute("aria-hidden", "true");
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
    const emptyFavorites = $("favorites-empty");
    if (emptyFavorites) emptyFavorites.classList.toggle("hidden", rows.length > 0);
  }

  function makeOriginalPopularCard(original) {
    const card = document.createElement("a");
    card.className = "game-card chess-home-card";
    card.href = original.href;
    const art = document.createElement("div");
    art.className = "game-art tile-green";
    const symbol = document.createElement("span");
    symbol.className = "chess-home-symbol";
    symbol.textContent = original.symbol;
    symbol.setAttribute("aria-hidden", "true");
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

  async function renderPopularGames() {
    if (!popularGrid || !supabaseClient) return;
    popularGrid.replaceChildren();
    const {data: popularityEvents, error} = await supabaseClient.rpc("get_arcade_popularity_events");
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
      {slug:"chess",name:"Chess",href:"chess.html",symbol:"♞",genre:"STRATEGY · MULTIPLAYER"}
    ];
    originals.forEach(original => {
      const count = counts.get("original:" + original.slug)?.size || 0;
      if (count > 0) ranked.push({key:"original:"+original.slug,name:original.name,original,count});
    });

    ranked.sort((a,b) => b.count-a.count || a.name.localeCompare(b.name));
    const topEight = ranked.slice(0,8);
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
      {name:"Chess",href:"chess.html",symbol:"♞",genre:"STRATEGY · MULTIPLAYER"},
      {name:"Pool",href:"poker.html",symbol:"🎱",genre:"BILLIARDS · PLAY NOW"}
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
    grid.addEventListener("click",event=>{
      const tile=event.target.closest(".coming-soon-card");if(!tile)return;
      event.preventDefault();
      if(document.getElementById("staff-add-game-dialog"))return;
      const dialog=document.createElement("dialog");dialog.id="staff-add-game-dialog";dialog.className="profile-view-dialog";
      dialog.innerHTML='<form method="dialog" class="staff-add-game-form"><h2>Add a game to ARCADE</h2><label>Game name<input id="staff-game-name" maxlength="80" required></label><label>Genre<input id="staff-game-genre" maxlength="50" required placeholder="Action, Puzzle, etc."></label><label>Game HTML code or game URL<textarea id="staff-game-source" rows="12" maxlength="1000000" required placeholder="Paste complete HTML or an https:// game link"></textarea></label><label>Or choose an HTML file<input id="staff-game-file" type="file" accept=".html,.htm,text/html"></label><label>Preview image URL (optional)<input id="staff-game-preview" type="url" placeholder="https://..."></label><label class="settings-check"><input id="staff-game-academic" type="checkbox"><span>Academic / educational game</span></label><p id="staff-game-status" class="settings-status" role="status"></p><div class="profile-view-actions"><button type="button" class="secondary-button" id="staff-game-cancel">CANCEL</button><button type="button" class="hero-button" id="staff-game-save">ADD GAME</button></div></form>';
      document.body.append(dialog);dialog.showModal();
      const source=dialog.querySelector("#staff-game-source"),file=dialog.querySelector("#staff-game-file"),status=dialog.querySelector("#staff-game-status");
      file.addEventListener("change",async()=>{const f=file.files?.[0];if(!f)return;if(f.size>1000000){status.textContent="HTML files must be 1 MB or smaller.";file.value="";return;}source.value=await f.text();});
      dialog.querySelector("#staff-game-cancel").addEventListener("click",()=>{dialog.close();dialog.remove();});
      dialog.querySelector("#staff-game-save").addEventListener("click",async buttonEvent=>{
        const button=buttonEvent.currentTarget;const name=dialog.querySelector("#staff-game-name").value.trim(),genre=dialog.querySelector("#staff-game-genre").value.trim(),gameSource=source.value.trim(),preview=dialog.querySelector("#staff-game-preview").value.trim();
        if(!name||!genre||!gameSource){status.textContent="Complete the name, genre, and game code or URL.";return;}
        if(gameSource.length>1000000){status.textContent="Game code must be 1 MB or smaller.";return;}
        if(/^https?:\/\//i.test(gameSource)===false && !/<html[\s>]|<!doctype html|<body[\s>]/i.test(gameSource)){status.textContent="Paste a complete HTML game or a valid http(s) game link.";return;}
        button.disabled=true;status.textContent="Adding game...";
        const {data,error}=await client.rpc("add_game_to_library",{p_game_name:name,p_genre:genre,p_game_source:gameSource,p_preview:preview||null,p_academic:dialog.querySelector("#staff-game-academic").checked});
        if(error){status.textContent=error.message||"Could not add the game.";button.disabled=false;return;}
        status.textContent="Game added successfully (ID "+data+"). Refresh the homepage to see it.";
        button.textContent="ADDED";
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
          flame.innerHTML=`<svg class="streak-black-hole-svg" viewBox="0 0 180 112" role="img" aria-label="Black hole surrounded by thick, multistrand colored orbital rings"><defs><clipPath id="bh-front-half"><rect x="0" y="56" width="180" height="56"/></clipPath><radialGradient id="bh-shadow"><stop offset=".7" stop-color="#000"/><stop offset=".92" stop-color="#020202"/><stop offset="1" stop-color="#101010"/></radialGradient><filter id="bh-ring-glow" x="-35%" y="-70%" width="170%" height="240%"><feGaussianBlur stdDeviation="1.4" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><g filter="url(#bh-ring-glow)"><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" pathLength="360" fill="none" stroke="#d92335" stroke-width="9" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="0"><animate attributeName="stroke-dashoffset" from="0" to="-360" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 -2.5)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="0"><animate attributeName="stroke-dashoffset" from="0" to="-360" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 -1.25)" pathLength="360" fill="none" stroke="#fff" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="0"><animate attributeName="stroke-dashoffset" from="0" to="-360" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 0)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="0"><animate attributeName="stroke-dashoffset" from="0" to="-360" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 1.25)" pathLength="360" fill="none" stroke="#fff" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="0"><animate attributeName="stroke-dashoffset" from="0" to="-360" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 2.5)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="0"><animate attributeName="stroke-dashoffset" from="0" to="-360" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" pathLength="360" fill="none" stroke="#e86c91" stroke-width="9" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-60"><animate attributeName="stroke-dashoffset" from="-60" to="-420" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 -2.5)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-60"><animate attributeName="stroke-dashoffset" from="-60" to="-420" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 -1.25)" pathLength="360" fill="none" stroke="#fff" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-60"><animate attributeName="stroke-dashoffset" from="-60" to="-420" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 0)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-60"><animate attributeName="stroke-dashoffset" from="-60" to="-420" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 1.25)" pathLength="360" fill="none" stroke="#fff" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-60"><animate attributeName="stroke-dashoffset" from="-60" to="-420" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 2.5)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-60"><animate attributeName="stroke-dashoffset" from="-60" to="-420" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" pathLength="360" fill="none" stroke="#2d9fe8" stroke-width="9" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-120"><animate attributeName="stroke-dashoffset" from="-120" to="-480" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 -2.5)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-120"><animate attributeName="stroke-dashoffset" from="-120" to="-480" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 -1.25)" pathLength="360" fill="none" stroke="#fff" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-120"><animate attributeName="stroke-dashoffset" from="-120" to="-480" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 0)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-120"><animate attributeName="stroke-dashoffset" from="-120" to="-480" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 1.25)" pathLength="360" fill="none" stroke="#fff" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-120"><animate attributeName="stroke-dashoffset" from="-120" to="-480" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 2.5)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-120"><animate attributeName="stroke-dashoffset" from="-120" to="-480" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" pathLength="360" fill="none" stroke="#9acb25" stroke-width="9" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-180"><animate attributeName="stroke-dashoffset" from="-180" to="-540" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 -2.5)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-180"><animate attributeName="stroke-dashoffset" from="-180" to="-540" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 -1.25)" pathLength="360" fill="none" stroke="#fff" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-180"><animate attributeName="stroke-dashoffset" from="-180" to="-540" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 0)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-180"><animate attributeName="stroke-dashoffset" from="-180" to="-540" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 1.25)" pathLength="360" fill="none" stroke="#fff" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-180"><animate attributeName="stroke-dashoffset" from="-180" to="-540" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 2.5)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-180"><animate attributeName="stroke-dashoffset" from="-180" to="-540" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" pathLength="360" fill="none" stroke="#f5df63" stroke-width="9" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-240"><animate attributeName="stroke-dashoffset" from="-240" to="-600" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 -2.5)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-240"><animate attributeName="stroke-dashoffset" from="-240" to="-600" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 -1.25)" pathLength="360" fill="none" stroke="#fff" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-240"><animate attributeName="stroke-dashoffset" from="-240" to="-600" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 0)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-240"><animate attributeName="stroke-dashoffset" from="-240" to="-600" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 1.25)" pathLength="360" fill="none" stroke="#fff" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-240"><animate attributeName="stroke-dashoffset" from="-240" to="-600" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 2.5)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-240"><animate attributeName="stroke-dashoffset" from="-240" to="-600" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" pathLength="360" fill="none" stroke="#ef8a2e" stroke-width="9" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-300"><animate attributeName="stroke-dashoffset" from="-300" to="-660" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 -2.5)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-300"><animate attributeName="stroke-dashoffset" from="-300" to="-660" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 -1.25)" pathLength="360" fill="none" stroke="#fff" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-300"><animate attributeName="stroke-dashoffset" from="-300" to="-660" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 0)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-300"><animate attributeName="stroke-dashoffset" from="-300" to="-660" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 1.25)" pathLength="360" fill="none" stroke="#fff" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-300"><animate attributeName="stroke-dashoffset" from="-300" to="-660" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 2.5)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-300"><animate attributeName="stroke-dashoffset" from="-300" to="-660" dur="6s" repeatCount="indefinite"/></path></g><circle cx="91" cy="56" r="23" fill="url(#bh-shadow)"/><g clip-path="url(#bh-front-half)" filter="url(#bh-ring-glow)"><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" pathLength="360" fill="none" stroke="#d92335" stroke-width="9" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="0"><animate attributeName="stroke-dashoffset" from="0" to="-360" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 -2.5)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="0"><animate attributeName="stroke-dashoffset" from="0" to="-360" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 -1.25)" pathLength="360" fill="none" stroke="#fff" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="0"><animate attributeName="stroke-dashoffset" from="0" to="-360" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 0)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="0"><animate attributeName="stroke-dashoffset" from="0" to="-360" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 1.25)" pathLength="360" fill="none" stroke="#fff" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="0"><animate attributeName="stroke-dashoffset" from="0" to="-360" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 2.5)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="0"><animate attributeName="stroke-dashoffset" from="0" to="-360" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" pathLength="360" fill="none" stroke="#e86c91" stroke-width="9" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-60"><animate attributeName="stroke-dashoffset" from="-60" to="-420" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 -2.5)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-60"><animate attributeName="stroke-dashoffset" from="-60" to="-420" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 -1.25)" pathLength="360" fill="none" stroke="#fff" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-60"><animate attributeName="stroke-dashoffset" from="-60" to="-420" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 0)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-60"><animate attributeName="stroke-dashoffset" from="-60" to="-420" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 1.25)" pathLength="360" fill="none" stroke="#fff" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-60"><animate attributeName="stroke-dashoffset" from="-60" to="-420" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 2.5)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-60"><animate attributeName="stroke-dashoffset" from="-60" to="-420" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" pathLength="360" fill="none" stroke="#2d9fe8" stroke-width="9" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-120"><animate attributeName="stroke-dashoffset" from="-120" to="-480" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 -2.5)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-120"><animate attributeName="stroke-dashoffset" from="-120" to="-480" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 -1.25)" pathLength="360" fill="none" stroke="#fff" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-120"><animate attributeName="stroke-dashoffset" from="-120" to="-480" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 0)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-120"><animate attributeName="stroke-dashoffset" from="-120" to="-480" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 1.25)" pathLength="360" fill="none" stroke="#fff" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-120"><animate attributeName="stroke-dashoffset" from="-120" to="-480" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 2.5)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-120"><animate attributeName="stroke-dashoffset" from="-120" to="-480" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" pathLength="360" fill="none" stroke="#9acb25" stroke-width="9" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-180"><animate attributeName="stroke-dashoffset" from="-180" to="-540" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 -2.5)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-180"><animate attributeName="stroke-dashoffset" from="-180" to="-540" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 -1.25)" pathLength="360" fill="none" stroke="#fff" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-180"><animate attributeName="stroke-dashoffset" from="-180" to="-540" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 0)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-180"><animate attributeName="stroke-dashoffset" from="-180" to="-540" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 1.25)" pathLength="360" fill="none" stroke="#fff" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-180"><animate attributeName="stroke-dashoffset" from="-180" to="-540" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 2.5)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-180"><animate attributeName="stroke-dashoffset" from="-180" to="-540" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" pathLength="360" fill="none" stroke="#f5df63" stroke-width="9" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-240"><animate attributeName="stroke-dashoffset" from="-240" to="-600" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 -2.5)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-240"><animate attributeName="stroke-dashoffset" from="-240" to="-600" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 -1.25)" pathLength="360" fill="none" stroke="#fff" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-240"><animate attributeName="stroke-dashoffset" from="-240" to="-600" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 0)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-240"><animate attributeName="stroke-dashoffset" from="-240" to="-600" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 1.25)" pathLength="360" fill="none" stroke="#fff" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-240"><animate attributeName="stroke-dashoffset" from="-240" to="-600" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 2.5)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-240"><animate attributeName="stroke-dashoffset" from="-240" to="-600" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" pathLength="360" fill="none" stroke="#ef8a2e" stroke-width="9" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-300"><animate attributeName="stroke-dashoffset" from="-300" to="-660" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 -2.5)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-300"><animate attributeName="stroke-dashoffset" from="-300" to="-660" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 -1.25)" pathLength="360" fill="none" stroke="#fff" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-300"><animate attributeName="stroke-dashoffset" from="-300" to="-660" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 0)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-300"><animate attributeName="stroke-dashoffset" from="-300" to="-660" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 1.25)" pathLength="360" fill="none" stroke="#fff" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-300"><animate attributeName="stroke-dashoffset" from="-300" to="-660" dur="6s" repeatCount="indefinite"/></path><path d="M 8 56 A 83 31 0 1 1 174 56 A 83 31 0 1 1 8 56" transform="translate(0 2.5)" pathLength="360" fill="none" stroke="#fff8e8" stroke-opacity=".48" stroke-width=".65" stroke-linecap="round" stroke-dasharray="60 300" stroke-dashoffset="-300"><animate attributeName="stroke-dashoffset" from="-300" to="-660" dur="6s" repeatCount="indefinite"/></path></g></svg>`;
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
    if(tomorrow.getMonth()===now.getMonth())return;
    const monthKey="arcade-wrapped-seen-"+now.getFullYear()+"-"+String(now.getMonth()+1).padStart(2,"0");
    let seen=false;try{seen=localStorage.getItem(monthKey)==="yes";}catch(_){}
    const button=$("monthly-recap-open");
    if(button){button.classList.remove("hidden");button.onclick=()=>openMonthlyRecap(client,session,now.getFullYear(),now.getMonth()+1,monthKey);}
    if(seen)return;
    await openMonthlyRecap(client,session,now.getFullYear(),now.getMonth()+1,monthKey);
  }

  async function openMonthlyRecap(client,session,year,month,monthKey) {
    if(document.getElementById("arcade-wrapped-backdrop"))return;
    const {data,error}=await client.rpc("get_my_arcade_monthly_recap",{p_year:year,p_month:month});
    if(error){console.warn("Monthly recap unavailable:",error.message);return;}
    const stats=Array.isArray(data)?data[0]:data;
    if(!stats)return;
    const minutes=Math.floor((Number(stats.play_seconds)||0)/60);
    const hours=Math.floor(minutes/60),remaining=minutes%60;
    const slides=[
      {label:"YOUR ARCADE RECAP",title:"YOUR MONTH.<br>YOUR HIGHLIGHTS.",value:"✦",caption:"Here’s what you got up to on ARCADE in "+new Date(year,month-1,1).toLocaleString(undefined,{month:"long",year:"numeric"})+"."},
      {label:"TIME PLAYED",title:"YOU SPENT",value:hours?hours+"h "+remaining+"m":minutes+"m",caption:"of active game time. Only time with a game page visible is counted."},
      {label:"DAYS ACTIVE",title:"YOU SHOWED UP",value:Number(stats.active_days)||0,caption:"different days with tracked game activity."},
      {label:"GAMES STARTED",title:"YOU PRESSED PLAY",value:Number(stats.games_started)||0,caption:"tracked game sessions started this month."},
      {label:"LONGEST SESSION",title:"YOUR LONGEST RUN",value:formatActivityTime(stats.longest_session_seconds),caption:"was your longest continuous active game session."},
      {label:"DAILY STREAK",title:"CONSISTENCY COUNTS",value:(Number(stats.best_streak)||0)+" days",caption:"was your longest streak during the month."},
      {label:"COMMUNITY",title:"YOU HAD A VOICE",value:Number(stats.messages_sent)||0,caption:"community messages sent this month. Thanks for being part of ARCADE."}
    ];
    let current=0;
    const backdrop=document.createElement("div");backdrop.id="arcade-wrapped-backdrop";backdrop.className="arcade-wrapped-backdrop";
    backdrop.innerHTML='<section class="arcade-wrapped-card" role="dialog" aria-modal="true" aria-label="Your monthly Arcade recap"><div><div class="arcade-wrapped-kicker" id="wrapped-label"></div><div class="arcade-wrapped-progress"><span id="wrapped-progress"></span></div><h2 id="wrapped-title"></h2><div class="arcade-wrapped-value" id="wrapped-value"></div><p class="arcade-wrapped-caption" id="wrapped-caption"></p></div><div class="arcade-wrapped-actions"><button type="button" class="secondary-button" id="wrapped-close">CLOSE</button><button type="button" class="hero-button" id="wrapped-next">PLAY RECAP →</button></div></section>';
    document.body.append(backdrop);
    const show=()=>{const slide=slides[current];$("wrapped-label").textContent=slide.label;$("wrapped-title").innerHTML=slide.title;$("wrapped-value").textContent=slide.value;$("wrapped-caption").textContent=slide.caption;$("wrapped-progress").style.width=((current+1)/slides.length*100)+"%";$("wrapped-next").textContent=current===slides.length-1?"FINISH ↗":"NEXT →";};
    const close=()=>{try{localStorage.setItem(monthKey,"yes");}catch(_){}backdrop.remove();};
    $("wrapped-close").addEventListener("click",close);
    $("wrapped-next").addEventListener("click",()=>{if(current<slides.length-1){current++;show();}else close();});
    show();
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
      };
      client.auth.getSession().then(({ data }) => applySession(data?.session || null));
      client.auth.onAuthStateChange((_event, session) => applySession(session));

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

  init();
  launchAlfredTour();
})();
