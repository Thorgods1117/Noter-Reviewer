(() => {
  "use strict";
  const link = document.getElementById("staff-analytics-link");
  const cfg = window.SUPABASE_CONFIG || {};
  if (!link || !window.supabase || !cfg.url || !cfg.anonKey) return;
  const client = window.supabase.createClient(cfg.url, cfg.anonKey);
  client.auth.getSession().then(async ({ data }) => {
    const user = data?.session?.user;
    if (!user) return;
    const { data: profile } = await client.from("profiles").select("role").eq("id", user.id).maybeSingle();
    if (profile && ["owner","admin","moderator","mod"].includes(String(profile.role || "").toLowerCase())) {
      link.hidden = false;
    }
  }).catch(() => {});
})();