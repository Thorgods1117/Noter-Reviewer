const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

const requestTimes = new Map<string, number[]>();

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" }
  });
}

function getPublishableKey(): string | null {
  const direct = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (direct) return direct;
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}");
    return keys.default || Object.values(keys)[0] || null;
  } catch (_) {
    return null;
  }
}

function outputText(data: any): string {
  if (typeof data?.output_text === "string" && data.output_text.trim()) return data.output_text.trim();
  const parts: string[] = [];
  for (const item of data?.output || []) {
    for (const content of item?.content || []) {
      if (content?.type === "output_text" && content?.text) parts.push(content.text);
    }
  }
  return parts.join("\n").trim();
}

async function readStoredFile(url: string, bearer: string, publishableKey: string, path: string) {
  const safePath = path.split("/").map(part => encodeURIComponent(part)).join("/");
  const response = await fetch(url + "/storage/v1/object/authenticated/alfred-uploads/" + safePath, {
    headers: { apikey: publishableKey, Authorization: bearer }
  });
  if (!response.ok) throw new Error("Alfred could not access that upload. Please attach it again.");
  return await response.blob();
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Use POST to chat with Alfred." }, 405);

  const bearer = req.headers.get("Authorization") || "";
  if (!bearer.toLowerCase().startsWith("bearer ")) return json({ error: "Please sign in to use Alfred." }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = getPublishableKey();
  const openAiKey = Deno.env.get("OPENAI_API_KEY");
  if (!supabaseUrl || !publishableKey) return json({ error: "Alfred's secure Supabase connection is not configured yet." }, 503);
  if (!openAiKey) return json({ error: "Alfred is almost ready. The site owner still needs to add the OpenAI API key to Supabase Edge Function Secrets." }, 503);

  const authResponse = await fetch(supabaseUrl + "/auth/v1/user", {
    headers: { apikey: publishableKey, Authorization: bearer }
  });
  if (!authResponse.ok) return json({ error: "Your ARCADE sign-in expired. Please sign in again." }, 401);
  const user = await authResponse.json();
  if (!user?.id) return json({ error: "Your ARCADE account could not be verified." }, 401);

  const now = Date.now();
  const recent = (requestTimes.get(user.id) || []).filter(time => now - time < 60000);
  if (recent.length >= 8) return json({ error: "Alfred is getting lots of messages. Please wait a minute before sending another." }, 429);
  recent.push(now);
  requestTimes.set(user.id, recent);

  let uploadedOpenAiFileId: string | null = null;
  try {
    const body = await req.json();
    const messages = Array.isArray(body?.messages) ? body.messages.slice(-12) : [];
    const attachment = body?.attachment || null;
    if (!messages.length) return json({ error: "Write a message before sending." }, 400);

    const input: any[] = [];
    for (const message of messages) {
      if (!message || !["user", "assistant"].includes(message.role)) continue;
      const content = String(message.content || "").slice(0, 2000);
      if (!content.trim()) continue;
      input.push({ role: message.role, content });
    }
    if (!input.length || input[input.length - 1].role !== "user") {
      return json({ error: "Your latest message could not be read. Please try again." }, 400);
    }

    const instructions = [
      "You are Alfred, the friendly AI assistant for the ARCADE games website.",
      "Be clear, kind, patient, and age-appropriate. The person chatting may be a minor.",
      "Help with ARCADE, games, learning, everyday questions, and uploaded media.",
      "Do not request or reveal private information such as passwords, home addresses, phone numbers, school details, or account credentials.",
      "Do not provide sexual content, instructions for self-harm, dangerous activities, weapons, drugs, or other harmful wrongdoing.",
      "If someone seems in immediate danger or asks for help with a serious personal crisis, respond supportively and encourage them to contact a trusted adult or local emergency support.",
      "Do not claim to be human. Be honest when you are unsure, and do not pretend to have accessed the user's account or website settings."
    ].join(" ");

    const last = input[input.length - 1];
    if (attachment) {
      if (typeof attachment.path !== "string" || !attachment.path.startsWith(user.id + "/")) {
        return json({ error: "That attachment does not belong to your account." }, 403);
      }
      const declaredType = String(attachment.type || "");
      const blob = await readStoredFile(supabaseUrl, bearer, publishableKey, attachment.path);
      if (blob.size > 20 * 1024 * 1024) return json({ error: "That file is too large. Please use a smaller upload." }, 413);

      if (declaredType.startsWith("image/") && ["image/jpeg", "image/png", "image/webp", "image/gif"].includes(declaredType)) {
        if (blob.size > 8 * 1024 * 1024) return json({ error: "Images must be 8 MB or smaller." }, 413);
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let binary = "";
        for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
        const base64 = btoa(binary);
        const text = typeof last.content === "string" ? last.content : "Please look at this image.";
        last.content = [
          { type: "input_text", text },
          { type: "input_image", image_url: "data:" + declaredType + ";base64," + base64, detail: "auto" }
        ];
      } else if (declaredType.startsWith("video/") && ["video/mp4", "video/webm", "video/quicktime"].includes(declaredType)) {
        const form = new FormData();
        const fileName = String(attachment.name || "arcade-video").replace(/[^a-zA-Z0-9._-]/g, "_").slice(-90);
        form.append("purpose", "user_data");
        form.append("file", new File([blob], fileName || "arcade-video.mp4", { type: declaredType }));
        const uploadResponse = await fetch("https://api.openai.com/v1/files", {
          method: "POST",
          headers: { Authorization: "Bearer " + openAiKey },
          body: form
        });
        const uploadData = await uploadResponse.json();
        if (!uploadResponse.ok || !uploadData?.id) {
          throw new Error(uploadData?.error?.message || "OpenAI could not process that video. Try a shorter or smaller video.");
        }
        uploadedOpenAiFileId = uploadData.id;
        const text = typeof last.content === "string" ? last.content : "Please review this video.";
        last.content = [
          { type: "input_video_reference", execution: "server", file_id: uploadedOpenAiFileId },
          { type: "input_text", text }
        ];
      } else {
        return json({ error: "That image or video format is not supported." }, 415);
      }
    }

    const isVideo = Boolean(attachment && String(attachment.type || "").startsWith("video/"));
    const payload: any = {
      model: "gpt-6.3-astra",
      instructions,
      input,
      max_output_tokens: 600,
      store: false
    };
    if (isVideo) {
      payload.tools = [{ type: "video_read", execution: "server" }];
      payload.include = ["reasoning.encrypted_content"];
    }

    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + openAiKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });
    const responseData = await response.json();
    if (!response.ok) {
      throw new Error(responseData?.error?.message || "OpenAI could not answer right now. Please try again.");
    }
    const reply = outputText(responseData);
    if (!reply) throw new Error("Alfred did not return a text reply. Please try again.");
    return json({ reply });
  } catch (error) {
    console.error("alfred-chat error:", error);
    return json({ error: error instanceof Error ? error.message : "Alfred could not respond. Please try again." }, 500);
  } finally {
    if (uploadedOpenAiFileId && openAiKey) {
      try {
        await fetch("https://api.openai.com/v1/files/" + uploadedOpenAiFileId, {
          method: "DELETE",
          headers: { Authorization: "Bearer " + openAiKey }
        });
      } catch (_) {}
    }
  }
});