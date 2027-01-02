(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const PREF_KEY = "arcade-preferences-v1";
  const HISTORY_KEY = "arcade-visited-games";
  const defaults = { font: "space", fontScale: 100, sounds: true, uiSounds: true, notificationSound: "chime", notificationVolume: 100, alfredEnabled: true };
  const prefs = () => window.ArcadePreferences?.get() || { ...defaults };
  const savePrefs = (next) => { window.ArcadePreferences?.save(next); window.ArcadePreferences?.apply(); };
  const cfg = window.SUPABASE_CONFIG || {};
  let client = null, currentUser = null, currentProfileData = null;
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
  $("notification-volume").value = Math.max(0, Math.min(100, Number(p.notificationVolume ?? 100)));
  $("notification-volume-value").textContent = $("notification-volume").value + "%";
  $("alfred-enabled").checked = p.alfredEnabled !== false;
  const deleteButtonsEnabled = $("game-delete-buttons-enabled");
  if (deleteButtonsEnabled) {
    deleteButtonsEnabled.checked = localStorage.getItem("arcade-show-game-delete-buttons") !== "no";
    deleteButtonsEnabled.addEventListener("change", () => {
      try { localStorage.setItem("arcade-show-game-delete-buttons", deleteButtonsEnabled.checked ? "yes" : "no"); } catch (_) {}
    });
  }
  $("font-family").addEventListener("change", (e) => savePrefs({ ...prefs(), font: e.target.value }));
  $("font-size").addEventListener("input", (e) => {
    $("font-size-value").textContent = e.target.value + "%";
    savePrefs({ ...prefs(), fontScale: Number(e.target.value) });
  });
  $("sound-enabled").addEventListener("change", (e) => savePrefs({ ...prefs(), sounds: e.target.checked }));
  $("ui-sounds-enabled").addEventListener("change", (e) => savePrefs({ ...prefs(), uiSounds: e.target.checked }));
  $("notification-sound").addEventListener("change", (e) => savePrefs({ ...prefs(), notificationSound: e.target.value }));
  $("notification-volume").addEventListener("input", (e) => {
    const volume = Number(e.target.value);
    $("notification-volume-value").textContent = volume + "%";
    savePrefs({ ...prefs(), notificationVolume: volume });
  });
  $("alfred-enabled").addEventListener("change", (e) => savePrefs({ ...prefs(), alfredEnabled: e.target.checked }));
  const glowSaved=(()=>{try{return JSON.parse(localStorage.getItem("arcade-glow-colors")||"{}");}catch(_){return {};}})();
  if($("glow-color-one")) $("glow-color-one").value=/^#[0-9a-f]{6}$/i.test(glowSaved.one||"")?glowSaved.one:"#b7ff00";
  if($("glow-color-two")) $("glow-color-two").value=/^#[0-9a-f]{6}$/i.test(glowSaved.two||"")?glowSaved.two:"#00a86b";
  $("save-glow-colors")?.addEventListener("click",()=>{
    if(currentProfileData?.role!=="special") return status($("glow-status"),"This setting is only available to Special accounts.",true);
    const one=$("glow-color-one").value,two=$("glow-color-two").value;
    if(one.toLowerCase()===two.toLowerCase()) return status($("glow-status"),"Choose two different colors.",true);
    try{localStorage.setItem("arcade-glow-colors",JSON.stringify({one,two}));document.documentElement.style.setProperty("--personal-glow-one",one);document.documentElement.style.setProperty("--personal-glow-two",two);status($("glow-status"),"Your glow colors have been saved on this browser.");}
    catch(error){status($("glow-status"),"Could not save your glow colors.",true);}
  });

  $("preview-sound").addEventListener("click", () => window.ArcadePreferences?.playNotificationSound());
  $("clear-history").addEventListener("click", () => {
    if (!confirm("Clear your recently visited games on this browser?")) return;
    try { localStorage.removeItem(HISTORY_KEY); } catch (_) {}
    loadHistory(); status($("history-status"), "Your visited-games history has been cleared.");
  });
  loadHistory();

  if (window.supabase && cfg.url && cfg.anonKey) {
    client = window.supabase.createClient(cfg.url, cfg.anonKey);
    function defaultAvatar() {
      return "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="32" fill="#26364d"/><circle cx="32" cy="23" r="12" fill="#9aabc2"/><path d="M10 60c2-14 10-21 22-21s20 7 22 21" fill="#9aabc2"/></svg>');
    }
    $("settings-avatar-upload").addEventListener("change", async event => {
      const file=event.target.files?.[0]; if(!file||!currentUser) return;
      const message=$("settings-avatar-status");
      const allowed=["image/png","image/jpeg","image/webp","image/gif"];
      if(!allowed.includes(file.type)||file.size>2*1024*1024) {
        status(message,"Choose a PNG, JPG, WEBP, or GIF image under 2 MB.",true); event.target.value=""; return;
      }
      const input=$("settings-avatar-upload"); input.disabled=true; status(message,"Uploading profile picture...");
      try {
        const ext={"image/png":"png","image/jpeg":"jpg","image/webp":"webp","image/gif":"gif"}[file.type];
        const path=currentUser.id+"/"+crypto.randomUUID()+"."+ext;
        const {error:uploadError}=await client.storage.from("avatars").upload(path,file,{contentType:file.type,cacheControl:"3600",upsert:false});
        if(uploadError) throw uploadError;
        const {data}=client.storage.from("avatars").getPublicUrl(path);
        const {error:updateError}=await client.from("profiles").update({avatar_url:data.publicUrl}).eq("id",currentUser.id);
        if(updateError) throw updateError;
        $("settings-avatar-preview").src=data.publicUrl;
        status(message,"Profile picture updated!");
      } catch(error) { status(message,error.message||"Could not upload your profile picture.",true); }
      finally { input.disabled=false; event.target.value=""; }
    });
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
      const { data, error } = await client.from("profiles").select("username,avatar_url,role,created_at,is_profile_public,profile_description,show_play_activity,allow_friend_requests,seasonal_effects_enabled,birthday_month,birthday_day,birthday_celebration_public").eq("id", currentUser.id).maybeSingle();
      if (error) status(accountStatus, "Could not load your profile: " + error.message, true);
      else {
        currentProfileData = data || {};
        const glowControls=$("special-controls");
        if(glowControls) glowControls.classList.toggle("hidden", data?.role!=="special");
        $("account-username").textContent = data?.username || "Player";
        $("new-username").value = data?.username || "";
        $("settings-avatar-preview").src = data?.avatar_url || defaultAvatar();
        $("profile-visibility").checked = data?.is_profile_public !== false;
        $("profile-description").value = data?.profile_description || "";
        $("show-play-activity").checked = data?.show_play_activity === true;
        $("allow-friend-requests").checked = data?.allow_friend_requests !== false;
        $("seasonal-effects-enabled").checked = data?.seasonal_effects_enabled !== false;
        $("birthday-month").value = data?.birthday_month ? String(data.birthday_month) : "";
        $("birthday-day").value = data?.birthday_day ? String(data.birthday_day) : "";
        $("birthday-public").checked = data?.birthday_celebration_public === true;
        const dateTestingControls=$("event-date-testing-controls");
        const canTestEventDates=["owner","tester"].includes(String(data?.role||"").toLowerCase());
        if(dateTestingControls) dateTestingControls.classList.toggle("hidden",!canTestEventDates);
        if(canTestEventDates){
          try{$("event-test-date").value=localStorage.getItem("arcade-event-test-date")||"";}catch(_){$("event-test-date").value="";}
        }
      }
      const {data:streakPrefs,error:streakPrefsError}=await client.from("arcade_streak_progress").select("black_hole").eq("user_id",currentUser.id).maybeSingle();
      const holeSelect=$("streak-hole-theme");
      if(holeSelect&&!streakPrefsError) {
        holeSelect.value=streakPrefs?.black_hole===true?"black":"white";
        status($("streak-hole-status"),"Current appearance: "+(holeSelect.value==="black"?"Black Hole":"White Hole")+".");
      }
      if(streakPrefsError) status($("streak-hole-status"),"Could not load this setting: "+streakPrefsError.message,true);
    }
    $("preview-my-profile").addEventListener("click", async () => {
      if (!currentUser || !currentProfileData) return status(accountStatus, "Your profile is still loading. Try again in a moment.", true);
      const profile = currentProfileData;
      const dialog = document.createElement("dialog");
      dialog.className = "profile-view-dialog";
      const card = document.createElement("div"); card.className = "profile-view-card";
      const avatar = document.createElement("img"); avatar.className = "profile-view-avatar"; avatar.alt = ""; avatar.src = profile.avatar_url || defaultAvatar();
      const heading = document.createElement("h3"); heading.textContent = profile.username || "Player";
      const role = document.createElement("p"); role.className = "profile-view-role"; role.textContent = (profile.role || "member").replace("-", " ").toUpperCase();
      const joined = document.createElement("p"); joined.className = "profile-view-joined"; joined.textContent = profile.created_at ? "ARCADE member since " + new Date(profile.created_at).toLocaleDateString() : "ARCADE member";
      const description = document.createElement("p"); description.className = "profile-view-description"; description.textContent = profile.profile_description?.trim() || "This player hasn't added a description yet.";
      card.append(avatar, heading, role, joined, description);
      if (profile.is_profile_public && profile.show_play_activity) {
        const section = document.createElement("section"); section.className = "profile-play-section";
        const title = document.createElement("h4"); title.textContent = "GAMES THEY PLAY";
        const list = document.createElement("div"); list.className = "profile-play-list"; list.textContent = "Loading games...";
        section.append(title, list); card.append(section);
        const { data, error } = await client.rpc("get_public_play_activity", { p_profile_id: currentUser.id });
        if (error) list.textContent = "Game activity is unavailable right now.";
        else {
          const ids = [...new Set((data || []).map(row => String(row.game_id)))];
          if (!ids.length) list.textContent = "No games played yet.";
          else {
            const { data: games, error: gamesError } = await client.from("Games").select("*").in("id", ids);
            list.replaceChildren();
            if (gamesError) list.textContent = "Game activity is unavailable right now.";
            else {
              games.forEach(game => {
                const link = document.createElement("a"); link.href = "game.html?id=" + encodeURIComponent(game.id);
                link.textContent = String(game["Name of Game"] || game.name || game.Name || game.title || "Game");
                list.append(link);
              });
              if (!list.children.length) list.textContent = "No games played yet.";
            }
          }
        }
      } else if (profile.show_play_activity && !profile.is_profile_public) {
        const note = document.createElement("p"); note.className = "profile-view-joined"; note.textContent = "Your profile is private, so other members cannot see it."; card.append(note);
      }
      const actions = document.createElement("div"); actions.className = "profile-view-actions";
      const close = document.createElement("button"); close.type = "button"; close.className = "secondary-button"; close.textContent = "CLOSE";
      close.addEventListener("click", () => { dialog.close(); dialog.remove(); });
      actions.append(close); card.append(actions); dialog.append(card); document.body.append(dialog);
      dialog.addEventListener("click", event => { if (event.target === dialog) { dialog.close(); dialog.remove(); } });
      dialog.showModal();
    });
    $("streak-hole-theme")?.addEventListener("change",async event=>{
      const select=event.currentTarget;
      if(!currentUser){select.value="white";status($("streak-hole-status"),"Sign in to save this setting.",true);return;}
      const previous=select.value==="black"?"white":"black";
      select.disabled=true;
      status($("streak-hole-status"),"Saving your 200-day reward appearance...");
      try{
        const {data:existing,error:lookupError}=await client.from("arcade_streak_progress")
          .select("user_id").eq("user_id",currentUser.id).maybeSingle();
        if(lookupError) throw lookupError;
        const blackHole=select.value==="black";
        if(existing){
          const {error}=await client.from("arcade_streak_progress")
            .update({black_hole:blackHole}).eq("user_id",currentUser.id);
          if(error) throw error;
        }else{
          const {error}=await client.from("arcade_streak_progress")
            .insert({user_id:currentUser.id,black_hole:blackHole});
          if(error) throw error;
        }
        status($("streak-hole-status"),select.value==="black"?"Black Hole appearance saved.":"White Hole appearance saved.");
      }catch(error){
        select.value=previous;
        status($("streak-hole-status"),error.message||"Could not save this setting.",true);
      }finally{select.disabled=false;}
    });
    client.auth.getSession().then(({ data }) => loadAccount(data?.session || null));
    client.auth.onAuthStateChange((event, session) => {
      loadAccount(session);
      if (event === "PASSWORD_RECOVERY") showPasswordUpdate();
    });
    $("save-profile-description").addEventListener("click",async()=>{
      if(!currentUser) return status(accountStatus,"Sign in to edit your profile.",true);
      const button=$("save-profile-description"); button.disabled=true;
      try{
        const description=$("profile-description").value.trim();
        const {error}=await client.from("profiles").update({profile_description:description}).eq("id",currentUser.id);
        if(error) throw error;
        status(accountStatus,"Profile description saved.");
      }catch(error){status(accountStatus,error.message||"Could not save your description.",true);}
      finally{button.disabled=false;}
    });
    $("show-play-activity").addEventListener("change",async event=>{
      if(!currentUser) return;
      const toggle=event.target; toggle.disabled=true;
      try{
        const {error}=await client.from("profiles").update({show_play_activity:toggle.checked}).eq("id",currentUser.id);
        if(error) throw error;
        status(accountStatus,toggle.checked?"Your game activity will appear on your visible profile.":"Your game activity is hidden.");
      }catch(error){toggle.checked=!toggle.checked;status(accountStatus,error.message||"Could not update game activity setting.",true);}
      finally{toggle.disabled=false;}
    });
    $("allow-friend-requests").addEventListener("change",async event=>{
      if(!currentUser) return;
      const toggle=event.target; toggle.disabled=true;
      try{
        const {error}=await client.from("profiles").update({allow_friend_requests:toggle.checked}).eq("id",currentUser.id);
        if(error) throw error;
        status(accountStatus,toggle.checked?"Other players can send you friend requests.":"New friend requests are now turned off.");
      }catch(error){toggle.checked=!toggle.checked;status(accountStatus,error.message||"Could not update friend request setting.",true);}
      finally{toggle.disabled=false;}
    });

    $("seasonal-effects-enabled").addEventListener("change",async event=>{
      if(!currentUser) return;
      const toggle=event.target; toggle.disabled=true;
      try{
        const {error}=await client.from("profiles").update({seasonal_effects_enabled:toggle.checked}).eq("id",currentUser.id);
        if(error) throw error;
        if(currentProfileData) currentProfileData.seasonal_effects_enabled=toggle.checked;
        status(accountStatus,toggle.checked?"Seasonal and event effects are enabled.":"Seasonal and event effects are turned off.");
      }catch(error){toggle.checked=!toggle.checked;status(accountStatus,error.message||"Could not update event effects.",true);}
      finally{toggle.disabled=false;}
    });
    $("save-birthday-settings").addEventListener("click",async()=>{
      if(!currentUser) return status(accountStatus,"Sign in to save your birthday.",true);
      const month=$("birthday-month").value?Number($("birthday-month").value):null;
      const day=$("birthday-day").value?Number($("birthday-day").value):null;
      if((month===null)!==(day===null)) return status(accountStatus,"Choose both a month and day, or clear both.",true);
      if(month!==null){
        const max=new Date(Date.UTC(2024,month,0)).getUTCDate();
        if(day<1||day>max) return status(accountStatus,"That date is not valid.",true);
      }
      const button=$("save-birthday-settings");button.disabled=true;
      try{
        const {error}=await client.from("profiles").update({birthday_month:month,birthday_day:day,birthday_celebration_public:$("birthday-public").checked}).eq("id",currentUser.id);
        if(error) throw error;
        if(currentProfileData) Object.assign(currentProfileData,{birthday_month:month,birthday_day:day,birthday_celebration_public:$("birthday-public").checked});
        status(accountStatus,month===null?"Birthday details cleared.":$("birthday-public").checked?"Birthday saved. Your homepage celebration will be visible to everyone.":"Birthday saved privately; no public celebration will appear.");
      }catch(error){status(accountStatus,error.message||"Could not save birthday settings.",true);}
      finally{button.disabled=false;}
    });

    $("save-event-test-date")?.addEventListener("click",()=>{
      if(!["owner","tester"].includes(String(currentProfileData?.role||"").toLowerCase())) return status($("event-test-date-status"),"Only owners and testers can change the event preview date.",true);
      const value=$("event-test-date").value;
      if(!value) return status($("event-test-date-status"),"Choose a date first, or use Clear Date Override.",true);
      try{localStorage.setItem("arcade-event-test-date",value);status($("event-test-date-status"),"Preview date saved for this browser. Refresh the homepage to preview that day's celebrations.");}
      catch(error){status($("event-test-date-status"),"Could not save the preview date.",true);}
    });
    $("clear-event-test-date")?.addEventListener("click",()=>{
      if(!["owner","tester"].includes(String(currentProfileData?.role||"").toLowerCase())) return status($("event-test-date-status"),"Only owners and testers can change the event preview date.",true);
      try{localStorage.removeItem("arcade-event-test-date");$("event-test-date").value="";status($("event-test-date-status"),"Date override cleared. The homepage will use today's date after refresh.");}
      catch(error){status($("event-test-date-status"),"Could not clear the preview date.",true);}
    });
    $("profile-visibility").addEventListener("change",async event=>{
      if(!currentUser) return;
      const toggle=event.target; toggle.disabled=true;
      try {
        const {error}=await client.from("profiles").update({is_profile_public:toggle.checked}).eq("id",currentUser.id);
        if(error) throw error;
        status(accountStatus,toggle.checked?"Your profile is now visible to other signed-in members.":"Your profile is now private.");
      } catch(error){toggle.checked=!toggle.checked;status(accountStatus,error.message||"Could not update profile visibility.",true);}
      finally{toggle.disabled=false;}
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