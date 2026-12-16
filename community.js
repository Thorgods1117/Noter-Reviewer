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
  let currentUser = null, currentProfile = null, realtimeChannel = null;
  let activeConversationId = null, lastSentAt = 0;
  const seenMessages = new Set(), conversationCache = new Map();

  function setAuthStatus(message, error = false) {
    authStatus.textContent = message; authStatus.classList.toggle("is-error", error);
  }
  function setChatStatus(message, error = false) {
    chatStatus.textContent = message; chatStatus.classList.toggle("is-error", error);
  }
  function validUsername(value) { return /^[A-Za-z0-9_]{3,20}$/.test(value); }

  $("signup-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const username = $("signup-username").value.trim();
    const email = $("signup-email").value.trim();
    const password = $("signup-password").value;
    if (!validUsername(username)) return setAuthStatus("Username must be 3–20 characters and use only letters, numbers, or underscores.", true);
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
      currentProfile = null; activeConversationId = null;
      if (realtimeChannel) { await client.removeChannel(realtimeChannel); realtimeChannel = null; }
      return;
    }
    const { data: profile, error } = await client.from("profiles").select("id,username").eq("id", currentUser.id).maybeSingle();
    if (error) throw error;
    if (!profile) throw new Error("Your profile is not ready yet. Please refresh in a moment.");
    currentProfile = profile; $("current-username").textContent = profile.username;
    authPanel.classList.add("hidden"); chatPanel.classList.remove("hidden");
    await loadConversations();
  }

  function makeButton(label, className, onClick) {
    const button = document.createElement("button"); button.type = "button";
    button.className = className; button.textContent = label; button.addEventListener("click", onClick);
    return button;
  }

  async function loadConversations(selectId = null) {
    setChatStatus("Loading your conversations...");
    const { data: memberships, error: memberError } = await client.from("conversation_members")
      .select("conversation_id").eq("user_id", currentUser.id);
    if (memberError) throw memberError;
    const ids = (memberships || []).map(row => row.conversation_id);
    const list = $("conversation-list"); list.replaceChildren(); conversationCache.clear();
    if (!ids.length) {
      const empty = document.createElement("p"); empty.className = "chat-empty";
      empty.textContent = "No conversations yet. Start a direct chat or create a group.";
      list.append(empty); messagesBox.replaceChildren();
      activeConversationId = null; $("active-chat-title").textContent = "Choose a conversation";
      setChatStatus("You're ready to start chatting."); return;
    }
    const { data: conversations, error } = await client.from("conversations")
      .select("id,name,is_group,created_by,created_at").in("id", ids).order("created_at", { ascending: false });
    if (error) throw error;
    const { data: allMembers, error: allMembersError } = await client.from("conversation_members")
      .select("conversation_id,user_id").in("conversation_id", ids);
    if (allMembersError) throw allMembersError;
    const userIds = [...new Set((allMembers || []).map(row => row.user_id))];
    const { data: profiles, error: profilesError } = await client.from("profiles")
      .select("id,username").in("id", userIds);
    if (profilesError) throw profilesError;
    const names = new Map((profiles || []).map(p => [p.id,p.username]));
    (conversations || []).forEach(conversation => {
      const memberRows = (allMembers || []).filter(row => row.conversation_id === conversation.id);
      const otherNames = memberRows.filter(row => row.user_id !== currentUser.id)
        .map(row => names.get(row.user_id) || "ARCADE Player");
      const displayName = conversation.is_group ? conversation.name : (otherNames[0] || "Direct chat");
      conversationCache.set(conversation.id, { ...conversation, displayName });
      const button = makeButton("", "conversation-item" + (conversation.id === (selectId || activeConversationId) ? " is-active" : ""),
        () => openConversation(conversation.id));
      const title = document.createElement("strong"); title.textContent = displayName;
      const sub = document.createElement("small"); sub.textContent = conversation.is_group ? "GROUP CHAT" : "DIRECT MESSAGE";
      button.append(title, sub); list.append(button);
    });
    const nextId = selectId && conversationCache.has(selectId) ? selectId :
      (activeConversationId && conversationCache.has(activeConversationId) ? activeConversationId : conversations?.[0]?.id);
    if (nextId) await openConversation(nextId);
    setChatStatus("Your conversations are up to date.");
  }

  async function openConversation(id) {
    const conversation = conversationCache.get(id); if (!conversation) return;
    activeConversationId = id;
    $("active-chat-title").textContent = conversation.displayName;
    $("rename-group-button").classList.toggle("hidden",
      !conversation.is_group || conversation.created_by !== currentUser.id);
    [...$("conversation-list").querySelectorAll(".conversation-item")].forEach(button => {
      button.classList.toggle("is-active", button.querySelector("strong")?.textContent === conversation.displayName);
    });
    await renderMessages(id);
    if (realtimeChannel) await client.removeChannel(realtimeChannel);
    realtimeChannel = client.channel("arcade-conversation-" + id)
      .on("postgres_changes", { event:"INSERT", schema:"public", table:"conversation_messages",
        filter:"conversation_id=eq." + id }, async payload => {
          if (activeConversationId !== id || seenMessages.has(payload.new.id)) return;
          const { data: sender } = await client.from("profiles").select("username")
            .eq("id", payload.new.sender_id).maybeSingle();
          addMessage(payload.new, sender?.username);
        })
      .subscribe(status => {
        if (status === "SUBSCRIBED") setChatStatus("Live chat connected.");
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") setChatStatus("Live updates disconnected. Refresh to reconnect.", true);
      });
  }

  function addMessage(message, username) {
    if (!message || seenMessages.has(message.id)) return;
    seenMessages.add(message.id);
    const row = document.createElement("article"); row.className = "chat-message";
    const meta = document.createElement("div"); meta.className = "chat-message-meta";
    const name = document.createElement("strong"); name.textContent = username || "ARCADE Player";
    const time = document.createElement("time"); const date = new Date(message.created_at);
    time.dateTime = message.created_at; time.textContent = date.toLocaleString([], {dateStyle:"short",timeStyle:"short"});
    meta.append(name,time);
    const body = document.createElement("p"); body.className = "chat-message-content"; body.textContent = message.content;
    const report = makeButton("REPORT","chat-report-button",() => reportMessage(message.id));
    row.append(meta,body,report); messagesBox.append(row); messagesBox.scrollTop = messagesBox.scrollHeight;
  }

  async function renderMessages(conversationId) {
    messagesBox.replaceChildren(); seenMessages.clear();
    const { data, error } = await client.from("conversation_messages")
      .select("id,sender_id,content,created_at").eq("conversation_id",conversationId)
      .order("created_at",{ascending:true}).limit(150);
    if (error) throw error;
    const senderIds = [...new Set((data || []).map(m => m.sender_id))];
    let byId = new Map();
    if (senderIds.length) {
      const { data: profiles, error: profileError } = await client.from("profiles")
        .select("id,username").in("id",senderIds);
      if (profileError) throw profileError;
      byId = new Map((profiles || []).map(p => [p.id,p.username]));
    }
    (data || []).forEach(message => addMessage(message,byId.get(message.sender_id)));
    if (!data?.length) {
      const empty = document.createElement("p"); empty.className = "chat-empty";
      empty.textContent = "No messages here yet. Say hello!"; messagesBox.append(empty);
    }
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

  chatInput.addEventListener("input", () => { charCount.textContent = chatInput.value.length + " / 500"; });
  chatForm.addEventListener("submit", async event => {
    event.preventDefault();
    const content = chatInput.value.trim();
    if (!content || !activeConversationId) return;
    if (content.length > 500) return setChatStatus("Messages must be 500 characters or fewer.",true);
    if (Date.now() - lastSentAt < 1500) return setChatStatus("Please wait a moment before sending another message.");
    const button = chatForm.querySelector("button[type=submit]"); button.disabled = true;
    try {
      const { error } = await client.from("conversation_messages").insert({
        conversation_id:activeConversationId, sender_id:currentUser.id, content
      });
      if (error) throw error;
      lastSentAt = Date.now(); chatInput.value = ""; charCount.textContent = "0 / 500"; setChatStatus("Message sent.");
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