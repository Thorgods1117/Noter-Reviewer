(() => {
  "use strict";
  const cfg = window.SUPABASE_CONFIG || {};
  const denied = document.getElementById("analytics-denied");
  const main = document.getElementById("analytics-main");
  const status = document.getElementById("analytics-status");
  if (!window.supabase || !cfg.url || !cfg.anonKey) {
    denied.querySelector("h1").textContent = "Connection unavailable";
    denied.querySelector("p:last-child").textContent = "ARCADE could not connect to the account service.";
    return;
  }
  const client = window.supabase.createClient(cfg.url, cfg.anonKey);
  const charts = {};
  const number = value => Number(value || 0).toLocaleString();
  const sum = (rows, key) => (rows || []).reduce((total, row) => total + Number(row[key] || 0), 0);
  function draw(id, type, labels, datasets, options = {}) {
    if (charts[id]) charts[id].destroy();
    const canvas = document.getElementById(id);
    charts[id] = new Chart(canvas, {
      type, data: { labels, datasets },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: datasets.length > 1, labels: { color: "#aab6c9" } } },
        ...options,
        scales: type === "doughnut" ? {} : {
          x: { ticks: { color: "#91a0b7" }, grid: { color: "rgba(150,165,190,.09)" }, ...(options.scales?.x || {}) },
          y: { beginAtZero: true, ticks: { color: "#91a0b7", precision: 0 }, grid: { color: "rgba(150,165,190,.09)" }, ...(options.scales?.y || {}) }
        }
      }
    });
  }
  function showDenied(title, message) {
    denied.querySelector("h1").textContent = title;
    denied.querySelector("p:last-child").textContent = message;
  }
  async function load() {
    status.textContent = "Refreshing activity…";
    const days = Number(document.getElementById("analytics-days").value);
    const selectedDay = document.getElementById("analytics-date").value || null;
    const hourDay = document.getElementById("message-hours-date").value || null;
    const { data, error } = await client.rpc("get_arcade_admin_analytics", {
      p_days: days, p_day: selectedDay, p_hour_day: hourDay
    });
    if (error) { status.textContent = "Could not load analytics: " + error.message; return; }
    const dailyPlays = data.daily_plays || [];
    const dailyMessages = data.daily_messages || [];
    const topGames = data.top_games || [];
    const originalGames = data.original_games || [];
    const hours = data.message_hours || [];
    document.getElementById("online-count").textContent = number(data.online_now);
    document.getElementById("play-count").textContent = number(sum(dailyPlays, "plays") + sum(originalGames, "plays"));
    document.getElementById("message-count").textContent = number(sum(dailyMessages, "messages"));
    draw("plays-chart", "line", dailyPlays.map(x => x.day), [
      { label: "Game plays", data: dailyPlays.map(x => x.plays), borderColor: "#9b7cff", backgroundColor: "rgba(155,124,255,.16)", fill: true, tension: .28 },
      { label: "Unique players", data: dailyPlays.map(x => x.players), borderColor: "#54d9e8", backgroundColor: "rgba(84,217,232,.08)", tension: .28 }
    ]);
    draw("messages-chart", "bar", dailyMessages.map(x => x.day), [
      { label: "Messages", data: dailyMessages.map(x => x.messages), backgroundColor: "#54d9e8", borderRadius: 4 }
    ]);
    const topGamesCanvas = document.getElementById("top-games-chart");
    topGamesCanvas.parentElement.style.height = Math.max(300, topGames.length * 38) + "px";
    draw("top-games-chart", "bar", topGames.map(x => x.game), [
      { label: "Plays", data: topGames.map(x => x.plays), backgroundColor: "#9b7cff", borderRadius: 4 }
    ], {
      indexAxis: "y",
      scales: { y: { ticks: { autoSkip: false, color: "#91a0b7", font: { size: 11 } } } }
    });
    draw("original-games-chart", "bar", originalGames.map(x => x.game), [
      { label: "Plays", data: originalGames.map(x => x.plays), backgroundColor: "#54d9e8", borderRadius: 4 }
    ], { indexAxis: "y" });
    const hourMap = new Map(hours.map(x => [Number(x.hour), Number(x.messages)]));
    const hourLabels = Array.from({length:24}, (_,i) => { const hour = i % 12 || 12; return hour + (i < 12 ? " AM" : " PM"); });
    draw("message-hours-chart", "bar", hourLabels, [
      { label: "Messages", data: Array.from({length:24}, (_,i) => hourMap.get(i) || 0), backgroundColor: "#54d9e8", borderRadius: 3 }
    ]);
    const filterLabel = selectedDay ? " · all analytics for " + selectedDay : " · last " + days + " days";
    status.textContent = "Updated " + new Date().toLocaleTimeString("en-US", { timeZone: "America/New_York", timeZoneName: "short" }) + " · Eastern Time" + filterLabel;
  }
  async function init() {
    const { data: sessionData } = await client.auth.getSession();
    const user = sessionData?.session?.user;
    if (!user) { showDenied("Staff sign-in required", "Sign in to an authorized ARCADE staff account, then reopen this page."); return; }
    const { data: profile, error } = await client.from("profiles").select("role").eq("id", user.id).maybeSingle();
    if (error || !profile || !["owner","admin","moderator","mod"].includes(String(profile.role || "").toLowerCase())) {
      showDenied("Access restricted", "This page is available only to owners, admins, and moderators.");
      return;
    }
    denied.hidden = true;
    main.hidden = false;
    await load();
    document.getElementById("analytics-days").addEventListener("change", load);
    document.getElementById("analytics-date").addEventListener("change", load);
    document.getElementById("analytics-date-clear").addEventListener("click", () => {
      document.getElementById("analytics-date").value = "";
      load();
    });
    document.getElementById("message-hours-date").addEventListener("change", load);
    const easternToday = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
    document.getElementById("message-hours-date").value = easternToday;
    setInterval(load, 60000);
  }
  init().catch(error => showDenied("Could not load analytics", error.message || "Please try again."));
})();