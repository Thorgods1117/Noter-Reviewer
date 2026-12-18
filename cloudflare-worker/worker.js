const MODEL = "@cf/meta/llama-3.1-8b-instruct-fast";
const VISION_MODEL = "@cf/meta/llama-4-scout-17b-16e-instruct";
const ALLOWED_ORIGINS = new Set(["https://thorgods1117.github.io"]);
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

const getText = result => result?.response || result?.choices?.[0]?.message?.content || "";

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
    const route = new URL(request.url).pathname;
    if (!["/chat", "/upload"].includes(route)) return json({ error: "Not found." }, 404, allowedOrigin);
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405, allowedOrigin);
    if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
      return json({ error: "The service is not fully configured yet." }, 503, allowedOrigin);
    }
    if (route === "/chat" && !env.AI) {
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

    if (route === "/upload") {
      if (!env.GITHUB_TOKEN) return json({ error: "GitHub Storage is not configured yet. Ask the site owner to finish setup." }, 503, allowedOrigin);

      let profileResponse;
      try {
        profileResponse = await fetch(env.SUPABASE_URL.replace(/\/$/, "") +
          "/rest/v1/profiles?id=eq." + encodeURIComponent(account.id) + "&select=role", {
            headers: {
              "Authorization": "Bearer " + accessToken,
              "apikey": env.SUPABASE_ANON_KEY
            }
          });
      } catch {
        return json({ error: "Your staff permissions could not be checked. Please try again." }, 503, allowedOrigin);
      }
      if (!profileResponse.ok) {
        console.error("Staff role lookup failed:", await profileResponse.text());
        return json({ error: "Your staff permissions could not be checked." }, 503, allowedOrigin);
      }
      let profiles = [];
      try { profiles = await profileResponse.json(); } catch {}
      const role = Array.isArray(profiles) ? profiles[0]?.role : null;
      if (!["owner", "admin", "moderator", "co-designer"].includes(role)) {
        return json({ error: "Only authorized ARCADE staff can upload game files." }, 403, allowedOrigin);
      }

      let upload;
      try { upload = await request.json(); } catch {
        return json({ error: "The upload request could not be read." }, 400, allowedOrigin);
      }
      const path = typeof upload.path === "string" ? upload.path : "";
      const encoded = typeof upload.content === "string" ? upload.content : "";
      const declaredSize = Number(upload.size);
      if (!/^games\/[0-9a-f-]{36}\//.test(path) ||
          /[\u0000-\u001f\u007f]/.test(path) ||
          path.split("/").some(part => !part || part === "." || part === ".." || part.startsWith(".")) ||
          path.includes("//")) {
        return json({ error: "The game file path is invalid." }, 400, allowedOrigin);
      }
      if (!Number.isSafeInteger(declaredSize) || declaredSize < 1 || declaredSize > 57 * 1024 * 1024) {
        return json({ error: "Each uploaded file must be 57 MB or smaller." }, 413, allowedOrigin);
      }
      if (!encoded || encoded.length > 76 * 1024 * 1024 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
        return json({ error: "The uploaded file data is invalid or too large." }, 413, allowedOrigin);
      }
      let actualSize;
      try { actualSize = atob(encoded).length; } catch {
        return json({ error: "The uploaded file data is not valid Base64." }, 400, allowedOrigin);
      }
      if (actualSize !== declaredSize) return json({ error: "The uploaded file size did not match." }, 400, allowedOrigin);

      const githubPath = path.split("/").map(encodeURIComponent).join("/");
      let githubResponse;
      try {
        githubResponse = await fetch("https://api.github.com/repos/Thorgods1117/arcade-game-files/contents/" + githubPath, {
          method: "PUT",
          headers: {
            "Authorization": "Bearer " + env.GITHUB_TOKEN,
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "ARCADE-Game-Uploader",
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            message: "Add ARCADE game file " + path.split("/").pop(),
            content: encoded,
            branch: "main"
          })
        });
      } catch {
        return json({ error: "GitHub could not be reached. Please try again." }, 503, allowedOrigin);
      }
      if (!githubResponse.ok) {
        const details = await githubResponse.text();
        console.error("GitHub upload failed:", githubResponse.status, details.slice(0, 1000));
        if (githubResponse.status === 401 || githubResponse.status === 403) {
          return json({ error: "GitHub rejected the upload token or its repository permissions. Check the GITHUB_TOKEN secret." }, 502, allowedOrigin);
        }
        return json({ error: "GitHub could not save this file (HTTP " + githubResponse.status + "). Check the repository and try again." }, 502, allowedOrigin);
      }
      return json({ uploaded: true, path }, 200, allowedOrigin);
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

    // Atomically reserve one monthly message for this registered account.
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

    try {
      const result = image
        ? await env.AI.run(VISION_MODEL, {
            messages,
            image: "data:" + image.mimeType + ";base64," + image.data,
            max_tokens: 650,
            temperature: 0.65
          })
        : await env.AI.run(MODEL, {
            messages,
            max_tokens: 550,
            temperature: 0.65
          });
      const reply = getText(result);
      if (typeof reply !== "string" || !reply.trim()) {
        return json({ error: "Alfred couldn't create a reply. Please try again." }, 502, allowedOrigin);
      }
      return json({
        reply: reply.trim().slice(0, 10000),
        usage: quota,
        provider: image ? "Cloudflare Vision" : "Cloudflare Workers AI"
      }, 200, allowedOrigin);
    } catch (error) {
      console.error("Workers AI request failed:", error);
      return json({
        error: "Alfred's AI service is temporarily busy or its available usage has been reached. Please try again later.",
        usage: quota
      }, 503, allowedOrigin);
    }
  }
};