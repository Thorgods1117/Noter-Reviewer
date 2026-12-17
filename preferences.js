(() => {
  "use strict";
  const PREF_KEY = "arcade-preferences-v1";
  const defaults = { font: "space", fontScale: 100, sounds: true, uiSounds: true, notificationSound: "chime", alfredEnabled: true };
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
    try {
      const glow=JSON.parse(localStorage.getItem("arcade-glow-colors")||"{}");
      if(/^#[0-9a-f]{6}$/i.test(glow.one||"") && /^#[0-9a-f]{6}$/i.test(glow.two||"")){
        document.documentElement.style.setProperty("--personal-glow-one",glow.one);
        document.documentElement.style.setProperty("--personal-glow-two",glow.two);
        document.documentElement.classList.add("has-personal-glow");
      }
    } catch (_) {}
  }
  let audioContext = null;
  function tone(frequency, duration, delay, type = "sine", volume = 0.035) {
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
      gain.gain.exponentialRampToValueAtTime(volume, audioContext.currentTime + delay + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioContext.currentTime + delay + duration);
      oscillator.connect(gain); gain.connect(audioContext.destination);
      oscillator.start(audioContext.currentTime + delay);
      oscillator.stop(audioContext.currentTime + delay + duration + 0.02);
    } catch (_) {}
  }
  function playNotificationSound() {
    if (!getPreferences().sounds) return;
    const type = getPreferences().notificationSound;
    if (type === "pop") tone(520, .11, 0, "sine", .025);
    else if (type === "arcade") { tone(660, .08, 0, "square", .018); tone(990, .09, .09, "square", .018); }
    else if (type === "bell") { tone(880, .22, 0, "sine", .03); tone(1320, .28, .04, "sine", .018); }
    else { tone(660, .16, 0, "sine", .025); tone(880, .2, .13, "sine", .025); }
  }
  function playUiSound() {
    const p = getPreferences();
    if (!p.sounds || !p.uiSounds) return;
    tone(460, .055, 0, "sine", .014);
  }
  applyPreferences();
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