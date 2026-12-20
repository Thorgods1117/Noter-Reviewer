(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const formatTime = value => {
    const seconds=Math.max(0,Number(value)||0);
    if(seconds<60)return Math.floor(seconds)+"s";
    if(seconds<3600)return Math.floor(seconds/60)+"m";
    return Math.floor(seconds/3600)+"h "+Math.floor((seconds%3600)/60)+"m";
  };
  async function init(){
    const config=window.SUPABASE_CONFIG||{};
    if(!window.supabase||!config.url||!config.anonKey){$("leaderboard-status").textContent="Could not connect to Arcade.";return;}
    const client=window.supabase.createClient(config.url,config.anonKey);
    const {data,error}=await client.rpc("get_arcade_leaderboards");
    if(error){console.error(error);$("leaderboard-status").textContent="Leaderboards could not load. Please refresh and try again.";return;}
    const names={play_time:"leaderboard-play-time",daily_streak:"leaderboard-daily-streak",longest_session:"leaderboard-longest-session",messages:"leaderboard-messages"};
    for(const [key,id] of Object.entries(names)){
      const list=$(id);list.replaceChildren();
      const rows=(data||[]).filter(row=>row.leaderboard===key).slice(0,10);
      if(!rows.length){const li=document.createElement("li");li.className="leaderboard-empty";li.textContent="No scores yet. Be the first!";list.append(li);continue;}
      rows.forEach((row,index)=>{
        const li=document.createElement("li");
        const rank=document.createElement("span");rank.className="leaderboard-rank";rank.textContent=String(index+1).padStart(2,"0");
        const name=document.createElement("span");name.className="leaderboard-name";name.textContent=row.username||"Player";
        const score=document.createElement("span");score.className="leaderboard-score";
        score.textContent=key==="play_time"||key==="longest_session"?formatTime(row.score):key==="daily_streak"?row.score+" days":Number(row.score).toLocaleString()+" msgs";
        li.append(rank,name,score);list.append(li);
      });
    }
    $("leaderboard-status").textContent="Showing the top 10 in each category.";
  }
  document.addEventListener("DOMContentLoaded",init);
})();