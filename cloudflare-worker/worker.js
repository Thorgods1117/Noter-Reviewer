const MODEL = "@cf/meta/llama-3.1-8b-instruct-fast";
const GEMINI_MODEL = "gemini-3.8-flash";
const ALLOWED_ORIGINS = new Set(["https://web-dashers.github.io"]);
const SYSTEM_PROMPT = `You are Alfred, the friendly AI assistant for the ARCADE games website. Be clear, patient, helpful, and age-appropriate. The user may be a minor. Help with games, ARCADE, learning, coding, and everyday questions. Never ask for passwords, home addresses, phone numbers, school details, or account credentials. Do not provide instructions for self-harm, dangerous activities, weapons, drugs, sexual content, or wrongdoing. If a user may be in immediate danger, encourage them to contact a trusted adult or emergency services. Be honest about uncertainty. Never claim to access private account data unless the user has shared it in this chat.`;

const json = (data, status, origin) => new Response(JSON.stringify(data), {
  status,
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": origin,
    "Vary": "Origin"
  }
});

function getText(result) {
  return result?.response || result?.choices?.[0]?.message?.content || "";
}

async function askGemini(env, messages, image) {
  if (!env.GEMINI_API_KEY) throw new Error("Gemini backup is not configured yet.");
  const contents = messages.filter(m => m.role !== "system").map((message, index, all) => {
    const parts = [{ text: message.content }];
    if (image && index === all.length - 1 && message.role === "user") {
      parts.push({ inlineData: { mimeType: image.mimeType, data: image.data } });
    }
    return { role: message.role === "assistant" ? "model" : "user", parts };
  });
  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/" + GEMINI_MODEL + ":generateContent?key=" + encodeURIComponent(env.GEMINI_API_KEY),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents,
        generationConfig: { maxOutputTokens: 650, temperature: 0.65 }
      })
    }
  );
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error("Gemini backup failed:", response.status, result?.error?.message || "No error detail");
    throw new Error(response.status === 429
      ? "Both AI services are currently at their usage limits. Please try again later."
      : "Gemini backup is temporarily unavailable. Please try again later.");
  }
  const reply = result?.candidates?.[0]?.content?.parts?.map(part => part.text || "").join("").trim() || "";
  if (!reply) throw new Error("Gemini couldn't create a reply. Please try again.");
  return reply;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowedOrigin = ALLOWED_ORIGINS.has(origin) ? origin : "";

    if (request.method === "OPTIONS") {
      if (!allowedOrigin) return new Response(null, { status: 403 });
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": allowedOrigin,
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization",
          "Access-Control-Max-Age": "86400",
          "Vary": "Origin"
        }
      });
    }

    if (!allowedOrigin) return new Response("Forbidden", { status: 403 });
    if (new URL(request.url).pathname !== "/chat") return json({ error: "Not found." }, 404, allowedOrigin);
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405, allowedOrigin);
    if (!env.AI || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
      return json({ error: "Alfred's AI service is not fully configured yet." }, 503, allowedOrigin);
    }

    const authorization = request.headers.get("Authorization") || "";
    const accessToken = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
    if (!accessToken || accessToken.length > 5000) {
      return json({ error: "Please sign in again to use Alfred." }, 401, allowedOrigin);
    }

    let authResponse;
    try {
      authResponse = await fetch(env.SUPABASE_URL.replace(/\/$/, "") + "/auth/v1/user", {
        headers: { "Authorization": "Bearer " + accessToken, "apikey": env.SUPABASE_ANON_KEY }
      });
    } catch {
      return json({ error: "Alfred could not verify your sign-in. Please try again." }, 503, allowedOrigin);
    }
    if (!authResponse.ok) return json({ error: "Your sign-in expired. Please sign in again." }, 401, allowedOrigin);
    let account;
    try { account = await authResponse.json(); } catch {
      return json({ error: "Alfred could not verify your account. Please sign in again." }, 401, allowedOrigin);
    }
    if (!account?.id || account.is_anonymous === true) {
      return json({ error: "Alfred is available only to registered ARCADE accounts. Please create an account or sign in." }, 403, allowedOrigin);
    }

    let body;
    try { body = await request.json(); } catch {
      return json({ error: "The message could not be read." }, 400, allowedOrigin);
    }
    if (!Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 12) {
      return json({ error: "Please send a shorter conversation." }, 400, allowedOrigin);
    }

    const messages = [{ role: "system", content: SYSTEM_PROMPT }];
    for (const item of body.messages) {
      if (!item || !["user", "assistant"].includes(item.role) || typeof item.content !== "string") {
        return json({ error: "The conversation contains an invalid message." }, 400, allowedOrigin);
      }
      const content = item.content.trim();
      if (!content || content.length > 2000) {
        return json({ error: "Each message must be between 1 and 2,000 characters." }, 400, allowedOrigin);
      }
      messages.push({ role: item.role, content });
    }
    if (messages[messages.length - 1].role !== "user") {
      return json({ error: "The latest message must be from you." }, 400, allowedOrigin);
    }

    let image = null;
    if (body.image != null) {
      if (typeof body.image.data !== "string" || !["image/jpeg", "image/png", "image/webp"].includes(body.image.mimeType)) {
        return json({ error: "Please attach a JPG, PNG, or WebP image." }, 400, allowedOrigin);
      }
      if (body.image.data.length > 7000000) {
        return json({ error: "That image is too large. Please use an image smaller than 5 MB." }, 413, allowedOrigin);
      }
      image = { mimeType: body.image.mimeType, data: body.image.data };
    }

    // Reserve one personal monthly message, regardless of which AI provider handles it.
    let quotaResponse;
    try {
      quotaResponse = await fetch(env.SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/rpc/reserve_alfred_message", {
        method: "POST",
        headers: {
          "Authorization": "Bearer " + accessToken,
          "apikey": env.SUPABASE_ANON_KEY,
          "Content-Type": "application/json"
        },
        body: "{}"
      });
    } catch {
      return json({ error: "Alfred could not check your monthly message allowance. Please try again." }, 503, allowedOrigin);
    }
    if (!quotaResponse.ok) {
      console.error("Alfred quota check failed:", await quotaResponse.text());
      return json({ error: "Alfred could not check your monthly message allowance. Please try again." }, 503, allowedOrigin);
    }
    let quota;
    try { quota = await quotaResponse.json(); } catch { quota = null; }
    if (!quota || quota.allowed !== true) {
      return json({
        error: "You've used all " + Number(quota?.limit || 0) + " of your Alfred messages this month. Your allowance will update next month based on usage.",
        usage: quota
      }, 429, allowedOrigin);
    }

    // Cloudflare is the primary for text. Gemini is the independent fallback.
    // Images go straight to Gemini because the configured Cloudflare model is text-only.
    if (image) {
      try {
        const reply = await askGemini(env, messages, image);
        return json({ reply: reply.slice(0, 10000), usage: quota, provider: "Gemini" }, 200, allowedOrigin);
      } catch (error) {
        console.error("Gemini image request failed:", error);
        return json({ error: error.message || "Alfred couldn't read that image. Please try again.", usage: quota }, 503, allowedOrigin);
      }
    }

    try {
      const result = await env.AI.run(MODEL, {
        messages,
        max_tokens: 550,
        temperature: 0.65
      });
      const reply = getText(result);
      if (typeof reply === "string" && reply.trim()) {
        return json({ reply: reply.trim().slice(0, 10000), usage: quota, provider: "Cloudflare" }, 200, allowedOrigin);
      }
      throw new Error("Cloudflare returned an empty response.");
    } catch (primaryError) {
      console.warn("Cloudflare AI unavailable; trying Gemini backup:", primaryError?.message || primaryError);
      try {
        const reply = await askGemini(env, messages, null);
        return json({ reply: reply.slice(0, 10000), usage: quota, provider: "Gemini backup" }, 200, allowedOrigin);
      } catch (backupError) {
        console.error("Both AI providers failed:", backupError);
        return json({
          error: backupError.message || "Alfred's AI services are temporarily unavailable. Please try again later.",
          usage: quota
        }, 503, allowedOrigin);
      }
    }
  }
};