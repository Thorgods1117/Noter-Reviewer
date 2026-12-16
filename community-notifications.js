(() => {
  "use strict";
  const cfg = window.SUPABASE_CONFIG || {};
  if (!window.supabase || !cfg.url || !cfg.anonKey) return;
  const client = window.supabase.createClient(cfg.url,cfg.anonKey);
  let userId = null, channel = null, lastCheck = new Date().toISOString();
  const mutedKey = "arcade-muted-notification-conversations";
  function getMuted(){try{return new Set(JSON.parse(localStorage.getItem(mutedKey)||"[]"));}catch(_){return new Set();}}
  function showToast(count, names) {
    let toast = document.getElementById("arcade-notification-toast");
    if (!toast) {
      toast = document.createElement("a"); toast.id = "arcade-notification-toast"; toast.href = "community.html";
      toast.className = "arcade-notification-toast"; toast.setAttribute("role","status");
      document.body.append(toast);
    }
    toast.textContent = count + (count===1 ? " new message" : " new messages") + " · " + [...new Set(names)].slice(0,2).join(", ") + " — OPEN COMMUNITY ↗";
    toast.classList.add("is-visible");
    window.ArcadePreferences?.playNotificationSound();
  }
  async function checkMessages() {
    if (!userId) return;
    const since = lastCheck; lastCheck = new Date().toISOString();
    const {data: memberships,error: memberError}=await client.from("conversation_members").select("conversation_id,notifications_silenced").eq("user_id",userId);
    if(memberError||!memberships?.length)return;
    const muted = getMuted();
    const active = memberships.filter(m=>!m.notifications_silenced&&!muted.has(m.conversation_id)).map(m=>m.conversation_id);
    if(!active.length)return;
    const {data: messages,error}=await client.from("conversation_messages").select("id,conversation_id,sender_id,created_at").in("conversation_id",active).gt("created_at",since).neq("sender_id",userId).order("created_at",{ascending:true}).limit(30);
    if(error||!messages?.length)return;
    const ids=[...new Set(messages.map(m=>m.conversation_id))];
    const {data: convs}=await client.from("conversations").select("id,name,is_group").in("id",ids);
    const names=new Map((convs||[]).map(c=>[c.id,c.name]));
    showToast(messages.length,ids.map(id=>names.get(id)||"New message"));
  }
  client.auth.getSession().then(({data})=>{
    userId=data?.session?.user?.id||null;
    if(!userId)return;
    checkMessages();
    channel=client.channel("arcade-notification-watch-"+userId)
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"conversation_messages"},()=>checkMessages())
      .subscribe();
    window.setInterval(checkMessages,20000);
  });
  client.auth.onAuthStateChange((_event,session)=>{userId=session?.user?.id||null;});
})();