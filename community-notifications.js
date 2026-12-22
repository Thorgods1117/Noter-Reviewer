(() => {
  "use strict";
  const cfg=window.SUPABASE_CONFIG||{};
  const NEWS_KEY="arcade-news-last-seen-version";
  const NEWS_VERSION="v19.0.8";
  const client=(window.supabase&&cfg.url&&cfg.anonKey)?window.supabase.createClient(cfg.url,cfg.anonKey):null;
  let userId=null, channel=null, toastTimer=null;
  const seen=new Set();
  const $=id=>document.getElementById(id);
  function addDot(link,label){
    if(!link||link.querySelector(".arcade-unread-dot"))return;
    const dot=document.createElement("span");dot.className="arcade-unread-dot";dot.setAttribute("aria-label",label);link.append(dot);
  }
  function removeDot(link){link?.querySelector(".arcade-unread-dot")?.remove();}
  function currentNewsVersion(){ return NEWS_VERSION; }
  function markNewsRead(){
    try{localStorage.setItem(NEWS_KEY,currentNewsVersion());}catch(_){}
    removeDot(document.querySelector('.settings-nav[href="news.html"]'));
  }
  function updateNewsDot(){
    const link=document.querySelector('.settings-nav[href="news.html"]');
    const isNewsPage=location.pathname.endsWith("/news.html")||location.pathname==="news.html";
    if(isNewsPage){markNewsRead();return;}
    let last="";try{last=localStorage.getItem(NEWS_KEY)||"";}catch(_){}
    if(last!==currentNewsVersion())addDot(link,"Unread news");
    else removeDot(link);
  }
  function showToast(message,conversation){
    if(!message||seen.has(message.id))return;seen.add(message.id);
    let toast=$("arcade-notification-toast");
    if(!toast){toast=document.createElement("section");toast.id="arcade-notification-toast";toast.className="arcade-notification-toast";toast.setAttribute("role","status");document.body.append(toast);}
    toast.replaceChildren();
    const heading=document.createElement("strong");heading.className="arcade-toast-heading";heading.textContent="NEW MESSAGE · "+(conversation.name||"Direct message");
    const sender=document.createElement("div");sender.className="arcade-toast-sender";
    const avatar=document.createElement("img");avatar.className="arcade-toast-avatar";avatar.alt="";avatar.src="";avatar.referrerPolicy="no-referrer";
    const senderName=document.createElement("strong");senderName.className="arcade-toast-username";senderName.textContent="ARCADE Player";
    sender.append(avatar,senderName);
    client.from("profiles").select("username,avatar_url").eq("id",message.sender_id).maybeSingle().then(({data})=>{
      if(data){senderName.textContent=data.username||"ARCADE Player";avatar.src=data.avatar_url||"";avatar.classList.toggle("has-avatar",!!data.avatar_url);if(data.avatar_url&&"Notification"in window&&Notification.permission==="granted"){try{const notice=new Notification("New message from "+(data.username||"ARCADE Player"),{body:message.content||"Sent an attachment",icon:data.avatar_url,tag:"arcade-message-"+message.id,data:{url:"community.html?conversation="+encodeURIComponent(message.conversation_id)}});notice.onclick=()=>{window.focus();location.href=notice.data.url;notice.close();};}catch(_){}}}
    }).catch(()=>{});
    const preview=document.createElement("p");preview.className="arcade-toast-preview";preview.textContent=message.content||"Sent an attachment";
    const actions=document.createElement("div");actions.className="arcade-toast-actions";
    const open=document.createElement("a");open.href="community.html?conversation="+encodeURIComponent(message.conversation_id);open.textContent="OPEN CHAT";
    const reply=document.createElement("button");reply.type="button";reply.textContent="REPLY";
    actions.append(open,reply);toast.append(heading,sender,preview,actions);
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
  function ensureUnreadCounter(){
    let counter=$("arcade-unread-counter");
    if(counter)return counter;
    counter=document.createElement("a");
    counter.id="arcade-unread-counter";
    counter.className="arcade-unread-counter";
    counter.href="community.html";
    counter.setAttribute("aria-label","Unread community messages");
    const label=document.createElement("span");label.className="arcade-unread-counter-label";label.textContent="UNREAD MESSAGES";
    const number=document.createElement("strong");number.textContent="0";
    counter.append(label,number);
    document.body.append(counter);
    const style=document.createElement("style");
    style.id="arcade-unread-counter-style";
    style.textContent=".arcade-unread-counter{position:fixed;left:16px;bottom:16px;z-index:10020;display:flex;align-items:center;gap:10px;padding:10px 14px;border:1px solid rgba(139,115,232,.55);border-radius:12px;background:rgba(12,18,31,.96);color:#f5f3ff;text-decoration:none;font:700 11px/1.2 system-ui,sans-serif;letter-spacing:.08em;box-shadow:0 8px 28px rgba(0,0,0,.3)}.arcade-unread-counter strong{display:grid;place-items:center;min-width:23px;height:23px;padding:0 6px;border-radius:999px;background:#e5485d;color:white;font-size:12px;letter-spacing:0}.arcade-unread-counter[hidden]{display:none}@media(max-width:600px){.arcade-unread-counter{left:10px;bottom:10px;padding:8px 10px}}";
    document.head.append(style);
    return counter;
  }
  async function refreshUnread(){
    if(!client||!userId)return;
    const link=document.querySelector('.settings-nav[href="community.html"]');
    const {data:members,error}=await client.from("conversation_members").select("conversation_id,last_read_at,notifications_silenced").eq("user_id",userId);
    if(error||!members)return;
    let totalUnread=0,activeUnread=0;
    for(const member of members){
      let query=client.from("conversation_messages").select("id",{count:"exact",head:true})
        .eq("conversation_id",member.conversation_id).neq("sender_id",userId);
      if(member.last_read_at)query=query.gt("created_at",member.last_read_at);
      const {count,error:countError}=await query;
      if(countError)continue;
      const unread=Number(count||0);
      totalUnread+=unread;
      if(!member.notifications_silenced)activeUnread+=unread;
    }
    if(activeUnread>0)addDot(link,"Unread messages");
    else removeDot(link);
    const counter=ensureUnreadCounter();
    counter.querySelector("strong").textContent=totalUnread>99?"99+":String(totalUnread);
    counter.hidden=totalUnread===0;
    counter.setAttribute("aria-label",totalUnread+" unread community messages. Open Community.");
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
  async function showFriendRequestToast(row){
    if(!row)return;
    const key="friend-request-"+row.id;
    if(seen.has(key)||row.status!=="pending")return;
    seen.add(key);
    const {data:sender}=await client.from("profiles").select("username,avatar_url").eq("id",row.sender_id).maybeSingle();
    let toast=$("arcade-notification-toast");
    if(!toast){toast=document.createElement("section");toast.id="arcade-notification-toast";toast.className="arcade-notification-toast";toast.setAttribute("role","status");document.body.append(toast);}
    toast.replaceChildren();
    const heading=document.createElement("strong");heading.className="arcade-toast-heading";heading.textContent="NEW FRIEND REQUEST";
    const senderLine=document.createElement("div");senderLine.className="arcade-toast-sender";
    const avatar=document.createElement("img");avatar.className="arcade-toast-avatar";avatar.alt="";avatar.src=sender?.avatar_url||"";avatar.referrerPolicy="no-referrer";
    const name=document.createElement("strong");name.className="arcade-toast-username";name.textContent=sender?.username||"ARCADE Player";
    senderLine.append(avatar,name);
    const preview=document.createElement("p");preview.className="arcade-toast-preview";preview.textContent="wants to be your friend on ARCADE.";
    const actions=document.createElement("div");actions.className="arcade-toast-actions";
    const accept=document.createElement("button");accept.type="button";accept.textContent="ACCEPT";
    const decline=document.createElement("button");decline.type="button";decline.textContent="DECLINE";
    const open=document.createElement("a");open.href="community.html";open.textContent="OPEN COMMUNITY";
    actions.append(accept,decline,open);toast.append(heading,senderLine,preview,actions);
    async function respond(status,button){
      button.disabled=true;accept.disabled=true;decline.disabled=true;
      const {error}=await client.from("arcade_friend_requests").update({status}).eq("id",row.id).eq("receiver_id",userId).eq("status","pending");
      if(error){preview.textContent="Could not update this request. Open Community and try again.";accept.disabled=false;decline.disabled=false;return;}
      preview.textContent=status==="accepted"?"Friend request accepted. You are now friends.":"Friend request declined.";
      accept.remove();decline.remove();
    }
    accept.addEventListener("click",()=>respond("accepted",accept));
    decline.addEventListener("click",()=>respond("declined",decline));
    toast.classList.add("is-visible");
    window.ArcadePreferences?.playNotificationSound();
    clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove("is-visible"),18000);
  }
  async function loadPendingFriendRequest(){
    if(!client||!userId)return;
    const {data,error}=await client.from("arcade_friend_requests").select("id,sender_id,receiver_id,status,created_at")
      .eq("receiver_id",userId).eq("status","pending").order("created_at",{ascending:false}).limit(1);
    if(!error&&data?.[0])showFriendRequestToast(data[0]);
  }
  function handleIncomingFriendRequest(row){
    if(!row||row.receiver_id!==userId||row.sender_id===userId)return;
    showFriendRequestToast(row);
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
  document.querySelector('.settings-nav[href="news.html"]')?.addEventListener("click",markNewsRead);
  window.addEventListener("storage",event=>{if(event.key===NEWS_KEY)updateNewsDot();});
  window.addEventListener("pageshow",updateNewsDot);
  if(client){
    client.auth.getSession().then(({data})=>{
      userId=data?.session?.user?.id||null;if(!userId)return;
      refreshUnread();
      loadPendingFriendRequest();
      channel=client.channel("arcade-notification-watch-"+userId)
        .on("postgres_changes",{event:"INSERT",schema:"public",table:"conversation_messages"},payload=>handleIncoming(payload.new))
        .on("postgres_changes",{event:"INSERT",schema:"public",table:"arcade_friend_requests",filter:"receiver_id=eq."+userId},payload=>handleIncomingFriendRequest(payload.new))
        .subscribe();
      window.setInterval(refreshUnread,30000);
    });
    client.auth.onAuthStateChange((_event,session)=>{userId=session?.user?.id||null;if(userId){refreshUnread();refreshSubmissionDot();}});
    window.addEventListener("arcade:conversation-read",()=>refreshUnread());
  }
})();