(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const cfg = window.SUPABASE_CONFIG || {};
  const authGate = $("alfred-auth-gate");
  const app = $("alfred-chat-app");
  const list = $("alfred-conversation-list");
  const messagesBox = $("alfred-messages");
  const input = $("alfred-input");
  const status = $("alfred-chat-status");
  const sendButton = $("alfred-send-button");
  const deleteButton = $("alfred-delete-chat");
  const MODEL_ID = "Qwen2.5-0.5B-Instruct-q4f16_1-MLC";

  if (!window.supabase || !cfg.url || !cfg.anonKey) {
    authGate.classList.remove("hidden");
    authGate.querySelector("p").textContent = "ARCADE could not connect to Supabase. Please try again later.";
    return;
  }

  const client = window.supabase.createClient(cfg.url, cfg.anonKey);
  let user = null;
  let activeConversationId = null;
  let activeMessages = [];
  let sending = false;
  let engine = null;
  let enginePromise = null;
  let conversationListLoadSequence = 0;

  function createAlfredCharacter() {
    const character = document.createElement("div");
    character.className = "robot-character alfred-profile-character";
    character.setAttribute("aria-hidden", "true");
    character.innerHTML = "<span class=\"robot-antenna\"></span><span class=\"robot-face\"><span class=\"robot-eyes\"><i></i><i></i></span><span class=\"robot-mouth\"></span></span><span class=\"robot-name-tag\">ALFRED</span>";
    return character;
  }

  function setStatus(message, isError) {
    status.textContent = message;
    status.classList.toggle("is-error", Boolean(isError));
  }

  function safeTitle(text) {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    return (clean || "New conversation").slice(0, 58);
  }

  function clearWelcome() {
    const welcome = messagesBox.querySelector(".alfred-welcome");
    if (welcome) welcome.remove();
  }

  function showWelcome() {
    messagesBox.replaceChildren();
    const wrap = document.createElement("div");
    wrap.className = "alfred-welcome";
    const robot = document.createElement("div");
    robot.className = "alfred-robot-large";
    robot.setAttribute("aria-hidden", "true");
    robot.innerHTML = "<svg class=\"alfred-bot-icon\" viewBox=\"0 0 64 64\" aria-hidden=\"true\"><rect x=\"13\" y=\"18\" width=\"38\" height=\"32\" rx=\"10\" fill=\"#dce8f7\" stroke=\"#526b91\" stroke-width=\"3\"/><path d=\"M32 18V10m-4 0h8\" stroke=\"#dce8f7\" stroke-width=\"3\" stroke-linecap=\"round\"/><circle cx=\"24\" cy=\"33\" r=\"4\" fill=\"#6357d9\"/><circle cx=\"40\" cy=\"33\" r=\"4\" fill=\"#6357d9\"/><path d=\"M24 42q8 7 16 0\" fill=\"none\" stroke=\"#526b91\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M13 29H7m50 0h-6M23 50v5m18-5v5\" stroke=\"#dce8f7\" stroke-width=\"3\" stroke-linecap=\"round\"/></svg>";
    const title = document.createElement("h3");
    title.textContent = "Hey! I'm Alfred.";
    const copy = document.createElement("p");
    copy.textContent = "I'm a free AI that runs right here in your browser. What would you like to ask?";
    const suggestions = document.createElement("div");
    suggestions.className = "alfred-suggestions";
    [
      ["Recommend a game", "Can you recommend a game to try?"],
      ["Explain ARCADE", "Can you explain how ARCADE works?"],
      ["Help with a question", "Can you help me with a question?"]
    ].forEach(item => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = item[0];
      button.addEventListener("click", () => { input.value = item[1]; input.focus(); });
      suggestions.append(button);
    });
    wrap.append(robot, title, copy, suggestions);
    messagesBox.append(wrap);
  }

  function setBusy(value) {
    sending = value;
    sendButton.disabled = value;
    $("alfred-new-chat").disabled = value;
    input.disabled = value;
    sendButton.textContent = value ? "THINKING..." : "SEND ↗";
  }

  function appendMessage(message) {
    clearWelcome();
    const row = document.createElement("article");
    row.className = "alfred-message alfred-message-" + (message.role === "assistant" ? "assistant" : "user");
    const avatar = document.createElement("div");
    avatar.className = "alfred-message-avatar";
    if (message.role === "assistant") { avatar.classList.add("alfred-assistant-avatar"); avatar.innerHTML = "<svg class=\"alfred-bot-icon\" viewBox=\"0 0 64 64\" aria-hidden=\"true\"><rect x=\"13\" y=\"18\" width=\"38\" height=\"32\" rx=\"10\" fill=\"#dce8f7\" stroke=\"#526b91\" stroke-width=\"3\"/><path d=\"M32 18V10m-4 0h8\" stroke=\"#dce8f7\" stroke-width=\"3\" stroke-linecap=\"round\"/><circle cx=\"24\" cy=\"33\" r=\"4\" fill=\"#6357d9\"/><circle cx=\"40\" cy=\"33\" r=\"4\" fill=\"#6357d9\"/><path d=\"M24 42q8 7 16 0\" fill=\"none\" stroke=\"#526b91\" stroke-width=\"3\" stroke-linecap=\"round\"/><path d=\"M13 29H7m50 0h-6M23 50v5m18-5v5\" stroke=\"#dce8f7\" stroke-width=\"3\" stroke-linecap=\"round\"/></svg>"; } else { avatar.textContent = (user?.user_metadata?.username || "Y").slice(0, 1).toUpperCase(); }
    const body = document.createElement("div");
    body.className = "alfred-message-body";
    const name = document.createElement("strong");
    name.className = "alfred-message-name";
    name.textContent = message.role === "assistant" ? "Alfred" : "You";
    const content = document.createElement("div");
    content.className = "alfred-message-text";
    content.textContent = message.content || "";
    body.append(name, content);
    row.append(avatar, body);
    messagesBox.append(row);
    messagesBox.scrollTop = messagesBox.scrollHeight;
  }

  async function loadConversationList() {
    const loadSequence = ++conversationListLoadSequence;
    list.replaceChildren();
    const { data, error } = await client.from("alfred_conversations")
      .select("id,title,updated_at").eq("user_id", user.id)
      .order("updated_at", { ascending: false }).limit(60);
    if (loadSequence !== conversationListLoadSequence) return;
    if (error) {
      const note = document.createElement("p");
      note.className = "alfred-history-empty";
      note.textContent = "Could not load saved chats.";
      list.append(note);
      console.warn("Alfred conversation list error:", error.message);
      return;
    }
    const uniqueConversations = [...new Map((data || []).map(item => [String(item.id), item])).values()];
    $("alfred-chat-count").textContent = String(uniqueConversations.length);
    if (!uniqueConversations.length) {
      const note = document.createElement("p");
      note.className = "alfred-history-empty";
      note.textContent = "Your chats will appear here.";
      list.append(note);
      return;
    }
    uniqueConversations.forEach(conversation => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "alfred-history-item" + (conversation.id === activeConversationId ? " active" : "");
      button.textContent = conversation.title || "New conversation";
      button.title = conversation.title || "New conversation";
      button.addEventListener("click", () => openConversation(conversation.id));
      list.append(button);
    });
  }

  async function openConversation(id) {
    if (sending) return;
    activeConversationId = id;
    activeMessages = [];
    messagesBox.replaceChildren();
    deleteButton.classList.remove("hidden");
    setStatus("Loading conversation...");
    const { data, error } = await client.from("alfred_messages")
      .select("id,role,content,created_at").eq("conversation_id", id)
      .order("created_at", { ascending: true }).limit(100);
    if (error) {
      setStatus("Could not load this conversation. Please try again.", true);
      return;
    }
    for (const message of data || []) {
      activeMessages.push({ role: message.role, content: message.content || "" });
      appendMessage(message);
    }
    if (!data?.length) showWelcome();
    setStatus("Your saved conversation is private to your account.");
    await loadConversationList();
  }

  async function startNewChat() {
    if (sending) return;
    activeConversationId = null;
    activeMessages = [];
    deleteButton.classList.add("hidden");
    showWelcome();
    setStatus("New conversation. Alfred runs locally in your browser.");
    await loadConversationList();
    input.focus();
  }

  async function getEngine() {
    if (engine) return engine;
    if (enginePromise) return enginePromise;
    if (!navigator.gpu) {
      throw new Error("This browser or device does not support WebGPU, which Alfred needs to run the free AI locally. Try an up-to-date Chrome or Edge browser on a supported device.");
    }
    enginePromise = (async () => {
      setStatus("Loading Alfred's AI engine...");
      const webllm = await import("https://esm.run/@mlc-ai/web-llm");
      const created = await webllm.CreateMLCEngine(MODEL_ID, {
        initProgressCallback: report => {
          const detail = report?.text || "Preparing the AI model...";
          setStatus("First-time setup: " + detail);
        }
      });
      engine = created;
      setStatus("Alfred is ready. The model is saved in your browser cache.");
      return engine;
    })();
    try {
      return await enginePromise;
    } catch (error) {
      enginePromise = null;
      throw error;
    }
  }

  async function askLocalAlfred(history) {
    const localEngine = await getEngine();
    const messages = [
      {
        role: "system",
        content: "You are Alfred, the friendly AI assistant for the ARCADE games website. Be clear, patient, helpful, and age-appropriate. The user may be a minor. Help with games, ARCADE, learning, and everyday questions. Do not request passwords, home addresses, phone numbers, school details, or account credentials. Do not provide instructions for self-harm, dangerous activities, weapons, drugs, sexual content, or wrongdoing. If a user may be in immediate danger, encourage them to contact a trusted adult or emergency services. Be honest about uncertainty and never claim to access account data. You run locally in the browser and may make mistakes."
      },
      ...history.slice(-10).map(item => ({ role: item.role, content: String(item.content || "").slice(0, 1600) }))
    ];
    const result = await localEngine.chat.completions.create({
      messages,
      temperature: 0.7,
      max_tokens: 400
    });
    return result.choices?.[0]?.message?.content?.trim() || "";
  }

  async function sendMessage(event) {
    event.preventDefault();
    if (sending) return;
    const text = input.value.trim();
    if (!text || !user) return;
    if (text.length > 2000) {
      setStatus("Messages must be 2,000 characters or fewer.", true);
      return;
    }
    setBusy(true);
    let storedUserMessage = null;
    try {
      if (!activeConversationId) {
        const { data, error } = await client.from("alfred_conversations")
          .insert({ user_id: user.id, title: safeTitle(text) })
          .select("id").single();
        if (error) throw error;
        activeConversationId = data.id;
        deleteButton.classList.remove("hidden");
      }

      storedUserMessage = { role: "user", content: text };
      const { data: savedMessage, error: saveError } = await client.from("alfred_messages")
        .insert({ conversation_id: activeConversationId, user_id: user.id, role: "user", content: text })
        .select("id,role,content,created_at").single();
      if (saveError) throw saveError;
      appendMessage(savedMessage);
      activeMessages.push(storedUserMessage);
      input.value = "";
      setStatus("Alfred is thinking on this device. The first setup may take a few minutes.");

      const reply = await askLocalAlfred(activeMessages);
      if (!reply) throw new Error("Alfred couldn't create a reply. Please try again.");
      const { data: assistantMessage, error: assistantError } = await client.from("alfred_messages")
        .insert({ conversation_id: activeConversationId, user_id: user.id, role: "assistant", content: reply.slice(0, 12000) })
        .select("id,role,content,created_at").single();
      if (assistantError) throw assistantError;
      activeMessages.push({ role: "assistant", content: assistantMessage.content });
      appendMessage(assistantMessage);
      await client.from("alfred_conversations").update({ updated_at: new Date().toISOString() }).eq("id", activeConversationId);
      setStatus("Alfred replied. Your AI request was processed on this device.");
      await loadConversationList();
    } catch (error) {
      console.error("Alfred local AI error:", error);
      const detail = error?.message || "Something went wrong. Please try again.";
      setStatus(detail, true);
      if (storedUserMessage) {
        setStatus("Your message was saved, but Alfred could not reply: " + detail, true);
      }
    } finally {
      setBusy(false);
      input.focus();
    }
  }

  async function deleteCurrentConversation() {
    if (!activeConversationId || sending) return;
    if (!confirm("Delete this conversation? This cannot be undone.")) return;
    setBusy(true);
    try {
      const { error } = await client.from("alfred_conversations").delete().eq("id", activeConversationId);
      if (error) throw error;
      activeConversationId = null;
      activeMessages = [];
      deleteButton.classList.add("hidden");
      showWelcome();
      await loadConversationList();
      setStatus("Conversation deleted.");
    } catch (error) {
      setStatus(error.message || "Could not delete this conversation.", true);
    } finally {
      setBusy(false);
    }
  }

  async function initialize() {
    const { data, error } = await client.auth.getSession();
    if (error) console.warn("Could not read ARCADE session:", error.message);
    user = data?.session?.user || null;
    if (!user) {
      authGate.classList.remove("hidden");
      app.classList.add("hidden");
      return;
    }
    authGate.classList.add("hidden");
    app.classList.remove("hidden");
    await loadConversationList();
    showWelcome();
    setStatus("Free local AI. The model downloads once and is cached in this browser.");
  }

  $("alfred-new-chat").addEventListener("click", startNewChat);
  $("alfred-composer").addEventListener("submit", sendMessage);
  deleteButton.addEventListener("click", deleteCurrentConversation);
  $("alfred-attach-button").classList.add("hidden");
  $("alfred-file-input").classList.add("hidden");
  $("alfred-attachment-preview").classList.add("hidden");
  $("alfred-file-label").textContent = "Image and video analysis is not available in local mode yet.";
  document.querySelectorAll(".alfred-suggestions [data-prompt]").forEach(button => {
    button.addEventListener("click", () => { input.value = button.dataset.prompt || ""; input.focus(); });
  });
  client.auth.onAuthStateChange((_event, session) => {
    user = session?.user || null;
    if (!user) {
      app.classList.add("hidden");
      authGate.classList.remove("hidden");
      conversationListLoadSequence++;
      list.replaceChildren();
      messagesBox.replaceChildren();
      activeConversationId = null;
      activeMessages = [];
    } else if (app.classList.contains("hidden")) {
      initialize();
    }
  });
  initialize();
})();