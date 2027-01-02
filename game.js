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
  let supabaseClient = null;
  let currentUser = null;
  let activeSeconds = 0;
  let playRecorded = false;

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
    if (window.ArcadePreferences?.isAlfredEnabled?.() === false) {
      if (oldRobot) oldRobot.remove();
      return;
    }
    if (oldRobot) oldRobot.remove();

    const robot = document.createElement("div");
    robot.id = "pregame-robot";
    robot.className = "pregame-robot";

    const tipBubble = document.createElement("div");
    tipBubble.className = "robot-bubble robot-tip-bubble";
    tipBubble.setAttribute("aria-live", "polite");

    const tipHeading = document.createElement("div");
    tipHeading.className = "robot-heading";
    tipHeading.textContent = "QUICK TIP";

    const tipText = document.createElement("p");
    tipText.className = "robot-message";
    tipText.textContent = "If your game doesn't load, click OPEN GAME IN NEW TAB!";
    tipBubble.append(tipHeading, tipText);
    robot.append(tipBubble);

    if (message) {
      const messageBubble = document.createElement("div");
      messageBubble.className = "robot-bubble robot-random-bubble";

      const heading = document.createElement("div");
      heading.className = "robot-heading";
      heading.textContent = "GAME GUIDE";

      const text = document.createElement("p");
      text.className = "robot-message";
      text.textContent = message;

      messageBubble.append(heading, text);
      robot.append(messageBubble);
    }

    const character = document.createElement("div");
    character.className = "robot-character is-talking";
    function syncGameGuideIdentity() {
      const infected = document.documentElement.classList.contains("arcade-virus-active");
      character.classList.toggle("arcade-guide-virus-form", infected);
      character.replaceChildren();
      if (infected) {
        character.setAttribute("aria-label", "The Virus from the Roadline boss fight");
        character.innerHTML = '<span class="arcade-guide-virus-core"><span class="arcade-guide-virus-symbol">:)</span></span><span class="robot-name-tag">VIRUS</span>';
      } else {
        character.setAttribute("aria-label", "Alfred, the ARCADE game guide");
        character.innerHTML = '<span class="robot-antenna"></span><span class="robot-face"><span class="robot-eyes"><i></i><i></i></span><span class="robot-mouth"></span></span><span class="robot-name-tag">ALFRED</span>';
      }
    }
    syncGameGuideIdentity();
    const guideIdentityObserver = new MutationObserver(syncGameGuideIdentity);
    guideIdentityObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });


    robot.append(character);
    document.body.append(robot);
    requestAnimationFrame(() => requestAnimationFrame(() => robot.classList.add("robot-fly-in")));

    // Let Alfred fly in, stay while both messages can be read, then fly away.
    window.setTimeout(() => {
      robot.classList.remove("robot-fly-in");
      robot.classList.add("robot-fly-out");
      window.setTimeout(() => { guideIdentityObserver.disconnect(); robot.remove(); }, 950);
    }, 10500);
  }


  function updateFavoriteButton(isFavorite, signedIn) {
    const button = $("favorite-game-button");
    if (!button) return;
    button.disabled = false;
    button.classList.toggle("is-favorite", !!isFavorite);
    button.setAttribute("aria-pressed", String(!!isFavorite));
    button.textContent = signedIn
      ? (isFavorite ? "★ FAVORITED" : "☆ ADD TO FAVORITES")
      : "SIGN IN TO FAVORITE";
    button.title = signedIn ? "Save or remove this game from your favorites" : "Sign in to save favorites";
  }

  async function setupFavorites(client, gameId) {
    const button = $("favorite-game-button");
    if (!button) return;
    const { data: sessionData } = await client.auth.getSession();
    currentUser = sessionData?.session?.user || null;
    if (!currentUser) {
      updateFavoriteButton(false, false);
      button.addEventListener("click", () => { location.href = "community.html"; });
      return;
    }
    const { data, error } = await client.from("game_favorites")
      .select("game_id").eq("user_id", currentUser.id).eq("game_id", gameId).maybeSingle();
    if (error) console.warn("Favorite status could not be loaded:", error.message);
    updateFavoriteButton(!!data, true);
    button.addEventListener("click", async () => {
      if (!currentUser || button.disabled) return;
      button.disabled = true;
      const wasFavorite = button.getAttribute("aria-pressed") === "true";
      const result = wasFavorite
        ? await client.from("game_favorites").delete().eq("user_id", currentUser.id).eq("game_id", gameId)
        : await client.from("game_favorites").insert({ user_id: currentUser.id, game_id: gameId });
      if (result.error) {
        alert("Could not update your favorites. Please try again.");
        console.error(result.error);
      } else {
        updateFavoriteButton(!wasFavorite, true);
      }
      button.disabled = false;
    });
  }


  async function setupGameVotes(client, gameId) {
    const section = $("game-votes");
    const upButton = $("game-vote-up");
    const downButton = $("game-vote-down");
    const upCount = $("game-vote-up-count");
    const downCount = $("game-vote-down-count");
    const status = $("game-vote-status");
    if (!section || !upButton || !downButton || !upCount || !downCount || !status) return;

    const paint = (votes, myVote) => {
      const up = votes.filter(item => Number(item.vote) === 1).length;
      const down = votes.filter(item => Number(item.vote) === -1).length;
      upCount.textContent = String(up);
      downCount.textContent = String(down);
      upButton.classList.toggle("is-selected", myVote === 1);
      downButton.classList.toggle("is-selected", myVote === -1);
      upButton.setAttribute("aria-pressed", String(myVote === 1));
      downButton.setAttribute("aria-pressed", String(myVote === -1));
      upButton.disabled = false;
      downButton.disabled = false;
      if (!currentUser) status.textContent = "Sign in to like or dislike this game.";
      else status.textContent = myVote ? "You can change your vote anytime." : "Have you played this game? Rate it.";
    };

    upButton.disabled = true;
    downButton.disabled = true;
    status.textContent = "Loading votes...";
    const { data, error } = await client.from("game_votes")
      .select("user_id,vote").eq("game_id", Number(gameId));
    if (error) {
      console.warn("Game votes could not be loaded:", error.message);
      status.textContent = "Votes couldn't be loaded right now.";
      return;
    }
    let votes = data || [];
    let myVote = currentUser ? (Number(votes.find(item => item.user_id === currentUser.id)?.vote) || 0) : 0;
    paint(votes, myVote);

    const castVote = async (nextVote) => {
      if (!currentUser) {
        location.href = "community.html";
        return;
      }
      if (upButton.disabled || downButton.disabled) return;
      upButton.disabled = true;
      downButton.disabled = true;
      status.textContent = "Saving your vote...";
      let result;
      if (myVote === nextVote) {
        result = await client.from("game_votes").delete()
          .eq("game_id", Number(gameId)).eq("user_id", currentUser.id);
      } else if (myVote) {
        result = await client.from("game_votes").update({ vote: nextVote })
          .eq("game_id", Number(gameId)).eq("user_id", currentUser.id);
      } else {
        result = await client.from("game_votes").insert({
          game_id: Number(gameId), user_id: currentUser.id, vote: nextVote
        });
      }
      if (result.error) {
        console.error("Game vote could not be saved:", result.error);
        status.textContent = "Your vote couldn't be saved. Please try again.";
        upButton.disabled = false;
        downButton.disabled = false;
        return;
      }
      const refreshed = await client.from("game_votes")
        .select("user_id,vote").eq("game_id", Number(gameId));
      if (refreshed.error) {
        status.textContent = "Your vote was saved, but the totals couldn't refresh.";
        return;
      }
      votes = refreshed.data || [];
      myVote = Number(votes.find(item => item.user_id === currentUser.id)?.vote) || 0;
      paint(votes, myVote);
    };

    upButton.addEventListener("click", () => castVote(1));
    downButton.addEventListener("click", () => castVote(-1));
  }

  function setupGameReport(client, gameId, gameName) {
    const openButton = $("open-game-report");
    const form = $("game-report-form");
    const cancelButton = $("cancel-game-report");
    const submitButton = $("submit-game-report");
    const status = $("game-report-status");
    if (!openButton || !form || !cancelButton || !submitButton || !status) return;

    const closeForm = () => {
      form.classList.add("hidden");
      openButton.setAttribute("aria-expanded", "false");
    };

    openButton.addEventListener("click", () => {
      const willOpen = form.classList.contains("hidden");
      form.classList.toggle("hidden", !willOpen);
      openButton.setAttribute("aria-expanded", String(willOpen));
      if (willOpen) $("game-report-type")?.focus();
    });

    cancelButton.addEventListener("click", () => {
      closeForm();
      status.textContent = "";
    });

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (submitButton.disabled) return;

      const issueType = $("game-report-type").value;
      const device = $("game-report-device").value;
      const details = $("game-report-details").value.trim();

      if (!issueType || !device) {
        status.textContent = "Please choose the issue and your device.";
        return;
      }

      submitButton.disabled = true;
      status.textContent = "Sending your report...";

      try {
        const { error } = await client.from("game_reports").insert({
          game_id: String(gameId),
          game_name: String(gameName).slice(0, 200),
          issue_type: issueType,
          device,
          details,
          user_id: currentUser?.id || null
        });

        if (error) throw error;

        form.reset();
        status.textContent = "Thanks! Your report was sent successfully.";
      } catch (error) {
        console.error("Game report could not be submitted:", error);
        status.textContent = "We couldn't send your report. Please try again in a moment.";
      } finally {
        submitButton.disabled = false;
      }
    });
  }

  async function setupGameComments(client, gameId, gameName) {
    const commentStyle=document.createElement("style");commentStyle.textContent=".game-comment-author-row{display:flex;align-items:center;gap:9px;min-width:0}.game-comment-avatar{width:34px;height:34px;flex:0 0 34px;border-radius:50%;object-fit:cover;border:1px solid var(--line,#34445a);background:var(--panel,#172232)}.game-comment-avatar-fallback{display:grid;place-items:center;color:var(--muted,#aab8c8);font:700 11px var(--mono,monospace)}.game-comment-author-info{display:flex;align-items:center;gap:7px;flex-wrap:wrap;min-width:0}.game-comment-author{font-weight:700;color:var(--text,#e8f0f7)}.game-comment-author.chat-name{display:inline-flex;align-items:center;gap:6px}.game-comment-meta{align-items:center}.game-comment-meta time{white-space:nowrap}";document.head.append(commentStyle);
    const roleClasses=["admin","moderator","owner","co-designer","special","tester"];
    const form=$("game-comment-form"),input=$("game-comment-input"),submit=$("game-comment-submit"),status=$("game-comment-status"),list=$("game-comment-list"),count=$("game-comments-count");
    if(!form||!input||!submit||!status||!list||!count)return;
    if(!currentUser){input.disabled=true;submit.textContent="SIGN IN TO COMMENT";status.textContent="Sign in to post a comment. You can still read the discussion.";form.addEventListener("submit",e=>{e.preventDefault();location.href="community.html";});}
    else form.addEventListener("submit",async e=>{e.preventDefault();const content=input.value.trim();if(!content||submit.disabled)return;submit.disabled=true;status.textContent="Posting...";const {error}=await client.from("game_comments").insert({game_id:String(gameId),user_id:currentUser.id,content});if(error){console.error(error);status.textContent="Couldn't post your comment. Please try again.";}else{input.value="";status.textContent="Your comment was posted.";await loadComments();}submit.disabled=false;});
    async function loadComments(){
      list.replaceChildren();const {data,error}=await client.from("game_comments").select("id,user_id,content,created_at").eq("game_id",String(gameId)).eq("is_hidden",false).order("created_at",{ascending:false}).limit(100);
      if(error){console.warn(error);list.textContent="Comments couldn't be loaded right now.";return;}
      const comments=data||[];count.textContent=comments.length+(comments.length===1?" COMMENT":" COMMENTS");
      if(!comments.length){const p=document.createElement("p");p.className="game-comments-empty";p.textContent="No comments yet. Start the discussion!";list.append(p);return;}
      const ids=[...new Set(comments.map(c=>c.user_id))];const profiles=await client.from("profiles").select("id,username,avatar_url,role").in("id",ids);const profileMap=new Map((profiles.data||[]).map(p=>[p.id,p]));
      const virusAvatar="data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="17" fill="#d71935" stroke="#ff7785" stroke-width="3"/><g stroke="#e51d35" stroke-width="4" stroke-linecap="round"><path d="M32 5v10M32 49v10M5 32h10M49 32h10M13 13l8 8M43 43l8 8M51 13l-8 8M21 43l-8 8"/></g><g fill="#fff"><circle cx="25" cy="28" r="3"/><circle cx="39" cy="28" r="3"/></g><path d="M23 39q9 7 18 0" fill="none" stroke="#fff" stroke-width="3"/></svg>');
      const {data:activeVirusRows}=await client.rpc("get_active_virus_user_ids");const virusUsers=new Set((activeVirusRows||[]).map(row=>typeof row==="string"?row:row.user_id));
      comments.forEach(c=>{const card=document.createElement("article");card.className="game-comment";const meta=document.createElement("div");meta.className="game-comment-meta";const profile=profileMap.get(c.user_id)||{};const authorWrap=document.createElement("div");authorWrap.className="game-comment-author-row";if(profile.avatar_url){const avatar=document.createElement("img");avatar.className="game-comment-avatar";avatar.alt="";avatar.loading="lazy";avatar.src=virusUsers.has(c.user_id)?virusAvatar:profile.avatar_url;authorWrap.append(avatar);}else if(virusUsers.has(c.user_id)){const avatar=document.createElement("img");avatar.className="game-comment-avatar";avatar.alt="";avatar.src=virusAvatar;authorWrap.append(avatar);}else{const fallback=document.createElement("span");fallback.className="game-comment-avatar game-comment-avatar-fallback";fallback.textContent=(profile.username||"P").slice(0,1).toUpperCase();authorWrap.append(fallback);}const authorInfo=document.createElement("div");authorInfo.className="game-comment-author-info";const author=document.createElement("span");author.className="game-comment-author";author.textContent=profile.username||"ARCADE Player";if(roleClasses.includes(profile.role))author.classList.add("chat-name","chat-role-"+profile.role);authorInfo.append(author);authorWrap.append(authorInfo);const time=document.createElement("time");time.dateTime=c.created_at;time.textContent=new Date(c.created_at).toLocaleString([],{dateStyle:"medium",timeStyle:"short"});meta.append(authorWrap,time);const body=document.createElement("p");body.className="game-comment-content";body.textContent=c.content;card.append(meta,body);const actions=document.createElement("div");actions.className="game-comment-actions";
        if(currentUser&&currentUser.id!==c.user_id){const report=document.createElement("button");report.type="button";report.className="game-comment-action";report.textContent="⚑ REPORT COMMENT";report.addEventListener("click",async()=>{const reason=window.prompt("Why are you reporting this comment? (Maximum 300 characters.)");if(!reason?.trim())return;report.disabled=true;const {error:err}=await client.from("game_comment_reports").insert({comment_id:c.id,reporter_id:currentUser.id,game_id:String(gameId),game_name:String(gameName).slice(0,200),comment_content_snapshot:c.content,comment_author_id:c.user_id,comment_author_username_snapshot:(profileMap.get(c.user_id)?.username)||"ARCADE Player",reason:reason.trim().slice(0,300)});status.textContent=err?.code==="23505"?"You've already reported this comment.":err?"Couldn't submit the report. Please try again.":"Thanks. Your report was sent to the moderation team.";report.disabled=false;});actions.append(report);}
        if(currentUser&&currentUser.id===c.user_id){const del=document.createElement("button");del.type="button";del.className="game-comment-action";del.textContent="DELETE MY COMMENT";del.addEventListener("click",async()=>{if(!confirm("Delete your comment?"))return;del.disabled=true;const {error:err}=await client.from("game_comments").delete().eq("id",c.id).eq("user_id",currentUser.id);if(err){status.textContent="Couldn't delete the comment.";del.disabled=false;}else await loadComments();});actions.append(del);}
        if(actions.children.length)card.append(actions);list.append(card);
      });
    }
    await loadComments();
  }

  function startPlayTimer(client, gameId) {
    const accountKey = currentUser?.id ? "-user-" + currentUser.id : "";
    const visitorKey = "arcade-visitor-id" + accountKey;
    const countedKey = "arcade-play-counted-" + gameId + accountKey;
    let visitorId = null;
    try {
      visitorId = localStorage.getItem(visitorKey);
      if (!visitorId) {
        visitorId = crypto.randomUUID();
        localStorage.setItem(visitorKey, visitorId);
      }
      if (localStorage.getItem(countedKey) === "yes") return;
    } catch (error) {
      console.warn("Play tracking storage is unavailable:", error);
      return;
    }

    let activeMs = 0;
    let lastTick = Date.now();
    let saving = false;
    const timer = window.setInterval(async () => {
      const now = Date.now();
      if (document.visibilityState === "visible") activeMs += Math.max(0, Math.min(now - lastTick, 2000));
      lastTick = now;
      if (activeMs < 30000 || saving) return;

      saving = true;
      try {
        const payload = {
          game_id: Number(gameId),
          visitor_id: visitorId,
          user_id: currentUser?.id || null
        };
        if (!Number.isFinite(payload.game_id) || payload.game_id <= 0) {
          throw new Error("Invalid game ID; play could not be recorded.");
        }
        const { error } = await client.from("game_play_events").insert(payload);
        if (error && error.code !== "23505") throw error;
        try { localStorage.setItem(countedKey, "yes"); } catch (_) {}
        window.clearInterval(timer);
      } catch (error) {
        // Keep retrying while the player remains open. A temporary network
        // or database error should not permanently lose the popularity event.
        console.warn("Could not record game play yet; will retry:", error.message || error);
      } finally {
        saving = false;
      }
    }, 1000);

    document.addEventListener("visibilitychange", () => { lastTick = Date.now(); });
    window.addEventListener("pagehide", () => { window.clearInterval(timer); }, { once: true });
  }


  function startAccountActivityTracking(client) {
    if (!currentUser?.id) return;
    let pendingSeconds=0,sessionSeconds=0,lastTick=Date.now(),newSession=true,saving=false;
    const activityDate=()=>{const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");};
    const flush=async()=>{
      if(saving||pendingSeconds<=0)return;
      saving=true;
      const seconds=Math.min(45,pendingSeconds);
      const sessionTotal=sessionSeconds;
      try{
        const {error}=await client.rpc("record_arcade_activity",{
          p_activity_date:activityDate(),
          p_seconds:seconds,
          p_session_seconds:sessionTotal,
          p_new_session:newSession
        });
        if(error)throw error;
        pendingSeconds=Math.max(0,pendingSeconds-seconds);
        newSession=false;
      }catch(error){console.warn("Could not save your Arcade activity:",error.message||error);}
      finally{saving=false;}
    };
    const timer=window.setInterval(()=>{
      const now=Date.now(),elapsed=Math.max(0,Math.min(15,Math.floor((now-lastTick)/1000)));
      lastTick=now;
      if(document.visibilityState==="visible" && elapsed>0){
        pendingSeconds+=elapsed;sessionSeconds+=elapsed;
      }
      if(pendingSeconds>=15)flush();
    },15000);
    const onVisibility=()=>{lastTick=Date.now();if(document.visibilityState==="hidden")flush();};
    const onPageHide=()=>{window.clearInterval(timer);flush();};
    document.addEventListener("visibilitychange",onVisibility);
    window.addEventListener("pagehide",onPageHide,{once:true});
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
      } catch (_) {}
    }

    return { html: value };
  }

  function isSwfUrl(value) {
    if (typeof value !== "string" || !value.trim()) return false;
    try {
      return /\.swf$/i.test(new URL(value.trim(), location.href).pathname);
    } catch (_) {
      return false;
    }
  }

  function prepareRuffleHtml(swfUrl) {
    const safeUrl = JSON.stringify(swfUrl).replace(/</g, "\\u003c");
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <style>
    html,body,#ruffle-host{width:100%;height:100%;margin:0;overflow:hidden;background:#080b14}
    #ruffle-host{display:flex;align-items:center;justify-content:center}
    ruffle-player{display:block;width:100%;height:100%}
    #ruffle-error{display:none;max-width:680px;margin:24px;padding:20px;color:#fff;background:#251b24;border:1px solid #a65b72;border-radius:10px;font:14px/1.5 system-ui,sans-serif}
  </style>
  <script src="https://unpkg.com/@ruffle-rs/ruffle"></script>
</head>
<body>
  <div id="ruffle-host"></div>
  <div id="ruffle-error" role="alert">Ruffle couldn't load this SWF file. Check that the file is reachable, allows cross-origin requests, and is supported by Ruffle.</div>
  <script>
    window.RufflePlayer = window.RufflePlayer || {};
    window.RufflePlayer.config = { autoplay: "on", unmuteOverlay: "visible" };
    window.addEventListener("load", () => {
      try {
        const ruffle = window.RufflePlayer.newest();
        const player = ruffle.createPlayer();
        player.style.width = "100%";
        player.style.height = "100%";
        document.getElementById("ruffle-host").appendChild(player);
        player.ruffle().load(${safeUrl}).catch(error => {
          console.error("Ruffle could not load the SWF:", error);
          document.getElementById("ruffle-error").style.display = "block";
        });
      } catch (error) {
        console.error("Ruffle initialization failed:", error);
        document.getElementById("ruffle-error").style.display = "block";
      }
    });
  </script>
</body>
</html>`;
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

    if (/<html[\s>]/i.test(source)) return source;

    return "<!doctype html><html><head><meta charset=\"utf-8\"></head><body>" +
      source + "</body></html>";
  }

  // Opens the game in a new about:blank tab.
    async function openGameInNewTab() {
    if (!currentGame) return;

    // Open a blank tab directly from the button click.
    const newTab = window.open("about:blank", "_blank");

    if (!newTab) {
      alert("Pop-up blocked. Please allow pop-ups for this website.");
      return;
    }

    // Flash games are played through Ruffle rather than the browser's native SWF handling.
    if (currentGame.swf) {
      newTab.document.open();
      newTab.document.write(prepareRuffleHtml(currentGame.swf));
      newTab.document.close();
      return;
    }

    // HTML games
    if (currentGame.html && currentGame.html.trim()) {
      newTab.document.open();
      newTab.document.write(prepareHtml(currentGame.html));
      newTab.document.close();
      return;
    }

    // Link-backed HTML games are fetched and rendered inline in the new tab.
    if (currentGame.url && currentGame.url.trim()) {
      let gameUrl;
      try {
        gameUrl = new URL(currentGame.url);
      } catch (_) {
        newTab.close();
        alert("This game link is invalid.");
        return;
      }
      if (!["http:", "https:"].includes(gameUrl.protocol)) {
        newTab.close();
        alert("This game link is not supported.");
        return;
      }

      newTab.document.open();
      newTab.document.write("<!doctype html><title>Loading game...</title><p style='font:16px system-ui;padding:24px'>Loading game...</p>");
      newTab.document.close();
      try {
        const response = await fetch(gameUrl.href);
        if (!response.ok) throw new Error("HTTP " + response.status);
        const source = await response.text();
        newTab.document.open();
        newTab.document.write(prepareHtml(source));
        newTab.document.close();
      } catch (error) {
        console.error("Could not fetch game HTML:", error);
        newTab.document.body.textContent = "This game could not be loaded into the page. The host may block cross-origin requests.";
      }
    }
  }
  // These library entries use GitHub as the source of their game HTML.
  // Supabase continues to provide the game metadata, preview image, and Alfred messages.
  const GITHUB_GAME_FILES = {
    "36": "games-offline/elasticface.htm",
    "37": "games-offline/bitplanes.htm",
    "38": "games-offline/ovo2.html",
    "39": "games-offline/drawclimber.html",
    "40": "games-offline/idlebreakout.html",
    "41": "games-offline/johnnytrigger.html",
    "42": "games-offline/territorialio.html",
    "43": "games-offline/minesweeper.html",
    "44": "games-offline/Indev.html",
    "45": "games-offline/getontop.html",
    "46": "games-offline/wheeliebike.html",
    "47": "games-offline/pixelspeedrun.html"
  };

  async function loadGame(row) {
    const githubPath = GITHUB_GAME_FILES[String(row.id)];
    let html = "";
    let url = "";
    let swf = "";

    if (githubPath) {
      const githubUrl = "https://raw.githubusercontent.com/Thorgods1117/Noter-Reviewer/main/" +
        githubPath.split("/").map(encodeURIComponent).join("/");
      try {
        const response = await fetch(githubUrl, { cache: "no-store" });
        if (!response.ok) throw new Error("GitHub returned HTTP " + response.status);
        html = await response.text();
        if (!html.trim()) throw new Error("The GitHub game file is empty.");
      } catch (error) {
        console.error("Could not load game source from GitHub:", error);
        showError("This game's HTML could not be loaded from GitHub. Please try again later.");
        if (openTabButton) openTabButton.disabled = true;
        return;
      }
    } else {
      // Keep existing non-mapped game entries working until their GitHub
      // source files are assigned in the repository.
      const rawCode = field(row, [
        "Game Code HTML", "Game Code", "Game Code JSON", "Game URL", "URL",
        "game_code_html", "game_code", "gameCode", "code", "html", "url"
      ]);
      const payload = extractGamePayload(rawCode);
      html = payload.html || payload.htmlCode || payload.gameHtml || payload.content || "";
      url = payload.url || payload.src || payload.gameUrl || payload.iframeUrl || "";
      swf = field(row, ["game_swf_url", "Game SWF URL", "SWF URL", "swf_url"]) ||
        payload.swf || payload.swfUrl || payload.swf_url ||
        (isSwfUrl(url) ? url : "") ||
        (isSwfUrl(rawCode) ? rawCode : "");
    }

    currentGame = {
      html: typeof html === "string" ? html : "",
      url: typeof url === "string" ? url : "",
      swf: typeof swf === "string" ? swf.trim() : "",
      name: titleEl.textContent
    };

    if (openTabButton) {
      openTabButton.disabled = !(currentGame.html.trim() || currentGame.url.trim() || currentGame.swf);
    }

    loading.classList.remove("hidden");
    gameMessage.classList.add("hidden");

    frame.onload = () => loading.classList.add("hidden");
    frame.onerror = () => showError("The game preview could not be loaded. Try opening it in a new tab.");

    frame.setAttribute("allow", "fullscreen; autoplay; gamepad; clipboard-read; clipboard-write");

    if (currentGame.swf) {
      let swfUrl;
      try {
        swfUrl = new URL(currentGame.swf, location.href);
      } catch (_) {
        showError("The SWF source URL is invalid.");
        if (openTabButton) openTabButton.disabled = true;
        return;
      }
      if (!["http:", "https:"].includes(swfUrl.protocol) || !/\\.swf$/i.test(swfUrl.pathname)) {
        showError("The SWF source must be a valid HTTP or HTTPS URL ending in .swf.");
        if (openTabButton) openTabButton.disabled = true;
        return;
      }
      currentGame.swf = swfUrl.href;
      frame.removeAttribute("sandbox");
      frame.srcdoc = prepareRuffleHtml(currentGame.swf);
      return;
    }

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
        showError("The game URL is invalid.");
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

    showError("No game source was found for this game.");
    if (openTabButton) openTabButton.disabled = true;
  }

  async function init() {
    // Show Alfred immediately, even while Supabase is still loading.
    // A successful game lookup will replace this with the game-specific message.
    showRobot(null);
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
      supabaseClient = client;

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

      // Direct links to the OvO 2 experiment are restricted to tester accounts.
      if (String(id) === "38") {
        const { data: sessionData } = await client.auth.getSession();
        const user = sessionData?.session?.user;
        let role = "";
        if (user) {
          const { data: profile } = await client.from("profiles")
            .select("role").eq("id", user.id).maybeSingle();
          role = profile?.role || "";
        }
        if (role !== "tester") {
          showError("OvO 2 is currently available to tester accounts only.");
          if (openTabButton) openTabButton.disabled = true;
          return;
        }
      }

      const name = field(data, ["Name of Game", "name", "Name", "title", "game_name"]) || "Untitled game";
      const genre = field(data, ["Genre", "genre", "category"]) || "Other";

      titleEl.textContent = name;
      genreEl.textContent = genre;
      try {
        const key = "arcade-visited-games";
        const history = JSON.parse(localStorage.getItem(key) || "[]");
        const next = [{ id: String(id), name: String(name), visitedAt: new Date().toISOString() },
          ...history.filter((item) => String(item.id) !== String(id))].slice(0, 30);
        localStorage.setItem(key, JSON.stringify(next));
      } catch (_) {}
      document.title = `${name} — Arcade`;

      showRobot(getRandomPopupMessage(data));
      await setupFavorites(client, id);
      await setupGameVotes(client, id);
      setupGameReport(client, id, name);
      await setupGameComments(client, id, name);
      startPlayTimer(client, id);
      startAccountActivityTracking(client);
      loadGame(data);

    } catch (error) {
      console.error(error);
      showError(`Could not load this game: ${error.message || "Unknown error"}`);
    }
  }

  if (openTabButton) {
    openTabButton.addEventListener("click", openGameInNewTab);
  }

  init();
})();
