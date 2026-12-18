(() => {
"use strict";
const $ = id => document.getElementById(id);
const suits = ["♠","♥","♦","♣"], ranks = ["2","3","4","5","6","7","8","9","10","J","Q","K","A"];
const value = r => ranks.indexOf(r)+2;
let players=[], deck=[], community=[], pot=0, current=0, stage="idle", handOver=true, currentBet=0, myBet=0, roundBets=[], folded=[], holes=[], client=null,user=null,profile=null,lobby=null,pendingInvite=null,outgoing=null,matchChannel=null,onlineMatch=null;
const names=["You","Nova","Pixel","Ace"];
function shuffle(){deck=[];for(const s of suits)for(const r of ranks)deck.push({r,s});for(let i=deck.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[deck[i],deck[j]]=[deck[j],deck[i]];}}
function cardHTML(c,hidden=false){if(hidden||!c)return '<span class="poker-card-back">?</span>';const red=c.s==="♥"||c.s==="♦";return '<span class="poker-card '+(red?'red':'')+'"><b>'+c.r+'</b><i>'+c.s+'</i></span>';}
function render(){
 $("poker-pot").textContent=pot;
 $("poker-community").innerHTML=Array.from({length:5},(_,i)=>cardHTML(community[i],!community[i])).join("");
 $("poker-your-cards").innerHTML=holes[0]?.map(c=>cardHTML(c)).join("")||cardHTML(null)+cardHTML(null);
 $("poker-you-stack").textContent="Chips: "+(players[0]?.stack??1000);
 $("poker-you-status").textContent=folded[0]?"FOLDED":current===0&&!handOver?"YOUR TURN":"";
 $("poker-opponents").innerHTML=players.slice(1).map((p,i)=>'<div class="poker-seat '+(folded[i+1]?'folded':'')+'"><strong>'+p.name+'</strong><span>Chips: '+p.stack+'</span><small>'+(current===i+1&&!handOver?'THEIR TURN':folded[i+1]?'FOLDED':'IN HAND')+'</small><div class="poker-mini-cards">'+(handOver?cardHTML(null)+cardHTML(null):cardHTML(null)+cardHTML(null))+'</div></div>').join("");
 $("poker-stage").textContent=stage.toUpperCase();
 const yourTurn=current===0&&!handOver&&!folded[0];
 $("poker-check-call").disabled=!yourTurn;$("poker-raise").disabled=!yourTurn;$("poker-fold").disabled=!yourTurn;
 $("poker-new-hand").disabled=!handOver;
 $("poker-check-call").textContent=myBet<currentBet?"CALL "+(currentBet-myBet):"CHECK";
 $("poker-raise").textContent=currentBet?"RAISE":"BET";
}
function status(t){$("poker-status").textContent=t;}
function startHand(){
 if(players.length!==4)players=[{name:"You",stack:1000},{name:"Nova",stack:1000},{name:"Pixel",stack:1000},{name:"Ace",stack:1000}];
 if(players.some(p=>p.stack<=0)){status("A player is out of chips. Start a new game to reset the table.");handOver=true;render();return;}
 shuffle();community=[];holes=players.map(()=>[deck.pop(),deck.pop()]);pot=0;current=0;currentBet=0;myBet=0;roundBets=[0,0,0,0];folded=[false,false,false,false];stage="pre-flop";handOver=false;
 // Small forced blinds keep each hand moving.
 post(10,0);post(20,1);current=0;status("Your turn. Check, call, raise, or fold.");render();
}
function post(amount,index){const paid=Math.min(amount,players[index].stack);players[index].stack-=paid;roundBets[index]+=paid;pot+=paid;currentBet=Math.max(currentBet,roundBets[index]);if(index===0)myBet=roundBets[index];}
function active(){return players.map((p,i)=>i).filter(i=>!folded[i]&&players[i].stack>0||(!folded[i]&&roundBets[i]>0));}
function nextPlayer(){const alive=active();if(alive.length<=1){award(alive[0]??0);return;}let tries=0;do{current=(current+1)%players.length;tries++;}while((folded[current]||players[current].stack===0&&roundBets[current]>=currentBet)&&tries<8);if(current===0){if(roundBets.every((b,i)=>folded[i]||b===currentBet)){advance();return;}}render();if(current!==0&&!handOver)setTimeout(botTurn,650);}
function botTurn(){if(handOver||current===0)return;const call=Math.max(0,currentBet-roundBets[current]);const strength=quickStrength(holes[current]);if(call>players[current].stack||strength<0.18&&Math.random()<.65){folded[current]=true;}else{const paid=Math.min(call,players[current].stack);players[current].stack-=paid;roundBets[current]+=paid;pot+=paid;if(Math.random()<.13&&players[current].stack>40&&strength>.58){const raise=Math.min(40,players[current].stack);players[current].stack-=raise;roundBets[current]+=raise;pot+=raise;currentBet=roundBets[current];}}nextPlayer();}
function quickStrength(h){const a=value(h[0].r),b=value(h[1].r);return Math.min(1,(Math.max(a,b)/14)*.45+(a===b?.35:0)+(h[0].s===h[1].s?.08:0)+(Math.abs(a-b)===1?.08:0));}
function action(type){
 if(current!==0||handOver)return;
 if(type==="fold"){folded[0]=true;}
 else if(type==="call"){const pay=Math.min(currentBet-myBet,players[0].stack);players[0].stack-=pay;roundBets[0]+=pay;myBet+=pay;pot+=pay;}
 else if(type==="raise"){const amount=Math.max(20,Math.min(Number($("poker-raise-amount").value)||50,players[0].stack));const pay=Math.min(Math.max(0,currentBet-myBet)+amount,players[0].stack);players[0].stack-=pay;roundBets[0]+=pay;myBet=roundBets[0];pot+=pay;currentBet=myBet;}
 nextPlayer();
}
function advance(){
 if(handOver)return;
 if(active().length===1){award(active()[0]);return;}
 roundBets=[0,0,0,0];currentBet=0;myBet=0;
 if(stage==="pre-flop"){community.push(deck.pop(),deck.pop(),deck.pop());stage="flop";}
 else if(stage==="flop"){community.push(deck.pop());stage="turn";}
 else if(stage==="turn"){community.push(deck.pop());stage="river";}
 else{showdown();return;}
 current=0;status("New round: your turn.");render();
}
function combinations(arr,k){if(k===0)return [[]];if(arr.length<k)return[];return combinations(arr.slice(1),k-1).map(x=>[arr[0],...x]).concat(combinations(arr.slice(1),k));}
function scoreFive(cs){
 const vals=cs.map(c=>value(c.r)).sort((a,b)=>b-a),counts={};cs.forEach(c=>counts[value(c.r)]=(counts[value(c.r)]||0)+1);
 const groups=Object.entries(counts).map(([v,n])=>[n,Number(v)]).sort((a,b)=>b[0]-a[0]||b[1]-a[1]);
 const flush=cs.every(c=>c.s===cs[0].s);let uniq=[...new Set(vals)].sort((a,b)=>b-a),straight=0;
 if(uniq.length===5&&uniq[0]-uniq[4]===4)straight=uniq[0];else if(uniq.join(",")==="14,5,4,3,2")straight=5;
 let rank,tie;
 if(flush&&straight){rank=8;tie=[straight];}
 else if(groups[0][0]===4){rank=7;tie=[groups[0][1],groups[1][1]];}
 else if(groups[0][0]===3&&groups[1][0]===2){rank=6;tie=[groups[0][1],groups[1][1]];}
 else if(flush){rank=5;tie=vals;}
 else if(straight){rank=4;tie=[straight];}
 else if(groups[0][0]===3){rank=3;tie=groups.map(x=>x[1]);}
 else if(groups[0][0]===2&&groups[1][0]===2){rank=2;tie=groups.map(x=>x[1]);}
 else if(groups[0][0]===2){rank=1;tie=groups.map(x=>x[1]);}
 else{rank=0;tie=vals;}
 return [rank,...tie];
}
function bestHand(cs){return combinations(cs,5).map(scoreFive).sort((a,b)=>{for(let i=0;i<Math.max(a.length,b.length);i++){if((b[i]||0)!==(a[i]||0))return(b[i]||0)-(a[i]||0);}return 0;})[0];}
const handNames=["High card","One pair","Two pair","Three of a kind","Straight","Flush","Full house","Four of a kind","Straight flush"];
function showdown(){
 const alive=active(),scores=alive.map(i=>({i,score:bestHand([...holes[i],...community])})).sort((a,b)=>{for(let j=0;j<Math.max(a.score.length,b.score.length);j++){if((b.score[j]||0)!==(a.score[j]||0))return(b.score[j]||0)-(a.score[j]||0);}return 0;});
 const winners=scores.filter(x=>JSON.stringify(x.score)===JSON.stringify(scores[0].score));const share=Math.floor(pot/winners.length);winners.forEach(w=>players[w.i].stack+=share);
 const label=winners.map(w=>players[w.i].name).join(" and ");stage="showdown";handOver=true;status(label+" win with "+handNames[scores[0].score[0]]+".");render();$("poker-stage").textContent=label.toUpperCase()+" WIN";
}
function award(i){if(i==null)return;players[i].stack+=pot;handOver=true;stage="hand won";status(players[i].name+" win the pot.");render();}
$("poker-play-ai").addEventListener("click",()=>{players=[{name:"You",stack:1000},{name:"Nova",stack:1000},{name:"Pixel",stack:1000},{name:"Ace",stack:1000}];startHand();});
$("poker-new-hand").addEventListener("click",startHand);
$("poker-check-call").addEventListener("click",()=>action(currentBet>myBet?"call":"call"));
$("poker-raise").addEventListener("click",()=>action("raise"));
$("poker-fold").addEventListener("click",()=>action("fold"));
function flattenPresence(){if(!lobby)return[];const map=new Map();Object.values(lobby.presenceState()).flat().forEach(p=>{if(p?.userId&&p.userId!==user?.id&&p.isPublic===true)map.set(p.userId,{id:p.userId,username:String(p.username||"Player")});});return[...map.values()].sort((a,b)=>a.username.localeCompare(b.username));}
function renderPlayers(){const root=$("poker-player-list");root.replaceChildren();const list=flattenPresence();if(!list.length){root.innerHTML='<p class="chess-empty">No other public players are in Poker right now.</p>';return;}list.forEach(p=>{const row=document.createElement("div");row.className="chess-player-row";const n=document.createElement("span");n.className="chess-player-name";n.textContent=p.username;const b=document.createElement("button");b.className="secondary-button chess-challenge-button";b.textContent="CHALLENGE";b.addEventListener("click",()=>sendChallenge(p));row.append(n,b);root.append(row);});}
async function sendChallenge(p){if(!lobby||!user){$("poker-online-status").textContent="Sign in to challenge another player.";return;}const id=crypto.randomUUID();outgoing={id,target:p};$("poker-online-status").textContent="Challenge sent to "+p.username+". Waiting for a response...";const {error}=await lobby.send({type:"broadcast",event:"challenge",payload:{challengeId:id,targetId:p.id,fromId:user.id,fromName:profile.username}});if(error){outgoing=null;$("poker-online-status").textContent="Could not send challenge. Try again.";}}
function showInvite(p){pendingInvite=p;$("poker-invite-text").textContent=p.fromName+" invited you to play Texas Hold'em Poker.";$("poker-invite-card").classList.remove("hidden");}
async function answerInvite(accepted){if(!pendingInvite)return;const p=pendingInvite;pendingInvite=null;$("poker-invite-card").classList.add("hidden");await lobby.send({type:"broadcast",event:"challenge-response",payload:{challengeId:p.challengeId,fromId:user.id,targetId:p.fromId,accepted}});if(accepted)startOnlineShell(p.challengeId,p.fromName);}
function startOnlineShell(id,name){onlineMatch=id;if(matchChannel)client.removeChannel(matchChannel);matchChannel=client.channel("arcade-poker-match-"+id);matchChannel.on("broadcast",{event:"table-status"},msg=>status(msg.payload?.text||"Online table connected.")).subscribe(s=>{if(s==="SUBSCRIBED"){status("Connected to "+name+". Online table ready.");$("poker-stage").textContent="ONLINE TABLE";}});$("poker-online-status").textContent="Connected to "+name+". Multiplayer table opened.";players=[{name:"You",stack:1000},{name,stack:1000}];handOver=true;render();status("Invitation accepted. The online room is connected; synchronized poker hands are still being built.");}
async function setupRealtime(){const {data}=await client.auth.getSession();user=data?.session?.user||null;if(!user){$("poker-online-status").textContent="Sign in to see players and send challenges. You can still play the computer.";return;}const {data:row,error}=await client.from("profiles").select("id,username,is_profile_public").eq("id",user.id).maybeSingle();if(error||!row){$("poker-online-status").textContent="Your Arcade profile could not be loaded. Refresh and try again.";return;}profile=row;lobby=client.channel("arcade-poker-lobby");lobby.on("presence",{event:"sync"},renderPlayers).on("broadcast",{event:"challenge"},msg=>{const p=msg.payload;if(p?.targetId===user.id&&p.fromId!==user.id)showInvite(p);}).on("broadcast",{event:"challenge-response"},msg=>{const p=msg.payload;if(!outgoing||p?.challengeId!==outgoing.id||p.targetId!==user.id)return;if(p.accepted){startOnlineShell(p.challengeId,outgoing.target.username);outgoing=null;}else{$("poker-online-status").textContent=outgoing.target.username+" declined the challenge.";outgoing=null;}}).subscribe(async s=>{if(s==="SUBSCRIBED"){await lobby.track({userId:user.id,username:profile.username,isPublic:profile.is_profile_public===true,joinedAt:new Date().toISOString()});$("poker-online-status").textContent=profile.is_profile_public?"You're in the Poker room. Other public players can challenge you.":"You're in Poker, but your profile is private, so you won't appear in the player list.";renderPlayers();}else if(s==="CHANNEL_ERROR"||s==="TIMED_OUT")$("poker-online-status").textContent="Could not connect to the Poker room. Refresh to retry.";});}
$("poker-accept").addEventListener("click",()=>answerInvite(true));$("poker-decline").addEventListener("click",()=>answerInvite(false));
const cfg=window.SUPABASE_CONFIG||{};if(window.supabase&&cfg.url&&cfg.anonKey){client=window.supabase.createClient(cfg.url,cfg.anonKey);setupRealtime().catch(e=>{console.error(e);status("Online services could not connect.");});}else $("poker-online-status").textContent="Online play is unavailable because Arcade account services are not configured.";
window.addEventListener("beforeunload",()=>{if(lobby)lobby.untrack();if(matchChannel&&client)client.removeChannel(matchChannel);});
render();
})();