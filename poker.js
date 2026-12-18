(() => {
"use strict";
const $ = id => document.getElementById(id);
const suits = ["♠","♥","♦","♣"], ranks = ["2","3","4","5","6","7","8","9","10","J","Q","K","A"];
const value = r => ranks.indexOf(r)+2;
const handNames = ["High card","One pair","Two pair","Three of a kind","Straight","Flush","Full house","Four of a kind","Straight flush"];
let players=[], deck=[], community=[], holes=[], scores=[], roundOver=true;
function shuffle(){
  deck=[];
  for(const s of suits) for(const r of ranks) deck.push({r,s});
  for(let i=deck.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[deck[i],deck[j]]=[deck[j],deck[i]];}
}
function cardHTML(c, hidden=false){
  if(hidden||!c) return '<span class="poker-card-back">?</span>';
  const red=c.s==="♥"||c.s==="♦";
  return '<span class="poker-card '+(red?'red':'')+'"><b>'+c.r+'</b><i>'+c.s+'</i></span>';
}
function render(){
  $("poker-pot").textContent="—";
  $("poker-community").innerHTML=Array.from({length:5},(_,i)=>cardHTML(community[i],!community[i])).join("");
  $("poker-your-cards").innerHTML=holes[0]?.map(c=>cardHTML(c)).join("")||cardHTML(null)+cardHTML(null);
  $("poker-you-stack").textContent="Points: "+(players[0]?.points??0);
  $("poker-you-status").textContent=roundOver?(scores.length?"ROUND COMPLETE":"Ready to play"):"Your cards are ready";
  $("poker-opponents").innerHTML=players.slice(1).map((p,i)=>{
    const reveal=roundOver&&scores.length>0;
    return '<div class="poker-seat"><strong>'+p.name+'</strong><span>Points: '+p.points+'</span><small>'+(reveal?(p.result||"ROUND COMPLETE"):"COMPUTER OPPONENT")+'</small><div class="poker-mini-cards">'+(holes[i+1]?.map(c=>cardHTML(c,!reveal)).join("")||cardHTML(null)+cardHTML(null))+'</div></div>';
  }).join("");
  $("poker-stage").textContent=roundOver?(scores.length?"RESULTS":"START A ROUND"):"CARDS DEALT";
  $("poker-check-call").disabled=roundOver;
  $("poker-raise").disabled=roundOver;
  $("poker-fold").disabled=roundOver;
  $("poker-new-hand").disabled=!roundOver;
  $("poker-check-call").textContent="—";
  $("poker-raise").textContent="—";
  $("poker-fold").textContent="—";
}
function status(t){$("poker-status").textContent=t;}
function startHand(){
  players=[{name:"You",points:0},{name:"Nova",points:0},{name:"Pixel",points:0},{name:"Ace",points:0}];
  shuffle(); community=[]; holes=players.map(()=>[deck.pop(),deck.pop()]);
  for(let i=0;i<5;i++) community.push(deck.pop());
  scores=[]; roundOver=false;
  $("poker-reveal").disabled=false;
  status("Your cards and the community cards are dealt. Reveal the results when you're ready.");
  render();
}
function combinations(arr,k){
  if(k===0)return [[]]; if(arr.length<k)return[];
  return combinations(arr.slice(1),k-1).map(x=>[arr[0],...x]).concat(combinations(arr.slice(1),k));
}
function scoreFive(cs){
  const vals=cs.map(c=>value(c.r)).sort((a,b)=>b-a),counts={};
  cs.forEach(c=>counts[value(c.r)]=(counts[value(c.r)]||0)+1);
  const groups=Object.entries(counts).map(([v,n])=>[n,Number(v)]).sort((a,b)=>b[0]-a[0]||b[1]-a[1]);
  const flush=cs.every(c=>c.s===cs[0].s);
  const uniq=[...new Set(vals)].sort((a,b)=>b-a); let straight=0;
  if(uniq.length===5&&uniq[0]-uniq[4]===4)straight=uniq[0];
  else if(uniq.join(",")==="14,5,4,3,2")straight=5;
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
function bestHand(cs){
  return combinations(cs,5).map(scoreFive).sort((a,b)=>{
    for(let i=0;i<Math.max(a.length,b.length);i++) if((b[i]||0)!==(a[i]||0)) return (b[i]||0)-(a[i]||0);
    return 0;
  })[0];
}
function compare(a,b){
  for(let i=0;i<Math.max(a.length,b.length);i++) if((a[i]||0)!==(b[i]||0)) return (b[i]||0)-(a[i]||0);
  return 0;
}
function revealResults(){
  if(roundOver||!holes.length)return;
  scores=players.map((p,i)=>({i,score:bestHand([...holes[i],...community])}));
  scores.sort((a,b)=>compare(a.score,b.score));
  const top=scores[0].score;
  const winners=scores.filter(x=>compare(x.score,top)===0);
  winners.forEach(w=>players[w.i].points+=1);
  players.forEach((p,i)=>{
    const s=scores.find(x=>x.i===i).score;
    p.result=handNames[s[0]];
  });
  roundOver=true;
  $("poker-reveal").disabled=true;
  const winnerNames=winners.map(w=>players[w.i].name).join(" and ");
  $("poker-stage").textContent="ROUND RESULTS";
  status(winnerNames+" win"+(winners.length===1?"s":"")+" with "+handNames[top[0]]+". Everyone's cards are now revealed.");
  render();
}
$("poker-play-ai").addEventListener("click",startHand);
$("poker-new-hand").addEventListener("click",startHand);
$("poker-reveal").addEventListener("click",revealResults);
$("poker-check-call").hidden=true;
$("poker-raise").hidden=true;
$("poker-fold").hidden=true;
const actions=document.querySelector(".poker-actions");
if(actions) actions.style.display="none";
const controls=document.querySelector(".poker-controls");
if(controls) controls.style.display="none";
$("poker-online-status").textContent="This is a solo points-based game against computer opponents.";
$("poker-player-list").innerHTML='<p class="chess-empty">Online matches are not available in this version.</p>';
$("poker-invite-card")?.classList.add("hidden");
$("poker-pot").textContent="—";
render();
})();