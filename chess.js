(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const boardEl = $("chess-board");
  const statusEl = $("chess-status");
  const turnEl = $("chess-turn-label");
  const countEl = $("chess-move-count");
  const opponentEl = $("chess-opponent-label");
  const connectionEl = $("chess-connection");
  const onlineStatus = $("chess-online-status");
  const playerList = $("chess-player-list");
  const inviteCard = $("chess-invite-card");
  const ChessCtor = window.Chess;

  let game = null;
  let selectedSquare = null;
  let legalMoves = [];
  let mode = "none";
  let myColor = "w";
  let client = null;
  let user = null;
  let profile = null;
  let lobby = null;
  let matchChannel = null;
  let activeMatchId = null;
  let pendingInvite = null;
  let outgoingChallenge = null;
  let opponentName = "";
  let aiThinking = false;
  let lastMove = null;
  let resultShown = false;
  let clockRemaining = {w:0,b:0};
  let clockRunningColor = null;
  let clockStartedAt = 0;
  let clockInterval = null;
  let clockEnabled = false;
  let promotionPending = null;

  const glyphs = {
    wk:"♔", wq:"♕", wr:"♖", wb:"♗", wn:"♘", wp:"♙",
    bk:"♚", bq:"♛", br:"♜", bb:"♝", bn:"♞", bp:"♟"
  };
  const pieceValues = {p:100,n:320,b:335,r:500,q:900,k:20000};

  function setStatus(text) { statusEl.textContent = text; }
  function clockText(ms) {
    const seconds = Math.ceil(Math.max(0, ms) / 1000);
    return String(Math.floor(seconds / 60)).padStart(2,"0") + ":" + String(seconds % 60).padStart(2,"0");
  }
  function currentClockValue(color) {
    let value = clockRemaining[color] || 0;
    if (clockEnabled && clockRunningColor === color && clockStartedAt) value -= Date.now() - clockStartedAt;
    return Math.max(0,value);
  }
  function renderClocks() {
    ["w","b"].forEach(color => {
      const node = $("chess-clock-" + (color === "w" ? "white" : "black"));
      if (!node) return;
      const value = currentClockValue(color);
      node.textContent = clockEnabled ? clockText(value) : "--:--";
      const box = node.closest(".chess-clock");
      box?.classList.toggle("is-active",clockEnabled && clockRunningColor === color);
      box?.classList.toggle("is-low",clockEnabled && value <= 10000);
    });
  }
  function consumeClock(color) {
    if (!clockEnabled || clockRunningColor !== color || !clockStartedAt) return;
    clockRemaining[color] = currentClockValue(color);
    clockStartedAt = Date.now();
    renderClocks();
  }
  function startClock(color, startedAt = Date.now()) {
    if (!clockEnabled) return;
    if (clockInterval) clearInterval(clockInterval);
    clockRunningColor = color;
    clockStartedAt = Number(startedAt) || Date.now();
    renderClocks();
    clockInterval = window.setInterval(() => {
      renderClocks();
      if (currentClockValue(clockRunningColor) <= 0) flagFall(clockRunningColor);
    },200);
  }
  function stopClock() {
    if (clockInterval) clearInterval(clockInterval);
    clockInterval = null;
    if (clockEnabled && clockRunningColor) consumeClock(clockRunningColor);
    clockRunningColor = null;
    clockStartedAt = 0;
    renderClocks();
  }
  function flagFall(color) {
    if (!clockEnabled || !color) return;
    clockRemaining[color] = 0;
    clockEnabled = false;
    if (clockInterval) clearInterval(clockInterval);
    clockInterval = null;
    clockRunningColor = null;
    clockStartedAt = 0;
    const message = colorName(color === "w" ? "b" : "w") + " wins on time.";
    setStatus(message);
    showEndScreen("TIME EXPIRED",message);
    setConnection("MATCH ENDED");
    $("chess-resign-button").disabled = true;
    if (mode === "online" && matchChannel && user) {
      matchChannel.send({type:"broadcast",event:"time-expired",payload:{by:user.id,loserColor:color}});
    }
    activeMatchId = null;
    mode = "none";
    renderClocks();
  }
  async function recordChessPlay() {
    if (!client) return;
    try {
      let visitorId = localStorage.getItem("arcade-original-visitor-id");
      if (!visitorId) {
        visitorId = crypto.randomUUID();
        localStorage.setItem("arcade-original-visitor-id",visitorId);
      }
      const {error} = await client.from("arcade_original_play_events").upsert({
        game_slug:"chess",visitor_id:visitorId,user_id:user?.id || null
      },{onConflict:"game_slug,visitor_id",ignoreDuplicates:true});
      if (error) console.warn("Could not record Chess popularity:",error.message);
    } catch(error) {
      console.warn("Could not record Chess popularity:",error);
    }
  }

  function setConnection(text, good = true) {
    connectionEl.textContent = text;
    connectionEl.classList.toggle("is-offline", !good);
  }
  function activeColor() { return game.turn(); }
  function colorName(color) { return color === "w" ? "White" : "Black"; }
  function isMyTurn() {
    if (mode === "ai") return game.turn() === myColor && !aiThinking;
    if (mode === "online") return game.turn() === myColor && !aiThinking;
    return false;
  }
  function getGameStatus() {
    if (game.in_checkmate()) return colorName(game.turn() === "w" ? "b" : "w") + " wins by checkmate.";
    if (game.in_stalemate()) return "Draw by stalemate.";
    if (game.in_threefold_repetition()) return "Draw by threefold repetition.";
    if (game.insufficient_material()) return "Draw — insufficient material.";
    if (game.in_draw()) return "The game is a draw.";
    if (game.in_check()) return colorName(game.turn()) + " is in check.";
    return colorName(game.turn()) + " to move.";
  }
  function showEndScreen(title, message) {
    if (resultShown) return;
    resultShown = true;
    const overlay = $("chess-result-overlay");
    if (!overlay) return;
    $("chess-result-title").textContent = title;
    $("chess-result-message").textContent = message;
    overlay.classList.remove("hidden");
    overlay.setAttribute("aria-hidden", "false");
  }
  function finishIfNeeded() {
    if (!game || !game.game_over()) return false;
    clockEnabled = false;
    stopClock();
    const title = game.in_checkmate() ? "CHECKMATE" : game.in_stalemate() ? "STALEMATE" : "DRAW";
    showEndScreen(title, getGameStatus());
    $("chess-resign-button").disabled = true;
    return true;
  }
  function updateMaterial() {
    if (!game) return;
    const captured = {w: [], b: []};
    game.history({verbose:true}).forEach(move => { if (move.captured) captured[move.color].push({type:move.captured,color:move.color==="w"?"b":"w"}); });
    const order = {q:0,r:1,b:2,n:3,p:4};
    const symbols = {p:"♟",n:"♞",b:"♝",r:"♜",q:"♛"};
    ["w","b"].forEach(color => {
      captured[color].sort((a,b)=>order[a.type]-order[b.type]);
      const target = $("captured-" + color);
      if (target) target.textContent = captured[color].map(piece=>glyphs[piece.color+piece.type]).join(" ") || "—";
      const points = captured[color].reduce((sum,piece)=>sum+({p:1,n:3,b:3,r:5,q:9}[piece.type]||0),0);
      const scoreTarget = $("captured-" + color + "-score");
      if (scoreTarget) scoreTarget.textContent = "+" + points;
    });
  }
  function updateLabels() {
    turnEl.textContent = getGameStatus();
    countEl.textContent = "Move " + (Math.floor((game.history().length + 1) / 2) + 1);
    if (game.game_over()) {
      setStatus(getGameStatus());
      $("chess-resign-button").disabled = true;
    } else {
      $("chess-resign-button").disabled = mode !== "online" && mode !== "ai";
      if (mode === "ai") setStatus(game.turn() === myColor ? "Your turn — " + colorName(myColor) + "." : "Computer is thinking...");
      else if (mode === "online") setStatus(game.turn() === myColor ? "Your turn." : opponentName + " is thinking...");
      else setStatus("Choose a game mode to begin.");
    }
  }
  function squareName(row, col) { return "abcdefgh"[col] + (8 - row); }
  function renderBoard() {
    if (!game) return;
    boardEl.replaceChildren();
    const board = game.board();
    let checkedKing = null;
    if (game.in_check()) {
      for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 8; col++) {
          const piece = board[row][col];
          if (piece && piece.type === "k" && piece.color === game.turn()) checkedKing = squareName(row, col);
        }
      }
    }
    const movesBySquare = new Set(legalMoves.map(move => move.to));
    for (let displayRow = 0; displayRow < 8; displayRow++) {
      for (let displayCol = 0; displayCol < 8; displayCol++) {
        const row = myColor === "b" ? 7 - displayRow : displayRow;
        const col = myColor === "b" ? 7 - displayCol : displayCol;
        const square = squareName(row, col);
        const piece = board[row][col];
        const button = document.createElement("button");
        button.type = "button";
        button.className = "chess-square " + ((row + col) % 2 ? "dark-square" : "light-square");
        button.dataset.square = square;
        button.setAttribute("aria-label", square + (piece ? " " + colorName(piece.color) + " " + piece.type : ""));
        if (selectedSquare === square) button.classList.add("is-selected");
        if (movesBySquare.has(square)) button.classList.add(piece ? "legal-capture" : "legal-target");
        if (lastMove && (lastMove.from === square || lastMove.to === square)) button.classList.add("last-move");
        if (checkedKing === square) button.classList.add("king-in-check");
        if (piece) {
          const span = document.createElement("span");
          span.className = "chess-piece " + (piece.color === "w" ? "white-piece" : "black-piece");
          span.textContent = glyphs[piece.color + piece.type];
          span.setAttribute("aria-hidden", "true");
          button.append(span);
        }
        if (displayCol === 0) {
          const rank = document.createElement("span");
          rank.className = "chess-coordinate rank-coordinate";
          rank.textContent = String(8 - row);
          button.append(rank);
        }
        if (displayRow === 7) {
          const file = document.createElement("span");
          file.className = "chess-coordinate file-coordinate";
          file.textContent = "abcdefgh"[col];
          button.append(file);
        }
        button.addEventListener("click", () => handleSquare(square));
        boardEl.append(button);
      }
    }
    updateLabels();
  }
  function beginNewGame(nextMode) {
    if (matchChannel) { client.removeChannel(matchChannel); matchChannel = null; }
    stopClock();
    clockEnabled = false;
    clockRemaining = {w:0,b:0};
    activeMatchId = null;
    mode = nextMode;
    myColor = nextMode === "ai" ? (Math.random() < 0.5 ? "w" : "b") : "w";
    opponentName = nextMode === "ai" ? "Computer" : "";
    game = new ChessCtor();
    updateMaterial();
    renderClocks();
    selectedSquare = null;
    legalMoves = [];
    lastMove = null;
    resultShown = false;
    $("chess-result-overlay")?.classList.add("hidden");
    $("chess-result-overlay")?.setAttribute("aria-hidden", "true");
    aiThinking = false;
    opponentEl.textContent = nextMode === "ai" ? "VS COMPUTER · YOU ARE " + colorName(myColor).toUpperCase() : "LOCAL GAME";
    setConnection(nextMode === "ai" ? "AI READY" : "READY");
    renderBoard();
    if (nextMode === "ai" && myColor === "b") { aiThinking = true; renderBoard(); window.setTimeout(makeComputerMove, 450); }
  }
  function handleSquare(square) {
    if (!game || game.game_over() || !isMyTurn()) return;
    const piece = game.get(square);
    if (selectedSquare) {
      const candidates = legalMoves.filter(move => move.to === square);
      if (candidates.length) {
        if (candidates.some(move => move.promotion)) {
          showPromotionPicker(selectedSquare, square, game.turn());
          return;
        }
        makeMove(selectedSquare, square);
        return;
      }
    }
    if (piece && piece.color === game.turn() && piece.color === myColor) {
      selectedSquare = square;
      legalMoves = game.moves({square, verbose:true});
    } else {
      selectedSquare = null;
      legalMoves = [];
    }
    renderBoard();
  }
  function showPromotionPicker(from, to, color) {
    promotionPending = {from,to};
    let overlay = $("chess-promotion-overlay");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "chess-promotion-overlay";
      overlay.className = "chess-promotion-overlay";
      overlay.setAttribute("role","dialog");
      overlay.setAttribute("aria-modal","true");
      overlay.setAttribute("aria-label","Choose a promotion piece");
      const card = document.createElement("div");
      card.className = "chess-promotion-card";
      const title = document.createElement("strong");
      title.textContent = "PROMOTE YOUR PAWN";
      const choices = document.createElement("div");
      choices.className = "chess-promotion-choices";
      card.append(title,choices);
      overlay.append(card);
      document.body.append(overlay);
    }
    const choices = overlay.querySelector(".chess-promotion-choices");
    choices.replaceChildren();
    ["q","n","r","b"].forEach(type => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "chess-promotion-choice";
      button.textContent = glyphs[color+type];
      button.setAttribute("aria-label",({q:"Queen",n:"Knight",r:"Rook",b:"Bishop"})[type]);
      button.title = ({q:"Queen",n:"Knight",r:"Rook",b:"Bishop"})[type];
      button.addEventListener("click",() => {
        const pending = promotionPending;
        promotionPending = null;
        overlay.remove();
        if (pending) makeMove(pending.from,pending.to,type);
      });
      choices.append(button);
    });
    overlay.addEventListener("click",event => {
      if (event.target === overlay) {
        overlay.remove();
        promotionPending = null;
      }
    },{once:true});
    document.body.append(overlay);
    choices.querySelector("button")?.focus();
  }
  function makeMove(from, to, promotion = "q") {
    if (mode === "online" && clockEnabled) {
      const mover = game.turn();
      consumeClock(mover);
      if (clockRemaining[mover] <= 0) { flagFall(mover); return; }
    }
    const move = game.move({from, to, promotion});
    if (!move) return;
    lastMove = {from, to};
    selectedSquare = null;
    legalMoves = [];
    renderBoard();
    updateMaterial();
    if (mode === "online" && matchChannel) {
      if (clockEnabled) startClock(game.turn());
      matchChannel.send({type:"broadcast",event:"move",payload:{
        fen:game.fen(),by:user.id,from,to,san:move.san,
        clocks:{w:clockRemaining.w,b:clockRemaining.b},clockStartedAt
      }});
    }
    if (game.game_over()) {
      setStatus(getGameStatus());
      finishIfNeeded();
      if (mode === "online" && matchChannel) matchChannel.send({type:"broadcast",event:"finished",payload:{by:user.id,result:getGameStatus()}});
      return;
    }
    if (mode === "ai" && game.turn() !== myColor) {
      aiThinking = true;
      renderBoard();
      window.setTimeout(makeComputerMove, 450);
    }
  }
  function makeComputerMove() {
    if (mode !== "ai" || !game || game.game_over()) { aiThinking = false; return; }
    const computerColor = myColor === "w" ? "b" : "w";
    const moves = game.moves({verbose:true});
    if (!moves.length) { aiThinking = false; renderBoard(); return; }
    let best = -Infinity;
    let choices = [];
    for (const move of moves) {
      game.move(move);
      const score = searchChessPosition(2, -Infinity, Infinity, computerColor);
      game.undo();
      const adjusted = score + (Math.random() * 0.8);
      if (adjusted > best) { best = adjusted; choices = [move]; }
      else if (Math.abs(adjusted - best) < 0.15) choices.push(move);
    }
    const chosen = choices[Math.floor(Math.random() * choices.length)] || moves[0];
    game.move(chosen);
    lastMove = {from:chosen.from,to:chosen.to};
    aiThinking = false;
    renderBoard();
    updateMaterial();
    finishIfNeeded();
  }
  function searchChessPosition(depth, alpha, beta, computerColor) {
    if (game.in_checkmate()) return game.turn() === computerColor ? -100000-depth : 100000+depth;
    if (game.in_draw() || game.in_stalemate() || game.in_threefold_repetition() || game.insufficient_material()) return 0;
    if (depth <= 0) return evaluateChessPosition(computerColor);
    const moves = game.moves({verbose:true});
    if (!moves.length) return evaluateChessPosition(computerColor);
    const maximizing = game.turn() === computerColor;
    let best = maximizing ? -Infinity : Infinity;
    for (const move of moves) {
      game.move(move);
      const score = searchChessPosition(depth-1,alpha,beta,computerColor);
      game.undo();
      if (maximizing) {
        best = Math.max(best,score);
        alpha = Math.max(alpha,best);
      } else {
        best = Math.min(best,score);
        beta = Math.min(beta,best);
      }
      if (beta <= alpha) break;
    }
    return best;
  }
  function evaluateChessPosition(computerColor) {
    let score = 0;
    const board = game.board();
    for (let r=0;r<8;r++) for(let c=0;c<8;c++) {
      const p=board[r][c]; if(!p) continue;
      const sign = p.color === computerColor ? 1 : -1;
      const value = pieceValues[p.type] || 0;
      const center = 3.5-(Math.abs(3.5-r)+Math.abs(3.5-c))/2;
      let positional = center * (p.type==="p"?7:p.type==="n"||p.type==="b"?9:p.type==="q"?3:1);
      if (p.type === "p") positional += (p.color === "w" ? 6-r : r-1) * 3;
      score += sign * (value + positional);
    }
    if (game.in_check()) score += game.turn() === computerColor ? -28 : 28;
    return score;
  }
  function flattenPresence() {
    if (!lobby) return [];
    const state = lobby.presenceState();
    const found = new Map();
    Object.values(state).flat().forEach(p => {
      if (!p || !p.userId || p.userId === user?.id || p.isPublic !== true) return;
      found.set(p.userId, {id:p.userId,username:String(p.username || "Player")});
    });
    return [...found.values()].sort((a,b)=>a.username.localeCompare(b.username));
  }
  function renderPlayers() {
    if (!user) return;
    const players = flattenPresence();
    playerList.replaceChildren();
    if (!players.length) {
      const empty=document.createElement("p"); empty.className="chess-empty"; empty.textContent="No other public players are in Chess right now.";
      playerList.append(empty); return;
    }
    players.forEach(player => {
      const row=document.createElement("div"); row.className="chess-player-row";
      const info=document.createElement("span"); info.className="chess-player-name"; info.textContent=player.username;
      const controls=document.createElement("div"); controls.className="chess-challenge-controls";
      const timeSelect=document.createElement("select"); timeSelect.className="chess-time-select"; timeSelect.setAttribute("aria-label","Choose game time control");
      [1,3,5,10].forEach(minutes=>{const option=document.createElement("option");option.value=String(minutes);option.textContent=minutes+" min";timeSelect.append(option);});
      const button=document.createElement("button"); button.type="button"; button.className="secondary-button chess-challenge-button"; button.textContent="CHALLENGE";
      button.addEventListener("click",()=>sendChallenge(player,Number(timeSelect.value)));
      controls.append(timeSelect,button); row.append(info,controls); playerList.append(row);
    });
  }
  async function sendChallenge(player, timeMinutes = 5) {
    if (!lobby || !user) { onlineStatus.textContent="Sign in to challenge another player."; return; }
    if (mode === "online" && activeMatchId) { onlineStatus.textContent="Finish your current online game first."; return; }
    const challengeId = crypto.randomUUID();
    const challengerColor = Math.random() < 0.5 ? "w" : "b";
    outgoingChallenge = {challengeId, targetId:player.id, targetName:player.username, timeMinutes, color:challengerColor};
    onlineStatus.textContent = "Sent a " + timeMinutes + "-minute challenge to " + player.username + ". Waiting for them to accept...";
    const {error} = await lobby.send({type:"broadcast",event:"challenge",payload:{
      challengeId,targetId:player.id,fromId:user.id,fromName:profile.username,timeMinutes,challengerColor
    }});
    if (error) { outgoingChallenge=null; onlineStatus.textContent="Could not send the challenge. Try again."; }
  }
  function showInvite(payload) {
    if (mode === "online" && activeMatchId) return;
    pendingInvite = payload;
    const minutes = [1,3,5,10].includes(Number(payload.timeMinutes)) ? Number(payload.timeMinutes) : 5;
    payload.timeMinutes = minutes;
    $("chess-invite-text").textContent = payload.fromName + " challenged you to a " + minutes + "-minute game of Chess.";
    inviteCard.classList.remove("hidden");
    onlineStatus.textContent = "You have a new challenge.";
  }
  async function respondToChallenge(accepted) {
    if (!pendingInvite || !lobby) return;
    const invite = pendingInvite;
    pendingInvite = null;
    inviteCard.classList.add("hidden");
    await lobby.send({type:"broadcast",event:"challenge-response",payload:{
      challengeId:invite.challengeId,fromId:user.id,targetId:invite.fromId,accepted,challengerColor:invite.challengerColor
    }});
    if (accepted) beginOnlineMatch({matchId:invite.challengeId, opponentId:invite.fromId, opponentName:invite.fromName, color:invite.challengerColor==="b"?"w":"b", timeMinutes:invite.timeMinutes});
    else onlineStatus.textContent="Challenge declined.";
  }
  async function beginOnlineMatch(info) {
    if (!user || !client) return;
    if (matchChannel) { await client.removeChannel(matchChannel); matchChannel=null; }
    activeMatchId=info.matchId;
    mode="online";
    myColor=info.color;
    opponentName=info.opponentName;
    const timeMinutes=[1,3,5,10].includes(Number(info.timeMinutes))?Number(info.timeMinutes):5;
    clockEnabled=true;
    clockRemaining={w:timeMinutes*60000,b:timeMinutes*60000};
    clockRunningColor=null; clockStartedAt=0;
    renderClocks();
    game=new ChessCtor();
    selectedSquare=null; legalMoves=[]; lastMove=null; aiThinking=false;
    opponentEl.textContent="VS " + opponentName.toUpperCase() + " · " + timeMinutes + " MIN · YOU ARE " + colorName(myColor).toUpperCase();
    setConnection("ONLINE MATCH");
    onlineStatus.textContent="Connected to your " + timeMinutes + "-minute match with " + opponentName + ".";
    matchChannel=client.channel("arcade-chess-match-"+info.matchId);
    matchChannel.on("broadcast",{event:"move"},payload=>{
      const data=payload.payload;
      if (!data || data.by===user.id || activeMatchId!==info.matchId) return;
      const next=new ChessCtor();
      if (next.load(data.fen)) {
        game=next; lastMove={from:data.from,to:data.to}; selectedSquare=null; legalMoves=[];
        if (data.clocks && clockEnabled) {
          clockRemaining={w:Number(data.clocks.w)||0,b:Number(data.clocks.b)||0};
          startClock(game.turn(),Number(data.clockStartedAt)||Date.now());
        }
        renderBoard(); updateMaterial(); finishIfNeeded();
      }
    }).on("broadcast",{event:"time-expired"},payload=>{
      const data=payload.payload;
      if (data?.by!==user.id && activeMatchId===info.matchId) {
        clockEnabled=false; stopClock();
        const winner=colorName(data?.loserColor==="w"?"b":"w");
        const message=winner+" wins on time.";
        setStatus(message); showEndScreen("TIME EXPIRED",message);
        setConnection("MATCH ENDED"); activeMatchId=null; mode="none";
        $("chess-resign-button").disabled=true;
      }
    }).on("broadcast",{event:"finished"},payload=>{
      if (payload.payload?.by!==user.id) { setStatus(payload.payload?.result || "The game has ended."); finishIfNeeded(); }
    }).on("broadcast",{event:"resigned"},payload=>{
      if (payload.payload?.by!==user.id) { setStatus(opponentName+" resigned. You win!"); showEndScreen("OPPONENT RESIGNED",opponentName+" resigned. You win!"); setConnection("MATCH ENDED"); activeMatchId=null; mode="none"; $("chess-resign-button").disabled=true; }
    }).subscribe(status=>{
      if(status==="SUBSCRIBED") { setConnection("ONLINE MATCH"); if(!clockRunningColor) startClock("w"); renderBoard(); }
      if(status==="CHANNEL_ERROR"||status==="TIMED_OUT") setConnection("CONNECTION LOST",false);
    });
    $("chess-resign-button").disabled=false;
    renderBoard();
  }
  async function setupRealtime() {
    const {data:sessionData} = await client.auth.getSession();
    user = sessionData?.session?.user || null;
    recordChessPlay();
    if (!user) {
      onlineStatus.textContent="Sign in to see other players and send challenges. You can still play the computer.";
      setConnection("AI AVAILABLE");
      return;
    }
    const {data:row,error} = await client.from("profiles").select("id,username,is_profile_public").eq("id",user.id).maybeSingle();
    if(error || !row) {
      onlineStatus.textContent="Your Arcade profile could not be loaded. Try refreshing.";
      return;
    }
    profile=row;
    onlineStatus.textContent="Connecting to the Chess room...";
    lobby=client.channel("arcade-chess-lobby");
    lobby.on("presence",{event:"sync"},renderPlayers)
      .on("broadcast",{event:"challenge"},payload=>{
        const p=payload.payload;
        if(p?.targetId===user.id && p.fromId!==user.id) showInvite(p);
      })
      .on("broadcast",{event:"challenge-response"},payload=>{
        const p=payload.payload;
        if(!outgoingChallenge || p?.challengeId!==outgoingChallenge.challengeId || p.targetId!==user.id) return;
        if(p.accepted) {
          const info={matchId:p.challengeId,opponentId:p.fromId,opponentName:outgoingChallenge.targetName,color:outgoingChallenge.color,timeMinutes:outgoingChallenge.timeMinutes};
          outgoingChallenge=null;
          beginOnlineMatch(info);
        } else {
          onlineStatus.textContent=outgoingChallenge.targetName+" declined the challenge.";
          outgoingChallenge=null;
        }
      })
      .subscribe(async status=>{
        if(status==="SUBSCRIBED") {
          await lobby.track({userId:user.id,username:profile.username,isPublic:profile.is_profile_public===true,joinedAt:new Date().toISOString()});
          onlineStatus.textContent=profile.is_profile_public ? "You're in the Chess room. Other public players can challenge you." : "You're in Chess, but your profile is private, so you won't appear in the player list.";
          renderPlayers();
        } else if(status==="CHANNEL_ERROR"||status==="TIMED_OUT") {
          onlineStatus.textContent="Could not connect to the live Chess room. Refresh to retry.";
        }
      });
  }
  function init() {
    if (!ChessCtor) { setStatus("Chess engine could not load. Refresh the page to try again."); setConnection("ENGINE ERROR",false); return; }
    beginNewGame("none");
    $("play-ai-button").addEventListener("click",()=>{
      if(mode==="online" && activeMatchId && !game.game_over()) {
        setStatus("Finish or resign from your online match before starting a computer game.");
        return;
      }
      beginNewGame("ai");
    });
    $("chess-new-button").addEventListener("click",()=>{
      if(mode==="online" && activeMatchId && !game.game_over()) { setStatus("Use Resign to end an online match before starting another."); return; }
      beginNewGame("ai");
    });
    $("chess-result-new-button").addEventListener("click",()=>{ $("chess-result-overlay").classList.add("hidden"); beginNewGame("ai"); });
    $("chess-result-close-button").addEventListener("click",()=>{ $("chess-result-overlay").classList.add("hidden"); });
    $("chess-accept-button").addEventListener("click",()=>respondToChallenge(true));
    $("chess-decline-button").addEventListener("click",()=>respondToChallenge(false));
    $("chess-resign-button").addEventListener("click",async()=>{
      if(mode==="online" && matchChannel && user) {
        await matchChannel.send({type:"broadcast",event:"resigned",payload:{by:user.id}});
        clockEnabled=false; stopClock();
        setStatus("You resigned. "+opponentName+" wins.");
        showEndScreen("YOU RESIGNED", "You resigned. "+opponentName+" wins.");
        setConnection("MATCH ENDED");
        $("chess-resign-button").disabled=true;
        activeMatchId=null;
        mode="none";
      } else if(mode==="ai" && game && !game.game_over()) {
        aiThinking=false;
        setStatus("You resigned. The computer wins.");
        showEndScreen("YOU RESIGNED", "You resigned. The computer wins.");
        setConnection("GAME ENDED");
        $("chess-resign-button").disabled=true;
        mode="none";
      }
    });
    const cfg=window.SUPABASE_CONFIG||{};
    if(window.supabase && cfg.url && cfg.anonKey) {
      client=window.supabase.createClient(cfg.url,cfg.anonKey);
      setupRealtime().catch(error=>{console.error(error);onlineStatus.textContent="Could not connect to the online Chess room.";});
    } else {
      onlineStatus.textContent="Online play is unavailable because Arcade account services are not configured.";
    }
    window.addEventListener("beforeunload",()=>{
      if(lobby) lobby.untrack();
      if(clockInterval) clearInterval(clockInterval);
      if(matchChannel && client) client.removeChannel(matchChannel);
    });
  }
  init();
})();
