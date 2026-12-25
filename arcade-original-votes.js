(() => {
  "use strict";
  const section = document.querySelector("[data-original-game-vote]");
  if (!section) return;

  const slug = section.dataset.originalGameVote;
  const upButton = section.querySelector("[data-vote="1"]");
  const downButton = section.querySelector("[data-vote="-1"]");
  const upCount = section.querySelector("[data-vote-count="1"]");
  const downCount = section.querySelector("[data-vote-count="-1"]");
  const status = section.querySelector("[data-vote-status]");
  const config = window.SUPABASE_CONFIG || {};

  if (!window.supabase || !config.url || !config.anonKey) {
    status.textContent = "Voting is temporarily unavailable.";
    return;
  }

  const client = window.supabase.createClient(config.url, config.anonKey);
  let currentUser = null;
  let myVote = 0;
  let busy = false;

  function paint(votes) {
    const up = votes.filter(row => Number(row.vote) === 1).length;
    const down = votes.filter(row => Number(row.vote) === -1).length;
    upCount.textContent = String(up);
    downCount.textContent = String(down);
    upButton.classList.toggle("is-selected", myVote === 1);
    downButton.classList.toggle("is-selected", myVote === -1);
    upButton.setAttribute("aria-pressed", String(myVote === 1));
    downButton.setAttribute("aria-pressed", String(myVote === -1));
    status.textContent = !currentUser
      ? "Sign in to like or dislike this Arcade Original."
      : myVote
        ? "Your vote is saved. You can change it anytime."
        : "Have you played? Leave a rating.";
  }

  async function refresh() {
    const { data, error } = await client
      .from("arcade_original_votes")
      .select("user_id,vote")
      .eq("game_slug", slug);
    if (error) throw error;
    const votes = data || [];
    myVote = currentUser
      ? Number(votes.find(row => row.user_id === currentUser.id)?.vote) || 0
      : 0;
    paint(votes);
  }

  async function vote(nextVote) {
    if (busy) return;
    if (!currentUser) {
      status.textContent = "Please sign in to vote.";
      window.location.href = "community.html";
      return;
    }

    busy = true;
    upButton.disabled = true;
    downButton.disabled = true;
    status.textContent = "Saving your vote...";
    try {
      let result;
      if (myVote === nextVote) {
        result = await client.from("arcade_original_votes")
          .delete().eq("game_slug", slug).eq("user_id", currentUser.id);
      } else {
        result = await client.from("arcade_original_votes")
          .upsert({ game_slug: slug, user_id: currentUser.id, vote: nextVote },
            { onConflict: "game_slug,user_id" });
      }
      if (result.error) throw result.error;
      await refresh();
    } catch (error) {
      console.error("Arcade Original vote failed:", error);
      status.textContent = "Your vote couldn't be saved. Please try again.";
    } finally {
      busy = false;
      upButton.disabled = false;
      downButton.disabled = false;
    }
  }

  upButton.addEventListener("click", () => vote(1));
  downButton.addEventListener("click", () => vote(-1));

  (async () => {
    try {
      const { data, error } = await client.auth.getUser();
      if (error) throw error;
      currentUser = data?.user || null;
      await refresh();
    } catch (error) {
      console.error("Arcade Original votes could not load:", error);
      status.textContent = "Votes couldn't be loaded right now.";
    }
  })();
})();
