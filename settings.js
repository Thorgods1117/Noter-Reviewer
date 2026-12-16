(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const PREF_KEY = "arcade-preferences-v1";
  const HISTORY_KEY = "arcade-visited-games";
  const defaults = { font: "space", fontScale: 100, sounds: true, uiSounds: true, notificationSound: "chime" };
  const prefs = () => window.ArcadePreferences?.get() || { ...defaults };
  const savePrefs = (next) => { window.ArcadePreferences?.save(next); window.ArcadePreferences?.apply(); };
  const cfg = window.SUPABASE_CONFIG || {};
  let client = null, currentUser = null;
  const accountStatus = $("account-status"), passwordStatus = $("password-status");
  const recoveryForm = $("recovery-form"), newPasswordForm = $("new-password-form");

  function status(el, message, error = false) {
    el.textContent = message; el.classList.toggle("is-error", error);
  }
  function showPasswordUpdate() {
    newPasswordForm.classList.remove("hidden");
    recoveryForm.classList.add("hidden");
    status(passwordStatus, "Choose a new password for your account.");
  }
  function loadHistory() {
    const box = $("visited-games");
    let history = [];
    try { history = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]"); } catch (_) {}
    box.replaceChildren();
    if (!history.length) {
      const empty = document.createElement("p"); empty.className = "settings-help"; empty.textContent = "No visited games recorded on this browser yet."; box.append(empty); return;
    }
    history.slice(0, 30).forEach((item) => {
      const row = document.createElement("div"); row.className = "visited-game-row";
      const link = document.createElement("a"); link.href = "game.html?id=" + encodeURIComponent(item.id); link.textContent = item.name || "Game";
      const time = document.createElement("small"); time.textContent = item.visitedAt ? new Date(item.visitedAt).toLocaleDateString() : "";
      row.append(link, time); box.append(row);
    });
  }

  const p = prefs();
  $("font-family").value = p.font;
  $("font-size").value = p.fontScale;
  $("font-size-value").textContent = p.fontScale + "%";
  $("sound-enabled").checked = !!p.sounds;
  $("ui-sounds-enabled").checked = !!p.uiSounds;
  $("notification-sound").value = p.notificationSound;
  $("font-family").addEventListener("change", (e) => savePrefs({ ...prefs(), font: e.target.value }));
  $("font-size").addEventListener("input", (e) => {
    $("font-size-value").textContent = e.target.value + "%";
    savePrefs({ ...prefs(), fontScale: Number(e.target.value) });
  });
  $("sound-enabled").addEventListener("change", (e) => savePrefs({ ...prefs(), sounds: e.target.checked }));
  $("ui-sounds-enabled").addEventListener("change", (e) => savePrefs({ ...prefs(), uiSounds: e.target.checked }));
  $("notification-sound").addEventListener("change", (e) => savePrefs({ ...prefs(), notificationSound: e.target.value }));
  $("preview-sound").addEventListener("click", () => window.ArcadePreferences?.playNotificationSound());
  $("clear-history").addEventListener("click", () => {
    if (!confirm("Clear your recently visited games on this browser?")) return;
    try { localStorage.removeItem(HISTORY_KEY); } catch (_) {}
    loadHistory(); status($("history-status"), "Your visited-games history has been cleared.");
  });
  loadHistory();

  if (window.supabase && cfg.url && cfg.anonKey) {
    client = window.supabase.createClient(cfg.url, cfg.anonKey);
    async function loadAccount(session) {
      currentUser = session?.user || null;
      $("account-signed-in").classList.toggle("hidden", !currentUser);
      $("account-signed-out").classList.toggle("hidden", !!currentUser);
      $("account-state").textContent = currentUser ? "SIGNED IN" : "SIGNED OUT";
      if (!currentUser) {
        $("account-email").textContent = "—"; $("account-username").textContent = "—";
        $("recovery-email").value = "";
        return;
      }
      $("account-email").textContent = currentUser.email || "Email unavailable";
      $("recovery-email").value = currentUser.email || "";
      const { data, error } = await client.from("profiles").select("username").eq("id", currentUser.id).maybeSingle();
      if (error) status(accountStatus, "Could not load your profile: " + error.message, true);
      else {
        $("account-username").textContent = data?.username || "Player";
        $("new-username").value = data?.username || "";
      }
    }
    client.auth.getSession().then(({ data }) => loadAccount(data?.session || null));
    client.auth.onAuthStateChange((event, session) => {
      loadAccount(session);
      if (event === "PASSWORD_RECOVERY") showPasswordUpdate();
    });
    $("username-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!currentUser) return status(accountStatus, "Sign in to change your username.", true);
      const username = $("new-username").value.trim();
      const button = event.currentTarget.querySelector("button");
      button.disabled = true; status(accountStatus, "Saving username...");
      try {
        const { error } = await client.rpc("update_my_username", { p_username: username });
        if (error) throw error;
        $("account-username").textContent = username;
        status(accountStatus, "Username updated successfully.");
      } catch (error) { status(accountStatus, error.message || "Could not update username.", true); }
      finally { button.disabled = false; }
    });
    $("logout-settings").addEventListener("click", async () => {
      const { error } = await client.auth.signOut();
      if (error) status(accountStatus, error.message, true);
      else status(accountStatus, "You are signed out.");
    });
    recoveryForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const email = $("recovery-email").value.trim();
      const button = event.currentTarget.querySelector("button");
      button.disabled = true; status(passwordStatus, "Sending password recovery email...");
      try {
        const redirectTo = new URL("settings.html?recovery=1", window.location.href).toString();
        const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo });
        if (error) throw error;
        status(passwordStatus, "If an account exists for that email, a password recovery email has been sent. Check your inbox.");
      } catch (error) { status(passwordStatus, error.message || "Could not send the recovery email.", true); }
      finally { button.disabled = false; }
    });
    newPasswordForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const password = $("new-password").value;
      const confirmPassword = $("confirm-password").value;
      if (password.length < 8) return status(passwordStatus, "Your password must be at least 8 characters.", true);
      if (password !== confirmPassword) return status(passwordStatus, "The passwords do not match.", true);
      const button = event.currentTarget.querySelector("button");
      button.disabled = true; status(passwordStatus, "Updating your password...");
      try {
        const { error } = await client.auth.updateUser({ password });
        if (error) throw error;
        newPasswordForm.reset(); newPasswordForm.classList.add("hidden"); recoveryForm.classList.remove("hidden");
        status(passwordStatus, "Your password has been updated.");
      } catch (error) { status(passwordStatus, error.message || "Could not update your password.", true); }
      finally { button.disabled = false; }
    });
    if (new URLSearchParams(location.search).get("recovery") === "1") showPasswordUpdate();
  } else {
    $("account-state").textContent = "OFFLINE";
    status(accountStatus, "Account settings are unavailable because Supabase is not configured.", true);
  }
})();