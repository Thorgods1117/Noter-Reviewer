(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const authPanel = $("auth-panel");
  const chatPanel = $("chat-panel");
  const authStatus = $("auth-status");
  const chatStatus = $("chat-status");
  const messagesBox = $("chat-messages");
  const chatForm = $("chat-form");
  const chatInput = $("chat-input");
  const charCount = $("chat-char-count");

  const cfg = window.SUPABASE_CONFIG || {};
  if (!window.supabase || !cfg.url || !cfg.anonKey) {
    authStatus.textContent = "Supabase is not configured. Check config.js.";
    return;
  }

  const client = window.supabase.createClient(cfg.url, cfg.anonKey);
  let currentUser = null;
  let currentProfile = null;
  let realtimeChannel = null;
  let lastSentAt = 0;
  const seenMessages = new Set();

  function setAuthStatus(message, isError = false) {
    authStatus.textContent = message;
    authStatus.classList.toggle("is-error", isError);
  }

  function setChatStatus(message, isError = false) {
    chatStatus.textContent = message;
    chatStatus.classList.toggle("is-error", isError);
  }

  function validUsername(value) {
    return /^[A-Za-z0-9_]{3,20}$/.test(value);
  }

  $("signup-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const username = $("signup-username").value.trim();
    const email = $("signup-email").value.trim();
    const password = $("signup-password").value;

    if (!validUsername(username)) {
      setAuthStatus("Username must be 3–20 characters and use only letters, numbers, or underscores.", true);
      return;
    }
    if (password.length < 8) {
      setAuthStatus("Password must be at least 8 characters.", true);
      return;
    }

    const button = event.currentTarget.querySelector("button[type=submit]");
    button.disabled = true;
    setAuthStatus("Creating your account...");
    try {
      const { data, error } = await client.auth.signUp({
        email,
        password,
        options: { data: { username } }
      });
      if (error) throw error;

      if (data.session) {
        setAuthStatus("Account created! You're signed in.");
        await handleSession(data.session);
      } else {
        setAuthStatus("Account created. Check your email for a confirmation message, then come back and log in. If confirmation is disabled, try logging in now.");
      }
    } catch (error) {
      setAuthStatus(error.message || "Could not create your account.", true);
    } finally {
      button.disabled = false;
    }
  });

  $("login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = event.currentTarget.querySelector("button[type=submit]");
    button.disabled = true;
    setAuthStatus("Logging in...");
    try {
      const { data, error } = await client.auth.signInWithPassword({
        email: $("login-email").value.trim(),
        password: $("login-password").value
      });
      if (error) throw error;
      await handleSession(data.session);
    } catch (error) {
      setAuthStatus(error.message || "Could not log in.", true);
    } finally {
      button.disabled = false;
    }
  });

  $("logout-button").addEventListener("click", async () => {
    const { error } = await client.auth.signOut();
    if (error) setChatStatus(error.message, true);
  });

  async function handleSession(session) {
    currentUser = session?.user || null;
    if (!currentUser) {
      authPanel.classList.remove("hidden");
      chatPanel.classList.add("hidden");
      currentProfile = null;
      if (realtimeChannel) {
        await client.removeChannel(realtimeChannel);
        realtimeChannel = null;
      }
      return;
    }

    const { data: profile, error } = await client
      .from("profiles")
      .select("id, username")
      .eq("id", currentUser.id)
      .maybeSingle();

    if (error) throw error;
    currentProfile = profile;
    if (!currentProfile) {
      throw new Error("Your profile is not ready yet. Please refresh in a moment.");
    }

    $("current-username").textContent = currentProfile.username;
    authPanel.classList.add("hidden");
    chatPanel.classList.remove("hidden");
    await startChat();
  }

  function addMessage(message, username) {
    if (!message || seenMessages.has(message.id)) return;
    seenMessages.add(message.id);

    const row = document.createElement("article");
    row.className = "chat-message";
    const meta = document.createElement("div");
    meta.className = "chat-message-meta";
    const name = document.createElement("strong");
    name.textContent = username || "ARCADE Player";
    const time = document.createElement("time");
    const date = new Date(message.created_at);
    time.dateTime = message.created_at;
    time.textContent = date.toLocaleString([], { dateStyle: "short", timeStyle: "short" });
    meta.append(name, time);

    const body = document.createElement("p");
    body.className = "chat-message-content";
    body.textContent = message.content;

    const report = document.createElement("button");
    report.type = "button";
    report.className = "chat-report-button";
    report.textContent = "REPORT";
    report.addEventListener("click", () => reportMessage(message.id));

    row.append(meta, body, report);
    messagesBox.append(row);
    messagesBox.scrollTop = messagesBox.scrollHeight;
  }

  async function reportMessage(messageId) {
    const reason = window.prompt("Why are you reporting this message? (Do not include personal information.)");
    if (!reason || !reason.trim()) return;
    const cleanReason = reason.trim().slice(0, 300);
    const { error } = await client.from("chat_reports").insert({
      message_id: messageId,
      reporter_id: currentUser.id,
      reason: cleanReason
    });
    if (error) {
      setChatStatus(error.message || "Could not submit the report.", true);
    } else {
      setChatStatus("Thanks. Your report was submitted for review.");
    }
  }

  async function renderExistingMessages() {
    messagesBox.replaceChildren();
    seenMessages.clear();

    const { data: messages, error } = await client
      .from("chat_messages")
      .select("id, sender_id, content, created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;

    const rows = (messages || []).reverse();
    const ids = [...new Set(rows.map((message) => message.sender_id))];
    let profilesById = new Map();

    if (ids.length) {
      const { data: profiles, error: profileError } = await client
        .from("profiles")
        .select("id, username")
        .in("id", ids);
      if (profileError) throw profileError;
      profilesById = new Map((profiles || []).map((profile) => [profile.id, profile.username]));
    }

    rows.forEach((message) => addMessage(message, profilesById.get(message.sender_id)));
    if (!rows.length) {
      const empty = document.createElement("p");
      empty.className = "chat-empty";
      empty.textContent = "No messages yet. Start the conversation!";
      messagesBox.append(empty);
    }
  }

  async function startChat() {
    setChatStatus("Loading recent messages...");
    await renderExistingMessages();
    setChatStatus("Live chat connected.");

    if (realtimeChannel) await client.removeChannel(realtimeChannel);
    realtimeChannel = client
      .channel("arcade-community-chat")
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "chat_messages"
      }, async (payload) => {
        const message = payload.new;
        if (seenMessages.has(message.id)) return;
        const { data: profile } = await client
          .from("profiles")
          .select("username")
          .eq("id", message.sender_id)
          .maybeSingle();
        addMessage(message, profile?.username);
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") setChatStatus("Live chat connected.");
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setChatStatus("Live updates disconnected. Refresh to reconnect.", true);
        }
      });
  }

  chatInput.addEventListener("input", () => {
    charCount.textContent = `${chatInput.value.length} / 500`;
  });

  chatForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const content = chatInput.value.trim();
    if (!content) return;
    if (content.length > 500) {
      setChatStatus("Messages must be 500 characters or fewer.", true);
      return;
    }
    if (Date.now() - lastSentAt < 2000) {
      setChatStatus("Please wait a moment before sending another message.", true);
      return;
    }

    const sendButton = chatForm.querySelector("button[type=submit]");
    sendButton.disabled = true;
    try {
      const { error } = await client.from("chat_messages").insert({
        sender_id: currentUser.id,
        content
      });
      if (error) throw error;
      lastSentAt = Date.now();
      chatInput.value = "";
      charCount.textContent = "0 / 500";
      setChatStatus("Message sent.");
    } catch (error) {
      setChatStatus(error.message || "Could not send your message.", true);
    } finally {
      sendButton.disabled = false;
      chatInput.focus();
    }
  });

  client.auth.onAuthStateChange((_event, session) => {
    // Defer Supabase queries until after the auth callback returns.
    window.setTimeout(async () => {
      try {
        await handleSession(session);
      } catch (error) {
        setAuthStatus(error.message || "Could not load your account.", true);
        authPanel.classList.remove("hidden");
        chatPanel.classList.add("hidden");
      }
    }, 0);
  });

  client.auth.getSession().then(async ({ data, error }) => {
    if (error) throw error;
    await handleSession(data.session);
    if (!data.session) setAuthStatus("Create an account or log in to join the chat.");
  }).catch((error) => setAuthStatus(error.message || "Could not check your session.", true));
})();