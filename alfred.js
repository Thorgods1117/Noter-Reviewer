(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const cfg = window.SUPABASE_CONFIG || {};
  const authGate = $("alfred-auth-gate");
  const app = $("alfred-chat-app");
  const list = $("alfred-conversation-list");
  const messagesBox = $("alfred-messages");
  const input = $("alfred-input");
  const fileInput = $("alfred-file-input");
  const preview = $("alfred-attachment-preview");
  const status = $("alfred-chat-status");
  const sendButton = $("alfred-send-button");
  const deleteButton = $("alfred-delete-chat");
  const MAX_IMAGE = 8 * 1024 * 1024;
  const MAX_VIDEO = 20 * 1024 * 1024;
  const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
  const VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"];

  if (!window.supabase || !cfg.url || !cfg.anonKey) {
    authGate.classList.remove("hidden");
    authGate.querySelector("p").textContent = "ARCADE could not connect to Supabase. Please try again later.";
    return;
  }

  const client = window.supabase.createClient(cfg.url, cfg.anonKey);
  let user = null;
  let activeConversationId = null;
  let activeMessages = [];
  let selectedFile = null;
  let sending = false;
  let localPreviewUrl = null;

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
    robot.textContent = "A";
    const title = document.createElement("h3");
    title.textContent = "Hey! I'm Alfred.";
    const copy = document.createElement("p");
    copy.textContent = "What would you like to talk about?";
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

  function clearSelectedFile() {
    selectedFile = null;
    fileInput.value = "";
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    localPreviewUrl = null;
    preview.replaceChildren();
    preview.classList.add("hidden");
    $("alfred-file-label").textContent = "Images up to 8 MB · Videos up to 20 MB";
  }

  function setBusy(value) {
    sending = value;
    sendButton.disabled = value;
    $("alfred-attach-button").disabled = value;
    $("alfred-new-chat").disabled = value;
    input.disabled = value;
    sendButton.textContent = value ? "SENDING..." : "SEND ↗";
  }

  async function signedUrl(path) {
    if (!path) return null;
    const { data, error } = await client.storage.from("alfred-uploads").createSignedUrl(path, 3600);
    if (error) {
      console.warn("Could not create Alfred attachment URL:", error.message);
      return null;
    }
    return data?.signedUrl || null;
  }

  async function appendMessage(message) {
    clearWelcome();
    const row = document.createElement("article");
    row.className = "alfred-message alfred-message-" + (message.role === "assistant" ? "assistant" : "user");
    const avatar = document.createElement("div");
    avatar.className = "alfred-message-avatar";
    avatar.textContent = message.role === "assistant" ? "A" : (user?.user_metadata?.username || "Y").slice(0, 1).toUpperCase();
    const body = document.createElement("div");
    body.className = "alfred-message-body";
    const name = document.createElement("strong");
    name.className = "alfred-message-name";
    name.textContent = message.role === "assistant" ? "Alfred" : "You";
    const content = document.createElement("div");
    content.className = "alfred-message-text";
    content.textContent = message.content || "";
    body.append(name, content);

    if (message.attachment_path) {
      const url = message.previewUrl || await signedUrl(message.attachment_path);
      if (url) {
        if (String(message.attachment_type || "").startsWith("video/")) {
          const video = document.createElement("video");
          video.controls = true;
          video.preload = "metadata";
          video.src = url;
          video.className = "alfred-message-video";
          body.append(video);
        } else {
          const image = document.createElement("img");
          image.src = url;
          image.alt = message.attachment_name || "Image shared with Alfred";
          image.loading = "lazy";
          image.className = "alfred-message-image";
          body.append(image);
        }
      } else {
        const unavailable = document.createElement("small");
        unavailable.textContent = "Attachment preview is unavailable.";
        body.append(unavailable);
      }
    }

    row.append(avatar, body);
    messagesBox.append(row);
    messagesBox.scrollTop = messagesBox.scrollHeight;
  }

  async function loadConversationList() {
    list.replaceChildren();
    const { data, error } = await client.from("alfred_conversations")
      .select("id,title,updated_at")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false })
      .limit(60);
    if (error) {
      const note = document.createElement("p");
      note.className = "alfred-history-empty";
      note.textContent = "Could not load saved chats.";
      list.append(note);
      console.warn("Alfred conversation list error:", error.message);
      return;
    }
    $("alfred-chat-count").textContent = String((data || []).length);
    if (!data?.length) {
      const note = document.createElement("p");
      note.className = "alfred-history-empty";
      note.textContent = "Your chats will appear here.";
      list.append(note);
      return;
    }
    data.forEach(conversation => {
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
      .select("id,role,content,attachment_path,attachment_type,attachment_name,created_at")
      .eq("conversation_id", id)
      .order("created_at", { ascending: true })
      .limit(100);
    if (error) {
      setStatus("Could not load this conversation. Please try again.", true);
      return;
    }
    for (const message of data || []) {
      activeMessages.push({ role: message.role, content: message.content || "" });
      await appendMessage(message);
    }
    if (!data?.length) showWelcome();
    setStatus("Your conversation is private to your account.");
    await loadConversationList();
  }

  async function startNewChat() {
    if (sending) return;
    activeConversationId = null;
    activeMessages = [];
    deleteButton.classList.add("hidden");
    showWelcome();
    setStatus("New conversation. What would you like to ask?");
    await loadConversationList();
    input.focus();
  }

  async function uploadSelectedFile() {
    if (!selectedFile) return null;
    const cleanName = selectedFile.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-90) || "attachment";
    const path = user.id + "/" + crypto.randomUUID() + "-" + cleanName;
    const { error } = await client.storage.from("alfred-uploads").upload(path, selectedFile, {
      contentType: selectedFile.type,
      upsert: false
    });
    if (error) throw new Error("Upload failed: " + error.message);
    return { path, type: selectedFile.type, name: selectedFile.name };
  }

  async function sendMessage(event) {
    event.preventDefault();
    if (sending) return;
    const text = input.value.trim();
    if (!text && !selectedFile) return;
    if (!user) return;
    if (text.length > 2000) {
      setStatus("Messages must be 2,000 characters or fewer.", true);
      return;
    }

    setBusy(true);
    setStatus("Alfred is getting your message ready...");
    let attachment = null;
    try {
      if (!activeConversationId) {
        const { data, error } = await client.from("alfred_conversations")
          .insert({ user_id: user.id, title: safeTitle(text || (selectedFile ? selectedFile.name : "New conversation")) })
          .select("id")
          .single();
        if (error) throw error;
        activeConversationId = data.id;
      }

      if (selectedFile) {
        attachment = await uploadSelectedFile();
      }

      const storedText = text || (attachment?.type.startsWith("video/") ? "Please review this video and tell me what you notice." : "Please look at this image and tell me what you notice.");
      const userMessage = {
        conversation_id: activeConversationId,
        user_id: user.id,
        role: "user",
        content: storedText,
        attachment_path: attachment?.path || null,
        attachment_type: attachment?.type || null,
        attachment_name: attachment?.name || null
      };
      const { data: savedMessage, error: saveError } = await client.from("alfred_messages")
        .insert(userMessage).select("id,role,content,attachment_path,attachment_type,attachment_name,created_at").single();
      if (saveError) throw saveError;

      const localUrl = selectedFile ? URL.createObjectURL(selectedFile) : null;
      await appendMessage({ ...savedMessage, previewUrl: localUrl });
      if (localUrl) setTimeout(() => URL.revokeObjectURL(localUrl), 60000);
      activeMessages.push({ role: "user", content: storedText });
      input.value = "";
      clearSelectedFile();
      setStatus("Alfred is thinking...");

      const { data: answer, error: functionError } = await client.functions.invoke("alfred-chat", {
        body: {
          messages: activeMessages.slice(-12),
          attachment
        }
      });
      if (functionError) {
        let detail = functionError.message || "The AI service could not be reached.";
        try {
          const body = await functionError.context?.json?.();
          if (body?.error) detail = body.error;
        } catch (_) {}
        throw new Error(detail);
      }
      if (!answer?.reply) throw new Error("Alfred returned an empty reply. Please try again.");
      const { data: assistantMessage, error: assistantError } = await client.from("alfred_messages")
        .insert({
          conversation_id: activeConversationId,
          user_id: user.id,
          role: "assistant",
          content: String(answer.reply).slice(0, 12000)
        })
        .select("id,role,content,created_at")
        .single();
      if (assistantError) throw assistantError;
      activeMessages.push({ role: "assistant", content: assistantMessage.content });
      await appendMessage(assistantMessage);
      await client.from("alfred_conversations").update({ updated_at: new Date().toISOString() }).eq("id", activeConversationId);
      setStatus("Alfred replied. Keep the conversation going!");
      await loadConversationList();
    } catch (error) {
      console.error("Alfred chat error:", error);
      setStatus(error.message || "Something went wrong. Please try again.", true);
    } finally {
      setBusy(false);
      input.focus();
    }
  }

  async function deleteCurrentConversation() {
    if (!activeConversationId || sending) return;
    if (!confirm("Delete this conversation and its uploaded files? This cannot be undone.")) return;
    setBusy(true);
    try {
      const { data: rows, error: readError } = await client.from("alfred_messages")
        .select("attachment_path")
        .eq("conversation_id", activeConversationId);
      if (readError) throw readError;
      const paths = (rows || []).map(row => row.attachment_path).filter(Boolean);
      if (paths.length) {
        const { error: removeError } = await client.storage.from("alfred-uploads").remove(paths);
        if (removeError) console.warn("Could not remove every Alfred upload:", removeError.message);
      }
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

  function selectFile(file) {
    if (!file) return;
    const isImage = IMAGE_TYPES.includes(file.type);
    const isVideo = VIDEO_TYPES.includes(file.type);
    if (!isImage && !isVideo) {
      setStatus("Choose a JPG, PNG, WEBP, GIF, MP4, WEBM, or MOV file.", true);
      fileInput.value = "";
      return;
    }
    if (isImage && file.size > MAX_IMAGE) {
      setStatus("Images must be 8 MB or smaller.", true);
      fileInput.value = "";
      return;
    }
    if (isVideo && file.size > MAX_VIDEO) {
      setStatus("Videos must be 20 MB or smaller.", true);
      fileInput.value = "";
      return;
    }
    clearSelectedFile();
    selectedFile = file;
    localPreviewUrl = URL.createObjectURL(file);
    preview.replaceChildren();
    const label = document.createElement("span");
    label.className = "alfred-preview-name";
    label.textContent = file.name + " · " + (file.size / (1024 * 1024)).toFixed(1) + " MB";
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "secondary-button";
    remove.textContent = "REMOVE";
    remove.addEventListener("click", clearSelectedFile);
    if (isImage) {
      const image = document.createElement("img");
      image.src = localPreviewUrl;
      image.alt = "Selected image preview";
      preview.append(image);
    } else {
      const video = document.createElement("video");
      video.src = localPreviewUrl;
      video.controls = true;
      preview.append(video);
    }
    preview.append(label, remove);
    preview.classList.remove("hidden");
    $("alfred-file-label").textContent = "1 file selected";
    setStatus("Attachment ready. Add a message or press Send.");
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
    setStatus("Signed in. Your Alfred chats are private to your account.");
  }

  $("alfred-new-chat").addEventListener("click", startNewChat);
  $("alfred-composer").addEventListener("submit", sendMessage);
  $("alfred-attach-button").addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => selectFile(fileInput.files?.[0]));
  deleteButton.addEventListener("click", deleteCurrentConversation);
  document.querySelectorAll(".alfred-suggestions [data-prompt]").forEach(button => {
    button.addEventListener("click", () => { input.value = button.dataset.prompt || ""; input.focus(); });
  });
  client.auth.onAuthStateChange((_event, session) => {
    user = session?.user || null;
    if (!user) {
      app.classList.add("hidden");
      authGate.classList.remove("hidden");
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