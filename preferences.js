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
    /* Red base text with brief blue/purple channel-split glitches.
       Interface surfaces and non-text artwork keep their original colors. */
    html.arcade-virus-active body :is(h1,h2,h3,h4,h5,h6,p,a,button,label,span,li,td,th,strong,em,small,summary,legend,figcaption,blockquote,dt,dd) {
      color:#dc2626 !important;
      text-shadow:none;
      animation:arcade-virus-text-glitch 2.4s steps(1,end) infinite;
    }
    html.arcade-virus-active body :is(input,textarea,select) {
      color:#dc2626 !important;
      caret-color:#dc2626;
      text-shadow:none;
      animation:arcade-virus-text-glitch 2.4s steps(1,end) infinite;
    }
    @keyframes arcade-virus-text-glitch {
      0%,30%,34%,63%,67%,100% { clip-path:inset(0 0 100% 0); transform:translateX(0); text-shadow:none; }
      31% { clip-path:inset(15% 0 60% 0); transform:translateX(-5px); text-shadow:-2px 0 #3b82f6,2px 0 #a855f7; }
      32% { clip-path:inset(60% 0 15% 0); transform:translateX(5px); text-shadow:2px 0 #3b82f6,-2px 0 #a855f7; }
      33% { clip-path:inset(40% 0 30% 0); transform:translateX(-3px); text-shadow:-1px 0 #60a5fa,1px 0 #c084fc; }
      64% { clip-path:inset(40% 0 30% 0); transform:translateX(4px); text-shadow:2px 0 #3b82f6,-2px 0 #a855f7; }
      65% { clip-path:inset(20% 0 55% 0); transform:translateX(-4px); text-shadow:-2px 0 #60a5fa,2px 0 #c084fc; }
      66% { clip-path:inset(55% 0 20% 0); transform:translateX(2px); text-shadow:1px 0 #3b82f6,-1px 0 #a855f7; }
    }
    html.arcade-virus-active body::after {
      content:"";position:fixed;inset:0;z-index:99990;pointer-events:none;opacity:.055;
      background:repeating-linear-gradient(0deg,transparent 0 6px,rgba(0,0,0,.45) 7px,transparent 8px 13px);
      animation:arcade-virus-scan 2.2s linear infinite;
    }
    @keyframes arcade-virus-scan { from{transform:translateY(-12px)} to{transform:translateY(12px)} }
    @media(prefers-reduced-motion:reduce) {
      html.arcade-virus-active body :is(h1,h2,h3,h4,h5,h6,p,a,button,label,span,li,td,th,strong,em,small,summary,legend,figcaption,blockquote,dt,dd),
      html.arcade-virus-active body :is(input,textarea,select),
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