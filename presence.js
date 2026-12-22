(() => {
  "use strict";
  const cfg = window.SUPABASE_CONFIG || {};
  if (!window.supabase || !cfg.url || !cfg.anonKey) return;
  const client = window.supabase.createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  let timer = null, userId = null, busy = false;
  async function ping() {
    if (!userId || busy || document.visibilityState === "hidden") return;
    busy = true;
    try {
      await client.from("arcade_presence").upsert(
        { user_id: userId, last_seen_at: new Date().toISOString() },
        { onConflict: "user_id" }
      );
    } catch (error) { console.debug("Presence refresh unavailable."); }
    finally { busy = false; }
  }
  async function start(session) {
    userId = session?.user?.id || null;
    if (timer) clearInterval(timer);
    timer = null;
    if (!userId) return;
    await ping();
    timer = setInterval(ping, 45000);
  }
  client.auth.getSession().then(({ data }) => start(data?.session));
  client.auth.onAuthStateChange((_event, session) => { start(session); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") ping(); });
  window.addEventListener("pagehide", () => { if (timer) clearInterval(timer); });
})();