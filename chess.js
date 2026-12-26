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
  let opponentId = null;
  let matchRecordPromise = Promise.resolve();
  let aiDifficulty = "medium";
  let ratingSubmissionMatch = null;
  let arrowMarks = [];
  let redSquares = new Set();
  let premoveSquares = new Set();
  let arrowDrag = null;
  let recordedPly = 0;
  let hybridSquares = new Set();
  let pieceDrag = null;
  let suppressNextBoardClick = false;
  let queuedPremove = [];
  let capturedPieces = {w:[],b:[]};

  const glyphs = {
    wk:"♔", wq:"♕", wr:"♖", wb:"♗", wn:"♘", wp:"♙",
    bk:"♚", bq:"♛", br:"♜", bb:"♝", bn:"♞", bp:"♟"
  };
  const pieceValues = {p:100,n:320,b:335,r:500,q:900,k:20000};
  const dragStyle=document.createElement("style");
  dragStyle.textContent=".chess-drag-piece{position:fixed;z-index:2000;pointer-events:none;transform:translate(-50%,-55%);font-size:clamp(38px,7vw,68px);line-height:1;text-shadow:0 3px 8px #0009;filter:drop-shadow(0 2px 3px #0008)}.chess-square.is-selected{outline:3px solid #58c7ff;outline-offset:-4px}.chess-square.is-red-marked,.chess-square.is-premove-marked{background:#e53935!important;box-shadow:inset 0 0 0 3px #ff7777}";
  document.head.append(dragStyle);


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
    if (isCurrentSideCheckmated()) return colorName(game.turn() === "w" ? "b" : "w") + " wins by checkmate.";
    if (game.in_stalemate()) return "Draw by stalemate.";
    if (game.in_threefold_repetition()) return "Draw by threefold repetition.";
    if (game.insufficient_material()) return "Draw — insufficient material.";
    if (game.in_draw()) return "The game is a draw.";
    if (isCurrentSideInCheck()) return colorName(game.turn()) + " is in check.";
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
    const actions = overlay.querySelector(".chess-control-buttons");
    if (actions) {
      actions.querySelector(".chess-report-opponent")?.remove();
      if (mode === "online" && activeMatchId && opponentId && user) {
        const report = document.createElement("button");
        report.type = "button";
        report.className = "secondary-button chess-report-opponent";
        report.textContent = "REPORT OPPONENT";
        report.addEventListener("click", () => submitChessReport(activeMatchId,opponentId));
        actions.append(report);
      }
    }
  }
  async function submitChessReport(matchId = activeMatchId, reportedPlayerId = opponentId) {
    if (!client || !user || !matchId || !reportedPlayerId) return;
    const button = document.querySelector(".chess-report-opponent");
    if (button) button.disabled = true;
    const details = window.prompt("Briefly describe why you believe this game involved cheating (optional):") || "";
    const {error} = await client.from("arcade_chess_reports").insert({
      match_id:matchId, reporter_id:user.id, reported_player_id:reportedPlayerId,
      reason:"suspected_cheating", details:details.trim().slice(0,1500) || null
    });
    if (error) {
      if (button) { button.disabled = false; button.textContent = "REPORT FAILED — TRY AGAIN"; }
      console.warn("Chess report could not be submitted:",error.message);
      return;
    }
    if (button) { button.textContent = "REPORT SUBMITTED"; button.disabled = true; }
  }
  function finishIfNeeded() {
    if (!game || (!game.game_over() && !isCurrentSideCheckmated())) return false;
    clockEnabled = false;
    stopClock();
    const title = isCurrentSideCheckmated() ? "CHECKMATE" : game.in_stalemate() ? "STALEMATE" : "DRAW";
    showEndScreen(title, getGameStatus());
    $("chess-resign-button").disabled = true;
    if (mode === "online" && activeMatchId) verifyAndRateMatch(activeMatchId);
    return true;
  }
  async function verifyAndRateMatch(matchId) {
    if (!client || !user || ratingSubmissionMatch === matchId) return;
    ratingSubmissionMatch = matchId;
    try {
      let data=null, invokeError=null;
      for (let attempt=0; attempt<3; attempt++) {
        await new Promise(resolve => window.setTimeout(resolve, attempt===0 ? 1400 : 1100));
        await matchRecordPromise;
        const response = await client.functions.invoke("chess-result",{body:{match_id:matchId}});
        data=response.data; invokeError=response.error;
        if (!invokeError && !data?.error) break;
        if (!String(data?.error || invokeError?.message || "").toLowerCase().includes("incomplete")) break;
      }
      if (invokeError || data?.error) {
        console.warn("Chess rating was not changed:",invokeError?.message || data?.error);
        if (data?.error) setStatus(data.error);
        return;
      }
      if (data?.rated === false) {
        setStatus(data.reason || "This match was not rated.");
        return;
      }
      const {data:updated} = await client.from("profiles").select("chess_elo").eq("id",user.id).maybeSingle();
      if (updated) {
        profile.chess_elo = updated.chess_elo;
        renderOwnChessRating();
        const own = data?.white?.new === updated.chess_elo ? data.white : data?.black;
        if (own && own.new === updated.chess_elo) setStatus("Verified online result · Elo " + (own.change >= 0 ? "+" : "") + (own.new-own.old) + " · now " + updated.chess_elo + ".");
      }
    } catch(error) { console.warn("Chess rating verification failed:",error); }
  }
  function hasInfiniteChessElo(role) { return ["admin","owner"].includes(String(role || "").toLowerCase()); }
  function renderOwnChessRating() {
    const node=$("chess-elo-value");
    if(node) node.textContent = user && profile ? (hasInfiniteChessElo(profile.role) ? "∞" : Number(profile.chess_elo || 300).toLocaleString()) : "Sign in to get a rating";
    if(node && user && profile && hasInfiniteChessElo(profile.role)) node.title = "Infinite Elo — owner/admin account";
  }
  async function createMatchRecord(info) {
    if (!client || !user || !profile) return;
    const whiteIsMe = info.color === "w";
    const row = {
      id:info.matchId,
      white_player_id:whiteIsMe ? user.id : info.opponentId,
      black_player_id:whiteIsMe ? info.opponentId : user.id,
      white_username:whiteIsMe ? profile.username : info.opponentName,
      black_username:whiteIsMe ? info.opponentName : profile.username,
      time_control_minutes:[1,3,5,10].includes(Number(info.timeMinutes)) ? Number(info.timeMinutes) : 5
    };
    const {error} = await client.from("arcade_chess_matches").upsert(row,{onConflict:"id",ignoreDuplicates:true});
    if (error) throw error;
  }
  function queueMatchMove(move, from, to) {
    if (mode !== "online" || !activeMatchId || !user || !client) return;
    const ply = ++recordedPly;
    const row = {match_id:activeMatchId,ply,player_id:user.id,color:move.color,from_square:from,to_square:to,san:move.san,fen_after:game.fen(),hybrid_squares:[...hybridSquares]};
    matchRecordPromise = matchRecordPromise.then(async () => {
      const {error} = await client.from("arcade_chess_moves").insert(row);
      if (error) throw error;
    }).catch(error => console.warn("Chess move could not be saved for review:",error.message || error));
  }
  function updateMaterial() {
    if (!game) return;
    const order = {q:0,r:1,b:2,n:3,p:4};
    ["w","b"].forEach(color => {
      capturedPieces[color].sort((a,b)=>order[a.type]-order[b.type]);
      const target = $("captured-" + color);
      if (target) target.textContent = capturedPieces[color].map(piece=>glyphs[piece.color+piece.type]).join(" ") || "—";
      const points = capturedPieces[color].reduce((sum,piece)=>sum+({p:1,n:3,b:3,r:5,q:9}[piece.type]||0),0);
      const scoreTarget = $("captured-" + color + "-score");
      if (scoreTarget) scoreTarget.textContent = "+" + points;
    });
  }
  function updatePremoveButton() {
    const button=$("chess-clear-premove-button");
    if(button) button.disabled=queuedPremove.length===0;
  }
  function clearQueuedPremove(message="Premove cleared.") {
    queuedPremove=[];
    premoveSquares.clear();
    selectedSquare=null;
    legalMoves=[];
    updatePremoveButton();
    renderBoard();
    if(message)setStatus(message);
  }
  function updateLabels() {
    turnEl.textContent = getGameStatus();
    const fenFields=game.fen().split(" ");
    countEl.textContent = "Move " + (Number(fenFields[5]) || 1);
    if (game.game_over() || isCurrentSideCheckmated()) {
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

  function canUseOwnerTools() { return ["admin","owner","co-designer"].includes(String(profile?.role || "").toLowerCase()); }
  function displaySquareAtPoint(clientX,clientY) {
    const rect=boardEl.getBoundingClientRect();
    const col=Math.max(0,Math.min(7,Math.floor((clientX-rect.left)/rect.width*8)));
    const row=Math.max(0,Math.min(7,Math.floor((clientY-rect.top)/rect.height*8)));
    const logicalRow=myColor==="b"?7-row:row, logicalCol=myColor==="b"?7-col:col;
    return {square:squareName(logicalRow,logicalCol),x:col+0.5,y:row+0.5};
  }
  function displaySquareAtPointForSquare(square) {
    const file="abcdefgh".indexOf(square[0]), rank=8-Number(square[1]);
    if(file<0||!Number.isFinite(rank))return null;
    return myColor==="b"?{x:7-file+0.5,y:7-rank+0.5}:{x:file+0.5,y:rank+0.5};
  }
  function renderArrowOverlay() {
    const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
    svg.setAttribute("class","chess-arrow-overlay");svg.setAttribute("viewBox","0 0 8 8");svg.setAttribute("preserveAspectRatio","none");
    const defs=document.createElementNS(svg.namespaceURI,"defs"),marker=document.createElementNS(svg.namespaceURI,"marker");
    marker.setAttribute("id","chess-arrow-head");marker.setAttribute("markerWidth","5");marker.setAttribute("markerHeight","5");marker.setAttribute("refX","4");marker.setAttribute("refY","2.5");marker.setAttribute("orient","auto");
    const tip=document.createElementNS(svg.namespaceURI,"path");tip.setAttribute("d","M0,0 L5,2.5 L0,5 Z");tip.setAttribute("fill","#ffcf4a");tip.setAttribute("fill-opacity","0.55");marker.append(tip);defs.append(marker);svg.append(defs);
    const marks=arrowMarks.slice();
    marks.forEach(mark=>{const p=displaySquareAtPointForSquare(mark.from),q=displaySquareAtPointForSquare(mark.to);if(!p||!q)return;const dx=q.x-p.x,dy=q.y-p.y;const knight=(Math.abs(dx)===1&&Math.abs(dy)===2)||(Math.abs(dx)===2&&Math.abs(dy)===1);const shape=document.createElementNS(svg.namespaceURI,knight?"polyline":"line");if(knight){const elbow=Math.abs(dx)===1?{x:p.x,y:q.y}:{x:q.x,y:p.y};shape.setAttribute("points",p.x+","+p.y+" "+elbow.x+","+elbow.y+" "+q.x+","+q.y);}else{shape.setAttribute("x1",p.x);shape.setAttribute("y1",p.y);shape.setAttribute("x2",q.x);shape.setAttribute("y2",q.y);}shape.setAttribute("fill","none");shape.setAttribute("stroke","#ffcf4a");shape.setAttribute("stroke-opacity","0.55");shape.setAttribute("stroke-width","0.12");shape.setAttribute("stroke-linecap","round");shape.setAttribute("stroke-linejoin","round");shape.setAttribute("marker-end","url(#chess-arrow-head)");svg.append(shape);});
    boardEl.append(svg);
  }
  function fenWithBoard(board,turn,halfmove=0,fullmove=1) {
    const placement=board.map(rank=>{let encoded="",empty=0;rank.forEach(cell=>{if(!cell)empty++;else{if(empty){encoded+=empty;empty=0;}encoded+=cell.color==="w"?cell.type.toUpperCase():cell.type;}});if(empty)encoded+=empty;return encoded;}).join("/");
    return placement+" "+turn+" - - "+halfmove+" "+fullmove;
  }
  function showOwnerPromotionPicker(square) {
    const piece=game?.get(square);
    const promotionRank=piece?.color==="w"?"8":"1";
    if(!canUseOwnerTools()||!piece||piece.type!=="p"||piece.color!==myColor)return false;
    let overlay=$("chess-owner-promotion");
    if(!overlay){
      overlay=document.createElement("div");overlay.id="chess-owner-promotion";overlay.className="chess-promotion-overlay";
      const card=document.createElement("div");card.className="chess-promotion-card";
      const title=document.createElement("strong");title.textContent="OWNER PROMOTION";
      const close=document.createElement("button");close.type="button";close.className="chess-promotion-cancel";close.textContent="×";close.title="Cancel promotion";close.setAttribute("aria-label","Cancel promotion");close.addEventListener("click",()=>overlay.remove());
      const choices=document.createElement("div");choices.className="chess-promotion-choices";
      card.append(title,close,choices);overlay.append(card);document.body.append(overlay);
    }
    const choices=overlay.querySelector(".chess-promotion-choices");choices.replaceChildren();
    const onPromotionRank=square[1]===promotionRank;
    const options=[["q","Queen","♕"]];
    if(onPromotionRank)options.push(["h","Queen-Knight","♕♘"],["r","Rook","♖"],["b","Bishop","♗"],["n","Knight","♘"]);
    choices.dataset.square=square;
    options.forEach(([type,label,symbol])=>{
      const button=document.createElement("button");button.type="button";button.className="chess-promotion-choice";button.textContent=symbol;button.title=label;button.setAttribute("aria-label",label);
      button.addEventListener("click",()=>{overlay.remove();setOwnerPromotedPiece(square,type);});
      choices.append(button);
    });
    return true;
  }
  function setOwnerPromotedPiece(square,type) {
    const piece=game?.get(square);const promotionRank=piece?.color==="w"?"8":"1";
    if(!canUseOwnerTools()||!piece||piece.type!=="p"||piece.color!==myColor)return false;
    if(type!=="q"&&square[1]!==promotionRank)return false;
    const board=game.board(),row=8-Number(square[1]),col="abcdefgh".indexOf(square[0]);
    board[row][col]={type:type==="h"?"q":type,color:piece.color};
    const fields=game.fen().split(" "),updatedFen=fenWithBoard(board,fields[1],Number(fields[4])||0,Number(fields[5])||1);
    if(!game.load(updatedFen))return false;
    hybridSquares.delete(square);if(type==="h")hybridSquares.add(square);
    selectedSquare=null;legalMoves=[];lastMove=null;queuedPremove=[];premoveSquares.clear();updatePremoveButton();renderBoard();updateMaterial();
    setStatus("Owner tool: pawn promoted to "+(type==="h"?"Queen-Knight hybrid":({q:"queen",r:"rook",b:"bishop",n:"knight"}[type]))+".");
    if(mode==="online"&&matchChannel)matchChannel.send({type:"broadcast",event:"admin-promotion",payload:{by:user.id,fen:updatedFen,hybrids:[...hybridSquares]}});
    return true;
  }
  function promotePawnAnywhere(square) { return showOwnerPromotionPicker(square); }
  function createHybridSprite(color) {
    const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
    svg.setAttribute("class","hybrid-piece-sprite "+(color==="w"?"hybrid-white":"hybrid-black"));svg.setAttribute("viewBox","0 0 100 100");svg.setAttribute("role","img");svg.setAttribute("aria-label",(color==="w"?"White":"Black")+" Queen-knight hybrid");
    const text=document.createElementNS(svg.namespaceURI,"text");
    text.setAttribute("x","50");text.setAttribute("y","72");text.setAttribute("text-anchor","middle");
    text.setAttribute("font-size","68");text.setAttribute("font-family","serif");
    const fill=color==="w"?"#ffffff":"#171b24";
    const outline=color==="w"?"#252a35":"#f2f2f2";
    text.setAttribute("fill",fill);text.style.fill=fill;
    text.setAttribute("stroke",outline);text.style.stroke=outline;text.setAttribute("stroke-width","1.8");
    text.textContent=color==="w"?"♕♘":"♛♞";svg.append(text);return svg;
  }
  function sideInCheck(position,color,hybrids) {
    const fields=position.fen().split(" ");fields[1]=color;
    const probe=new ChessCtor();if(!probe.load(fields.join(" "))||probe.in_check())return true;
    let king=null;const board=position.board();
    for(let r=0;r<8;r++)for(let c=0;c<8;c++){const p=board[r][c];if(p?.type==="k"&&p.color===color)king="abcdefgh"[c]+(8-r);}
    if(!king)return true;
    const kf="abcdefgh".indexOf(king[0]),kr=Number(king[1]);
    for(const sq of hybrids||[]){const p=position.get(sq);if(!p||p.color===color)continue;
      const df=Math.abs("abcdefgh".indexOf(sq[0])-kf),dr=Math.abs(Number(sq[1])-kr);
      if((df===1&&dr===2)||(df===2&&dr===1))return true;
    }
    return false;
  }
  function isCurrentSideInCheck(){return !!game&&sideInCheck(game,game.turn(),hybridSquares);}
  function isCurrentSideCheckmated(){
    if(!game||!isCurrentSideInCheck())return false;
    const color=game.turn();
    for(const move of game.moves({verbose:true})){
      const test=new ChessCtor();if(!test.load(game.fen())||!test.move(move))continue;
      const hybrids=new Set(hybridSquares);if(hybrids.has(move.from)){hybrids.delete(move.from);hybrids.add(move.to);}
      if(!sideInCheck(test,color,hybrids))return false;
    }
    for(const from of hybridSquares){
      const p=game.get(from);if(!p||p.color!==color)continue;
      for(const target of hybridKnightTargets(from)){
        const board=game.board(),fr=8-Number(from[1]),fc="abcdefgh".indexOf(from[0]),tr=8-Number(target.to[1]),tc="abcdefgh".indexOf(target.to[0]);
        board[tr][tc]=board[fr][fc];board[fr][fc]=null;
        const placement=board.map(rank=>{let out="",empty=0;rank.forEach(cell=>{if(!cell)empty++;else{if(empty){out+=empty;empty=0;}out+=cell.color==="w"?cell.type.toUpperCase():cell.type;}});if(empty)out+=empty;return out;}).join("/");
        const fields=game.fen().split(" ");fields[0]=placement;fields[1]=color==="w"?"b":"w";
        const test=new ChessCtor();if(test.load(fields.join(" "))){const next=new Set(hybridSquares);next.delete(from);next.add(target.to);if(!sideInCheck(test,color,next))return false;}
      }
    }
    return true;
  }
  function hybridKnightTargets(square) {
    const file="abcdefgh".indexOf(square[0]),rank=Number(square[1]),targets=[];
    [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]].forEach(([df,dr])=>{
      const f=file+df,r=rank+dr;if(f<0||f>7||r<1||r>8)return;
      const target="abcdefgh"[f]+r,piece=game.get(target);
      if(!piece||piece.color!==game.turn())targets.push({from:square,to:target,hybridKnight:true});
    });
    return targets;
  }
  function makeHybridKnightMove(from,to) {
    const mover=game.turn(),board=game.board(),fromRow=8-Number(from[1]),fromCol="abcdefgh".indexOf(from[0]),toRow=8-Number(to[1]),toCol="abcdefgh".indexOf(to[0]);
    const moving=board[fromRow][fromCol],captured=board[toRow][toCol];
    if(!moving||!hybridSquares.has(from)||moving.color!==mover||captured?.type==="k")return null;
    board[fromRow][fromCol]=null;board[toRow][toCol]=moving;
    const fields=game.fen().split(" "),half=Number(fields[4])||0,full=Number(fields[5])||1;
    const nextHalf=(captured||moving.type==="p")?0:half+1,nextFull=mover==="b"?full+1:full;
    const candidate=fenWithBoard(board,mover,nextHalf,nextFull);
    const test=new ChessCtor();if(!test.load(candidate)||test.in_check())return null;
    const finalFen=fenWithBoard(board,mover==="w"?"b":"w",nextHalf,nextFull);
    if(!game.load(finalFen))return null;
    hybridSquares.delete(from);hybridSquares.add(to);
    return {color:mover,san:"QN"+to,from,to,captured:captured?.type||null};
  }
  function handleBoardContextDrag(event) {
    if(event.button!==2 || !game || !["ai","online"].includes(mode))return;
    event.preventDefault();
    const point=displaySquareAtPoint(event.clientX,event.clientY);
    arrowDrag={from:point.square,to:point};
    renderArrowOverlay();
  }
  function finishBoardContextDrag(event) {
    if(!arrowDrag || !game || !["ai","online"].includes(mode))return;
    const end=displaySquareAtPoint(event.clientX,event.clientY),start=arrowDrag.from;
    arrowDrag=null;
    if(start===end.square){
      const piece=game?.get(start);
      if(piece?.type==="p"&&piece.color===myColor&&canUseOwnerTools()){
        promotePawnAnywhere(start);
      }else{
        if(redSquares.has(start))redSquares.delete(start);else redSquares.add(start);
      }
    }else{
      const i=arrowMarks.findIndex(a=>a.from===start&&a.to===end.square);
      if(i>=0)arrowMarks.splice(i,1);else arrowMarks.push({from:start,to:end.square});
    }
    renderBoard();
  }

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
        if (redSquares.has(square)) button.classList.add("is-red-marked");
        if (premoveSquares.has(square)) button.classList.add("is-premove-marked");
        if (movesBySquare.has(square)) button.classList.add(piece ? "legal-capture" : "legal-target");
        if (lastMove && (lastMove.from === square || lastMove.to === square)) button.classList.add("last-move");
        if (checkedKing === square) button.classList.add("king-in-check");
        if (piece) {
          const span = document.createElement("span");
          span.className = "chess-piece " + (piece.color === "w" ? "white-piece" : "black-piece");
          if(hybridSquares.has(square)) { span.classList.add("hybrid-piece");span.append(createHybridSprite(piece.color)); }
          else span.textContent = glyphs[piece.color + piece.type];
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
        button.addEventListener("click", () => {if(suppressNextBoardClick){suppressNextBoardClick=false;return;}redSquares.clear();arrowMarks=[];handleSquare(square);});
        button.addEventListener("pointerdown",event=>{
          if(event.button===2){handleBoardContextDrag(event);return;}
          if(event.button!==0)return;
          redSquares.clear();arrowMarks=[];
          // If a piece is already selected and this square is one of its legal
          // destinations, let the normal click handler complete the move.
          if(selectedSquare && legalMoves.some(move=>move.to===square))return;
          // During the opponent turn, do not re-render on pointerdown.
          // The click handler must receive the click so it can select a piece
          // and then queue the chosen premove destination.
          if(mode==="online" && game.turn()!==myColor)return;
          if(!piece||piece.color!==myColor||!isMyTurn()){renderBoard();return;}
          pieceDrag={from:square,ghost:null};
          selectedSquare=square;
          legalMoves=(mode==="online"&&game.turn()!==myColor)?getPremoveMoves(square):game.moves({square,verbose:true});
          if(hybridSquares.has(square)&&game.turn()===myColor)legalMoves.push(...hybridKnightTargets(square));
          if(arrowMarks.length)arrowMarks=[];
          renderBoard();
          const ghost=document.createElement("div");
          ghost.className="chess-drag-piece";
          ghost.textContent=hybridSquares.has(square)?(piece.color==="w"?"♕♘":"♛♞"):glyphs[piece.color+piece.type];
          ghost.style.left=event.clientX+"px";ghost.style.top=event.clientY+"px";
          document.body.append(ghost);pieceDrag.ghost=ghost;
          event.preventDefault();
        });
        button.addEventListener("contextmenu",event=>event.preventDefault());
        boardEl.append(button);
      }
    }
    renderArrowOverlay();
    updateLabels();
  }
  function beginNewGame(nextMode) {
    if (matchChannel) { client.removeChannel(matchChannel); matchChannel = null; }
    opponentId=null;
    matchRecordPromise=Promise.resolve();
    stopClock();
    clockEnabled = false;
    clockRemaining = {w:0,b:0};
    activeMatchId = null;
    mode = nextMode;
    arrowMarks=[]; redSquares=new Set(); arrowDrag=null; recordedPly=0; hybridSquares=new Set();
    capturedPieces={w:[],b:[]}; queuedPremove=[]; premoveSquares.clear(); updatePremoveButton();
    pieceDrag?.ghost?.remove();pieceDrag=null;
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
  function getPremoveMoves(square) {
    if (!game || mode !== "online" || game.turn() === myColor) return [];
    const fields=game.fen().split(" ");
    fields[1]=myColor;
    const position=new ChessCtor();
    if(!position.load(fields.join(" "))) return [];
    return position.moves({square,verbose:true});
  }
  function refreshPremoveHighlights() {
    premoveSquares = new Set();
    queuedPremove.forEach(item => { premoveSquares.add(item.from); premoveSquares.add(item.to); });
    updatePremoveButton();
  }
  function runQueuedPremove() {
    if(!queuedPremove.length || mode!=="online" || game.game_over() || isCurrentSideCheckmated() || game.turn()!==myColor) return;
    const queued=queuedPremove[0];
    const legal=game.moves({square:queued.from,verbose:true});
    const move=legal.find(candidate=>candidate.to===queued.to);
    if(move) {
      queuedPremove.shift();
      refreshPremoveHighlights();
      if(move.promotion) makeMove(queued.from,queued.to,"q");
      else makeMove(queued.from,queued.to);
      renderBoard();
      if(queuedPremove.length) setStatus("Premove played. "+queuedPremove.length+" premove(s) remain queued.");
    } else {
      queuedPremove.shift();
      refreshPremoveHighlights();
      selectedSquare=null;legalMoves=[];renderBoard();
      setStatus("A premove was cancelled because it is no longer legal. "+queuedPremove.length+" remain queued.");
    }
  }
  function handleSquare(square) {
    if (!game || game.game_over() || isCurrentSideCheckmated()) return;
    const piece = game.get(square);
    if(mode==="online" && game.turn()!==myColor) {
      if(selectedSquare && legalMoves.some(move=>move.to===square)) {
        if(queuedPremove.length>=8) {
          setStatus("You can only queue up to 8 premoves at a time. Clear a premove before adding another.");
          return;
        }
        queuedPremove.push({from:selectedSquare,to:square});
        selectedSquare=null;legalMoves=[];
        refreshPremoveHighlights();renderBoard();
        setStatus("Premove queued ("+queuedPremove.length+"/8). Use CLEAR PREMOVE to remove all queued premoves.");
        return;
      }
      if(piece && piece.color===myColor) {
        selectedSquare=square;
        legalMoves=getPremoveMoves(square);
      } else {
        selectedSquare=null;legalMoves=[];
      }
      renderBoard();
      return;
    }
    if(!isMyTurn()) return;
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
      if(hybridSquares.has(square)) legalMoves.push(...hybridKnightTargets(square));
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
    const promotionTypes=["q","n","r","b"];
    if(canUseOwnerTools()&&color===myColor)promotionTypes.push("h");
    promotionTypes.forEach(type => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "chess-promotion-choice";
      button.textContent = type==="h"?(color==="w"?"♕♘":"♛♞"):glyphs[color+type];
      button.setAttribute("aria-label",({q:"Queen",n:"Knight",r:"Rook",b:"Bishop",h:"Queen-Knight hybrid"})[type]);
      button.title = ({q:"Queen",n:"Knight",r:"Rook",b:"Bishop",h:"Queen-Knight hybrid"})[type];
      button.addEventListener("click",() => {
        const pending = promotionPending;
        promotionPending = null;
        overlay.remove();
        if (pending) makeMove(pending.from,pending.to,type==="h"?"q":type,type==="h");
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
  function makeMove(from, to, promotion = "q", promoteHybrid = false) {
    if (mode === "online" && clockEnabled) {
      const mover = game.turn();
      consumeClock(mover);
      if (clockRemaining[mover] <= 0) { flagFall(mover); return; }
    }
    const wasHybrid=hybridSquares.has(from);
    const customKnight=wasHybrid && !game.moves({square:from,verbose:true}).some(candidate=>candidate.to===to);
    const move=customKnight ? makeHybridKnightMove(from,to) : game.move({from,to,promotion});
    if (!move) return;
    if(promoteHybrid){hybridSquares.add(to);move.san="Q♘"+to;}
    if(wasHybrid && !customKnight){hybridSquares.delete(from);hybridSquares.add(to);}
    if(move.captured)capturedPieces[move.color].push({type:move.captured,color:move.color==="w"?"b":"w"});
    updateMaterial();
    lastMove = {from, to};
    selectedSquare = null;
    legalMoves = [];
    renderBoard();
    updateMaterial();
    if (mode === "online" && matchChannel) {
      queueMatchMove(move,from,to);
      if (clockEnabled) startClock(game.turn());
      matchChannel.send({type:"broadcast",event:"move",payload:{
        fen:game.fen(),by:user.id,from,to,san:move.san,hybrids:[...hybridSquares],
        clocks:{w:clockRemaining.w,b:clockRemaining.b},clockStartedAt,capturedPieces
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
    if (aiDifficulty === "beginner") {
      const chosen = moves[Math.floor(Math.random() * moves.length)];
      game.move(chosen);
      lastMove = {from:chosen.from,to:chosen.to};
      aiThinking = false;
      renderBoard(); updateMaterial(); finishIfNeeded();
      return;
    }
    const searchDepth = ({easy:1,medium:2,hard:3,expert:3})[aiDifficulty] || 2;
    let best = -Infinity;
    let choices = [];
    for (const move of moves) {
      game.move(move);
      const score = searchChessPosition(searchDepth, -Infinity, Infinity, computerColor);
      game.undo();
      const adjusted = score + (aiDifficulty === "expert" ? 0 : Math.random() * (aiDifficulty === "easy" ? 80 : aiDifficulty === "hard" ? 4 : 0.8));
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
      const infiniteElo = hasInfiniteChessElo(p.role);
      found.set(p.userId, {id:p.userId,username:String(p.username || "Player"),role:String(p.role || ""),chessElo:infiniteElo ? "∞" : (Number(p.chessElo)||300)});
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
      const info=document.createElement("span"); info.className="chess-player-name"; info.textContent=player.username + " · " + (player.chessElo === "∞" ? "∞" : player.chessElo.toLocaleString()) + " Elo";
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
    opponentId=info.opponentId;
    opponentName=info.opponentName;
    matchRecordPromise=createMatchRecord(info).catch(error=>{console.warn("Chess match could not be saved:",error.message || error);});
    const timeMinutes=[1,3,5,10].includes(Number(info.timeMinutes))?Number(info.timeMinutes):5;
    clockEnabled=true;
    clockRemaining={w:timeMinutes*60000,b:timeMinutes*60000};
    clockRunningColor=null; clockStartedAt=0;
    renderClocks();
    game=new ChessCtor();
    arrowMarks=[]; arrowDrag=null; recordedPly=0; hybridSquares=new Set(); capturedPieces={w:[],b:[]}; updateMaterial();
    selectedSquare=null; legalMoves=[]; lastMove=null; aiThinking=false; queuedPremove=[]; premoveSquares.clear(); updatePremoveButton();
    opponentEl.textContent="VS " + opponentName.toUpperCase() + " · " + timeMinutes + " MIN · YOU ARE " + colorName(myColor).toUpperCase();
    setConnection("ONLINE MATCH");
    onlineStatus.textContent="Connected to your " + timeMinutes + "-minute match with " + opponentName + ".";
    matchChannel=client.channel("arcade-chess-match-"+info.matchId);
    matchChannel.on("broadcast",{event:"admin-promotion"},payload=>{
      const data=payload.payload;
      if(data?.by===opponentId&&activeMatchId===info.matchId&&typeof data.fen==="string"){const adjusted=new ChessCtor();if(adjusted.load(data.fen)){game=adjusted;hybridSquares=new Set(Array.isArray(data.hybrids)?data.hybrids:[]);selectedSquare=null;legalMoves=[];lastMove=null;renderBoard();updateMaterial();setStatus("An owner/admin adjusted a pawn promotion in this match.");}}
    }).on("broadcast",{event:"move"},payload=>{
      const data=payload.payload;
      if (!data || data.by===user.id || activeMatchId!==info.matchId) return;
      const next=new ChessCtor();
      if (next.load(data.fen)) {
        game=next; recordedPly++; hybridSquares=new Set(Array.isArray(data.hybrids)?data.hybrids:[]);
        if(data.capturedPieces&&typeof data.capturedPieces==="object")capturedPieces={w:Array.isArray(data.capturedPieces.w)?data.capturedPieces.w:[],b:Array.isArray(data.capturedPieces.b)?data.capturedPieces.b:[]};
        lastMove={from:data.from,to:data.to}; selectedSquare=null; legalMoves=[];
        if (data.clocks && clockEnabled) {
          clockRemaining={w:Number(data.clocks.w)||0,b:Number(data.clocks.b)||0};
          startClock(game.turn(),Number(data.clockStartedAt)||Date.now());
        }
        renderBoard(); updateMaterial(); finishIfNeeded(); runQueuedPremove();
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

  async function buildChessReviewPanel() {
    const sidebar=document.querySelector(".chess-sidebar");
    if (!sidebar || $("chess-admin-review")) return;
    const card=document.createElement("section");
    card.id="chess-admin-review";
    card.className="chess-side-card";
    const title=document.createElement("p"); title.className="eyebrow"; title.textContent="ADMIN · CHESS REPORT REVIEW";
    const refresh=document.createElement("button"); refresh.type="button"; refresh.className="secondary-button"; refresh.textContent="REFRESH REPORTS";
    const list=document.createElement("div"); list.className="chess-player-list";
    refresh.addEventListener("click",()=>loadChessReports(list));
    card.append(title,refresh,list); sidebar.prepend(card);
    await loadChessReports(list);
  }
  async function loadChessReports(list) {
    list.replaceChildren();
    const loading=document.createElement("p"); loading.className="chess-empty"; loading.textContent="Loading reports…"; list.append(loading);
    const {data,error}=await client.from("arcade_chess_reports")
      .select("id,match_id,reporter_id,reported_player_id,reason,details,created_at,status")
      .in("status",["pending","reviewing"]).order("created_at",{ascending:false}).limit(50);
    list.replaceChildren();
    if(error) { const p=document.createElement("p"); p.className="chess-empty"; p.textContent="Could not load reports."; list.append(p); console.warn(error); return; }
    if(!data?.length) { const p=document.createElement("p"); p.className="chess-empty"; p.textContent="No pending Chess reports."; list.append(p); return; }
    data.forEach(report=>{
      const row=document.createElement("div"); row.className="chess-player-row";
      const info=document.createElement("span"); info.className="chess-player-name";
      info.textContent="Reported game · "+new Date(report.created_at).toLocaleString();
      const button=document.createElement("button"); button.type="button"; button.className="secondary-button"; button.textContent="REPLAY";
      button.addEventListener("click",()=>openChessReplay(report));
      row.append(info,button); list.append(row);
    });
  }
  async function openChessReplay(report) {
    const [{data:match,error:matchError},{data:moves,error:movesError}] = await Promise.all([
      client.from("arcade_chess_matches").select("*").eq("id",report.match_id).maybeSingle(),
      client.from("arcade_chess_moves").select("ply,color,from_square,to_square,san,fen_after,hybrid_squares,played_at").eq("match_id",report.match_id).order("ply",{ascending:true})
    ]);
    if(matchError || movesError || !match) { setStatus("Could not load this game's replay."); return; }
    const overlay=document.createElement("div"); overlay.className="chess-replay-overlay";
    const card=document.createElement("section"); card.className="chess-replay-card";
    const heading=document.createElement("h2"); heading.textContent=match.white_username+" vs "+match.black_username;
    const subtitle=document.createElement("p"); subtitle.textContent="Reported by a player · "+new Date(report.created_at).toLocaleString();
    const details=document.createElement("p"); details.textContent=report.details || "No additional report details were provided.";
    const board=document.createElement("div"); board.className="chess-replay-board";
    const moveLabel=document.createElement("p"); moveLabel.className="chess-replay-move";
    const controls=document.createElement("div"); controls.className="chess-control-buttons";
    const previous=document.createElement("button"); previous.type="button"; previous.className="secondary-button"; previous.textContent="← PREVIOUS";
    const next=document.createElement("button"); next.type="button"; next.className="secondary-button"; next.textContent="NEXT →";
    const close=document.createElement("button"); close.type="button"; close.className="secondary-button"; close.textContent="CLOSE";
    controls.append(previous,moveLabel,next,close); card.append(heading,subtitle,details,board,controls); overlay.append(card); document.body.append(overlay);
    const positions=[{fen:new ChessCtor().fen(),hybrid_squares:[],label:"Starting position"},...moves.map(m=>({fen:m.fen_after,hybrid_squares:m.hybrid_squares||[],label:"Move "+m.ply+" · "+(m.color==="w"?"White":"Black")+" · "+m.san}))];
    let index=0;
    function draw() {
      const replayGame=new ChessCtor();
      if(!replayGame.load(positions[index].fen)) { moveLabel.textContent="Could not read this position."; return; }
      board.replaceChildren();
      const cells=replayGame.board();
      const symbols={wk:"♔",wq:"♕",wr:"♖",wb:"♗",wn:"♘",wp:"♙",bk:"♚",bq:"♛",br:"♜",bb:"♝",bn:"♞",bp:"♟"};
      cells.forEach((rank,r)=>rank.forEach((piece,c)=>{
        const cell=document.createElement("div"); cell.className="chess-replay-square "+((r+c)%2?"dark-square":"light-square");
        if(piece) { const span=document.createElement("span"); span.className="chess-piece "+(piece.color==="w"?"white-piece":"black-piece"); const square=squareName(r,c); const isHybrid=(positions[index].hybrid_squares||[]).includes(square); if(isHybrid){span.classList.add("hybrid-piece");span.append(createHybridSprite(piece.color));}else span.textContent=symbols[piece.color+piece.type]; cell.append(span); }
        board.append(cell);
      }));
      moveLabel.textContent=(index+1)+" / "+positions.length+" · "+positions[index].label;
      previous.disabled=index===0; next.disabled=index===positions.length-1;
    }
    previous.addEventListener("click",()=>{index=Math.max(0,index-1);draw();});
    next.addEventListener("click",()=>{index=Math.min(positions.length-1,index+1);draw();});
    close.addEventListener("click",()=>overlay.remove());
    overlay.addEventListener("click",event=>{if(event.target===overlay)overlay.remove();});
    draw();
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
    const {data:row,error} = await client.from("profiles").select("id,username,is_profile_public,role,chess_elo").eq("id",user.id).maybeSingle();
    if(error || !row) {
      onlineStatus.textContent="Your Arcade profile could not be loaded. Try refreshing.";
      return;
    }
    profile=row;
    renderOwnChessRating();
    if (["admin","owner"].includes(String(profile.role || "").toLowerCase())) buildChessReviewPanel();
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
          await lobby.track({userId:user.id,username:profile.username,chessElo:profile.chess_elo||300,role:profile.role,isPublic:profile.is_profile_public===true,joinedAt:new Date().toISOString()});
          onlineStatus.textContent=profile.is_profile_public ? "You're in the Chess room. Other public players can challenge you." : "You're in Chess, but your profile is private, so you won't appear in the player list.";
          renderPlayers();
        } else if(status==="CHANNEL_ERROR"||status==="TIMED_OUT") {
          onlineStatus.textContent="Could not connect to the live Chess room. Refresh to retry.";
        }
      });
  }
  function init() {
    document.addEventListener("pointermove",event=>{
      if(!pieceDrag)return;
      if(pieceDrag.ghost){pieceDrag.ghost.style.left=event.clientX+"px";pieceDrag.ghost.style.top=event.clientY+"px";}
    });
    document.addEventListener("pointerup",event=>{
      if(arrowDrag && event.button===2){finishBoardContextDrag(event);return;}
      if(event.button!==0||!pieceDrag)return;
      const drag=pieceDrag;pieceDrag=null;
      const target=document.elementFromPoint(event.clientX,event.clientY)?.closest?.("#chess-board [data-square]");
      drag.ghost?.remove();
      suppressNextBoardClick=true;
      window.setTimeout(()=>{suppressNextBoardClick=false;},0);
      if(arrowMarks.length)arrowMarks=[];
      if(target&&target.dataset.square===drag.from){
        selectedSquare=drag.from;
        renderBoard();
      }else if(target&&target.dataset.square!==drag.from&&legalMoves.some(move=>move.to===target.dataset.square)){
        handleSquare(target.dataset.square);
      }else{
        selectedSquare=null;legalMoves=[];renderBoard();
      }
    });
    document.addEventListener("contextmenu",event=>{if(event.target?.closest?.("#chess-board"))event.preventDefault();});
    const difficultySelect=$("chess-ai-difficulty");
    difficultySelect?.addEventListener("change",()=>{aiDifficulty=difficultySelect.value;const labels={beginner:"~400 Elo · 1–3 sec per move",easy:"~800 Elo · 2–5 sec per move",medium:"~1200 Elo · 3–8 sec per move",hard:"~1600 Elo · 5–12 sec per move",expert:"~2000 Elo · 8–20 sec per move"};const note=$("chess-ai-estimate");if(note)note.textContent=labels[aiDifficulty]||labels.medium;});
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
    $("chess-clear-premove-button")?.addEventListener("click",()=>clearQueuedPremove("Premove removed."));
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
