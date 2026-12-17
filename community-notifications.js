(() => {
  "use strict";
  const cfg=window.SUPABASE_CONFIG||{};
  const NEWS_KEY="arcade-news-last-seen-version";
  const client=(window.supabase&&cfg.url&&cfg.anonKey)?window.supabase.createClient(cfg.url,cfg.anonKey):null;
  let userId=null, channel=null, toastTimer=null;
  const seen=new Set();
  const $=id=>document.getElementById(id);
  function addDot(link,label){
    if(!link||link.querySelector(".arcade-unread-dot"))return;
    const dot=document.createElement("span");dot.className="arcade-unread-dot";dot.setAttribute("aria-label",label);link.append(dot);
  }
  function removeDot(link){link?.querySelector(".arcade-unread-dot")?.remove();}
  function updateNewsDot(){
    const link=document.querySelector('.settings-nav[href="news.html"]');
    const current=document.querySelector(".site-version span")?.textContent?.trim()||"v18.7.0";
    let last="";try{last=localStorage.getItem(NEWS_KEY)||"";}catch(_){}
    if(location.pathname.endsWith("/news.html")||location.pathname==="news.html"){
      try{localStorage.setItem(NEWS_KEY,current);}catch(_){}
      removeDot(link);
    }else if(last!==current)addDot(link,"Unread news");
    else removeDot(link);
  }
  function showToast(message,conversation){
    if(!message||seen.has(message.id))return;seen.add(message.id);
    let toast=$("arcade-notification-toast");
    if(!toast){toast=document.createElement("section");toast.id="arcade-notification-toast";toast.className="arcade-notification-toast";toast.setAttribute("role","status");document.body.append(toast);}
    toast.replaceChildren();
    const heading=document.createElement("strong");heading.className="arcade-toast-heading";heading.textContent="NEW MESSAGE · "+(conversation.name||"Direct message");
    const preview=document.createElement("p");preview.className="arcade-toast-preview";preview.textContent=message.content||"Sent an attachment";
    const actions=document.createElement("div");actions.className="arcade-toast-actions";
    const open=document.createElement("a");open.href="community.html";open.textContent="OPEN CHAT";
    const reply=document.createElement("button");reply.type="button";reply.textContent="REPLY";
    actions.append(open,reply);toast.append(heading,preview,actions);
    reply.addEventListener("click",()=>{
      const form=document.createElement("form");form.className="arcade-toast-reply";
      const input=document.createElement("input");input.type="text";input.maxLength=500;input.placeholder="Write a quick reply…";input.required=true;
      const send=document.createElement("button");send.type="submit";send.textContent="SEND";
      form.append(input,send);toast.append(form);input.focus();
      form.addEventListener("submit",async e=>{
        e.preventDefault();if(!client||!userId)return;
        send.disabled=true;
        const {error}=await client.from("conversation_messages").insert({conversation_id:message.conversation_id,sender_id:userId,content:input.value.trim()});
        if(error){input.value="";input.placeholder="Could not send. Open the chat to try again.";send.disabled=false;return;}
        form.remove();preview.textContent="Reply sent.";open.textContent="OPEN CHAT";
      });
    });
    toast.classList.add("is-visible");
    window.ArcadePreferences?.playNotificationSound();
    clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove("is-visible"),16000);
  }
  async function refreshUnread(){
    if(!client||!userId)return;
    const link=document.querySelector('.settings-nav[href="community.html"]');
    const {data:members,error}=await client.from("conversation_members").select("conversation_id,last_read_at,notifications_silenced").eq("user_id",userId);
    if(error||!members)return;
    const active=members.filter(m=>!m.notifications_silenced);
    let unread=false;
    for(const member of active){
      const {data}=await client.from("conversation_messages").select("id").eq("conversation_id",member.conversation_id).neq("sender_id",userId).gt("created_at",member.last_read_at).limit(1);
      if(data?.length){unread=true;break;}
    }
    if(unread)addDot(link,"Unread messages");
    else removeDot(link);
  }
  async function handleIncoming(row){
    if(!client||!userId||!row||row.sender_id===userId||seen.has(row.id))return;
    const {data:member}=await client.from("conversation_members").select("last_read_at,notifications_silenced").eq("conversation_id",row.conversation_id).eq("user_id",userId).maybeSingle();
    if(!member||member.notifications_silenced)return;
    const {data:conversation}=await client.from("conversations").select("id,name,is_group").eq("id",row.conversation_id).maybeSingle();
    if(!conversation)return;
    if((location.pathname.endsWith("/community.html")||location.pathname==="community.html")&&window.ArcadeCommunityActiveConversation===row.conversation_id){await client.rpc("mark_arcade_conversation_read",{p_conversation_id:row.conversation_id});return;}
    const {data:message}=await client.from("conversation_messages").select("id,conversation_id,sender_id,content,created_at").eq("id",row.id).maybeSingle();
    if(message)showToast(message,conversation);
    refreshUnread();
  }
  async function refreshSubmissionDot(){
    if(!client||!userId)return;
    const links=[...document.querySelectorAll('a[href="submit-game.html"]')];
    const {data:profile}=await client.from("profiles").select("role").eq("id",userId).maybeSingle();
    if(!["admin","owner"].includes(profile?.role)){links.forEach(removeDot);return;}
    const {count,error}=await client.from("game_submissions").select("id",{count:"exact",head:true}).eq("status","pending");
    if(error){console.warn("Submission badge unavailable:",error.message);return;}
    links.forEach(link=>count>0?addDot(link,"Pending game submissions"):removeDot(link));
  }
  updateNewsDot();
  if(client){
    client.auth.getSession().then(({data})=>{
      userId=data?.session?.user?.id||null;if(!userId)return;
      refreshUnread();
      channel=client.channel("arcade-notification-watch-"+userId)
        .on("postgres_changes",{event:"INSERT",schema:"public",table:"conversation_messages"},payload=>handleIncoming(payload.new))
        .subscribe();
      window.setInterval(refreshUnread,30000);
    });
    client.auth.onAuthStateChange((_event,session)=>{userId=session?.user?.id||null;if(userId){refreshUnread();refreshSubmissionDot();}});
    window.addEventListener("arcade:conversation-read",()=>refreshUnread());
  }
})();