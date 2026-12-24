(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const cfg = window.SUPABASE_CONFIG || {};
  const staffRoles = ["admin", "moderator", "owner", "co-designer"];
  if (!window.supabase || !cfg.url || !cfg.anonKey) {
    $("submit-signin").classList.remove("hidden");
    $("submit-signin").querySelector(".settings-help").textContent = "The account service is not configured. Please try again later.";
    return;
  }
  const client = window.supabase.createClient(cfg.url, cfg.anonKey);
  let currentUser = null, currentProfile = null;

  function setStatus(id, message, error = false) {
    const el = $(id); el.textContent = message; el.classList.toggle("is-error", error);
  }
  function addText(parent, tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    el.textContent = text ?? "";
    parent.append(el);
    return el;
  }
  function dateText(value) {
    return value ? new Date(value).toLocaleString() : "";
  }
  function statusLabel(value) {
    return value === "approved" ? "ACCEPTED — COMING SOON" : value === "rejected" ? "NOT ACCEPTED" : "PENDING REVIEW";
  }

  function renderMine(rows) {
    const box = $("my-submissions"); box.replaceChildren();
    if (!rows.length) return addText(box, "p", "settings-help", "You haven't submitted any games yet.");
    rows.forEach(row => {
      const card = document.createElement("article"); card.className = "submission-item";
      const head = document.createElement("div"); head.className = "submission-item-head";
      addText(head, "h3", "", row.game_name);
      addText(head, "span", "submission-status submission-" + row.status, statusLabel(row.status));
      card.append(head);
      addText(card, "p", "settings-help", row.genre + " · Submitted " + dateText(row.submitted_at));
      if (row.status === "approved") addText(card, "p", "submission-review-note", "Your request was accepted! An owner or admin will add the game to the ARCADE library soon.");
      if (row.status === "rejected") addText(card, "p", "submission-review-note", "This game request was not accepted.");
      if (row.review_note) addText(card, "p", "submission-review-note", "Staff note: " + row.review_note);
      box.append(card);
    });
  }

  function renderStaff(rows, names) {
    const box = $("staff-submissions"); box.replaceChildren();
    if (!rows.length) return addText(box, "p", "settings-help", "There are no submissions waiting for review.");
    rows.forEach(row => {
      const card = document.createElement("article"); card.className = "submission-item staff-submission";
      const head = document.createElement("div"); head.className = "submission-item-head";
      addText(head, "h3", "", row.game_name);
      addText(head, "span", "submission-status submission-" + row.status, statusLabel(row.status));
      card.append(head);
      addText(card, "p", "settings-help", "By " + (names.get(row.submitter_id) || "ARCADE member") + " · " + row.genre + " · " + dateText(row.submitted_at));
      addText(card, "p", "submission-description", row.description || "No description provided.");
      if (row.status === "pending") {
        const actions = document.createElement("div"); actions.className = "submission-actions";
        const approve = document.createElement("button"); approve.type = "button"; approve.className = "hero-button"; approve.textContent = "APPROVE SUBMISSION";
        const reject = document.createElement("button"); reject.type = "button"; reject.className = "secondary-button"; reject.textContent = "REJECT";
        approve.addEventListener("click", () => review(row.id, "approved", approve, reject));
        reject.addEventListener("click", () => review(row.id, "rejected", approve, reject));
        actions.append(approve, reject); card.append(actions);
      }
      box.append(card);
    });
  }

  async function loadSubmissions() {
    if (!currentUser) return;
    const { data, error } = await client.from("game_submissions").select("*").order("submitted_at", { ascending: false });
    if (error) {
      setStatus("submission-status", "Could not load submissions: " + error.message, true);
      setStatus("review-status", "Could not load review queue: " + error.message, true);
      return;
    }
    const rows = data || [];
    renderMine(rows.filter(row => row.submitter_id === currentUser.id));
    if (staffRoles.includes(currentProfile?.role)) {
      const pending = rows.filter(row => row.status === "pending" || row.status === "approved");
      const ids = [...new Set(pending.map(row => row.submitter_id))];
      let names = new Map();
      if (ids.length) {
        const result = await client.from("profiles").select("id,username").in("id", ids);
        if (!result.error) names = new Map((result.data || []).map(profile => [profile.id, profile.username]));
      }
      renderStaff(pending, names);
    }
  }

  async function review(id, decision, primaryButton, secondaryButton) {
    const note = decision === "rejected" ? (prompt("Optional note for the person who submitted this game:") || "") : (prompt("Optional approval note:") || "");
    if (decision === "rejected" && !confirm("Reject this game submission?")) return;
    if (decision === "approved" && !confirm("Approve this submission? This only accepts the request. An owner or admin must add the game to the library manually.")) return;
    primaryButton.disabled = secondaryButton.disabled = true;
    setStatus("review-status", "Saving review...");
    const { data, error } = await client.rpc("review_game_submission", {
      p_submission_id: id, p_decision: decision, p_review_note: note
    });
    if (error) {
      setStatus("review-status", error.message || "Could not save the review.", true);
      primaryButton.disabled = secondaryButton.disabled = false;
      return;
    }
    setStatus("review-status", decision === "approved" ? "Request accepted. The submitter will be told their game will be added soon; an owner or admin must add it manually." : "Submission rejected.");
    await loadSubmissions();
  }

  $("game-submission-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (!currentUser) return setStatus("submission-status", "Please sign in first.", true);
    const preview = $("submission-preview").value.trim();
    if (code.length > MAX_CODE) return setStatus("submission-status", "The HTML code must be 8 MB or smaller.", true);
    if (gameUrl && !/^https?:\/\//i.test(gameUrl)) return setStatus("submission-status", "The game link must use an http:// or https:// address.", true);
    if (preview && !/^https?:\/\//i.test(preview)) return setStatus("submission-status", "The preview image must use an http:// or https:// address.", true);
    const button = $("submit-game-button"); button.disabled = true;
    setStatus("submission-status", "Sending your game for staff review...");
    const payload = {
      submitter_id: currentUser.id,
      game_name: $("submission-name").value.trim(),
      genre: $("submission-genre").value,
      description: $("submission-description").value.trim(),
      game_preview: preview || null,
      academic: $("submission-academic").checked,
      status: "pending"
    };
    const { error } = await client.from("game_submissions").insert(payload);
    if (error) {
      setStatus("submission-status", error.message || "Could not submit this game.", true);
    }
    else {
      $("game-submission-form").reset();
      setStatus("submission-status", "Request sent! You can check its status below. If accepted, an owner or admin will add the game soon.");
      await loadSubmissions();
    }
    button.disabled = false;
  });

  client.auth.getSession().then(async ({ data, error }) => {
    if (error || !data?.session?.user) {
      $("submit-signin").classList.remove("hidden");
      return;
    }
    currentUser = data.session.user;
    $("submit-form-card").classList.remove("hidden");
    $("my-submissions-card").classList.remove("hidden");
    const profile = await client.from("profiles").select("username,role").eq("id", currentUser.id).maybeSingle();
    currentProfile = profile.data || {};
    if (staffRoles.includes(currentProfile.role)) $("staff-review-card").classList.remove("hidden");
    await loadSubmissions();
  });
  client.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") location.reload();
  });
})();