(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const cfg = window.SUPABASE_CONFIG || {};
  const staffRoles = ["admin", "moderator", "owner", "co-designer"];
  const MAX_CODE = 8388608;
  const MAX_SWF = 8388608;
  let selectedSwfFile = null;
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
    return value === "approved" ? "APPROVED" : value === "rejected" ? "NOT APPROVED" : "PENDING REVIEW";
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
      if (row.game_url) {
        const gameLink = document.createElement("a");
        gameLink.href = row.game_url; gameLink.target = "_blank"; gameLink.rel = "noopener noreferrer";
        gameLink.textContent = "Open submitted game link ↗"; gameLink.className = "submission-preview-link";
        card.append(gameLink);
      }
      if (row.game_preview) {
        const preview = document.createElement("a"); preview.href = row.game_preview; preview.target = "_blank"; preview.rel = "noopener noreferrer"; preview.textContent = "Open preview image ↗"; preview.className = "submission-preview-link"; card.append(preview);
      }
      const details = document.createElement("details"); details.className = "submission-code-details";
      if (row.game_swf_path) {
        const swfLink = document.createElement("a");
        swfLink.href = "#";
        swfLink.textContent = "Preparing SWF download...";
        swfLink.className = "submission-preview-link";
        swfLink.addEventListener("click", event => { if (swfLink.getAttribute("href") === "#") event.preventDefault(); });
        card.append(swfLink);
        client.storage.from("swf-submissions").createSignedUrl(row.game_swf_path, 3600).then(({ data, error }) => {
          if (data?.signedUrl) {
            swfLink.href = data.signedUrl;
            swfLink.target = "_blank";
            swfLink.rel = "noopener noreferrer";
            swfLink.textContent = "Open submitted SWF file ↗";
          } else {
            swfLink.textContent = "SWF unavailable" + (error?.message ? ": " + error.message : "");
          }
        });
      }
      if (row.game_code_html) {
        addText(details, "summary", "", "View submitted HTML code (shown as text)");
        const pre = document.createElement("pre"); pre.textContent = row.game_code_html; details.append(pre); card.append(details);
      }
      if (row.status === "approved" && row.game_code_html) {
        const copy = document.createElement("button"); copy.type = "button"; copy.className = "secondary-button"; copy.textContent = "COPY GAME HTML";
        copy.addEventListener("click", async () => { try { await navigator.clipboard.writeText(row.game_code_html || ""); copy.textContent = "COPIED"; } catch (_) { const area=document.createElement("textarea"); area.value=row.game_code_html||""; document.body.append(area); area.select(); document.execCommand("copy"); area.remove(); copy.textContent="COPIED"; } });
        card.append(copy);
      }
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
    if (decision === "approved" && !confirm("Approve this submission? This will NOT add the game to the library. An authorized staff member must add it separately.")) return;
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
    setStatus("review-status", decision === "approved" ? "Submission approved. A staff member can add it to the library separately." : "Submission rejected.");
    await loadSubmissions();
  }

  $("submission-code").addEventListener("input", event => {
    $("submission-code-count").textContent = event.target.value.length.toLocaleString() + " / 8 MB (8,388,608 characters max)";
  });
  $("submission-file").addEventListener("change", async event => {
    const file = event.target.files?.[0];
    if (!file) { selectedSwfFile = null; return; }
    const isSwf = /\\.swf$/i.test(file.name);
    const isHtml = /\\.html?$/i.test(file.name) || file.type === "text/html";
    if (!isSwf && !isHtml) {
      setStatus("submission-status", "Please choose an .html, .htm, or .swf file.", true);
      event.target.value = "";
      selectedSwfFile = null;
      return;
    }
    if (isSwf) {
      if (file.size > MAX_SWF) {
        setStatus("submission-status", "That SWF file is larger than 8 MB.", true);
        event.target.value = "";
        selectedSwfFile = null;
        return;
      }
      selectedSwfFile = file;
      $("submission-code").value = "";
      $("submission-code").dispatchEvent(new Event("input"));
      setStatus("submission-status", "SWF file selected. It will be uploaded with your submission for staff review.");
      return;
    }
    selectedSwfFile = null;
    if (file.size > MAX_CODE) {
      setStatus("submission-status", "That file is larger than 8 MB. Please use a smaller HTML file.", true);
      event.target.value = "";
      return;
    }
    $("submission-code").value = await file.text();
    $("submission-code").dispatchEvent(new Event("input"));
    setStatus("submission-status", "HTML file loaded. Review the code field before submitting.");
  });

  $("game-submission-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (!currentUser) return setStatus("submission-status", "Please sign in first.", true);
    const code = $("submission-code").value.trim();
    const gameUrl = $("submission-url").value.trim();
    const preview = $("submission-preview").value.trim();
    if (code.length > MAX_CODE) return setStatus("submission-status", "The HTML code must be 8 MB or smaller.", true);
    if (gameUrl && !/^https?:\/\//i.test(gameUrl)) return setStatus("submission-status", "The game link must use an http:// or https:// address.", true);
    if (preview && !/^https?:\/\//i.test(preview)) return setStatus("submission-status", "The preview image must use an http:// or https:// address.", true);
    const button = $("submit-game-button"); button.disabled = true;
    setStatus("submission-status", "Sending your game for staff review...");
    let swfPath = null;
    if (selectedSwfFile) {
      swfPath = currentUser.id + "/" + crypto.randomUUID() + ".swf";
      const { error: uploadError } = await client.storage.from("swf-submissions").upload(swfPath, selectedSwfFile, {
        contentType: "application/x-shockwave-flash",
        upsert: false
      });
      if (uploadError) {
        setStatus("submission-status", "Could not upload SWF: " + uploadError.message, true);
        button.disabled = false;
        return;
      }
    }
    const payload = {
      submitter_id: currentUser.id,
      game_name: $("submission-name").value.trim(),
      genre: $("submission-genre").value,
      description: $("submission-description").value.trim(),
      game_code_html: code || null,
      game_url: gameUrl || null,
      game_swf_path: swfPath,
      game_preview: preview || null,
      academic: $("submission-academic").checked,
      status: "pending"
    };
    const { error } = await client.from("game_submissions").insert(payload);
    if (error) {
      if (swfPath) await client.storage.from("swf-submissions").remove([swfPath]);
      setStatus("submission-status", error.message || "Could not submit this game.", true);
    }
    else {
      $("game-submission-form").reset();
      selectedSwfFile = null;
      $("submission-code-count").textContent = "0 / 8 MB (8,388,608 characters max)";
      setStatus("submission-status", "Submitted! Your game is waiting for staff review. Approval does not publish it automatically.");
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