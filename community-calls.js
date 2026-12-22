(() => {
  "use strict";
  const cfg=window.SUPABASE_CONFIG||{};
  if(!window.supabase||!cfg.url||!cfg.anonKey)return;
  const db=window.supabase.createClient(cfg.url,cfg.anonKey);
  let user=null, activeCall=null, pc=null, localStream=null, remoteStream=null, callChannel=null, incomingChannel=null;
  const $=id=>document.getElementById(id);
  const callStyle=document.createElement("style");
  callStyle.textContent=`
  .arcade-call-actions{display:flex;gap:7px;flex-wrap:wrap;align-items:center}
  .arcade-call-button{background:var(--panel2,#151f30);border:1px solid var(--line,#29364b);color:var(--text,#fff);border-radius:5px;padding:9px 11px;font:10px var(--mono,monospace);cursor:pointer}
  .arcade-call-button:hover{border-color:var(--accent,#9b7cff)}
  .arcade-call-button:disabled{opacity:.45;cursor:not-allowed}
  .arcade-call-modal{position:fixed;inset:0;z-index:10050;background:#050811eF;display:none;align-items:center;justify-content:center;padding:18px}
  .arcade-call-modal.open{display:flex}
  .arcade-call-card{width:min(760px,100%);background:var(--panel,#101725);border:1px solid var(--line,#29364b);border-radius:12px;padding:20px;box-shadow:0 20px 80px #0009}
  .arcade-call-card h2{margin:0 0 8px;font-size:20px}.arcade-call-status{color:var(--muted,#9aa8bb);font-size:13px;margin:0 0 16px}
  .arcade-call-videos{display:grid;grid-template-columns:1fr 180px;gap:10px}
  .arcade-call-videos video{width:100%;min-height:130px;max-height:390px;object-fit:cover;background:#05070b;border-radius:8px}
  .arcade-call-videos video:only-child{grid-column:1/-1}
  .arcade-call-controls{display:flex;gap:9px;flex-wrap:wrap;margin-top:15px}
  .arcade-call-controls button{border:1px solid var(--line,#29364b);background:var(--panel2,#151f30);color:var(--text,#fff);border-radius:6px;padding:11px 14px;cursor:pointer}
  .arcade-call-controls .danger{background:#8f2938;border-color:#b43a4c}
  .arcade-incoming-call{position:fixed;right:18px;bottom:18px;z-index:10060;width:min(350px,calc(100vw - 36px));padding:16px;background:var(--panel,#101725);border:1px solid var(--accent,#9b7cff);border-radius:10px;box-shadow:0 12px 40px #0009}
  .arcade-incoming-call strong{display:block;margin-bottom:7px}.arcade-incoming-call p{font-size:13px;color:var(--muted,#9aa8bb)}
  @media(max-width:560px){.arcade-call-videos{grid-template-columns:1fr}.arcade-call-videos video{max-height:240px}}
  `;
  document.head.append(callStyle);
  const modal=document.createElement("section");modal.className="arcade-call-modal";modal.id="arcade-call-modal";modal.setAttribute("role","dialog");modal.setAttribute("aria-modal","true");modal.setAttribute("aria-label","ARCADE call");
  modal.innerHTML='<div class="arcade-call-card"><h2 id="arcade-call-title">ARCADE call</h2><p id="arcade-call-status" class="arcade-call-status">Connecting…</p><div class="arcade-call-videos"><video id="arcade-call-remote" autoplay playsinline></video><video id="arcade-call-local" autoplay muted playsinline></video></div><div class="arcade-call-controls"><button id="arcade-call-mute" type="button">MUTE MIC</button><button id="arcade-call-camera" type="button">TURN CAMERA OFF</button><button id="arcade-call-end" type="button" class="danger">END CALL</button></div></div>';
  document.body.append(modal);
  const incoming=document.createElement("aside");incoming.className="arcade-incoming-call";incoming.hidden=true;incoming.innerHTML='<strong id="arcade-incoming-title">Incoming call</strong><p id="arcade-incoming-description">Someone is calling you.</p><div class="arcade-call-controls"><button id="arcade-incoming-accept" type="button">ACCEPT</button><button id="arcade-incoming-decline" type="button" class="danger">DECLINE</button></div>';
  document.body.append(incoming);
  const setStatus=t=>{if($("arcade-call-status"))$("arcade-call-status").textContent=t;};
  function waitForIce(connection){return new Promise(resolve=>{if(connection.iceGatheringState==="complete")return resolve();const done=()=>{if(connection.iceGatheringState==="complete"){connection.removeEventListener("icegatheringstatechange",done);resolve();}};connection.addEventListener("icegatheringstatechange",done);setTimeout(resolve,9000);});}
  function showModal(title,status){$("arcade-call-title").textContent=title;setStatus(status);modal.classList.add("open");}
  async function setupMedia(type){
    localStream=await navigator.mediaDevices.getUserMedia({audio:true,video:type==="video"});
    $("arcade-call-local").srcObject=localStream;
    if(type==="voice")$("arcade-call-local").hidden=true;else $("arcade-call-local").hidden=false;
    remoteStream=new MediaStream();$("arcade-call-remote").srcObject=remoteStream;
    pc=new RTCPeerConnection({iceServers:[{urls:"stun:stun.l.google.com:19302"},{urls:"stun:stun1.l.google.com:19302"}]});
    localStream.getTracks().forEach(track=>pc.addTrack(track,localStream));
    pc.ontrack=e=>{e.streams[0]?.getTracks().forEach(t=>remoteStream.addTrack(t));};
    pc.onconnectionstatechange=()=>{if(pc&&["failed","disconnected"].includes(pc.connectionState))setStatus("Connection interrupted. You can end the call and try again.");};
  }
  async function cleanup(updateServer=true){
    const call=activeCall;activeCall=null;
    if(callChannel){await db.removeChannel(callChannel);callChannel=null;}
    if(pc){pc.ontrack=null;pc.close();pc=null;}
    localStream?.getTracks().forEach(t=>t.stop());localStream=null;remoteStream=null;
    $("arcade-call-local").srcObject=null;$("arcade-call-remote").srcObject=null;
    modal.classList.remove("open");incoming.hidden=true;
    if(updateServer&&call){const endedAt=new Date().toISOString();const {data}=await db.from("arcade_calls").update({status:"ended",ended_at:endedAt,updated_at:endedAt}).eq("id",call.id).in("status",["ringing","accepted"]).select().maybeSingle();if(data)window.dispatchEvent(new CustomEvent("arcade:call-updated",{detail:data}));}
  }
  async function listenToCall(call){
    if(callChannel)await db.removeChannel(callChannel);
    callChannel=db.channel("arcade-call-"+call.id).on("postgres_changes",{event:"UPDATE",schema:"public",table:"arcade_calls",filter:"id=eq."+call.id},async payload=>{
      const row=payload.new;
      if(row.status==="declined"||row.status==="ended"||row.status==="missed"){window.dispatchEvent(new CustomEvent("arcade:call-updated",{detail:row}));setStatus(row.status==="declined"?"The call was declined.":"The call has ended.");setTimeout(()=>cleanup(false),900);return;}
      if(row.status==="accepted"&&row.answer&&pc&&pc.signalingState==="have-local-offer"){await pc.setRemoteDescription(row.answer);setStatus("Connected. You are on the call.");}
    }).subscribe();
  }
  async function startCall(type){
    const conversationId=window.ArcadeCommunityActiveConversation;
    if(!user||!conversationId)return alert("Open a direct conversation first.");
    const {data:members,error}=await db.from("conversation_members").select("user_id").eq("conversation_id",conversationId);
    if(error)return alert("Could not load conversation members.");
    const other=(members||[]).find(m=>m.user_id!==user.id);
    if(!other)return alert("Calls are only available in direct conversations.");
    if((members||[]).length!==2)return alert("Calls are currently available in one-to-one conversations.");
    const {data:existing}=await db.from("arcade_calls").select("id").or("and(caller_id.eq."+user.id+",callee_id.eq."+other.user_id+"),and(caller_id.eq."+other.user_id+",callee_id.eq."+user.id+")").in("status",["ringing","accepted"]).limit(1);
    if(existing?.length)return alert("There is already an active call with this player.");
    try{
      showModal(type==="video"?"Video call":"Voice call","Requesting microphone"+(type==="video"?" and camera":"")+" permission…");
      await setupMedia(type);
      const offer=await pc.createOffer();await pc.setLocalDescription(offer);await waitForIce(pc);
      const {data:row,error:createError}=await db.from("arcade_calls").insert({conversation_id:conversationId,caller_id:user.id,callee_id:other.user_id,call_type:type,status:"ringing",offer:pc.localDescription.toJSON()}).select().single();
      if(createError)throw createError;
      activeCall=row;window.dispatchEvent(new CustomEvent("arcade:call-updated",{detail:row}));await listenToCall(row);setStatus("Calling… waiting for the other player to answer.");
    }catch(e){await cleanup(false);alert(e.message||"Could not start the call. Check microphone/camera permissions.");}
  }
  async function acceptIncoming(){
    const call=window.__arcadeIncomingCall;if(!call)return;
    try{
      incoming.hidden=true;activeCall=call;
      showModal(call.call_type==="video"?"Incoming video call":"Incoming voice call","Requesting your permission to join…");
      await setupMedia(call.call_type);
      await pc.setRemoteDescription(call.offer);
      const answer=await pc.createAnswer();await pc.setLocalDescription(answer);await waitForIce(pc);
      const {error}=await db.from("arcade_calls").update({status:"accepted",answer:pc.localDescription.toJSON(),updated_at:new Date().toISOString()}).eq("id",call.id).eq("status","ringing");
      if(error)throw error;
      const {data:acceptedCall}=await db.from("arcade_calls").select("*").eq("id",call.id).maybeSingle();if(acceptedCall)window.dispatchEvent(new CustomEvent("arcade:call-updated",{detail:acceptedCall}));
      await listenToCall(call);setStatus("Connected. You are on the call.");
    }catch(e){await cleanup(true);alert(e.message||"Could not accept the call. Check your device permissions.");}
  }
  async function declineIncoming(){
    const call=window.__arcadeIncomingCall;incoming.hidden=true;window.__arcadeIncomingCall=null;
    if(call){const {data}=await db.from("arcade_calls").update({status:"declined",updated_at:new Date().toISOString()}).eq("id",call.id).eq("status","ringing").select().maybeSingle();if(data)window.dispatchEvent(new CustomEvent("arcade:call-updated",{detail:data}));}
  }
  async function receiveCall(row){
    if(!user||row.callee_id!==user.id||row.status!=="ringing"||activeCall||incoming.hidden===false)return;
    const {data:membership}=await db.from("conversation_members").select("conversation_id").eq("conversation_id",row.conversation_id).eq("user_id",user.id).maybeSingle();
    if(!membership)return;
    const {data:caller}=await db.from("profiles").select("username").eq("id",row.caller_id).maybeSingle();
    window.__arcadeIncomingCall=row;
    window.dispatchEvent(new CustomEvent("arcade:call-updated",{detail:row}));
    $("arcade-incoming-title").textContent=(caller?.username||"An ARCADE player")+" is calling";
    $("arcade-incoming-description").textContent=row.call_type==="video"?"Incoming video call. Accept to enable your camera and microphone.":"Incoming voice call. Accept to enable your microphone.";
    incoming.hidden=false;
    if("Notification"in window&&Notification.permission==="granted")try{new Notification("Incoming ARCADE "+row.call_type+" call",{body:(caller?.username||"A player")+" is calling. Open ARCADE to answer.",tag:"arcade-call-"+row.id});}catch(_){}
  }
  function addCallButtons(){
    const actions=document.querySelector(".conversation-heading-actions");if(!actions||$("arcade-call-actions"))return;
    const wrap=document.createElement("div");wrap.id="arcade-call-actions";wrap.className="arcade-call-actions";
    const voice=document.createElement("button");voice.type="button";voice.className="arcade-call-button";voice.textContent="☎ VOICE CALL";voice.addEventListener("click",()=>startCall("voice"));
    const video=document.createElement("button");video.type="button";video.className="arcade-call-button";video.textContent="▣ VIDEO CALL";video.addEventListener("click",()=>startCall("video"));
    const notify=document.createElement("button");notify.type="button";notify.className="arcade-call-button";notify.textContent="ALLOW CALL ALERTS (TAB OPEN)";notify.addEventListener("click",async()=>{if(!("Notification"in window))return alert("This browser does not support notifications.");const result=await Notification.requestPermission();notify.textContent=result==="granted"?"NOTIFICATIONS ENABLED":result==="denied"?"NOTIFICATIONS BLOCKED":"NOTIFICATIONS NOT ENABLED";});
    wrap.append(voice,video,notify);actions.prepend(wrap);
  }
  $("arcade-call-end").addEventListener("click",()=>cleanup(true));
  $("arcade-call-mute").addEventListener("click",()=>{const track=localStream?.getAudioTracks()[0];if(!track)return;track.enabled=!track.enabled;$("arcade-call-mute").textContent=track.enabled?"MUTE MIC":"UNMUTE MIC";});
  $("arcade-call-camera").addEventListener("click",()=>{const track=localStream?.getVideoTracks()[0];if(!track)return;track.enabled=!track.enabled;$("arcade-call-camera").textContent=track.enabled?"TURN CAMERA OFF":"TURN CAMERA ON";});
  $("arcade-incoming-accept").addEventListener("click",acceptIncoming);
  $("arcade-incoming-decline").addEventListener("click",declineIncoming);
  const observer=new MutationObserver(addCallButtons);observer.observe(document.body,{childList:true,subtree:true});
  addCallButtons();
  db.auth.getSession().then(({data})=>{user=data?.session?.user||null;if(user)subscribe();});
  db.auth.onAuthStateChange((_event,session)=>{user=session?.user||null;if(user)subscribe();else{if(incomingChannel)db.removeChannel(incomingChannel);incomingChannel=null;cleanup(false);}});
  function subscribe(){
    if(incomingChannel)return;
    incomingChannel=db.channel("arcade-incoming-calls-"+user.id)
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"arcade_calls",filter:"callee_id=eq."+user.id},payload=>receiveCall(payload.new))
      .subscribe();
    db.from("arcade_calls").select("*").eq("callee_id",user.id).eq("status","ringing").order("created_at",{ascending:false}).limit(1).then(({data})=>{if(data?.[0])receiveCall(data[0]);});
  }
})();