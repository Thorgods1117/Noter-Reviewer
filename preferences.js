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
    /* Red virus text with longer two-tone red channel glitches. */
    html.arcade-virus-active body :is(h1,h2,h3,h4,h5,h6,p,a,button,label,span,li,td,th,strong,em,small,summary,legend,figcaption,blockquote,dt,dd) {
      color:#dc2626 !important;
      text-shadow:none;
      animation:arcade-virus-text-glitch 2.6s steps(1,end) infinite;
    }
    html.arcade-virus-active body :is(input,textarea,select) {
      color:#dc2626 !important;
      caret-color:#dc2626;
      text-shadow:none;
      animation:arcade-virus-text-glitch 2.6s steps(1,end) infinite;
    }
    @keyframes arcade-virus-text-glitch {
      0%,48%,76%,100% { transform:translateX(0); text-shadow:none; }
      49% { transform:translateX(-1px); text-shadow:-2px 0 #ff354f,2px 0 #ff9aa2; }
      52% { transform:translateX(1px); text-shadow:2px 0 #ff354f,-2px 0 #ff9aa2; }
      55% { transform:translateX(-1px); text-shadow:-2px 0 #ff6675,2px 0 #ffb4ba; }
      59% { transform:translateX(1px); text-shadow:2px 0 #ff354f,-2px 0 #ff9aa2; }
      63% { transform:translateX(-.5px); text-shadow:-1px 0 #ff8290,1px 0 #ffd0d4; }
      68%,75% { transform:translateX(0); text-shadow:none; }
    }
    /* Soft radar rings and a rotating sweep, in the same red palette. */
    html.arcade-virus-active body::before {
      content:"";position:fixed;z-index:99989;pointer-events:none;
      width:min(88vw,720px);aspect-ratio:1;left:50%;top:50%;
      transform:translate(-50%,-50%);
      border-radius:50%;opacity:.11;
      background:
        conic-gradient(from 0deg,transparent 0deg,rgba(255,80,95,.28) 18deg,transparent 42deg),
        radial-gradient(circle,transparent 0 24.5%,rgba(255,90,105,.55) 24.8% 25%,transparent 25.3% 49.5%,rgba(255,90,105,.48) 49.8% 50%,transparent 50.3% 74.5%,rgba(255,90,105,.38) 74.8% 75%,transparent 75.3%),
        linear-gradient(90deg,transparent calc(50% - .5px),rgba(255,90,105,.35) 50%,transparent calc(50% + .5px)),
        linear-gradient(0deg,transparent calc(50% - .5px),rgba(255,90,105,.35) 50%,transparent calc(50% + .5px));
      animation:arcade-virus-radar 14s linear infinite;
    }
    @keyframes arcade-virus-radar { from{rotate:0deg} to{rotate:360deg} }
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
    html.arcade-virus-active body::after {
      content:"";position:fixed;inset:0;z-index:99990;pointer-events:none;opacity:.018;
      background:repeating-linear-gradient(0deg,transparent 0 8px,rgba(0,0,0,.25) 9px,transparent 10px 17px);
      animation:arcade-virus-scan 4s linear infinite;
    }
    @keyframes arcade-virus-scan { from{transform:translateY(-6px)} to{transform:translateY(6px)} }
    @media(prefers-reduced-motion:reduce) {
      html.arcade-virus-active body :is(h1,h2,h3,h4,h5,h6,p,a,button,label,span,li,td,th,strong,em,small,summary,legend,figcaption,blockquote,dt,dd),
      html.arcade-virus-active body :is(input,textarea,select),
      html.arcade-virus-active body::before,
      html.arcade-virus-active body::after { animation:none; }
    }
  `;
  document.head.append(virusStyle);
  function setVirusActive(active) { document.documentElement.classList.toggle("arcade-virus-active",!!active); }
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
})();