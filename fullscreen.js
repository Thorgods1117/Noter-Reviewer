(() => {
  "use strict";
  const style = document.createElement("style");
  style.id = "arcade-universal-fullscreen-styles";
  style.textContent = `
    body.arcade-fullscreen-fallback{overflow:hidden!important}
    body.arcade-fullscreen-fallback .arcade-fullscreen-target{position:fixed!important;inset:0!important;z-index:2147483000!important;width:100vw!important;height:100vh!important;height:100dvh!important;max-width:none!important;max-height:none!important;margin:0!important;border:0!important;border-radius:0!important;overflow:auto!important;background:#080d16!important}
    .arcade-fullscreen-target:fullscreen{width:100vw!important;height:100vh!important;height:100dvh!important;max-width:none!important;max-height:none!important;margin:0!important;border:0!important;border-radius:0!important;background:#080d16!important}
    .arcade-fullscreen-target #game-frame{display:block;width:100%!important;height:100%!important;min-height:100%!important;border:0!important}
    body.arcade-fullscreen-fallback .arcade-fullscreen-target #game-frame{width:100vw!important;height:100vh!important;height:100dvh!important}
    body.arcade-fullscreen-fallback .arcade-fullscreen-target .pool-canvas-wrap{width:100%;height:calc(100% - 170px);min-height:0}
    body.arcade-fullscreen-fallback .arcade-fullscreen-target #pool-canvas{width:100%;height:100%;object-fit:contain}
    body.arcade-fullscreen-fallback .arcade-fullscreen-target .dice-results{max-height:calc(100% - 180px);overflow:auto}
    #arcade-fullscreen-exit{display:none;position:fixed;z-index:2147483647;top:max(10px,env(safe-area-inset-top));right:max(10px,env(safe-area-inset-right));padding:10px 14px;border:1px solid #ffffff70;border-radius:10px;background:#142638ed;color:#fff;font:700 12px system-ui,sans-serif;letter-spacing:.08em;box-shadow:0 4px 20px #0008}
    body.arcade-fullscreen-fallback #arcade-fullscreen-exit,body.arcade-native-fullscreen #arcade-fullscreen-exit{display:block}
    .arcade-fullscreen-target:fullscreen #arcade-fullscreen-exit{display:block}
    #arcade-fullscreen-button{white-space:nowrap}
    @media(max-width:700px){.arcade-fullscreen-target:fullscreen,body.arcade-fullscreen-fallback .arcade-fullscreen-target{padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}}
  `;
  document.head.append(style);

  const button = document.getElementById("fullscreen-button") ||
    document.getElementById("arcade-fullscreen-button");
  const driveOwnButton = document.getElementById("full");
  if (!button && driveOwnButton) return;

  const target = document.getElementById("player-wrap") ||
    document.querySelector(".chess-layout") ||
    document.querySelector(".pool-layout") ||
    document.querySelector(".random-game-panel");
  if (!target) return;
  target.classList.add("arcade-fullscreen-target");

  let toggleButton = button;
  if (!toggleButton) {
    toggleButton = document.createElement("button");
    toggleButton.type = "button";
    toggleButton.id = "arcade-fullscreen-button";
    toggleButton.className = "secondary-button";
    toggleButton.textContent = "⛶ FULLSCREEN";
    const actions = document.querySelector(".player-actions");
    const intro = document.querySelector(".chess-intro,.random-game-intro");
    if (actions) actions.append(toggleButton);
    else if (intro) intro.append(toggleButton);
    else target.insertAdjacentElement("beforebegin", toggleButton);
  }

  let exitButton = document.getElementById("arcade-fullscreen-exit");
  if (!exitButton) {
    exitButton = document.createElement("button");
    exitButton.id = "arcade-fullscreen-exit";
    exitButton.type = "button";
    exitButton.textContent = "EXIT FULLSCREEN";
    exitButton.setAttribute("aria-label", "Exit fullscreen");
    document.body.append(exitButton);
  }

  const fallbackActive = () => document.body.classList.contains("arcade-fullscreen-fallback");
  const updateLabel = () => {
    const active = Boolean(document.fullscreenElement) || fallbackActive();
    document.body.classList.toggle("arcade-native-fullscreen", Boolean(document.fullscreenElement));
    toggleButton.textContent = active ? "⛶ EXIT FULLSCREEN" : "⛶ FULLSCREEN";
    toggleButton.setAttribute("aria-pressed", String(active));
  };
  const enterFallback = () => {
    document.body.classList.add("arcade-fullscreen-fallback");
    document.documentElement.style.setProperty("--arcade-fullscreen-height", window.innerHeight + "px");
    updateLabel();
    window.dispatchEvent(new Event("resize"));
  };
  const exitFallback = () => {
    document.body.classList.remove("arcade-fullscreen-fallback");
    document.documentElement.style.removeProperty("--arcade-fullscreen-height");
    updateLabel();
    window.dispatchEvent(new Event("resize"));
  };
  const exit = async () => {
    if (document.fullscreenElement) {
      try { await document.exitFullscreen(); } catch (_) {}
    }
    if (fallbackActive()) exitFallback();
    updateLabel();
  };
  const toggle = async () => {
    if (document.fullscreenElement || fallbackActive()) { await exit(); return; }
    try {
      if (target.requestFullscreen) {
        await target.requestFullscreen();
        updateLabel();
        return;
      }
    } catch (error) {
      console.info("Using CSS fullscreen fallback:", error);
    }
    enterFallback();
  };

  toggleButton.addEventListener("click", toggle);
  exitButton.addEventListener("click", exit);
  document.addEventListener("fullscreenchange", updateLabel);
  window.addEventListener("resize", () => {
    if (fallbackActive()) document.documentElement.style.setProperty("--arcade-fullscreen-height", window.innerHeight + "px");
  });
  window.addEventListener("orientationchange", () => {
    if (fallbackActive()) setTimeout(() => window.dispatchEvent(new Event("resize")), 120);
  });
  updateLabel();
})();