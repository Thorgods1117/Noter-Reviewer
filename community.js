(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const authPanel = $("auth-panel"), chatPanel = $("chat-panel");
  const authStatus = $("auth-status"), chatStatus = $("chat-status");
  const messagesBox = $("chat-messages"), chatForm = $("chat-form");
  const chatInput = $("chat-input"), charCount = $("chat-char-count");
  const cfg = window.SUPABASE_CONFIG || {};
  if (!window.supabase || !cfg.url || !cfg.anonKey) {
    authStatus.textContent = "Supabase is not configured. Check config.js."; return;
  }
  const client = window.supabase.createClient(cfg.url, cfg.anonKey);
  let currentUser = null, currentProfile = null, realtimeChannel = null, globalRealtime = null;
  const avatarCache = new Map();
  const virusAvatarUsers = new Set();
  const virusAvatar = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><defs><radialGradient id="core"><stop stop-color="#ff233d"/><stop offset=".38" stop-color="#c5092d"/><stop offset=".72" stop-color="#641024"/><stop offset="1" stop-color="#240d1b"/></radialGradient><filter id="glow" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><circle cx="64" cy="64" r="49" fill="none" stroke="#ff3b52" stroke-width="3" opacity=".3"/><circle cx="64" cy="64" r="42" fill="none" stroke="#ff3b52" stroke-width="3" opacity=".6"/><circle cx="64" cy="64" r="35" fill="url(#core)" stroke="#ff3b52" stroke-width="2" filter="url(#glow)"/><text x="64" y="76" text-anchor="middle" font-family="monospace" font-size="40" font-weight="900" fill="#ffe7eb" transform="rotate(90 64 64)" letter-spacing="-6" stroke="#fff" stroke-width=".4">:)</text></svg>');
  function avatarUrl(profile) {
    const id = profile?.id || profile?.user_id;
    return id && virusAvatarUsers.has(id) ? virusAvatar : (profile?.avatar_url || defaultAvatar());
  }
  async function refreshVirusAvatarUsers() {
    const { data, error } = await client.rpc("get_active_virus_user_ids");
    if (error) { console.warn("Virus avatar status unavailable:", error.message); return; }
    virusAvatarUsers.clear();
    (data || []).forEach(row => virusAvatarUsers.add(typeof row === "string" ? row : row.user_id));
    document.querySelectorAll("img[data-arcade-avatar-user]").forEach(img => {
      const id = img.dataset.arcadeAvatarUser;
      img.src = virusAvatarUsers.has(id) ? virusAvatar : (img.dataset.arcadeAvatarOriginal || avatarCache.get(id) || defaultAvatar());
    });
    document.querySelectorAll("[data-arcade-infected-user]").forEach(el => {
      const infected = virusAvatarUsers.has(el.dataset.arcadeInfectedUser);
      if (el.dataset.arcadeInfectedKind === "description") el.textContent = infected ? "You're next." : (el.dataset.arcadeOriginalDescription || "This player hasn't added a description yet.");
      else el.classList.toggle("hidden", !infected);
    });
  }
  client.channel("arcade-virus-public-avatars")
    .on("postgres_changes", {event:"*",schema:"public",table:"arcade_virus_effects"}, () => refreshVirusAvatarUsers())
    .subscribe();
  refreshVirusAvatarUsers();
  const infectedTagStyle=document.createElement("style");infectedTagStyle.textContent=".arcade-infected-role-tag{display:inline-flex;align-items:center;vertical-align:middle;margin-left:6px;padding:2px 7px;border:1px solid #e43b50;border-radius:999px;background:rgba(160,0,24,.2);color:#ff5368;font:800 9px/1.4 var(--mono,monospace);letter-spacing:.08em}.arcade-infected-role-tag.hidden{display:none}";document.head.append(infectedTagStyle);
  const callEventStyle=document.createElement("style");
  callEventStyle.textContent=".chat-call-event{display:flex;align-items:center;gap:10px;align-self:center;max-width:90%;padding:9px 14px;border:1px solid var(--line,#29364b);border-radius:8px;background:var(--panel2,#151f30);color:var(--muted,#9aa8bb);font-size:12px}.chat-call-event-icon{font-size:16px;color:var(--accent,#9b7cff)}.chat-call-event-label{color:var(--text,#fff);font-weight:600}.chat-call-event-time{font-size:10px;margin-left:4px}";
  document.head.append(callEventStyle);
  let activeConversationId = null, lastSentAt = 0;
  const seenMessages = new Set(), conversationCache = new Map();
  let publicUserListLoaded=false, selectedReply=null;
  let selectedConversationFile = null, selectedGlobalFile = null, selectedGlobalReply = null;
  let conversationsLoadSequence = 0;
  const IMAGE_LIMIT = 8 * 1024 * 1024, VIDEO_LIMIT = 20 * 1024 * 1024;
  const IMAGE_TYPES = ["image/jpeg","image/png","image/webp","image/gif"];
  const VIDEO_TYPES = ["video/mp4","video/webm","video/quicktime"];

  function setAuthStatus(message, error = false) {
    authStatus.textContent = message; authStatus.classList.toggle("is-error", error);
  }
  function setChatStatus(message, error = false) {
    chatStatus.textContent = message; chatStatus.classList.toggle("is-error", error);
  }
  function validUsername(value) { return /^[A-Za-z0-9_]{3,20}$/.test(value) && !/test/i.test(value); }
  function hasReservedTitle(value) { return /(admin|administrator|moderator|owner|co[_-]?designer|codesigner|special)/i.test(value); }
  function applyRoleStyle(element, role) {
    const allowed = ["admin","moderator","owner","co-designer","special","tester"];
    element.classList.add("chat-name");
    if (allowed.includes(role)) element.classList.add("chat-role-" + role);
  }

  $("signup-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const username = $("signup-username").value.trim();
    const email = $("signup-email").value.trim();
    const password = $("signup-password").value;
    if (!validUsername(username)) return setAuthStatus("Username must be 3–20 characters, use only letters, numbers, or underscores, and cannot contain the word test.", true);
    if (hasReservedTitle(username)) return setAuthStatus("That username contains a reserved staff title. Please choose another username.", true);
    if (password.length < 8) return setAuthStatus("Password must be at least 8 characters.", true);
    const button = event.currentTarget.querySelector("button[type=submit]");
    button.disabled = true; setAuthStatus("Creating your account...");
    try {
      const { data, error } = await client.auth.signUp({ email, password, options: { data: { username } } });
      if (error) throw error;
      if (data.session) { setAuthStatus("Account created! You're signed in."); await handleSession(data.session); }
      else setAuthStatus("Account created. Check your email for a confirmation message, then come back and log in.");
    } catch (error) { setAuthStatus(error.message || "Could not create your account.", true); }
    finally { button.disabled = false; }
  });

  $("login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = event.currentTarget.querySelector("button[type=submit]");
    button.disabled = true; setAuthStatus("Logging in...");
    try {
      const { data, error } = await client.auth.signInWithPassword({
        email: $("login-email").value.trim(), password: $("login-password").value
      });
      if (error) throw error; await handleSession(data.session);
    } catch (error) { setAuthStatus(error.message || "Could not log in.", true); }
    finally { button.disabled = false; }
  });
  $("logout-button").addEventListener("click", async () => {
    const { error } = await client.auth.signOut(); if (error) setChatStatus(error.message, true);
  });

  async function handleSession(session) {
    currentUser = session?.user || null;
    if (!currentUser) {
      authPanel.classList.remove("hidden"); chatPanel.classList.add("hidden");
      currentProfile = null; activeConversationId = null; avatarCache.clear();
      if (globalRealtime) { await client.removeChannel(globalRealtime); globalRealtime = null; }
      if (realtimeChannel) { await client.removeChannel(realtimeChannel); realtimeChannel = null; }
      return;
    }
    const { data: profile, error } = await client.from("profiles").select("id,username,avatar_url,role,is_profile_public").eq("id", currentUser.id).maybeSingle();
    if (error) throw error;
    if (!profile) throw new Error("Your profile is not ready yet. Please refresh in a moment.");
    currentProfile=profile;$("current-username").textContent=profile.username;publicUserListLoaded=false;
    authPanel.classList.add("hidden"); chatPanel.classList.remove("hidden");
    await loadPublicUserDirectory();

    // Initialize the website-wide public room as soon as a member signs in.
    // The room was implemented below, but this setup call was missing, so
    // users only saw the direct/group conversation composer.
    buildGlobalChat();
    await loadGlobalMessages();
    await loadReportQueue();
    await loadGameCommentReportQueue();
    subscribeGlobalChat();

    const requestedConversation = new URLSearchParams(window.location.search).get("conversation");
    await loadConversations(requestedConversation || null);
  }

  function makeButton(label, className, onClick) {
    const button = document.createElement("button"); button.type = "button";
    button.className = className; button.textContent = label; button.addEventListener("click", onClick);
    return button;
  }

  let userSearchTimer = null;
  async function searchCommunityUsers() {
    const input = $("community-user-search-input");
    const results = $("community-user-search-results");
    if (!input || !results) return;
    const term = input.value.trim();
    results.replaceChildren();
    if (!term) return;
    if (term.length < 2) {
      const hint = document.createElement("p"); hint.className = "chat-empty"; hint.textContent = "Type at least 2 characters."; results.append(hint); return;
    }
    const loading = document.createElement("p"); loading.className = "chat-empty"; loading.textContent = "Searching players..."; results.append(loading);
    const { data, error } = await client.from("profiles")
      .select("id,username,avatar_url,role,is_profile_public")
      .eq("is_profile_public", true)
      .ilike("username", "%" + term.replace(/[%,()]/g, "") + "%")
      .order("username", { ascending: true }).limit(12);
    results.replaceChildren();
    if (error) {
      const message = document.createElement("p"); message.className = "chat-empty"; message.textContent = "Could not search users right now."; results.append(message); return;
    }
    if (!data?.length) {
      const none = document.createElement("p"); none.className = "chat-empty"; none.textContent = "No visible users found."; results.append(none); return;
    }
    data.forEach(profile => {
      const button = document.createElement("button"); button.type = "button"; button.className = "community-user-result";
      const avatar = document.createElement("img"); avatar.alt = ""; avatar.dataset.arcadeAvatarUser = profile.id; avatar.dataset.arcadeAvatarOriginal = profile.avatar_url || defaultAvatar(); avatar.src = avatarUrl(profile);
      const name = document.createElement("span"); name.textContent = profile.username || "ARCADE Player";
      button.append(avatar, name);
      button.addEventListener("click", () => {
        if (profile.id === currentUser.id) {
          setChatStatus("That's your account. You can preview your profile in Settings.");
          return;
        }
        openPublicProfile(profile.id);
      });
      results.append(button);
    });
  }
  $("community-user-search-input")?.addEventListener("input",()=>{clearTimeout(userSearchTimer);userSearchTimer=setTimeout(searchCommunityUsers,250);});
  async function loadPublicUserDirectory(){
    const results=$("community-user-directory");
    if(!results||publicUserListLoaded||!currentUser)return;
    publicUserListLoaded=true;
    results.replaceChildren();
    const loading=document.createElement("p");loading.className="chat-empty";loading.textContent="Loading players...";results.append(loading);
    const {data,error}=await client.from("profiles")
      .select("id,username,avatar_url,role,is_profile_public")
      .eq("is_profile_public",true).order("username",{ascending:true}).limit(100);
    results.replaceChildren();
    if(error){
      publicUserListLoaded=false;
      const note=document.createElement("p");note.className="chat-empty";note.textContent="Player list could not load. Try refreshing.";results.append(note);
      console.warn("Could not load public player directory:",error.message);
      return;
    }
    (data||[]).filter(p=>p.id!==currentUser.id).forEach(profile=>{
      const b=document.createElement("button");b.type="button";b.className="community-user-result";
      const img=document.createElement("img");img.alt="";img.dataset.arcadeAvatarUser=profile.id;img.dataset.arcadeAvatarOriginal=profile.avatar_url||defaultAvatar();img.src=avatarUrl(profile);
      const name=document.createElement("span");name.textContent=profile.username||"ARCADE Player";
      b.append(img,name);b.addEventListener("click",()=>openPublicProfile(profile.id));results.append(b);
    });
    if(!results.children.length){
      const p=document.createElement("p");p.className="chat-empty";p.textContent="No public players to display yet.";results.append(p);
    }
  }

  async function loadConversations(selectId = null) {
    const loadSequence = ++conversationsLoadSequence;
    setChatStatus("Loading your conversations...");
    const { data: memberships, error: memberError } = await client.from("conversation_members")
      .select("conversation_id,notifications_silenced").eq("user_id", currentUser.id);
    if (memberError) throw memberError;
    if (loadSequence !== conversationsLoadSequence) return;
    const ids = (memberships || []).map(row => row.conversation_id);
    const membershipSettings = new Map((memberships || []).map(row => [row.conversation_id, !!row.notifications_silenced]));
    const list = $("conversation-list");
    if (!ids.length) {
      if (loadSequence !== conversationsLoadSequence) return;
      list.replaceChildren(); conversationCache.clear();
      const empty = document.createElement("p"); empty.className = "chat-empty";
      empty.textContent = "No conversations yet. Start a direct chat or create a group.";
      list.append(empty); messagesBox.replaceChildren();
      activeConversationId = null; window.ArcadeCommunityActiveConversation=null; $("active-chat-title").textContent = "Choose a conversation";
      setChatStatus("You're ready to start chatting."); return;
    }
    const { data: conversations, error } = await client.from("conversations")
      .select("id,name,is_group,created_by,created_at,avatar_url").in("id", ids).order("created_at", { ascending: false });
    if (error) throw error;
    if (loadSequence !== conversationsLoadSequence) return;
    // Sort chats by the timestamp of their newest message, not by when the
    // conversation itself was originally created.
    const { data: recentMessages, error: recentMessagesError } = await client.from("conversation_messages")
      .select("conversation_id,created_at").in("conversation_id", ids)
      .order("created_at", { ascending: false }).limit(Math.min(2000, Math.max(200, ids.length * 30)));
    if (recentMessagesError) throw recentMessagesError;
    if (loadSequence !== conversationsLoadSequence) return;
    const latestMessageAt = new Map();
    (recentMessages || []).forEach(message => {
      if (!latestMessageAt.has(message.conversation_id)) latestMessageAt.set(message.conversation_id, message.created_at);
    });
    const { data: allMembers, error: allMembersError } = await client.from("conversation_members")
      .select("conversation_id,user_id").in("conversation_id", ids);
    if (allMembersError) throw allMembersError;
    if (loadSequence !== conversationsLoadSequence) return;
    const userIds = [...new Set((allMembers || []).map(row => row.user_id))];
    const { data: profiles, error: profilesError } = await client.from("profiles")
      .select("id,username,avatar_url,role").in("id", userIds);
    if (profilesError) throw profilesError;
    if (loadSequence !== conversationsLoadSequence) return;
    list.replaceChildren(); conversationCache.clear();
    const names = new Map((profiles || []).map(p => [p.id,p.username]));
    (profiles || []).forEach(p => avatarCache.set(p.id,p.avatar_url || ""));
    // Build clean, unique member sets first. Duplicate membership rows can
    // otherwise make the same direct chat look like a different pair.
    const membersByConversation=new Map();
    (allMembers||[]).forEach(row=>{
      if(!membersByConversation.has(row.conversation_id))membersByConversation.set(row.conversation_id,new Set());
      membersByConversation.get(row.conversation_id).add(row.user_id);
    });
    // Keep the newest record for each identical direct pair or identical
    // group (same normalized name and same member set).
    const uniqueConversationRows=[...(new Map((conversations||[]).map(row=>[row.id,row])).values())]
      .sort((a,b)=>new Date(latestMessageAt.get(b.id)||b.created_at||0)-new Date(latestMessageAt.get(a.id)||a.created_at||0));
    const seenConversationKeys=new Set();
    const displayConversations=uniqueConversationRows.filter(conversation=>{
      const memberIds=[...(membersByConversation.get(conversation.id)||new Set())].sort();
      if(!memberIds.includes(currentUser.id))return false;
      const key=conversation.is_group
        ? "group:"+String(conversation.name||"").trim().toLowerCase()+":"+memberIds.join(":")
        : "direct:"+memberIds.join(":");
      if(memberIds.length<2||seenConversationKeys.has(key))return false;
      seenConversationKeys.add(key);return true;
    });
    displayConversations.forEach(conversation => {
      const memberRows = [...(membersByConversation.get(conversation.id)||new Set())].map(user_id=>({user_id}));
      const otherNames = memberRows.filter(row => row.user_id !== currentUser.id)
        .map(row => names.get(row.user_id) || "ARCADE Player");
      const otherMember=memberRows.find(row=>row.user_id!==currentUser.id);
      const otherProfile=(profiles||[]).find(p=>p.id===otherMember?.user_id);
      const displayName = conversation.is_group ? conversation.name : (otherNames[0] || "Direct chat");
      conversationCache.set(conversation.id, { ...conversation, displayName, otherProfile });
      const button = makeButton("", "conversation-item" + (conversation.id === (selectId || activeConversationId) ? " is-active" : ""),()=>openConversation(conversation.id));
      const picture=document.createElement("img");picture.className="conversation-avatar";picture.alt="";picture.src=conversation.is_group?(conversation.avatar_url||defaultAvatar()):avatarUrl(otherProfile); if(!conversation.is_group&&otherProfile?.id){picture.dataset.arcadeAvatarUser=otherProfile.id;picture.dataset.arcadeAvatarOriginal=otherProfile.avatar_url||defaultAvatar();}
      const textWrap=document.createElement("span");textWrap.className="conversation-item-text";
      const title=document.createElement("strong");title.textContent=displayName;
      const sub=document.createElement("small");sub.textContent=conversation.is_group?"GROUP CHAT":"DIRECT MESSAGE";
      textWrap.append(title,sub);button.append(picture,textWrap);
      const wrapper = document.createElement("div"); wrapper.className = "conversation-row";
      wrapper.dataset.conversationId = conversation.id; wrapper.append(button);
      const muted = membershipSettings.get(conversation.id);
      const muteButton = makeButton(muted ? "MUTED" : "NOTIFICATIONS ON", "conversation-mute-button", () => toggleConversationMute(conversation.id, !muted));
      muteButton.setAttribute("aria-label", muted ? "Turn notifications on" : "Silence notifications");
      wrapper.append(muteButton); list.append(wrapper);
    });
    const nextId = selectId && conversationCache.has(selectId) ? selectId :
      (activeConversationId && conversationCache.has(activeConversationId) ? activeConversationId : displayConversations[0]?.id);
    if (nextId) await openConversation(nextId);
    setChatStatus("Your conversations are up to date.");
  }

  async function openConversation(id) {
    const conversation = conversationCache.get(id); if (!conversation) return;
    activeConversationId = id;
    window.ArcadeCommunityActiveConversation = id;
    $("active-chat-title").textContent = conversation.displayName;
    $("rename-group-button").classList.toggle("hidden",!conversation.is_group||conversation.created_by!==currentUser.id);
    $("invite-group-button")?.classList.toggle("hidden",!conversation.is_group||conversation.created_by!==currentUser.id);
    $("group-avatar-button")?.classList.toggle("hidden",!conversation.is_group||conversation.created_by!==currentUser.id);
    $("leave-group-button").classList.toggle("hidden",!conversation.is_group);
    const activeAvatar=$("active-chat-avatar"); activeAvatar.src=conversation.is_group?(conversation.avatar_url||defaultAvatar()):avatarUrl(conversation.otherProfile); if(!conversation.is_group&&conversation.otherProfile?.id){activeAvatar.dataset.arcadeAvatarUser=conversation.otherProfile.id;activeAvatar.dataset.arcadeAvatarOriginal=conversation.otherProfile.avatar_url||defaultAvatar();}else{delete activeAvatar.dataset.arcadeAvatarUser;delete activeAvatar.dataset.arcadeAvatarOriginal;}
    $("active-chat-avatar").classList.remove("hidden");selectedReply=null;clearReplyComposer();
    [...$("conversation-list").querySelectorAll(".conversation-item")].forEach(button => {
      button.classList.toggle("is-active", button.closest(".conversation-row")?.dataset?.conversationId === id);
    });
    await renderMessages(id);
    await client.rpc("mark_arcade_conversation_read",{p_conversation_id:id});
    window.dispatchEvent(new CustomEvent("arcade:conversation-read",{detail:{conversationId:id}}));
    if (realtimeChannel) await client.removeChannel(realtimeChannel);
    realtimeChannel = client.channel("arcade-conversation-" + id)
      .on("postgres_changes", { event:"INSERT", schema:"public", table:"conversation_messages",
        filter:"conversation_id=eq." + id }, async payload => {
          if (activeConversationId !== id || seenMessages.has(payload.new.id)) return;
          const { data: sender } = await client.from("profiles").select("username,role")
            .eq("id", payload.new.sender_id).maybeSingle();
          addMessage(payload.new, sender?.username, sender?.role);
          await client.rpc("mark_arcade_conversation_read",{p_conversation_id:id});
          window.dispatchEvent(new CustomEvent("arcade:conversation-read",{detail:{conversationId:id}}));
        })
      .subscribe(status => {
        if (status === "SUBSCRIBED") setChatStatus("Live chat connected.");
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") setChatStatus("Live updates disconnected. Refresh to reconnect.", true);
      });
  }

  function validateChatFile(file) {
    if (!file) return "Choose a file first."; 
    if (IMAGE_TYPES.includes(file.type) && file.size <= IMAGE_LIMIT) return "";
    if (VIDEO_TYPES.includes(file.type) && file.size <= VIDEO_LIMIT) return "";
    if (![...IMAGE_TYPES,...VIDEO_TYPES].includes(file.type)) return "Choose a JPG, PNG, WEBP, GIF, MP4, WEBM, or MOV file.";
    return IMAGE_TYPES.includes(file.type) ? "Images must be 8 MB or smaller." : "Videos must be 20 MB or smaller."; 
  }
  async function uploadChatAttachment(file, scope) {
    const issue = validateChatFile(file); if (issue) throw new Error(issue);
    const ext = (file.name.split(".").pop() || "file").toLowerCase().replace(/[^a-z0-9]/g,"").slice(0,8) || "file";
    const path = scope === "global" ? "global/" + currentUser.id + "/" + crypto.randomUUID() + "." + ext : "conversations/" + activeConversationId + "/" + currentUser.id + "/" + crypto.randomUUID() + "." + ext;
    const { error } = await client.storage.from("chat-attachments").upload(path,file,{contentType:file.type,cacheControl:"3600",upsert:false});
    if (error) throw error;
    return { attachment_path:path, attachment_type:file.type, attachment_name:file.name.slice(0,180) };
  }
  async function renderMessageAttachment(row,message) {
    if (!message.attachment_path) return;
    const { data, error } = await client.storage.from("chat-attachments").createSignedUrl(message.attachment_path,3600);
    if (error) { const note=document.createElement("p"); note.className="chat-attachment-error"; note.textContent="Attachment unavailable."; row.append(note); return; }
    const wrap=document.createElement("div"); wrap.className="chat-attachment";
    if ((message.attachment_type || "").startsWith("image/")) { const img=document.createElement("img"); img.src=data.signedUrl; img.alt=message.attachment_name || "Image attachment"; img.loading="lazy"; img.className="chat-attachment-image"; wrap.append(img); }
    else if ((message.attachment_type || "").startsWith("video/")) { const video=document.createElement("video"); video.src=data.signedUrl; video.controls=true; video.preload="metadata"; video.className="chat-attachment-video"; video.setAttribute("aria-label",message.attachment_name || "Video attachment"); wrap.append(video); }
    row.append(wrap);
  }

  // Turn web addresses in chat messages into safe, clickable links.
  // Build DOM nodes instead of using innerHTML so pasted text cannot inject HTML.
  function appendChatContent(container, text) {
    const value = String(text || "");
    const urlPattern = /(?:https?:\/\/|www\.)[^\s<>]+/gi;
    let lastIndex = 0;
    for (const match of value.matchAll(urlPattern)) {
      const start = match.index;
      let raw = match[0];
      let url = raw;
      let trailing = "";
      while (/[),.!?;:'"\]]$/.test(url)) {
        trailing = url.slice(-1) + trailing;
        url = url.slice(0, -1);
      }
      if (start > lastIndex) container.append(document.createTextNode(value.slice(lastIndex, start)));
      const href = /^www\./i.test(url) ? "https://" + url : url;
      try {
        const parsed = new URL(href);
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
          const link = document.createElement("a");
          link.href = parsed.href;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.className = "chat-message-link";
          link.textContent = url;
          container.append(link);
        } else {
          container.append(document.createTextNode(url));
        }
      } catch {
        container.append(document.createTextNode(url));
      }
      if (trailing) container.append(document.createTextNode(trailing));
      lastIndex = start + raw.length;
    }
    if (lastIndex < value.length) container.append(document.createTextNode(value.slice(lastIndex)));
  }

  async function addMessage(message, username, role, profile = {}) {
    if (!message || seenMessages.has(message.id)) return;
    seenMessages.add(message.id);
    const row = document.createElement("article"); row.className = "chat-message"; row.dataset.messageId=message.id;
    const avatar = document.createElement("img"); avatar.className = "chat-avatar";
    avatar.alt = ""; avatar.dataset.arcadeAvatarUser = message.sender_id; avatar.dataset.arcadeAvatarOriginal = profile.avatar_url || avatarCache.get(message.sender_id) || defaultAvatar(); avatar.src = avatarUrl({...profile,id:message.sender_id,avatar_url:avatar.dataset.arcadeAvatarOriginal});
    const main = document.createElement("div"); main.className = "chat-message-main";
    const meta = document.createElement("div"); meta.className = "chat-message-meta";
    const name = document.createElement("button"); name.type="button"; name.className="chat-profile-link"; name.textContent = username || "ARCADE Player"; applyRoleStyle(name, role); name.addEventListener("click",()=>openPublicProfile(message.sender_id));
    const time = document.createElement("time"); const date = new Date(message.created_at);
    time.dateTime = message.created_at; time.textContent = date.toLocaleString([], {dateStyle:"short",timeStyle:"short"});
    const infectedTag=document.createElement("span");infectedTag.className="arcade-infected-role-tag";infectedTag.textContent="INFECTED";infectedTag.dataset.arcadeInfectedUser=message.sender_id;infectedTag.dataset.arcadeInfectedKind="tag";infectedTag.classList.toggle("hidden",!virusAvatarUsers.has(message.sender_id));meta.append(name,infectedTag,time);main.append(meta);
    if(message.reply_to_id){const quote=document.createElement("div");quote.className="chat-reply-quote";quote.textContent=message.reply_preview||"Replying to an earlier message";main.append(quote);}
    if(message.content){const body=document.createElement("p");body.className="chat-message-content";appendChatContent(body,message.content);main.append(body);}
    const actions=document.createElement("div");actions.className="chat-message-actions";
    actions.append(makeButton("REPLY","chat-reply-button",()=>setReplyComposer(message,username||"ARCADE Player")));
    actions.append(makeButton("REPORT","chat-report-button",()=>reportMessage(message.id)));
    if(isChatAdmin()) actions.append(makeButton("DELETE","chat-delete-button",()=>deleteConversationMessage(message.id)));
    row.append(avatar,main,actions);messagesBox.append(row);
    await renderMessageAttachment(row,message); messagesBox.scrollTop=messagesBox.scrollHeight;
  }

  async function deleteConversationMessage(messageId){
    if(!isChatAdmin())return setChatStatus("Only admins, owners, and co-designers can delete direct or group messages.",true);
    if(!window.confirm("Delete this message? This cannot be undone."))return;
    const {error}=await client.from("conversation_messages").delete().eq("id",messageId);
    if(error)return setChatStatus(error.message||"Could not delete the message.",true);
    const row=[...messagesBox.querySelectorAll(".chat-message")].find(el=>el.dataset.messageId===messageId);
    row?.remove();
    setChatStatus("Message deleted.");
  }

  function addCallEvent(call) {
    if (!call || !call.id || call.conversation_id !== activeConversationId) return;
    const key = "call:" + call.id;
    let row = messagesBox.querySelector('[data-call-id="' + call.id + '"]');
    if (!row) {
      row = document.createElement("article");
      row.className = "chat-call-event";
      row.dataset.callId = call.id;
      const icon = document.createElement("span"); icon.className = "chat-call-event-icon"; icon.textContent = call.call_type === "video" ? "▣" : "☎";
      const label = document.createElement("strong"); label.className = "chat-call-event-label";
      const time = document.createElement("time"); time.className = "chat-call-event-time";
      row.append(icon,label,time); messagesBox.append(row);
    }
    const label = row.querySelector(".chat-call-event-label");
    const time = row.querySelector(".chat-call-event-time");
    const isCaller = call.caller_id === currentUser?.id;
    const type = call.call_type === "video" ? "video" : "voice";
    const status = call.status;
    let text = isCaller ? "Outgoing " + type + " call" : "Incoming " + type + " call";
    if (status === "ringing") text += " · Calling";
    else if (status === "accepted") text += " · Connected";
    else if (status === "ended") text = "Call ended";
    else if (status === "declined") text = "Call declined";
    else if (status === "missed") text = "Missed call";
    label.textContent = text;
    const stamp = call.ended_at || call.updated_at || call.created_at;
    if (stamp) { time.dateTime = stamp; time.textContent = new Date(stamp).toLocaleString([], {dateStyle:"short",timeStyle:"short"}); }
    row.dataset.callStatus = status || "";
  }

  async function renderMessages(conversationId) {
    messagesBox.replaceChildren(); seenMessages.clear();
    const { data, error } = await client.from("conversation_messages")
      .select("id,sender_id,content,created_at,attachment_path,attachment_type,attachment_name,reply_to_id").eq("conversation_id",conversationId)
      .order("created_at",{ascending:true}).limit(150);
    if (error) throw error;
    const { data: calls } = await client.from("arcade_calls")
      .select("id,conversation_id,caller_id,callee_id,call_type,status,created_at,updated_at,ended_at")
      .eq("conversation_id",conversationId).order("created_at",{ascending:true}).limit(100);
    const senderIds = [...new Set((data || []).map(m => m.sender_id))];
    let byId = new Map();
    if (senderIds.length) {
      const { data: profiles, error: profileError } = await client.from("profiles")
        .select("id,username,avatar_url,role").in("id",senderIds);
      if (profileError) throw profileError;
      byId = new Map((profiles || []).map(p => [p.id,p]));
      (profiles || []).forEach(p => avatarCache.set(p.id,p.avatar_url || ""));
    }
    const entries = [...(data || []).map(item=>({kind:"message",item,stamp:new Date(item.created_at).getTime()})),
      ...(calls || []).map(item=>({kind:"call",item,stamp:new Date(item.created_at).getTime()}))]
      .sort((a,b)=>a.stamp-b.stamp);
    for (const entry of entries) {
      if (entry.kind === "call") { addCallEvent(entry.item); continue; }
      const message=entry.item, profile=byId.get(message.sender_id)||{};
      const parent=(data||[]).find(item=>item.id===message.reply_to_id);
      await addMessage({...message,reply_preview:parent?(parent.content||"Attachment"):""},profile.username,profile.role,profile);
    }
    if (!entries.length) {
      const empty = document.createElement("p"); empty.className = "chat-empty";
      empty.textContent = "No messages here yet. Say hello!"; messagesBox.append(empty);
    }
  }

  window.addEventListener("arcade:call-updated", event => addCallEvent(event.detail));


  function defaultAvatar() {
    return "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="32" fill="#26364d"/><circle cx="32" cy="23" r="12" fill="#9aabc2"/><path d="M10 60c2-14 10-21 22-21s20 7 22 21" fill="#9aabc2"/></svg>');
  }

  function buildProfileControls() {
    if ($("profile-controls")) { $("profile-avatar-preview").src = currentProfile.avatar_url || defaultAvatar(); return; }
    const box = document.createElement("section"); box.id = "profile-controls"; box.className = "profile-controls";
    const image = document.createElement("img"); image.id = "profile-avatar-preview"; image.className = "profile-avatar";
    image.alt = "Your profile picture"; image.src = currentProfile.avatar_url || defaultAvatar();
    const label = document.createElement("label"); label.className = "avatar-upload-label";
    label.textContent = "PROFILE PICTURE";
    const input = document.createElement("input"); input.type = "file"; input.accept = "image/png,image/jpeg,image/webp,image/gif"; input.id = "avatar-upload";
    label.append(input);
    const note = document.createElement("small"); note.textContent = "PNG, JPG, WEBP, or GIF · up to 2 MB";
    const status = document.createElement("span"); status.id = "avatar-status"; status.setAttribute("role","status");
    box.append(image,label,note,status);
    $("chat-panel").querySelector(".community-panel-heading").after(box);
    input.addEventListener("change", uploadAvatar);
  }

  async function uploadAvatar(event) {
    const file = event.target.files?.[0]; if (!file) return;
    const status = $("avatar-status");
    if (!["image/png","image/jpeg","image/webp","image/gif"].includes(file.type) || file.size > 2*1024*1024) {
      status.textContent = "Choose a PNG, JPG, WEBP, or GIF image under 2 MB."; event.target.value = ""; return;
    }
    status.textContent = "Uploading picture...";
    try {
      const ext = ({ "image/png":"png","image/jpeg":"jpg","image/webp":"webp","image/gif":"gif" })[file.type];
      const path = currentUser.id + "/" + crypto.randomUUID() + "." + ext;
      const { error: uploadError } = await client.storage.from("avatars").upload(path,file,{contentType:file.type,cacheControl:"3600",upsert:false});
      if (uploadError) throw uploadError;
      const { data } = client.storage.from("avatars").getPublicUrl(path);
      const avatarUrl = data.publicUrl;
      const { error: updateError } = await client.from("profiles").update({avatar_url:avatarUrl}).eq("id",currentUser.id);
      if (updateError) throw updateError;
      currentProfile.avatar_url = avatarUrl; avatarCache.set(currentUser.id,avatarUrl);
      $("profile-avatar-preview").src = avatarUrl;
      status.textContent = "Profile picture updated!";
    } catch (error) { status.textContent = error.message || "Could not upload your picture."; }
    event.target.value = "";
  }

  async function openPublicProfile(userId) {
    if (!userId || userId === currentUser.id) return;
    const { data: profile, error } = await client.from("profiles")
      .select("id,username,avatar_url,role,created_at,is_profile_public,profile_description,show_play_activity,allow_friend_requests").eq("id",userId).maybeSingle();
    if (error) return setChatStatus(error.message,true);
    if (!profile || !profile.is_profile_public) return setChatStatus("This profile is private or unavailable.");
    const { data: blockRow, error: blockError } = await client.from("user_blocks")
      .select("blocked_id").eq("blocked_id",userId).maybeSingle();
    if (blockError) return setChatStatus(blockError.message,true);
    const isBlocked = !!blockRow;
    const {data:requestRows,error:requestError}=await client.from("arcade_friend_requests")
      .select("id,status,sender_id,receiver_id,created_at")
      .or("and(sender_id.eq."+currentUser.id+",receiver_id.eq."+userId+"),and(sender_id.eq."+userId+",receiver_id.eq."+currentUser.id+")")
      .order("created_at",{ascending:false}).limit(1);
    if(requestError) return setChatStatus("Could not load friend status: "+requestError.message,true);
    let friendRequest=requestRows?.[0]||null;
    const dialog = document.createElement("dialog"); dialog.className="profile-view-dialog";
    const card=document.createElement("div"); card.className="profile-view-card";
    const avatar=document.createElement("img"); avatar.className="profile-view-avatar"; avatar.alt=""; avatar.dataset.arcadeAvatarUser=profile.id;avatar.dataset.arcadeAvatarOriginal=profile.avatar_url||defaultAvatar();avatar.src=avatarUrl(profile);
    const usernameRow=document.createElement("div"); usernameRow.className="profile-view-username-row";
    const heading=document.createElement("h3"); heading.textContent=profile.username;
    const copyUsernameButton=document.createElement("button");
    copyUsernameButton.type="button"; copyUsernameButton.className="profile-copy-username";
    copyUsernameButton.setAttribute("aria-label","Copy username");
    copyUsernameButton.title="Copy username";
    copyUsernameButton.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="8" y="8" width="12" height="12" rx="2"></rect><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"></path></svg>';
    copyUsernameButton.addEventListener("click",async()=>{
      try{
        if(navigator.clipboard?.writeText) await navigator.clipboard.writeText(profile.username);
        else {
          const temporary=document.createElement("textarea"); temporary.value=profile.username;
          temporary.setAttribute("readonly",""); temporary.style.position="fixed"; temporary.style.opacity="0";
          document.body.append(temporary); temporary.select();
          const copied=document.execCommand("copy"); temporary.remove();
          if(!copied) throw new Error("Copy is unavailable in this browser.");
        }
        copyUsernameButton.title="Username copied";
        copyUsernameButton.setAttribute("aria-label","Username copied");
        copyUsernameButton.classList.add("is-copied");
        setTimeout(()=>{copyUsernameButton.title="Copy username";copyUsernameButton.setAttribute("aria-label","Copy username");copyUsernameButton.classList.remove("is-copied");},1600);
      }catch(error){setChatStatus(error.message||"Could not copy username.",true);}
    });
    usernameRow.append(heading,copyUsernameButton);
    const role=document.createElement("p"); role.className="profile-view-role"; role.textContent=(profile.role||"member").replace("-"," ").toUpperCase();
    const infectedTag=document.createElement("span");infectedTag.className="arcade-infected-role-tag";infectedTag.textContent="INFECTED";infectedTag.dataset.arcadeInfectedUser=userId;infectedTag.dataset.arcadeInfectedKind="tag";infectedTag.classList.toggle("hidden",!virusAvatarUsers.has(userId));role.append(" ",infectedTag);
    const joined=document.createElement("p"); joined.className="profile-view-joined"; joined.textContent="ARCADE member since "+new Date(profile.created_at).toLocaleDateString();
    const originalDescription=profile.profile_description?.trim()||"This player hasn't added a description yet.";
    const description=document.createElement("p"); description.className="profile-view-description"; description.dataset.arcadeInfectedUser=userId;description.dataset.arcadeInfectedKind="description";description.dataset.arcadeOriginalDescription=originalDescription;description.textContent=virusAvatarUsers.has(userId)?"You're next.":originalDescription;
    card.append(avatar,usernameRow,role,joined,description);
    if(profile.show_play_activity){
      const playSection=document.createElement("section"); playSection.className="profile-play-section";
      const playHeading=document.createElement("h4"); playHeading.textContent="GAMES THEY PLAY";
      const playList=document.createElement("div"); playList.className="profile-play-list"; playList.textContent="Loading games...";
      playSection.append(playHeading,playList); card.append(playSection);
      client.rpc("get_public_play_activity",{p_profile_id:userId}).then(async({data,error})=>{
        playList.replaceChildren();
        if(error){playList.textContent="Game activity is unavailable right now.";return;}
        const ids=[...new Set((data||[]).map(row=>String(row.game_id)))];
        if(!ids.length){playList.textContent="No games played yet.";return;}
        const {data:games, error:gamesError}=await client.from("Games").select("*").in("id",ids);
        if(gamesError){playList.textContent="Game activity is unavailable right now.";return;}
        const byId=new Map((games||[]).map(game=>[String(game.id),game]));
        ids.forEach(id=>{
          const game=byId.get(id); if(!game)return;
          const link=document.createElement("a"); link.href="game.html?id="+encodeURIComponent(id);
          link.textContent=String(game["Name of Game"]||game.name||game.Name||game.title||"Game");
          playList.append(link);
        });
        if(!playList.children.length) playList.textContent="No games played yet.";
      });
    }
    const actions=document.createElement("div"); actions.className="profile-view-actions";
    const messageButton=makeButton("MESSAGE USER","hero-button",async()=>{dialog.close();dialog.remove();await startDirectMessage(userId);});
    const friendButton=makeButton("ADD FRIEND","hero-button",async()=>{
      friendButton.disabled=true;
      try{
        if(friendRequest?.status==="pending"&&friendRequest.sender_id===currentUser.id){
          const {error}=await client.from("arcade_friend_requests").update({status:"cancelled"}).eq("id",friendRequest.id).eq("status","pending");
          if(error) throw error;
          friendRequest={...friendRequest,status:"cancelled"};friendButton.textContent="ADD FRIEND";
          setChatStatus("Friend request cancelled.");
        }else if(friendRequest?.status==="pending"&&friendRequest.receiver_id===currentUser.id){
          const {error}=await client.from("arcade_friend_requests").update({status:"accepted"}).eq("id",friendRequest.id).eq("status","pending");
          if(error) throw error;
          friendRequest={...friendRequest,status:"accepted"};friendButton.textContent="FRIENDS";friendButton.disabled=true;
          declineFriendButton.remove();setChatStatus("Friend request accepted. You are now friends!");
        }else{
          const {data,error}=await client.from("arcade_friend_requests").insert({sender_id:currentUser.id,receiver_id:userId}).select("id,status,sender_id,receiver_id,created_at").single();
          if(error) throw error;
          friendRequest=data;friendButton.textContent="REQUEST SENT";friendButton.disabled=true;
          setChatStatus("Friend request sent to "+profile.username+".");
        }
      }catch(e){setChatStatus(e.message||"Could not update friend request.",true);friendButton.disabled=false;}
    });
    const declineFriendButton=makeButton("DECLINE","secondary-button",async()=>{
      if(!friendRequest||friendRequest.status!=="pending"||friendRequest.receiver_id!==currentUser.id)return;
      declineFriendButton.disabled=true;
      const {error}=await client.from("arcade_friend_requests").update({status:"declined"}).eq("id",friendRequest.id).eq("status","pending");
      if(error){setChatStatus(error.message,true);declineFriendButton.disabled=false;return;}
      friendRequest={...friendRequest,status:"declined"};friendButton.textContent="ADD FRIEND";
      friendButton.disabled=profile.allow_friend_requests===false;declineFriendButton.remove();setChatStatus("Friend request declined.");
    });
    if(friendRequest?.status==="accepted"){friendButton.textContent="FRIENDS";friendButton.disabled=true;}
    else if(friendRequest?.status==="pending"&&friendRequest.sender_id===currentUser.id)friendButton.textContent="CANCEL REQUEST";
    else if(friendRequest?.status==="pending"&&friendRequest.receiver_id===currentUser.id)friendButton.textContent="ACCEPT REQUEST";
    else if(isBlocked){friendButton.textContent="USER BLOCKED";friendButton.disabled=true;}
    else if(profile.allow_friend_requests===false){friendButton.textContent="REQUESTS OFF";friendButton.disabled=true;}
    const blockButton=makeButton(isBlocked?"UNBLOCK USER":"BLOCK USER",isBlocked?"secondary-button":"chat-delete-button",async()=>{
      blockButton.disabled=true;
      try {
        const result = isBlocked
          ? await client.from("user_blocks").delete().eq("blocked_id",userId)
          : await client.from("user_blocks").insert({blocker_id:currentUser.id,blocked_id:userId});
        if(result.error) throw result.error;
        dialog.close(); dialog.remove();
        setChatStatus(isBlocked?"User unblocked.":"User blocked. Direct messaging between you will be disabled.");
        if(activeConversationId) await loadConversations(activeConversationId);
      } catch(e){setChatStatus(e.message||"Could not update block settings.",true);blockButton.disabled=false;}
    });
    const close=makeButton("CLOSE","secondary-button",()=>{dialog.close();dialog.remove();});
    actions.append(friendButton); if(friendRequest?.status==="pending"&&friendRequest.receiver_id===currentUser.id) actions.append(declineFriendButton); actions.append(messageButton,blockButton,close); card.append(actions); dialog.append(card);
    document.body.append(dialog); dialog.addEventListener("click",e=>{if(e.target===dialog){dialog.close();dialog.remove();}});
    dialog.showModal();
  }

  function setReplyComposer(message,username){selectedReply={id:message.id};let bar=$("reply-composer-preview");if(!bar){bar=document.createElement("div");bar.id="reply-composer-preview";bar.className="reply-composer-preview";chatForm.before(bar);}bar.replaceChildren();const label=document.createElement("span");label.textContent="Replying to "+username+": "+String(message.content||"Attachment").slice(0,100);const cancel=makeButton("×","reply-cancel-button",()=>{selectedReply=null;clearReplyComposer();});bar.append(label,cancel);chatInput.focus();}
  function clearReplyComposer(){$("reply-composer-preview")?.remove();}
  async function startDirectMessage(userId){if(!userId||userId===currentUser.id)return;const {data:id,error}=await client.rpc("create_arcade_conversation",{p_name:"Direct message",p_is_group:false,p_member_ids:[currentUser.id,userId]});if(error)return setChatStatus(error.message||"Could not open this direct message.",true);await loadConversations(id);}
  async function inviteToActiveGroup(){const c=conversationCache.get(activeConversationId);if(!c?.is_group||c.created_by!==currentUser.id)return;const {data:profiles,error}=await client.from("profiles").select("id,username").eq("is_profile_public",true).neq("id",currentUser.id).order("username").limit(200);if(error)return setChatStatus(error.message,true);const {data:members,error:memberError}=await client.from("conversation_members").select("user_id").eq("conversation_id",activeConversationId);if(memberError)return setChatStatus(memberError.message,true);const existing=new Set((members||[]).map(x=>x.user_id));const choices=(profiles||[]).filter(p=>!existing.has(p.id));if(!choices.length)return setChatStatus("Everyone available is already in this group.");const entered=window.prompt("Enter usernames to invite, separated by commas:\n\n"+choices.map(p=>p.username).join(", "));if(!entered?.trim())return;const wanted=entered.split(",").map(x=>x.trim().toLowerCase()).filter(Boolean);const ids=choices.filter(p=>wanted.includes(p.username.toLowerCase())).map(p=>p.id);if(!ids.length)return setChatStatus("No matching public usernames were selected.",true);const {data,error:inviteError}=await client.rpc("invite_arcade_group_members",{p_conversation_id:activeConversationId,p_user_ids:ids});if(inviteError)return setChatStatus(inviteError.message,true);setChatStatus((data||0)+" user(s) invited.");await loadConversations(activeConversationId);}
  async function uploadGroupAvatar(event){const file=event.target.files?.[0];if(!file)return;if(!["image/png","image/jpeg","image/webp","image/gif"].includes(file.type)||file.size>2*1024*1024){setChatStatus("Choose a PNG, JPG, WEBP, or GIF image under 2 MB.",true);event.target.value="";return;}const c=conversationCache.get(activeConversationId);if(!c?.is_group||c.created_by!==currentUser.id)return;try{const ext=({"image/png":"png","image/jpeg":"jpg","image/webp":"webp","image/gif":"gif"})[file.type];const path=currentUser.id+"/groups/"+activeConversationId+"-"+crypto.randomUUID()+"."+ext;const {error:up}=await client.storage.from("avatars").upload(path,file,{contentType:file.type,cacheControl:"3600",upsert:false});if(up)throw up;const {data}=client.storage.from("avatars").getPublicUrl(path);const {error}=await client.from("conversations").update({avatar_url:data.publicUrl}).eq("id",activeConversationId).eq("created_by",currentUser.id);if(error)throw error;await loadConversations(activeConversationId);setChatStatus("Group picture updated.");}catch(e){setChatStatus(e.message||"Could not update the group picture.",true);}event.target.value="";}
  async function leaveActiveGroup() {
    const conversation=conversationCache.get(activeConversationId);
    if(!conversation?.is_group) return;
    if(!window.confirm("Leave "+conversation.displayName+"? You will no longer see its messages unless someone adds you again.")) return;
    const leavingId=activeConversationId;
    if(realtimeChannel){await client.removeChannel(realtimeChannel);realtimeChannel=null;}
    const {error}=await client.from("conversation_members").delete()
      .eq("conversation_id",leavingId).eq("user_id",currentUser.id);
    if(error) return setChatStatus(error.message||"Could not leave this group.",true);
    activeConversationId=null; window.ArcadeCommunityActiveConversation=null; messagesBox.replaceChildren();
    $("active-chat-title").textContent="Choose a conversation";
    await loadConversations();
    setChatStatus("You left the group.");
  }

  async function toggleConversationMute(id, muted) {
    const { error } = await client.from("conversation_members").update({notifications_silenced:muted})
      .eq("conversation_id",id).eq("user_id",currentUser.id);
    if (error) return setChatStatus(error.message,true);
    await loadConversations(id);
  }

  function buildGlobalChat() {
    if ($("global-chat-panel")) return;
    const panel = document.createElement("section"); panel.id = "global-chat-panel"; panel.className = "global-chat-panel";
    panel.innerHTML = '<div class="global-chat-heading"><div><p class="eyebrow">OPEN TO EVERYONE</p><h3>Community chat</h3></div><span class="community-badge">PUBLIC ROOM</span></div><p class="global-chat-note">Everyone signed in can read and join this conversation. Keep it respectful and do not share private details.</p><div id="global-chat-messages" class="chat-messages" aria-label="Community chat messages" aria-live="polite"><p class="chat-empty">Loading community chat...</p></div><div id="global-reply-preview" class="reply-composer-preview hidden"></div><form id="global-chat-form" class="chat-composer"><label class="sr-only" for="global-chat-input">Write to everyone</label><textarea id="global-chat-input" maxlength="500" rows="2" placeholder="Message everyone (500 characters max)..."></textarea><div class="chat-composer-bottom"><span id="global-chat-count">0 / 500</span><div class="chat-composer-actions"><input id="global-chat-file" class="chat-file-input" type="file" accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime"><button id="global-chat-attach" class="secondary-button" type="button">＋ ATTACH</button><span id="global-chat-file-name" class="chat-file-name"></span><button class="hero-button" type="submit">SEND TO EVERYONE ↗</button></div></div></form>';
    $("chat-panel").querySelector(".messaging-layout").before(panel);
    $("global-chat-input").addEventListener("input",() => $("global-chat-count").textContent = $("global-chat-input").value.length + " / 500");
    $("global-chat-attach").addEventListener("click",() => $("global-chat-file").click());
    $("global-chat-file").addEventListener("change",event => { selectedGlobalFile=event.target.files?.[0]||null; $("global-chat-file-name").textContent=selectedGlobalFile?.name||""; });
    $("global-chat-form").addEventListener("submit",sendGlobalMessage);
  }

  function isReportStaff() {
    return ["moderator","admin","co-designer","owner"].includes(currentProfile?.role);
  }
  function isChatAdmin() {
    return ["admin","owner","co-designer"].includes(currentProfile?.role);
  }
  async function addGlobalMessage(message, profile = {}) {
    const box = $("global-chat-messages"); if (!box || !message) return;
    const row = document.createElement("article"); row.className = "chat-message";
    row.dataset.globalMessage = message.id;
    const avatar = document.createElement("img"); avatar.className = "chat-avatar"; avatar.alt = ""; avatar.dataset.arcadeAvatarUser = profile.id; avatar.dataset.arcadeAvatarOriginal = profile.avatar_url || defaultAvatar(); avatar.src = avatarUrl(profile);
    const main = document.createElement("div"); main.className = "chat-message-main";
    const meta = document.createElement("div"); meta.className = "chat-message-meta";
    const name = document.createElement("button"); name.type="button"; name.className="chat-profile-link"; name.textContent = profile.username || "ARCADE Player"; applyRoleStyle(name, profile.role); name.addEventListener("click",()=>openPublicProfile(message.sender_id));
    const time = document.createElement("time"); time.textContent = new Date(message.created_at).toLocaleString([], {dateStyle:"short",timeStyle:"short"});
    const infectedTag=document.createElement("span");infectedTag.className="arcade-infected-role-tag";infectedTag.textContent="INFECTED";infectedTag.dataset.arcadeInfectedUser=message.sender_id;infectedTag.dataset.arcadeInfectedKind="tag";infectedTag.classList.toggle("hidden",!virusAvatarUsers.has(message.sender_id));meta.append(name,infectedTag,time);main.append(meta);
    if(message.reply_to_id){const quote=document.createElement("div");quote.className="chat-reply-quote";quote.textContent=message.reply_preview||"Replying to an earlier message";main.append(quote);}
    if (message.content) { const body=document.createElement("p"); body.className="chat-message-content"; appendChatContent(body,message.content); main.append(body); }
    const actions = document.createElement("div"); actions.className = "chat-message-actions";
    actions.append(makeButton("REPLY","chat-reply-button",() => setGlobalReply(message,profile.username||"ARCADE Player")));
    actions.append(makeButton("REPORT","chat-report-button",() => reportMessage(message.id)));
    if (isChatAdmin()) actions.append(makeButton("DELETE","chat-delete-button",() => deleteGlobalMessage(message.id)));
    row.append(avatar,main,actions); box.append(row);
    await renderMessageAttachment(row,message);
  }
  function setGlobalReply(message,username){selectedGlobalReply=message;const bar=$("global-reply-preview");bar.classList.remove("hidden");bar.replaceChildren();const label=document.createElement("span");label.textContent="Replying to "+username+": "+String(message.content||"Attachment").slice(0,100);const cancel=makeButton("×","reply-cancel-button",()=>{selectedGlobalReply=null;bar.classList.add("hidden");bar.replaceChildren();});bar.append(label,cancel);$("global-chat-input").focus();}
  async function loadGlobalMessages() {
    const box = $("global-chat-messages"); if (!box) return;
    const { data, error } = await client.from("chat_messages").select("id,sender_id,content,created_at,attachment_path,attachment_type,attachment_name,reply_to_id").order("created_at",{ascending:true}).limit(100);
    if (error) { box.textContent = "Could not load the community chat: " + error.message; return; }
    box.replaceChildren();
    const ids = [...new Set((data || []).map(m => m.sender_id))];
    let profiles = [];
    if (ids.length) {
      const result = await client.from("profiles").select("id,username,avatar_url,role").in("id",ids);
      if (result.error) { box.textContent = result.error.message; return; }
      profiles = result.data || [];
    }
    const byId = new Map(profiles.map(p => [p.id,p]));
    profiles.forEach(p => avatarCache.set(p.id,p.avatar_url || ""));
    const parentIds=[...new Set((data||[]).map(m=>m.reply_to_id).filter(Boolean))];
    let parentMap=new Map();
    if(parentIds.length){const parents=await client.from("chat_messages").select("id,content").in("id",parentIds);if(!parents.error)parentMap=new Map((parents.data||[]).map(m=>[m.id,m.content]));}
    (data || []).forEach(message => addGlobalMessage({...message,reply_preview:parentMap.get(message.reply_to_id)||""},byId.get(message.sender_id) || {}));
    if (!data?.length) { const empty = document.createElement("p"); empty.className = "chat-empty"; empty.textContent = "No messages yet. Start the conversation!"; box.append(empty); }
    box.scrollTop = box.scrollHeight;
  }
  async function deleteGlobalMessage(messageId) {
    if (!isChatAdmin()) return setChatStatus("Only admins, owners, and co-designers can delete community messages.",true);
    if (!window.confirm("Delete this community message? This cannot be undone.")) return;
    const { error } = await client.from("chat_messages").delete().eq("id",messageId);
    if (error) return setChatStatus(error.message || "Could not delete the message.",true);
    document.querySelector('[data-global-message="' + messageId + '"]')?.remove();
    setChatStatus("Community message deleted.");
  }
  async function loadReportQueue() {
    if (!isReportStaff()) return;
    let panel = $("community-report-panel");
    if (!panel) {
      panel = document.createElement("section"); panel.id = "community-report-panel"; panel.className = "community-report-panel";
      panel.innerHTML = '<div class="global-chat-heading"><div><p class="eyebrow">STAFF TOOLS</p><h3>Reported messages</h3></div><button id="refresh-reports" class="secondary-button" type="button">REFRESH</button></div><p class="global-chat-note">Review reports below. Removing a message deletes it from the public chat; the report keeps a copy for the moderation record.</p><div id="community-report-list" class="community-report-list"><p class="chat-empty">Loading reports...</p></div>';
      $("global-chat-panel")?.after(panel);
      $("refresh-reports").addEventListener("click",loadReportQueue);
    }
    const list = $("community-report-list");
    const { data: reports, error } = await client.from("chat_reports")
      .select("id,message_id,reporter_id,reason,created_at,status,message_content_snapshot,message_sender_username_snapshot,message_created_at_snapshot")
      .eq("status","pending").order("created_at",{ascending:false}).limit(100);
    if (error) { list.textContent = "Could not load reports: " + error.message; return; }
    list.replaceChildren();
    if (!reports?.length) { const empty=document.createElement("p"); empty.className="chat-empty"; empty.textContent="No pending reports. You're all caught up."; list.append(empty); return; }
    const reporterIds=[...new Set(reports.map(r=>r.reporter_id))];
    const { data: reporters } = await client.from("profiles").select("id,username").in("id",reporterIds);
    const reporterNames=new Map((reporters||[]).map(p=>[p.id,p.username]));
    reports.forEach(report => {
      const card=document.createElement("article"); card.className="community-report-card";
      const heading=document.createElement("div"); heading.className="community-report-meta";
      const who=document.createElement("strong"); who.textContent="Reported by "+(reporterNames.get(report.reporter_id)||"Player");
      const when=document.createElement("time"); when.textContent=new Date(report.created_at).toLocaleString([], {dateStyle:"short",timeStyle:"short"});
      heading.append(who,when);
      const author=document.createElement("p"); author.className="community-report-author"; author.textContent="Original author: "+(report.message_sender_username_snapshot||"Unknown");
      const content=document.createElement("blockquote"); content.className="community-report-content"; content.textContent=report.message_content_snapshot||"[Message content unavailable]";
      const reason=document.createElement("p"); reason.className="community-report-reason"; reason.textContent="Reason: "+report.reason;
      const actions=document.createElement("div"); actions.className="chat-message-actions";
      if (report.message_id) actions.append(makeButton("DELETE MESSAGE","chat-delete-button",async()=>{
        if (!window.confirm("Delete this reported message from the public chat?")) return;
        const {error:removeError}=await client.rpc("remove_reported_community_message",{p_report_id:report.id});
        if(removeError) return setChatStatus(removeError.message,true);
        document.querySelector('[data-global-message="'+report.message_id+'"]')?.remove();
        setChatStatus("Reported message removed.");
        await loadReportQueue();
      }));
      actions.append(makeButton("DISMISS REPORT","chat-report-dismiss-button",async()=>{
        const {error:updateError}=await client.from("chat_reports").update({status:"dismissed",reviewed_at:new Date().toISOString(),reviewed_by:currentUser.id}).eq("id",report.id);
        if(updateError) return setChatStatus(updateError.message,true);
        await loadReportQueue();
      }));
      card.append(heading,author,content,reason,actions); list.append(card);
    });
  }

  async function loadGameCommentReportQueue() {
    if(!isReportStaff())return;let panel=$("game-comment-report-panel");
    if(!panel){panel=document.createElement("section");panel.id="game-comment-report-panel";panel.className="community-report-panel";panel.innerHTML='<div class="global-chat-heading"><div><p class="eyebrow">STAFF TOOLS</p><h3>Reported game comments</h3></div><button id="refresh-game-comment-reports" class="secondary-button" type="button">REFRESH</button></div><p class="global-chat-note">Review comments reported on game pages. Saved report details remain available if the original comment is deleted.</p><div id="game-comment-report-list" class="community-report-list"></div>';$("community-report-panel")?.after(panel);$("refresh-game-comment-reports").addEventListener("click",loadGameCommentReportQueue);}
    const list=$("game-comment-report-list");const {data:reports,error}=await client.from("game_comment_reports").select("id,comment_id,reporter_id,game_id,game_name,comment_content_snapshot,comment_author_username_snapshot,reason,created_at").eq("status","pending").order("created_at",{ascending:false}).limit(100);
    if(error){list.textContent="Could not load game comment reports: "+error.message;return;}list.replaceChildren();if(!reports?.length){const p=document.createElement("p");p.className="chat-empty";p.textContent="No pending game comment reports.";list.append(p);return;}
    const ids=[...new Set(reports.map(r=>r.reporter_id))];const {data:people}=await client.from("profiles").select("id,username").in("id",ids);const names=new Map((people||[]).map(p=>[p.id,p.username]));
    reports.forEach(r=>{const card=document.createElement("article");card.className="community-report-card";const head=document.createElement("div");head.className="community-report-meta";const who=document.createElement("strong");who.textContent="Reported by "+(names.get(r.reporter_id)||"Player");const when=document.createElement("time");when.textContent=new Date(r.created_at).toLocaleString([],{dateStyle:"short",timeStyle:"short"});head.append(who,when);const game=document.createElement("p");game.className="community-report-author";game.textContent="Game: "+r.game_name+" (ID "+r.game_id+")";const author=document.createElement("p");author.className="community-report-author";author.textContent="Comment author: "+r.comment_author_username_snapshot;const content=document.createElement("blockquote");content.className="community-report-content";content.textContent=r.comment_content_snapshot;const reason=document.createElement("p");reason.className="community-report-reason";reason.textContent="Reason: "+r.reason;const actions=document.createElement("div");actions.className="chat-message-actions";
      if(r.comment_id)actions.append(makeButton("DELETE COMMENT","chat-delete-button",async()=>{if(!confirm("Delete this reported game comment?"))return;const {error:delErr}=await client.from("game_comments").delete().eq("id",r.comment_id);if(delErr)return setChatStatus(delErr.message,true);const {error:upErr}=await client.from("game_comment_reports").update({status:"actioned",reviewed_at:new Date().toISOString(),reviewed_by:currentUser.id}).eq("id",r.id);if(upErr)return setChatStatus(upErr.message,true);await loadGameCommentReportQueue();}));
      actions.append(makeButton("DISMISS REPORT","chat-report-dismiss-button",async()=>{const {error:upErr}=await client.from("game_comment_reports").update({status:"dismissed",reviewed_at:new Date().toISOString(),reviewed_by:currentUser.id}).eq("id",r.id);if(upErr)return setChatStatus(upErr.message,true);await loadGameCommentReportQueue();}));card.append(head,game,author,content,reason,actions);list.append(card);});
  }

  async function sendGlobalMessage(event) {
    event.preventDefault();
    const input = $("global-chat-input"), content = input.value.trim();
    const file=selectedGlobalFile;
    if ((!content&&!file) || content.length > 500) return;
    const button = $("global-chat-form").querySelector("button[type=submit]"); button.disabled = true;
    try {
      let attachment={}; if(file) attachment=await uploadChatAttachment(file,"global");
      const { error } = await client.from("chat_messages").insert({sender_id:currentUser.id,content,reply_to_id:selectedGlobalReply?.id||null,...attachment});
      if(error) throw error;
      input.value=""; selectedGlobalFile=null; selectedGlobalReply=null; $("global-reply-preview")?.classList.add("hidden"); $("global-reply-preview")?.replaceChildren(); $("global-chat-file").value=""; $("global-chat-file-name").textContent="";
      $("global-chat-count").textContent="0 / 500"; setChatStatus("Message sent.");
    } catch(error) { setChatStatus(error.message||"Could not send your message.",true); }
    finally { button.disabled=false; }
  }

  function subscribeGlobalChat() {
    if (globalRealtime) client.removeChannel(globalRealtime);
    globalRealtime = client.channel("arcade-global-community")
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"chat_messages"},async payload => {
        const box = $("global-chat-messages");
        if (!box || document.querySelector('[data-global-message="' + payload.new.id + '"]')) return;
        const { data: profile } = await client.from("profiles").select("username,avatar_url,role").eq("id",payload.new.sender_id).maybeSingle();
        addGlobalMessage(payload.new,profile||{});
        box.scrollTop = box.scrollHeight;
      })
      .on("postgres_changes",{event:"DELETE",schema:"public",table:"chat_messages"},payload => {
        const oldId=payload.old?.id;
        if(oldId) document.querySelector('[data-global-message="'+oldId+'"]')?.remove();
      }).subscribe();
  }

  async function reportMessage(messageId) {
    const reason = window.prompt("Why are you reporting this message? (Do not include personal information.)");
    if (!reason?.trim()) return;
    const { error } = await client.from("chat_reports").insert({
      message_id:messageId, reporter_id:currentUser.id, reason:reason.trim().slice(0,300)
    });
    setChatStatus(error ? (error.message || "Could not submit the report.") : "Thanks. Your report was submitted for review.", !!error);
  }

  $("new-direct-button").addEventListener("click", async () => {
    const { data: profiles, error } = await client.from("profiles").select("id,username")
      .neq("id",currentUser.id).order("username").limit(200);
    if (error) return setChatStatus(error.message,true);
    if (!profiles?.length) return setChatStatus("No other accounts are available yet.");
    const chosen = window.prompt("Enter the exact username of the person you want to message:\n\n" +
      profiles.map(p => p.username).join(", "));
    if (!chosen?.trim()) return;
    const target = profiles.find(p => p.username.toLowerCase() === chosen.trim().toLowerCase());
    if (!target) return setChatStatus("I couldn't find that username. Check the spelling and try again.",true);
    try {
      const { data: id, error: createError } = await client.rpc("create_arcade_conversation", {
        p_name:"Direct message", p_is_group:false, p_member_ids:[currentUser.id,target.id]
      });
      if (createError) throw createError;
      await loadConversations(id);
    } catch (error) { setChatStatus(error.message || "Could not create the direct chat.",true); }
  });

  $("new-group-button").addEventListener("click", async () => {
    const { data: profiles, error } = await client.from("profiles").select("id,username")
      .neq("id",currentUser.id).order("username").limit(200);
    if (error) return setChatStatus(error.message,true);
    if (!profiles || profiles.length < 2) return setChatStatus("A group needs at least two other registered users.",true);
    const groupName = window.prompt("What should the group be called? (1–60 characters)");
    if (!groupName?.trim()) return;
    if (groupName.trim().length > 60) return setChatStatus("Group names must be 60 characters or fewer.",true);
    const entered = window.prompt("Enter usernames to add, separated by commas:\n\n" + profiles.map(p => p.username).join(", "));
    if (!entered?.trim()) return;
    const wanted = entered.split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
    const selected = profiles.filter(p => wanted.includes(p.username.toLowerCase()));
    if (selected.length < 2) return setChatStatus("Choose at least two valid usernames for a group.",true);
    try {
      const { data: id, error: createError } = await client.rpc("create_arcade_conversation", {
        p_name:groupName.trim(), p_is_group:true, p_member_ids:[currentUser.id,...selected.map(p => p.id)]
      });
      if (createError) throw createError;
      await loadConversations(id);
    } catch (error) { setChatStatus(error.message || "Could not create the group.",true); }
  });

  $("leave-group-button").addEventListener("click",leaveActiveGroup);
  $("invite-group-button")?.addEventListener("click",inviteToActiveGroup);
  $("group-avatar-button")?.addEventListener("click",()=>$("group-avatar-file").click());
  $("group-avatar-file")?.addEventListener("change",uploadGroupAvatar);

  $("rename-group-button").addEventListener("click", async () => {
    const conversation = conversationCache.get(activeConversationId);
    if (!conversation || !conversation.is_group || conversation.created_by !== currentUser.id) return;
    const nextName = window.prompt("Choose a new group name:",conversation.name);
    if (!nextName?.trim()) return;
    if (nextName.trim().length > 60) return setChatStatus("Group names must be 60 characters or fewer.",true);
    const { error } = await client.from("conversations").update({name:nextName.trim()}).eq("id",activeConversationId);
    if (error) return setChatStatus(error.message,true);
    await loadConversations(activeConversationId);
  });

  $("chat-attach").addEventListener("click",()=>$("chat-file").click());
  $("chat-file").addEventListener("change",event=>{ selectedConversationFile=event.target.files?.[0]||null; $("chat-file-name").textContent=selectedConversationFile?.name||""; });
  chatInput.addEventListener("input", () => { charCount.textContent = chatInput.value.length + " / 500"; });
  chatForm.addEventListener("submit", async event => {
    event.preventDefault();
    const content = chatInput.value.trim();
    const file=selectedConversationFile;
    if ((!content&&!file) || !activeConversationId) return;
    if (content.length > 500) return setChatStatus("Messages must be 500 characters or fewer.",true);
    if (Date.now() - lastSentAt < 1500) return setChatStatus("Please wait a moment before sending another message.");
    const button = chatForm.querySelector("button[type=submit]"); button.disabled = true;
    try {
      let attachment={}; if(file) attachment=await uploadChatAttachment(file,activeConversationId);
      const { error } = await client.from("conversation_messages").insert({
        conversation_id:activeConversationId, sender_id:currentUser.id, content, reply_to_id:selectedReply?.id||null,...attachment
      });
      if (error) throw error;
      lastSentAt=Date.now(); chatInput.value=""; selectedConversationFile=null; selectedReply=null; clearReplyComposer();
      $("chat-file").value=""; $("chat-file-name").textContent="";
      charCount.textContent="0 / 500"; setChatStatus("Message sent.");
    } catch (error) { setChatStatus(error.message || "Could not send your message.",true); }
    finally { button.disabled = false; chatInput.focus(); }
  });

  client.auth.onAuthStateChange((_event,session) => {
    window.setTimeout(async () => {
      try { await handleSession(session); }
      catch (error) { setAuthStatus(error.message || "Could not load your account.",true); authPanel.classList.remove("hidden"); chatPanel.classList.add("hidden"); }
    },0);
  });
  client.auth.getSession().then(async ({data,error}) => {
    if (error) throw error; await handleSession(data.session);
    if (!data.session) setAuthStatus("Create an account or log in to join the chat.");
  }).catch(error => setAuthStatus(error.message || "Could not check your session.",true));
})();