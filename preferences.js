(() => {
  "use strict";
  const PREF_KEY = "arcade-preferences-v1";
  const defaults = { font: "space", fontScale: 100, sounds: true, uiSounds: true, notificationSound: "chime", notificationVolume: 100, alfredEnabled: true };
  const fonts = {
    space: "'Space Grotesk', sans-serif",
    arial: "Arial, Helvetica, sans-serif",
    verdana: "Verdana, Geneva, sans-serif",
    trebuchet: "'Trebuchet MS', sans-serif",
    georgia: "Georgia, serif",
    system: "system-ui, sans-serif"
  };
  function getPreferences() {
    try { return { ...defaults, ...JSON.parse(localStorage.getItem(PREF_KEY) || "{}") }; }
    catch (_) { return { ...defaults }; }
  }
  function savePreferences(prefs) {
    try { localStorage.setItem(PREF_KEY, JSON.stringify({ ...defaults, ...prefs })); } catch (_) {}
  }
  function applyPreferences() {
    const p = getPreferences();
    document.documentElement.style.setProperty("--arcade-font-family", fonts[p.font] || fonts.space);
    document.documentElement.style.setProperty("--arcade-font-scale", String(Math.min(130, Math.max(80, Number(p.fontScale) || 100)) / 100));

  }
  function applyGlowForRole(role){
    const root=document.documentElement;
    root.classList.remove("has-personal-glow");
    root.style.removeProperty("--personal-glow-one");
    root.style.removeProperty("--personal-glow-two");
    if(role!=="special")return;
    try{
      const glow=JSON.parse(localStorage.getItem("arcade-glow-colors")||"{}");
      if(/^#[0-9a-f]{6}$/i.test(glow.one||"")&&/^#[0-9a-f]{6}$/i.test(glow.two||"")){
        root.style.setProperty("--personal-glow-one",glow.one);
        root.style.setProperty("--personal-glow-two",glow.two);
        root.classList.add("has-personal-glow");
      }
    }catch(_){}
  }
  function checkGlowRole(){
    const cfg=window.SUPABASE_CONFIG||{};
    if(!window.supabase||!cfg.url||!cfg.anonKey){applyGlowForRole(null);return;}
    const client=window.supabase.createClient(cfg.url,cfg.anonKey);
    const update=async session=>{
      if(!session?.user){applyGlowForRole(null);return;}
      const {data}=await client.from("profiles").select("role").eq("id",session.user.id).maybeSingle();
      applyGlowForRole(data?.role);
    };
    client.auth.getSession().then(({data})=>update(data?.session||null));
    client.auth.onAuthStateChange((_event,session)=>update(session));
  }
  let audioContext = null;
  function tone(frequency, duration, delay, type = "sine", volume = 0.035, volumeScale = 1) {
    if (!getPreferences().sounds) return;
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      audioContext ||= new Audio();
      if (audioContext.state === "suspended") audioContext.resume();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, audioContext.currentTime + delay);
      gain.gain.setValueAtTime(0.0001, audioContext.currentTime + delay);
      gain.gain.exponentialRampToValueAtTime(volume * Math.max(0, Math.min(1, volumeScale)), audioContext.currentTime + delay + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioContext.currentTime + delay + duration);
      oscillator.connect(gain); gain.connect(audioContext.destination);
      oscillator.start(audioContext.currentTime + delay);
      oscillator.stop(audioContext.currentTime + delay + duration + 0.02);
    } catch (_) {}
  }
  function playNotificationSound() {
    if (!getPreferences().sounds) return;
    const preferences = getPreferences();
    const type = preferences.notificationSound;
    const volume = Math.max(0, Math.min(100, Number(preferences.notificationVolume ?? 100))) / 100;
    if (volume === 0) return;
    if (type === "pop") tone(520, .11, 0, "sine", .025, volume);
    else if (type === "arcade") { tone(660, .08, 0, "square", .018, volume); tone(990, .09, .09, "square", .018, volume); }
    else if (type === "bell") { tone(880, .22, 0, "sine", .03, volume); tone(1320, .28, .04, "sine", .018, volume); }
    else { tone(660, .16, 0, "sine", .025, volume); tone(880, .2, .13, "sine", .025, volume); }
  }
  function playUiSound() {
    const p = getPreferences();
    if (!p.sounds || !p.uiSounds) return;
    tone(460, .055, 0, "sine", .014);
  }
  applyPreferences();
  checkGlowRole();

  // Account-based Virus Effect: cosmetic only, applied across ARCADE pages.
  const virusStyle = document.createElement("style");
  virusStyle.id = "arcade-virus-effect-style";
  virusStyle.textContent = `
    /* Blue/pink virus text glitches with intermittent character corruption. */
    html.arcade-virus-active body :is(h1,h2,h3,h4,h5,h6,p,a,button,label,span,li,td,th,strong,em,small,summary,legend,figcaption,blockquote,dt,dd) {
      color:#d82b75 !important;
      text-shadow:none;
      animation:arcade-virus-text-glitch 2.6s steps(1,end) infinite;
    }
    html.arcade-virus-active body :is(input,textarea,select) {
      color:#d82b75 !important;
      caret-color:#d82b75;
      text-shadow:none;
      animation:arcade-virus-text-glitch 2.6s steps(1,end) infinite;
    }
    @keyframes arcade-virus-text-glitch {
      0%,48%,76%,100% { transform:translate(0,0) skew(0deg); text-shadow:none; }
      49% { transform:translate(-1px,-.5px) skew(-1deg); text-shadow:-2px 1px #42bfff,2px -1px #ff5ca8; }
      52% { transform:translate(1px,.5px) skew(1deg); text-shadow:2px -1px #ff5ca8,-2px 1px #42bfff; }
      55% { transform:translate(-.5px,1px) skew(-1.5deg); text-shadow:-2px 1px #ff77bd,2px -1px #69caff; }
      59% { transform:translate(1px,-.5px) skew(1deg); text-shadow:2px -1px #ff5ca8,-2px 1px #42bfff; }
      63% { transform:translate(-.5px,.5px) skew(-.5deg); text-shadow:-1px 1px #ff9bd0,1px -1px #a5e3ff; }
      68%,75% { transform:translate(0,0) skew(0deg); text-shadow:none; }
    }
    /* Full-width horizontal red scanlines, like the reference site's sweeping interface lines. */
    html.arcade-virus-active body::before {
      content:"";position:fixed;inset:0;z-index:99989;pointer-events:none;
      opacity:.24;
      background:
        repeating-linear-gradient(0deg,rgba(255,38,65,.30) 0 1px,transparent 1px 6px),
        repeating-linear-gradient(0deg,rgba(70,205,255,.22) 0 1px,transparent 1px 12px);
      background-size:100% 28px,100% 28px;
      animation:arcade-virus-horizontal-lines 2.8s linear infinite;
    }
    @keyframes arcade-virus-horizontal-lines {
      from { background-position:0 0; }
      to { background-position:0 28px; }
    }
    /* Keep the Explore action distinct and readable against the red text. */
    html.arcade-virus-active body a.hero-button {
      background:linear-gradient(145deg,#ffe4e6,#ffc2c8) !important;
      color:#8f1725 !important;
      border:1px solid #ff8993 !important;
      box-shadow:0 5px 18px rgba(220,38,58,.16);
    }
    html.arcade-virus-active body a.hero-button span { color:#8f1725 !important; }
    html.arcade-virus-active body a.hero-button:hover {
      background:linear-gradient(145deg,#fff0f1,#ffd0d4) !important;
    }
    /* A soft, brighter horizontal sweep passes down the screen. */
    html.arcade-virus-active body::after {
      content:"";position:fixed;left:0;right:0;top:-18vh;height:18vh;
      z-index:99990;pointer-events:none;opacity:.16;
      background:linear-gradient(180deg,transparent,rgba(255,82,170,.22),transparent);
      animation:arcade-virus-sweep 5.5s linear infinite;
    }
    @keyframes arcade-virus-sweep {
      from { transform:translateY(0); }
      to { transform:translateY(125vh); }
    }
    @media(prefers-reduced-motion:reduce) {
      html.arcade-virus-active body :is(h1,h2,h3,h4,h5,h6,p,a,button,label,span,li,td,th,strong,em,small,summary,legend,figcaption,blockquote,dt,dd),
      html.arcade-virus-active body :is(input,textarea,select),
      html.arcade-virus-active body::before,
      html.arcade-virus-active body::after { animation:none; }
    }
  `;
  /* Cipher-like visual noise: decorative only, not actual encryption or data processing. */
  const virusCodeLayer = document.createElement("div");
  virusCodeLayer.id = "arcade-virus-code-layer";
  virusCodeLayer.setAttribute("aria-hidden", "true");
  virusCodeLayer.innerHTML = Array.from({length: 12}, (_, i) => {
    const chars = "01ABCDEF#$%&@<>/\\\\";
    const code = Array.from({length: 34 + (i % 5) * 7}, () => chars[Math.floor(Math.random() * chars.length)]).join("");
    return '<span class="arcade-virus-code-row">' + code + '</span>';
  }).join("");
  const virusExtraStyle = document.createElement("style");
  virusExtraStyle.textContent = `
    #arcade-virus-code-layer { position:fixed; inset:0; z-index:99988; overflow:hidden; pointer-events:none; opacity:0; visibility:hidden; mix-blend-mode:screen; }
    html.arcade-virus-active #arcade-virus-code-layer { opacity:.52; visibility:visible; }
    .arcade-virus-code-row { position:absolute; left:0; white-space:nowrap; color:#4bbcff; font:600 10px/1.4 ui-monospace,monospace; letter-spacing:3px; text-shadow:0 0 7px #ff4fa3; opacity:0; animation:arcade-virus-code-drift 7s linear infinite; }
    .arcade-virus-code-row:nth-child(1){top:8%;animation-delay:-1s}.arcade-virus-code-row:nth-child(2){top:17%;animation-delay:-5s}.arcade-virus-code-row:nth-child(3){top:26%;animation-delay:-2.5s}.arcade-virus-code-row:nth-child(4){top:35%;animation-delay:-6s}.arcade-virus-code-row:nth-child(5){top:44%;animation-delay:-3s}.arcade-virus-code-row:nth-child(6){top:53%;animation-delay:-1.8s}.arcade-virus-code-row:nth-child(7){top:62%;animation-delay:-4.4s}.arcade-virus-code-row:nth-child(8){top:71%;animation-delay:-2s}.arcade-virus-code-row:nth-child(9){top:80%;animation-delay:-5.5s}.arcade-virus-code-row:nth-child(10){top:89%;animation-delay:-3.6s}.arcade-virus-code-row:nth-child(11){top:95%;animation-delay:-.8s}.arcade-virus-code-row:nth-child(12){top:4%;animation-delay:-4.9s}
    @keyframes arcade-virus-code-drift { 0%{transform:translateX(-18%);opacity:0} 12%{opacity:.75} 88%{opacity:.5} 100%{transform:translateX(18%);opacity:0} }
  `;
  // Rare display-dropout chips: brief irregular pieces of the page vanish, then return.
  const virusChipLayer=document.createElement("div");
  virusChipLayer.id="arcade-virus-chip-layer";
  virusChipLayer.setAttribute("aria-hidden","true");
  virusChipLayer.innerHTML=Array.from({length:5},(_,i)=>{
    const left=5+Math.random()*82,top=7+Math.random()*78;
    const width=12+Math.random()*13,height=9+Math.random()*10;
    const duration=24+Math.random()*18,delay=-(Math.random()*duration);
    return '<i class="arcade-virus-chip" style="left:'+left+'%;top:'+top+'%;width:'+width+'vw;height:'+height+'vh;animation-duration:'+duration+'s;animation-delay:'+delay+'s"></i>';
  }).join("");
  const virusChipStyle=document.createElement("style");
  virusChipStyle.textContent=`
    #arcade-virus-chip-layer{position:fixed;inset:0;z-index:99991;pointer-events:none;overflow:hidden;visibility:hidden}
    html.arcade-virus-active #arcade-virus-chip-layer{visibility:visible}
    .arcade-virus-chip{position:absolute;display:block;opacity:0;background:rgba(5,7,10,.94);clip-path:polygon(0 8%,72% 0,100% 28%,87% 61%,96% 100%,25% 88%,8% 100%);filter:drop-shadow(2px 0 #ff173d) drop-shadow(-2px 0 #20cfff) drop-shadow(0 0 3px #ff173d) drop-shadow(0 0 9px rgba(255,23,61,.98)) drop-shadow(0 0 14px rgba(32,207,255,.72));animation-name:arcade-virus-chip-drop;animation-timing-function:steps(1,end);animation-iteration-count:infinite}
    @keyframes arcade-virus-chip-drop{0%,.7%,100%{opacity:0;transform:translate(0,0)}.25%,.55%{opacity:.96;transform:translate(2px,-1px)}}
    @media(prefers-reduced-motion:reduce){.arcade-virus-chip{animation:none!important;opacity:0!important}}
  `;
  document.head.append(virusChipStyle);
  document.body.append(virusChipLayer);

  const virusGuideStyle = document.createElement("style");
  virusGuideStyle.textContent = `
    .robot-character.arcade-guide-virus-form { position:relative; display:grid!important; place-items:center; overflow:visible; background:transparent!important; border:0!important; box-shadow:none!important; animation:arcade-guide-virus-flicker .24s steps(2,end) infinite!important; }
    .arcade-guide-virus-core { position:relative; width:78%; height:78%; display:grid; place-items:center; border-radius:50%; background:radial-gradient(circle,#ff233d 0 20%,#c5092d 38%,#641024 62%,#240d1b 73%); box-shadow:0 0 14px #ff1b3c,0 0 32px #e00035,0 0 54px #8e002a,inset 0 0 18px #ff6b72; animation:arcade-guide-virus-pulse 1s ease-in-out infinite; }
    .arcade-guide-virus-core:before,.arcade-guide-virus-core:after { content:"";position:absolute;inset:-7px;border:2px solid #ff3b52;border-radius:50%;opacity:.55;animation:arcade-guide-virus-ring 1.2s linear infinite; }
    .arcade-guide-virus-core:after { inset:-13px;animation-delay:-.6s;opacity:.28; }
    .arcade-guide-virus-symbol { display:inline-block; writing-mode:horizontal-tb; color:#fff!important;font:900 27px/1 ui-monospace,monospace!important;letter-spacing:0!important;padding:0!important;text-shadow:0 0 8px #fff,0 0 16px #ff233d!important;transform:rotate(0deg)!important;animation:none!important; }
    @keyframes arcade-guide-virus-pulse { 50%{transform:scale(1.09);filter:brightness(1.3)} }
    @keyframes arcade-guide-virus-ring { to{transform:rotate(360deg) scale(1.12);opacity:0} }
    @keyframes arcade-guide-virus-flicker { 0%,100%{opacity:1;filter:none} 50%{opacity:.78;filter:hue-rotate(18deg)} }
  `;
  document.head.append(virusStyle, virusExtraStyle, virusGuideStyle);
  document.body.append(virusCodeLayer);
  // The regular site guide remains Alfred; game-tip popups use the Virus directly in game.js.

  const virusTextOriginals=new WeakMap();
  const virusTextActive=new WeakSet();
  const virusGlyphs="▓▒░╳╱╲<>!?$%#01ABCDEFЖЯШ";
  let virusScrambleTimer=null;
  function scrambleVirusText(){
    if(!document.documentElement.classList.contains("arcade-virus-active"))return;
    const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT,{acceptNode(node){
      const parent=node.parentElement;if(!parent||!node.nodeValue.trim())return NodeFilter.FILTER_REJECT;
      if(parent.closest("script,style,textarea,input,select,code,pre,[contenteditable='true'],[aria-hidden='true']"))return NodeFilter.FILTER_REJECT;
      if(node.nodeValue.trim().length<3)return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }});
    const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);if(!nodes.length)return;
    const available=nodes.filter(node=>!virusTextActive.has(node));
    const count=Math.min(available.length,3+Math.floor(Math.random()*2));
    for(let n=0;n<count;n++){
      const node=available.splice(Math.floor(Math.random()*available.length),1)[0];if(!node)continue;
      if(!virusTextOriginals.has(node))virusTextOriginals.set(node,node.nodeValue);
      const original=virusTextOriginals.get(node);if(!original)continue;
      virusTextActive.add(node);let phase=0;
      const cycle=()=>{
        if(!node.isConnected||!document.documentElement.classList.contains("arcade-virus-active")){
          if(node.isConnected)node.nodeValue=original;virusTextActive.delete(node);return;
        }
        if(phase>=3){node.nodeValue=original;virusTextActive.delete(node);return;}
        const scrambled=Array.from(original).map(ch=>/[\\s.,:;!?]/.test(ch)?ch:(Math.random()<.48?virusGlyphs[Math.floor(Math.random()*virusGlyphs.length)]:ch)).join("");
        const extra=Math.random()<.65?Array.from({length:1+Math.floor(Math.random()*5)},()=>virusGlyphs[Math.floor(Math.random()*virusGlyphs.length)]).join(""):"";
        node.nodeValue=scrambled+extra;phase++;setTimeout(cycle,100+Math.floor(Math.random()*45));
      };
      cycle();
    }
  }
  function startVirusTextScramble(){if(!virusScrambleTimer)virusScrambleTimer=setInterval(scrambleVirusText,900);}
  function stopVirusTextScramble(){
    if(virusScrambleTimer)clearInterval(virusScrambleTimer);virusScrambleTimer=null;
    const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
    while(walker.nextNode()){const node=walker.currentNode;if(virusTextOriginals.has(node))node.nodeValue=virusTextOriginals.get(node);}
  }
  function setVirusActive(active) {
    document.documentElement.classList.toggle("arcade-virus-active",!!active);
    if(active)startVirusTextScramble();else stopVirusTextScramble();
  }

  async function loadVirusState(client,session) {
    if(!session?.user){setVirusActive(false);return;}
    try { const {data,error}=await client.from("arcade_virus_effects").select("enabled").eq("user_id",session.user.id).maybeSingle(); if(!error)setVirusActive(data?.enabled===true); } catch(_){}
  }
  function initVirusEffect() {
    const cfg=window.SUPABASE_CONFIG||{};
    if(!window.supabase||!cfg.url||!cfg.anonKey)return;
    const client=window.supabase.createClient(cfg.url,cfg.anonKey);
    let virusChannel=null;
    const connectVirusUpdates=async session=>{
      if(virusChannel){await client.removeChannel(virusChannel);virusChannel=null;}
      await loadVirusState(client,session);
      if(!session?.user)return;
      virusChannel=client.channel("arcade-virus-"+session.user.id)
        .on("postgres_changes",{event:"*",schema:"public",table:"arcade_virus_effects",filter:"user_id=eq."+session.user.id},payload=>{
          setVirusActive(payload.new?.enabled===true);
        }).subscribe();
    };
    client.auth.getSession().then(({data})=>connectVirusUpdates(data?.session||null));
    client.auth.onAuthStateChange((_event,session)=>connectVirusUpdates(session));
    window.ArcadeVirus={
      refresh:async()=>{const {data}=await client.auth.getSession();await loadVirusState(client,data?.session||null);},
      applyFromDriveBattle:async()=>{
        const {data}=await client.auth.getSession();
        if(!data?.session?.user)return {ok:false,reason:"Sign in is required to save the Virus Effect to your account."};
        const {error}=await client.rpc("apply_drive_virus_effect");
        if(error)return {ok:false,reason:error.message};
        setVirusActive(true);return {ok:true};
      }
    };
  }
  initVirusEffect();

  document.addEventListener("click", (event) => {
    const target = event.target.closest("button, [role='button']");
    if (target && !target.disabled && target.id !== "preview-sound") playUiSound();
  }, true);
  window.ArcadePreferences = {
    get: getPreferences, save: savePreferences, apply: applyPreferences,
    playNotificationSound, playUiSound,
    isAlfredEnabled: () => getPreferences().alfredEnabled !== false
  };

  // Load staff-requested Virus fights on every page that uses shared preferences.
  // The homepage already includes it directly, so avoid loading a duplicate instance.
  if (!document.querySelector('script[src*="virus-home-battle.js"]')) {
    const fightScript = document.createElement("script");
    fightScript.src = "virus-home-battle.js?v=20.25.10-any-page-fight";
    document.head.append(fightScript);
  }
})();
