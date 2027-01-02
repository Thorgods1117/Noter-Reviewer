(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  const cfg=window.SUPABASE_CONFIG||{};
  if(!window.supabase||!cfg.url||!cfg.anonKey)return;
  const client=window.supabase.createClient(cfg.url,cfg.anonKey);
  let user=null, role="member";
  const staff=()=>role==="owner"||role==="admin";
  const setStatus=(id,message,error=false)=>{const el=$(id);if(el){el.textContent=message;el.classList.toggle("is-error",error);}};
  const button=(label,fn)=>{const b=document.createElement("button");b.type="button";b.className="secondary-button";b.textContent=label;b.addEventListener("click",fn);return b;};
  const row=(name,detail)=>{const el=document.createElement("div");el.className="visited-game-row";const strong=document.createElement("strong");strong.textContent=name;const small=document.createElement("small");small.textContent=detail;el.append(strong,small);return el;};

  async function loadOwnState(){
    const {data,error}=await client.from("arcade_virus_effects").select("enabled").eq("user_id",user.id).maybeSingle();
    if(error)throw error;
    const active=data?.enabled===true;
    $("virus-effect-state").textContent=staff()?(active?"STAFF · ACTIVE":"STAFF · INACTIVE"):(active?"ACTIVE":"INACTIVE");
    $("virus-removal-form").classList.toggle("hidden",!active);
    $("virus-player-explanation").textContent=active
      ?"Your account has the Virus Effect. It changes text to red and adds a subtle visual glitch across ARCADE. You cannot switch it off in Settings, but you can request staff removal."
      :"Your Virus Effect is currently off. Your previous removal requests are shown below.";
    await loadOwnRequests();
    const hasRequests=$("virus-player-requests").dataset.hasRequests==="yes";
    $("virus-player-panel").classList.toggle("hidden",!active&&!hasRequests);
    $("virus-effect-panel").classList.toggle("hidden",!active&&!hasRequests&&!staff());
    $("virus-inactive-panel").classList.toggle("hidden",active||hasRequests||staff());
  }
  async function loadOwnRequests(){
    const box=$("virus-player-requests");box.replaceChildren();box.dataset.hasRequests="no";
    const {data,error}=await client.from("arcade_virus_removal_requests").select("id,status,message,created_at").eq("user_id",user.id).order("created_at",{ascending:false}).limit(8);
    if(error){setStatus("virus-player-status","Could not load requests: "+error.message,true);return;}
    if(!data?.length){const p=document.createElement("p");p.className="settings-help";p.textContent="You have not submitted a removal request.";box.append(p);return;}
    box.dataset.hasRequests="yes";
    data.forEach(item=>{const el=row("Request: "+item.status.toUpperCase(),(item.message||"No explanation provided.")+" · "+new Date(item.created_at).toLocaleString());box.append(el);});
    const pending=data.some(x=>x.status==="pending");
    $("virus-removal-form").querySelector("button").disabled=pending;
    if(pending)setStatus("virus-player-status","You already have a pending removal request.");
  }
  async function searchPlayers(){
    const term=$("virus-user-search").value.trim();
    const box=$("virus-user-results");box.replaceChildren();
    if(term.length<2){const p=document.createElement("p");p.className="settings-help";p.textContent="Enter at least two characters.";box.append(p);return;}
    setStatus("virus-staff-status","Searching players...");
    const {data,error}=await client.from("profiles").select("id,username,role").ilike("username","%"+term.replace(/[%,()]/g,"")+"%").order("username").limit(20);
    if(error){setStatus("virus-staff-status",error.message,true);return;}
    if(!data?.length){const p=document.createElement("p");p.className="settings-help";p.textContent="No matching players found.";box.append(p);setStatus("virus-staff-status","");return;}
    const ids=data.map(p=>p.id);
    const {data:effects,error:effectError}=await client.from("arcade_virus_effects").select("user_id,enabled,fight_requested_at").in("user_id",ids);
    if(effectError){setStatus("virus-staff-status",effectError.message,true);return;}
    const active=new Map((effects||[]).map(e=>[e.user_id,e]));
    data.forEach(profile=>{
      const effect=active.get(profile.id),isOn=effect?.enabled===true,pending=!!effect?.fight_requested_at;
      const item=row(profile.username||"Player",(profile.role||"member")+" · Virus Effect "+(isOn?"ACTIVE":"OFF")+(pending?" · FIGHT REQUESTED":""));
      if(isOn){
        item.append(button("TURN OFF",async()=>{
          const control=item.querySelector("button");control.disabled=true;
          try{
            const {error}=await client.from("arcade_virus_effects").upsert({user_id:profile.id,enabled:false,fight_requested_at:null,source:"staff",updated_by:user.id,updated_at:new Date().toISOString()},{onConflict:"user_id"});
            if(error)throw error;
            setStatus("virus-staff-status",(profile.username||"Player")+"'s Virus Effect turned off.");
            await searchPlayers();
          }catch(err){setStatus("virus-staff-status",err.message||"Could not update this player.",true);control.disabled=false;}
        }));
        const fight=button(pending?"FIGHT REQUESTED":"FIGHT AGAIN",async()=>{
          const control=fight;control.disabled=true;
          try{
            const {data:updated,error}=await client.from("arcade_virus_effects")
              .update({fight_requested_at:new Date().toISOString(),source:"staff",updated_by:user.id,updated_at:new Date().toISOString()})
              .eq("user_id",profile.id).eq("enabled",true).select("user_id").maybeSingle();
            if(error)throw error;
            if(!updated)throw new Error("The active Virus Effect could not be found. Refresh the search and try again.");
            setStatus("virus-staff-status","A new Virus fight has been sent to "+(profile.username||"Player")+". It will appear on their homepage.");
            await searchPlayers();
          }catch(err){setStatus("virus-staff-status",err.message||"Could not request the fight.",true);control.disabled=false;}
        });
        fight.disabled=pending;item.append(fight);
      }else{
        item.append(button("TURN ON",async()=>{
          const control=item.querySelector("button");control.disabled=true;
          try{
            const {error}=await client.from("arcade_virus_effects").upsert({user_id:profile.id,enabled:true,fight_requested_at:null,source:"staff",updated_by:user.id,updated_at:new Date().toISOString()},{onConflict:"user_id"});
            if(error)throw error;
            setStatus("virus-staff-status",(profile.username||"Player")+"'s Virus Effect turned on.");
            await searchPlayers();
          }catch(err){setStatus("virus-staff-status",err.message||"Could not update this player.",true);control.disabled=false;}
        }));
      }
      box.append(item);
    });
    setStatus("virus-staff-status",data.length+" matching player(s).");
  }
  async function loadQueue(){
    const box=$("virus-request-queue");box.replaceChildren();
    const {data,error}=await client.from("arcade_virus_removal_requests").select("id,user_id,message,status,created_at").eq("status","pending").order("created_at",{ascending:true}).limit(50);
    if(error){setStatus("virus-staff-status","Could not load requests: "+error.message,true);return;}
    if(!data?.length){const p=document.createElement("p");p.className="settings-help";p.textContent="No pending removal requests.";box.append(p);return;}
    const ids=[...new Set(data.map(x=>x.user_id))];
    const {data:profiles,error:profileError}=await client.from("profiles").select("id,username").in("id",ids);
    if(profileError){setStatus("virus-staff-status",profileError.message,true);return;}
    const names=new Map((profiles||[]).map(p=>[p.id,p.username]));
    data.forEach(request=>{
      const item=row(names.get(request.user_id)||"Player",((request.message||"No explanation provided.")+" · "+new Date(request.created_at).toLocaleString()));
      const approve=button("APPROVE & TURN OFF",()=>review(request,"approved"));
      const deny=button("DENY",()=>review(request,"denied"));
      item.append(approve,deny);box.append(item);
    });
  }
  async function review(request,next){
    setStatus("virus-staff-status","Saving review...");
    try{
      if(next==="approved"){
        const {error}=await client.from("arcade_virus_effects").upsert({user_id:request.user_id,enabled:false,source:"staff",updated_by:user.id,updated_at:new Date().toISOString()},{onConflict:"user_id"});
        if(error)throw error;
      }
      const {error}=await client.from("arcade_virus_removal_requests").update({status:next,reviewed_at:new Date().toISOString(),reviewed_by:user.id}).eq("id",request.id);
      if(error)throw error;
      setStatus("virus-staff-status",next==="approved"?"Request approved and effect turned off.":"Request denied.");
      await loadQueue();
    }catch(error){setStatus("virus-staff-status",error.message||"Could not review request.",true);}
  }
  $("virus-user-search-button").addEventListener("click",searchPlayers);
  $("virus-user-search").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();searchPlayers();}});
  $("virus-removal-form").addEventListener("submit",async e=>{
    e.preventDefault();const submit=e.currentTarget.querySelector("button");submit.disabled=true;
    setStatus("virus-player-status","Submitting your request...");
    try{
      const message=$("virus-removal-message").value.trim();
      const {error}=await client.from("arcade_virus_removal_requests").insert({user_id:user.id,message});
      if(error)throw error;
      $("virus-removal-message").value="";
      setStatus("virus-player-status","Your removal request has been sent to staff.");
      await loadOwnRequests();
    }catch(error){setStatus("virus-player-status",error.message||"Could not submit request.",true);submit.disabled=false;}
  });
  client.auth.getSession().then(async({data})=>{
    user=data?.session?.user||null;
    if(!user){$("virus-effect-panel").classList.add("hidden");return;}
    try{
      const {data:profile,error}=await client.from("profiles").select("role").eq("id",user.id).maybeSingle();
      if(error)throw error;role=profile?.role||"member";
      if(staff()){
        $("virus-staff-panel").classList.remove("hidden");
        $("virus-effect-panel").classList.remove("hidden");
        $("virus-effect-state").textContent="STAFF";
        await loadQueue();
      }else await loadOwnState();
    }catch(error){$("virus-effect-state").textContent="UNAVAILABLE";setStatus("virus-player-status",error.message||"Could not load Virus Effect status.",true);}
  });
})();
