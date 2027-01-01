(() => {
  "use strict";
  const main = document.querySelector("[data-game-slug]");
  const slug = main?.dataset.gameSlug;
  if (!slug) return;
  const intro = main.querySelector(".chess-intro,.random-game-intro,.bey-head") || main.querySelector("section");
  const heading = intro?.querySelector("h1");
  if (!intro || !heading) return;

  const style = document.createElement("style");
  style.textContent = ".arcade-original-favorite-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:14px}.arcade-original-favorite-button{border:1px solid var(--line,#536174);border-radius:7px;padding:10px 14px;background:var(--panel2,#172131);color:var(--text,#f4f6fa);font:700 10px var(--mono,monospace);letter-spacing:.7px;cursor:pointer}.arcade-original-favorite-button.is-favorite{border-color:#f5c84c;color:#f5c84c}.arcade-original-favorite-button:disabled{opacity:.6;cursor:wait}.arcade-original-favorite-status{font:10px var(--mono,monospace);color:var(--muted,#9aa7b8)}";
  document.head.append(style);

  const row = document.createElement("div");
  row.className = "arcade-original-favorite-row";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "arcade-original-favorite-button";
  button.setAttribute("aria-pressed","false");
  const status = document.createElement("span");
  status.className = "arcade-original-favorite-status";
  status.setAttribute("aria-live","polite");
  row.append(button,status);
  heading.insertAdjacentElement("afterend",row);

  const config = window.SUPABASE_CONFIG || {};
  if (!window.supabase || !config.url || !config.anonKey) {
    button.textContent = "☆ FAVORITES UNAVAILABLE";
    button.disabled = true;
    return;
  }
  const client = window.supabase.createClient(config.url,config.anonKey);
  let user = null, favorite = false, busy = false;
  const paint = () => {
    button.textContent = user ? (favorite ? "★ FAVORITED" : "☆ ADD TO FAVORITES") : "☆ SIGN IN TO FAVORITE";
    button.classList.toggle("is-favorite",favorite);
    button.setAttribute("aria-pressed",String(favorite));
  };
  button.addEventListener("click",async()=>{
    if (busy) return;
    if (!user) { location.href="community.html"; return; }
    busy=true;button.disabled=true;status.textContent="Saving...";
    try {
      const result = favorite
        ? await client.from("arcade_original_favorites").delete().eq("user_id",user.id).eq("game_slug",slug)
        : await client.from("arcade_original_favorites").insert({user_id:user.id,game_slug:slug});
      if(result.error) throw result.error;
      favorite=!favorite;paint();status.textContent=favorite?"Saved to your favorites.":"Removed from your favorites.";
    } catch(error) {
      console.error("Arcade Original favorite update failed:",error);
      status.textContent="Couldn't update favorites. Try again.";
    } finally {busy=false;button.disabled=false;}
  });
  (async()=>{
    try {
      const {data,error}=await client.auth.getUser();
      if(error)throw error;
      user=data?.user||null;
      if(user){
        const result=await client.from("arcade_original_favorites").select("game_slug").eq("user_id",user.id).eq("game_slug",slug).maybeSingle();
        if(result.error)throw result.error;
        favorite=!!result.data;
      }
      paint();
    } catch(error) {
      console.error("Arcade Original favorites could not load:",error);
      status.textContent="Favorites couldn't be loaded.";
      button.textContent="☆ FAVORITES";
    }
  })();
})();