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
  const ALFRED_API_URL = String(window.ARCADE_ALFRED_API_URL || "").trim().replace(/\/$/, "");
  const isVirusIdentity = () => document.documentElement.classList.contains("arcade-virus-active");
  const assistantName = () => isVirusIdentity() ? "Virus" : "Alfred";
  function createAssistantCharacter() {
    if (!isVirusIdentity()) return createAlfredCharacter();
    const virus = document.createElement("span");
    virus.className = "alfred-static-avatar-art alfred-chat-virus-avatar";
    virus.setAttribute("aria-hidden", "true");
    virus.innerHTML = '<span class="arcade-guide-virus-core"><span class="arcade-guide-virus-symbol">:)</span></span>';
    return virus;
  }
  function syncAssistantIdentity() {
    const name = assistantName();
    document.title = name + " AI — ARCADE";
    document.querySelectorAll(".alfred-intro h1").forEach(el => { el.innerHTML = 'Talk with <span>' + name + '.</span>'; });
    document.querySelectorAll(".alfred-intro p:not(.eyebrow)").forEach(el => { el.textContent = "Ask questions and get help with games using " + name + "’s cloud-powered AI assistant."; });
    document.querySelectorAll(".topbar-label").forEach(el => { el.textContent = name.toUpperCase() + " AI"; });
    const authTitle = document.querySelector("#alfred-auth-gate h2");
    if (authTitle) authTitle.textContent = "Sign in to talk with " + name;
    document.querySelectorAll(".alfred-chat-heading h2").forEach(el => { el.textContent = name; });
    document.querySelectorAll(".alfred-welcome h3").forEach(el => { el.textContent = "Hey! I'm " + name + "."; });
    document.querySelectorAll(".alfred-tour-style-avatar").forEach(el => {
      if (isVirusIdentity()) { el.replaceChildren(createAssistantCharacter()); el.classList.add("alfred-chat-virus-avatar-wrap"); } else if (el.classList.contains("alfred-chat-virus-avatar-wrap")) { el.replaceChildren(createAlfredCharacter()); el.classList.remove("alfred-chat-virus-avatar-wrap"); }
    });
    document.querySelectorAll(".alfred-message-assistant .alfred-message-name").forEach(el => { el.textContent = name; });
    document.querySelectorAll(".alfred-message-assistant .alfred-message-avatar").forEach(el => {
      if (isVirusIdentity() && !el.querySelector(".alfred-chat-virus-avatar")) el.replaceChildren(createAssistantCharacter());
      if (!isVirusIdentity() && el.querySelector(".alfred-chat-virus-avatar")) el.replaceChildren(createAlfredCharacter());
    });
    const composer = $("alfred-input");
    if (composer) { composer.placeholder = "Message " + name + "..."; composer.setAttribute("aria-label", "Message " + name); }
    const disclaimer = document.querySelector(".alfred-disclaimer");
    if (disclaimer) disclaimer.textContent = name + " is an AI and can make mistakes. Don't rely on it for emergencies or share sensitive personal information.";
  }
  const identityObserver = new MutationObserver(syncAssistantIdentity);
  identityObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });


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
  let latestUsage = null;
  let latestProvider = "";
  let selectedImage = null;
  let selectedImageUrl = "";

  function createAlfredCharacter() {
    const wrapper = document.createElement("span");
    wrapper.className = "alfred-static-avatar-art";
    wrapper.setAttribute("aria-hidden", "true");
    wrapper.innerHTML = "<svg class=\"alfred-bot-icon alfred-tour-details-icon\" viewBox=\"0 0 64 64\" aria-hidden=\"true\"><rect x=\"4\" y=\"12\" width=\"56\" height=\"48\" rx=\"15\" fill=\"#8b73e8\" stroke=\"#d0c3ff\" stroke-width=\"2\"/><path d=\"M32 12V6\" stroke=\"#54d9e8\" stroke-width=\"3\" stroke-linecap=\"round\"/><circle cx=\"32\" cy=\"5\" r=\"4\" fill=\"#54d9e8\"/><rect x=\"13\" y=\"20\" width=\"38\" height=\"31\" rx=\"9\" fill=\"#17283d\" stroke=\"#e6e0ff\" stroke-width=\"1.8\"/><circle cx=\"24\" cy=\"33\" r=\"3.3\" fill=\"#54d9e8\"/><circle cx=\"40\" cy=\"33\" r=\"3.3\" fill=\"#54d9e8\"/><path d=\"M26 42h12\" stroke=\"#ffb86b\" stroke-width=\"3\" stroke-linecap=\"round\"/><rect x=\"19\" y=\"53\" width=\"26\" height=\"8\" rx=\"3\" fill=\"#17283d\" stroke=\"#54d9e8\" stroke-width=\".8\"/><text x=\"32\" y=\"59\" text-anchor=\"middle\" font-family=\"Arial,sans-serif\" font-size=\"5\" font-weight=\"700\" letter-spacing=\".5\" fill=\"#fff\">ALFRED</text></svg>";
    return wrapper;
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
    robot.append(createAlfredCharacter());
    const title = document.createElement("h3");
    title.textContent = "Hey! I'm Alfred.";
    const copy = document.createElement("p");
    copy.textContent = "I'm your ARCADE AI assistant. What would you like to ask?";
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
    $("alfred-attach-button").disabled = value;
    sendButton.textContent = value ? "THINKING..." : "SEND ↗";
  }

  function appendMessage(message, imageUrl) {
    clearWelcome();
    const row = document.createElement("article");
    row.className = "alfred-message alfred-message-" + (message.role === "assistant" ? "assistant" : "user");
    const avatar = document.createElement("div");
    avatar.className = "alfred-message-avatar";
    if (message.role === "assistant") { avatar.classList.add("alfred-assistant-avatar"); avatar.append(createAssistantCharacter()); } else { avatar.textContent = (user?.user_metadata?.username || "Y").slice(0, 1).toUpperCase(); }
    const body = document.createElement("div");
    body.className = "alfred-message-body";
    const name = document.createElement("strong");
    name.className = "alfred-message-name";
    name.textContent = message.role === "assistant" ? assistantName() : "You";
    const content = document.createElement("div");
    content.className = "alfred-message-text";
    content.textContent = message.content || "";
    body.append(name, content);
    if (imageUrl) {
      const image = document.createElement("img");
      image.className = "alfred-message-image";
      image.src = imageUrl;
      image.alt = "Image attached to this message";
      body.append(image);
    }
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
    setStatus("New conversation. " + (ALFRED_API_URL ? "Cloud AI is connected." : "Cloud AI setup is not finished yet; local AI is used temporarily."));
    await loadConversationList();
    input.focus();
  }

  async function getEngine() {
    if (engine) return engine;
    if (enginePromise) return enginePromise;
    if (!navigator.gpu) {
      throw new Error("Alfred's temporary local backup needs WebGPU, which this browser or device does not support. Connect the Cloudflare Worker to use Alfred's cloud AI.");
    }
    enginePromise = (async () => {
      setStatus("Loading Alfred's temporary local backup...");
      const webllm = await import("https://esm.run/@mlc-ai/web-llm");
      const created = await webllm.CreateMLCEngine("Qwen2.5-0.5B-Instruct-q4f16_1-MLC", {
        initProgressCallback: report => setStatus("Local backup setup: " + (report?.text || "Preparing the AI model..."))
      });
      engine = created;
      return engine;
    })();
    try {
      return await enginePromise;
    } catch (error) {
      enginePromise = null;
      throw error;
    }
  }

  const SYSTEM_PROMPT = "You are Alfred, the friendly AI assistant for the ARCADE games website. Be clear, patient, helpful, and age-appropriate. The user may be a minor. Help with games, ARCADE, learning, coding, and everyday questions. Do not request passwords, home addresses, phone numbers, school details, or account credentials. Do not provide instructions for self-harm, dangerous activities, weapons, drugs, sexual content, or wrongdoing. If a user may be in immediate danger, encourage them to contact a trusted adult or emergency services. Be honest about uncertainty and never claim to access account data.";

  async function askAlfred(history, image) {
    const messages = history.slice(-10).map(item => ({
      role: item.role,
      content: String(item.content || "").slice(0, 1600)
    }));
    let cloudError = null;
    if (ALFRED_API_URL) {
      try {
        const { data, error } = await client.auth.getSession();
        const accessToken = data?.session?.access_token;
        if (error || !accessToken) throw new Error("Your sign-in expired. Please sign in again.");
        const response = await fetch(ALFRED_API_URL + "/chat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + accessToken
          },
          body: JSON.stringify({ messages, image: image || null })
        });
        let result = {};
        try { result = await response.json(); } catch (_) {}
        if (!response.ok) {
          if (result.usage) latestUsage = result.usage;
          throw new Error(result.error || "Alfred's cloud AI is temporarily unavailable.");
        }
        latestUsage = result.usage || null;
        latestProvider = result.provider || "Cloud AI";
        return String(result.reply || "").trim();
      } catch (error) {
        cloudError = error;
        if (/sign-in expired/i.test(error?.message || "")) throw error;
      }
    }

    const monthKey = new Date().toISOString().slice(0, 7);
    const warningKey = "arcade-alfred-local-backup-warning:" + user.id + ":" + monthKey;
    let warned = false;
    try { warned = localStorage.getItem(warningKey) === "shown"; } catch (_) {}
    if (!warned) {
      const accepted = window.confirm(
        "ALFRED BACKUP AI ACTIVATED\\n\\nAlfred's main AI is currently unavailable or has reached its limit. The local backup runs in your browser and may be slower, may give less accurate answers, and may not answer every question. It also cannot analyze image attachments.\\n\\nUse the backup AI?"
      );
      if (!accepted) throw new Error("The backup AI was not started. You can try again later.");
      try { localStorage.setItem(warningKey, "shown"); } catch (_) {}
    }
    latestProvider = "Qwen local backup";
    setStatus("Starting Qwen in your browser. The first setup can take a while...");
    const localEngine = await getEngine();
    const result = await localEngine.chat.completions.create({
      messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
      temperature: 0.7,
      max_tokens: 400
    });
    const localReply = result.choices?.[0]?.message?.content?.trim() || "";
    if (!localReply) throw new Error("The local backup did not return an answer. " + (cloudError?.message || ""));
    return localReply;
  }

  async function sendMessage(event) {
    event.preventDefault();
    if (sending) return;
    let text = input.value.trim();
    if ((!text && !selectedImage) || !user) return;
    if (!text && selectedImage) text = "Please look at this image and tell me what you notice.";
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

      const imageForRequest = selectedImage ? await readSelectedImage() : null;
      const imageUrlForMessage = imageForRequest ? "data:" + imageForRequest.mimeType + ";base64," + imageForRequest.data : "";
      const savedContent = text + (imageForRequest ? "\\n[Image attached]" : "");
      storedUserMessage = { role: "user", content: savedContent };
      const { data: savedMessage, error: saveError } = await client.from("alfred_messages")
        .insert({ conversation_id: activeConversationId, user_id: user.id, role: "user", content: savedContent })
        .select("id,role,content,created_at").single();
      if (saveError) throw saveError;
      appendMessage(savedMessage, imageUrlForMessage);
      activeMessages.push(storedUserMessage);
      input.value = "";
      clearSelectedImage();
      setStatus(imageForRequest ? "Alfred is looking at your image..." : "Alfred is thinking using the cloud AI services...");

      const reply = await askAlfred(activeMessages, imageForRequest);
      if (!reply) throw new Error("Alfred couldn't create a reply. Please try again.");
      const { data: assistantMessage, error: assistantError } = await client.from("alfred_messages")
        .insert({ conversation_id: activeConversationId, user_id: user.id, role: "assistant", content: reply.slice(0, 12000) })
        .select("id,role,content,created_at").single();
      if (assistantError) throw assistantError;
      activeMessages.push({ role: "assistant", content: assistantMessage.content });
      appendMessage(assistantMessage);
      await client.from("alfred_conversations").update({ updated_at: new Date().toISOString() }).eq("id", activeConversationId);
      setStatus(ALFRED_API_URL
        ? "Alfred replied using " + (latestProvider || "cloud AI") + "." + (latestUsage ? " " + latestUsage.remaining + " of " + latestUsage.limit + " messages left this month." : "")
        : "Alfred replied using the temporary local backup.");
      await loadConversationList();
    } catch (error) {
      console.error("Alfred AI error:", error);
      const detail = error?.message || "Something went wrong. Please try again.";
      setStatus(storedUserMessage ? "Your message was saved, but Alfred could not reply: " + detail : detail, true);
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
    if (!user || user.is_anonymous === true) {
      user = null;
      authGate.classList.remove("hidden");
      app.classList.add("hidden");
      return;
    }
    authGate.classList.add("hidden");
    app.classList.remove("hidden");
    await loadConversationList();
    showWelcome();
    setStatus(ALFRED_API_URL
      ? "Cloudflare AI is ready, including image understanding. Your chats are saved to your ARCADE account."
      : "Cloud AI setup is pending. Alfred temporarily uses the local backup until the Worker is connected.");
  }

  function clearSelectedImage() {
    selectedImage = null;
    if (selectedImageUrl) URL.revokeObjectURL(selectedImageUrl);
    selectedImageUrl = "";
    $("alfred-file-input").value = "";
    $("alfred-attachment-preview").replaceChildren();
    $("alfred-attachment-preview").classList.add("hidden");
    $("alfred-file-label").textContent = "Cloudflare AI · image understanding";
  }

  function readSelectedImage() {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || "");
        const comma = dataUrl.indexOf(",");
        if (comma < 0) return reject(new Error("The image could not be read."));
        resolve({ mimeType: selectedImage.type, data: dataUrl.slice(comma + 1) });
      };
      reader.onerror = () => reject(new Error("The image could not be read."));
      reader.readAsDataURL(selectedImage);
    });
  }

  function handleImageSelection(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setStatus("Please choose a JPG, PNG, or WebP image.", true);
      event.target.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setStatus("Please choose an image smaller than 5 MB.", true);
      event.target.value = "";
      return;
    }
    clearSelectedImage();
    selectedImage = file;
    selectedImageUrl = URL.createObjectURL(file);
    const preview = $("alfred-attachment-preview");
    const image = document.createElement("img");
    image.src = selectedImageUrl;
    image.alt = "Image ready to send";
    const name = document.createElement("span");
    name.className = "alfred-preview-name";
    name.textContent = file.name;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "secondary-button";
    remove.textContent = "REMOVE";
    remove.addEventListener("click", clearSelectedImage);
    preview.append(image, name, remove);
    preview.classList.remove("hidden");
    $("alfred-file-label").textContent = "Image ready · " + (file.size / 1024 / 1024).toFixed(1) + " MB";
    setStatus("Image attached. Add a question or press SEND.");
  }

  $("alfred-new-chat").addEventListener("click", startNewChat);
  $("alfred-composer").addEventListener("submit", sendMessage);
  deleteButton.addEventListener("click", deleteCurrentConversation);
  $("alfred-attach-button").classList.remove("hidden");
  $("alfred-file-input").classList.remove("hidden");
  $("alfred-attachment-preview").classList.add("hidden");
  $("alfred-file-label").textContent = "Cloudflare AI · image understanding";
  $("alfred-attach-button").addEventListener("click", () => $("alfred-file-input").click());
  $("alfred-file-input").addEventListener("change", handleImageSelection);
  document.querySelectorAll(".alfred-suggestions [data-prompt]").forEach(button => {
    button.addEventListener("click", () => { input.value = button.dataset.prompt || ""; input.focus(); });
  });
  client.auth.onAuthStateChange((_event, session) => {
    user = session?.user || null;
    if (!user || user.is_anonymous === true) {
      user = null;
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
  syncAssistantIdentity();
  initialize();
})();
