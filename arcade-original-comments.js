(() => {
  "use strict";
  const root=document.querySelector("[data-game-slug]");
  const slug=root?.dataset.gameSlug;
  const section=document.getElementById("game-comments");
  if(!root||!slug||!section)return;
  const cfg=window.SUPABASE_CONFIG||{};
  if(!window.supabase||!cfg.url||!cfg.anonKey)return;
  const client=window.supabase.createClient(cfg.url,cfg.anonKey);
  const commentStyle=document.createElement("style");commentStyle.textContent=".game-comment-author-row{display:flex;align-items:center;gap:9px;min-width:0}.game-comment-avatar{width:34px;height:34px;flex:0 0 34px;border-radius:50%;object-fit:cover;border:1px solid var(--line,#34445a);background:var(--panel,#172232)}.game-comment-avatar-fallback{display:grid;place-items:center;color:var(--muted,#aab8c8);font:700 11px var(--mono,monospace)}.game-comment-author-info{display:flex;align-items:center;gap:7px;flex-wrap:wrap;min-width:0}.game-comment-author{font-weight:700;color:var(--text,#e8f0f7)}.game-comment-author.chat-name{display:inline-flex;align-items:center;gap:6px}.game-comment-meta{align-items:center}.game-comment-meta time{white-space:nowrap}";document.head.append(commentStyle);
  const roleClasses=["admin","moderator","owner","co-designer","special","tester"];
  const $=id=>document.getElementById(id);
  const form=$("game-comment-form"),input=$("game-comment-input"),submit=$("game-comment-submit");
  const status=$("game-comment-status"),list=$("game-comment-list"),count=$("game-comments-count");
  let user=null;
  const gameName=section.dataset.gameName||root.dataset.gameName||document.querySelector("h1")?.textContent?.trim()||slug;
  function message(text){status.textContent=text;}
  async function load(){
    list.replaceChildren();
    const {data,error}=await client.from("game_comments").select("id,user_id,content,created_at")
      .eq("game_id",slug).eq("is_hidden",false).order("created_at",{ascending:false}).limit(100);
    if(error){console.warn("Could not load Arcade Original comments:",error);list.textContent="Comments couldn't be loaded right now.";return;}
    const comments=data||[];count.textContent=comments.length+(comments.length===1?" COMMENT":" COMMENTS");
    if(!comments.length){const empty=document.createElement("p");empty.className="game-comments-empty";empty.textContent="No comments yet. Start the discussion!";list.append(empty);return;}
    const ids=[...new Set(comments.map(c=>c.user_id))];
    const {data:profiles}=await client.from("profiles").select("id,username,avatar_url,role").in("id",ids);
    const virusAvatar="data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="17" fill="#d71935" stroke="#ff7785" stroke-width="3"/><g stroke="#e51d35" stroke-width="4" stroke-linecap="round"><path d="M32 5v10M32 49v10M5 32h10M49 32h10M13 13l8 8M43 43l8 8M51 13l-8 8M21 43l-8 8"/></g><g fill="#fff"><circle cx="25" cy="28" r="3"/><circle cx="39" cy="28" r="3"/></g><path d="M23 39q9 7 18 0" fill="none" stroke="#fff" stroke-width="3"/></svg>');
    const {data:activeVirusRows}=await client.rpc("get_active_virus_user_ids");const virusUsers=new Set((activeVirusRows||[]).map(row=>typeof row==="string"?row:row.user_id));
    const profileMap=new Map((profiles||[]).map(p=>[p.id,p]));
    comments.forEach(c=>{
      const card=document.createElement("article");card.className="game-comment";
      const meta=document.createElement("div");meta.className="game-comment-meta";
      const profile=profileMap.get(c.user_id)||{};const authorWrap=document.createElement("div");authorWrap.className="game-comment-author-row";if(profile.avatar_url){const avatar=document.createElement("img");avatar.className="game-comment-avatar";avatar.alt="";avatar.loading="lazy";avatar.src=virusUsers.has(c.user_id)?virusAvatar:profile.avatar_url;authorWrap.append(avatar);}else if(virusUsers.has(c.user_id)){const avatar=document.createElement("img");avatar.className="game-comment-avatar";avatar.alt="";avatar.src=virusAvatar;authorWrap.append(avatar);}else{const fallback=document.createElement("span");fallback.className="game-comment-avatar game-comment-avatar-fallback";fallback.textContent=(profile.username||"P").slice(0,1).toUpperCase();authorWrap.append(fallback);}const authorInfo=document.createElement("div");authorInfo.className="game-comment-author-info";const author=document.createElement("span");author.className="game-comment-author";author.textContent=profile.username||"ARCADE Player";if(roleClasses.includes(profile.role))author.classList.add("chat-name","chat-role-"+profile.role);authorInfo.append(author);authorWrap.append(authorInfo);
      const time=document.createElement("time");time.dateTime=c.created_at;time.textContent=new Date(c.created_at).toLocaleString([],{dateStyle:"medium",timeStyle:"short"});
      meta.append(authorWrap,time);const body=document.createElement("p");body.className="game-comment-content";body.textContent=c.content;card.append(meta,body);
      const actions=document.createElement("div");actions.className="game-comment-actions";
      if(user&&user.id!==c.user_id){
        const report=document.createElement("button");report.type="button";report.className="game-comment-action";report.textContent="⚑ REPORT COMMENT";
        report.addEventListener("click",async()=>{
          const reason=window.prompt("Why are you reporting this comment? (Maximum 300 characters.)");if(!reason?.trim())return;
          report.disabled=true;
          const {error:err}=await client.from("game_comment_reports").insert({comment_id:c.id,reporter_id:user.id,game_id:slug,game_name:String(gameName).slice(0,200),comment_content_snapshot:c.content,comment_author_id:c.user_id,comment_author_username_snapshot:(profileMap.get(c.user_id)?.username)||"ARCADE Player",reason:reason.trim().slice(0,300)});
          if(err?.code==="23505")message("You've already reported this comment.");else if(err){console.error(err);message("Couldn't submit the report. Please try again.");}else message("Your report was sent to the moderation team.");
          report.disabled=false;
        });actions.append(report);
      }
      if(user&&user.id===c.user_id){
        const remove=document.createElement("button");remove.type="button";remove.className="game-comment-action";remove.textContent="DELETE MY COMMENT";
        remove.addEventListener("click",async()=>{if(!window.confirm("Delete your comment?"))return;remove.disabled=true;const {error:err}=await client.from("game_comments").delete().eq("id",c.id).eq("user_id",user.id);if(err){message("Couldn't delete the comment.");remove.disabled=false;}else await load();});actions.append(remove);
      }
      if(actions.children.length)card.append(actions);list.append(card);
    });
  }
  async function setUser(next){
    user=next||null;
    if(!user){input.disabled=true;submit.textContent="SIGN IN TO COMMENT";message("Sign in to post a comment. You can still read the discussion.");}
    else{input.disabled=false;submit.textContent="POST COMMENT";message("Join the discussion.");}
  }
  form.addEventListener("submit",async event=>{
    event.preventDefault();if(!user){location.href="community.html";return;}
    const content=input.value.trim();if(!content||submit.disabled)return;
    submit.disabled=true;message("Posting your comment...");
    const {error}=await client.from("game_comments").insert({game_id:slug,user_id:user.id,content});
    if(error){console.error(error);message("Couldn't post your comment. Please try again.");}
    else{input.value="";message("Your comment was posted.");await load();}
    submit.disabled=false;
  });
  client.auth.onAuthStateChange((_event,session)=>{user=session?.user||null;if(!user){input.disabled=true;submit.textContent="SIGN IN TO COMMENT";message("Sign in to post a comment. You can still read the discussion.");}else{input.disabled=false;submit.textContent="POST COMMENT";message("Join the discussion.");}});
  client.auth.getUser().then(({data})=>setUser(data?.user||null)).catch(()=>setUser(null));
  load();
})();