(() => {
  "use strict";
  // Tracks active time on standalone Arcade Original pages using the same
  // daily activity RPC as regular game pages and the monthly Wrapped recap.
  const cfg = window.SUPABASE_CONFIG || {};
  if (!window.supabase || !cfg.url || !cfg.anonKey) return;
  let client;
  try { client = window.supabase.createClient(cfg.url, cfg.anonKey); }
  catch (error) { console.warn("Arcade Original activity tracking unavailable:", error); return; }

  let userId = null, pendingSeconds = 0, sessionSeconds = 0;
  let lastTick = Date.now(), newSession = true, saving = false, timer = 0;
  const activityDate = () => {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  };
  const flush = async () => {
    if (!userId || saving || pendingSeconds <= 0) return;
    saving = true;
    const seconds = Math.min(45, pendingSeconds);
    try {
      const { error } = await client.rpc("record_arcade_activity", {
        p_activity_date: activityDate(),
        p_seconds: seconds,
        p_session_seconds: sessionSeconds,
        p_new_session: newSession
      });
      if (error) throw error;
      pendingSeconds = Math.max(0, pendingSeconds - seconds);
      newSession = false;
    } catch (error) {
      console.warn("Could not save Arcade Original play time:", error.message || error);
    } finally {
      saving = false;
    }
  };
  const stop = () => {
    if (timer) window.clearInterval(timer);
    timer = 0;
    flush();
  };
  const start = () => {
    if (timer || !userId) return;
    lastTick = Date.now();
    timer = window.setInterval(() => {
      const now = Date.now();
      const elapsed = Math.max(0, Math.min(15, Math.floor((now - lastTick) / 1000)));
      lastTick = now;
      if (document.visibilityState === "visible" && elapsed > 0) {
        pendingSeconds += elapsed;
        sessionSeconds += elapsed;
      }
      if (pendingSeconds >= 15) flush();
    }, 15000);
  };
  document.addEventListener("visibilitychange", () => {
    lastTick = Date.now();
    if (document.visibilityState === "hidden") flush();
  });
  window.addEventListener("pagehide", stop, { once: true });
  client.auth.getSession().then(({ data, error }) => {
    if (error) { console.warn("Could not load session for Arcade Original activity:", error.message); return; }
    userId = data?.session?.user?.id || null;
    start();
  });
  client.auth.onAuthStateChange((_event, session) => {
    const nextUserId = session?.user?.id || null;
    if (nextUserId === userId) return;
    flush();
    userId = nextUserId;
    pendingSeconds = 0;
    sessionSeconds = 0;
    newSession = true;
    if (userId) start();
    else if (timer) { window.clearInterval(timer); timer = 0; }
  });
})();
