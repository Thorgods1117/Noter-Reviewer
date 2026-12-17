const MODEL = "@cf/meta/llama-3.1-8b-instruct-fast";
const ALLOWED_ORIGINS = new Set([
  "https://web-dashers.github.io"
]);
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

    // Validate the signed-in user's Supabase session before spending AI quota.
    let authResponse;
    try {
      authResponse = await fetch(env.SUPABASE_URL.replace(/\/$/, "") + "/auth/v1/user", {
        headers: {
          "Authorization": "Bearer " + accessToken,
          "apikey": env.SUPABASE_ANON_KEY
        }
      });
    } catch {
      return json({ error: "Alfred could not verify your sign-in. Please try again." }, 503, allowedOrigin);
    }
    if (!authResponse.ok) {
      return json({ error: "Your sign-in expired. Please sign in again." }, 401, allowedOrigin);
    }

    let body;
    try {
      body = await request.json();
    } catch {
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
      if (!content || content.length > 1600) {
        return json({ error: "Each message must be between 1 and 1,600 characters." }, 400, allowedOrigin);
      }
      messages.push({ role: item.role, content });
    }
    if (messages[messages.length - 1].role !== "user") {
      return json({ error: "The latest message must be from you." }, 400, allowedOrigin);
    }

    try {
      const result = await env.AI.run(MODEL, {
        messages,
        max_tokens: 550,
        temperature: 0.65
      });
      const reply = result?.response || result?.choices?.[0]?.message?.content || "";
      if (typeof reply !== "string" || !reply.trim()) {
        return json({ error: "Alfred couldn't create a reply. Please try again." }, 502, allowedOrigin);
      }
      return json({ reply: reply.trim().slice(0, 10000) }, 200, allowedOrigin);
    } catch (error) {
      console.error("Workers AI request failed:", error);
      return json({ error: "Alfred is temporarily busy or the free daily AI allowance may have been reached. Please try again later." }, 503, allowedOrigin);
    }
  }
};
