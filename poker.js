(() => {
"use strict";
const $=id=>document.getElementById(id);
const canvas=$("pool-canvas"),ctx=canvas.getContext("2d");
const W=1000,H=520,R=13,POCKET_R=30,START_MS=300000;
const pockets=[{x:30,y:30},{x:500,y:30},{x:970,y:30},{x:30,y:490},{x:500,y:490},{x:970,y:490}];
let balls=[],mode="none",turn=0,scores=[0,0],aim={x:700,y:260},power=0,shooting=false,gameOver=true,charging=false,chargeStartedAt=0,chargeFrame=null,cueDragging=false,cueDragOrigin=null,groups=[null,null],spin={x:0,y:0},ballInHand=false,shotContacted=false,shotResult=null,pocketHistory=[];
let clock=[START_MS,START_MS],clockRunning=-1,clockStartedAt=0,clockInterval=null;
let client=null,user=null,profile=null,lobby=null,matchChannel=null,activeMatchId=null;
let pendingInvite=null,outgoingChallenge=null,opponentName="Computer",lastShotAt=0,animFrame=null;
function status(t){$("pool-status").textContent=t;}
function clockValue(i){return Math.max(0,clock[i]-(clockRunning===i&&clockStartedAt?Date.now()-clockStartedAt:0));}
function fmt(ms){const s=Math.ceil(Math.max(0,ms)/1000);return String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0");}
function renderClock(){const showClocks=mode!=="ai";$("pool-clock").parentElement.hidden=!showClocks;$("pool-one-clock").hidden=!showClocks;$("pool-two-clock").hidden=!showClocks;if(!showClocks)return;for(let i=0;i<2;i++){const side=i===0?"one":"two";const n=$("pool-"+side+"-clock");if(n)n.textContent=fmt(clockValue(i));$("pool-player-"+side).classList.toggle("is-active",!gameOver&&turn===i);$("pool-player-"+side).classList.toggle("is-low",!gameOver&&clockValue(i)<=15000);}const active=$("pool-clock");if(active)active.textContent=fmt(clockValue(turn));$("pool-clock").parentElement.classList.toggle("is-low",!gameOver&&clockValue(turn)<=15000);}
function stopClock(){if(clockInterval)clearInterval(clockInterval);clockInterval=null;if(clockRunning>=0){clock[clockRunning]=clockValue(clockRunning);}clockRunning=-1;clockStartedAt=0;renderClock();}
function startClock(i,stamp=Date.now()){if(mode==="ai"){stopClock();return;}if(gameOver)return;if(clockInterval)clearInterval(clockInterval);clockRunning=i;clockStartedAt=Number(stamp)||Date.now();renderClock();clockInterval=setInterval(()=>{renderClock();if(clockValue(i)<=0)timeExpired(i);},200);}
function myIndex(){return mode==="online"?(user?.id===playersOnline[0]?.id?0:1):0;}
function timeExpired(i){if(gameOver)return;clock[i]=0;stopClock();gameOver=true;shooting=false;const local=myIndex();status((i===local?"You":"Your opponent")+" ran out of time. "+(i===local?"You lose.":"You win!"));if(mode==="online"&&matchChannel&&user)matchChannel.send({type:"broadcast",event:"pool-timeout",payload:{by:user.id,loser:i}});$("pool-shoot").disabled=true;}
function ball(x,y,n=0){return {x,y,vx:0,vy:0,r:R,id:n,alive:true,spinX:0,spinY:0};}
function rack(){$("pool-result-overlay")?.classList.add("hidden");shotResult=null;power=0;$("pool-power-value").textContent="0%";$("pool-charge-fill").style.width="0%";balls=[ball(245,260,0)];const coords=[[690,260],[716,247],[716,273],[742,234],[742,260],[742,286],[768,221],[768,247],[768,273],[768,299],[794,208],[794,234],[794,260],[794,286],[794,312]];const rackIds=[1,2,3,4,5,6,7,9,10,11,12,13,14,15];for(let i=rackIds.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[rackIds[i],rackIds[j]]=[rackIds[j],rackIds[i]];}rackIds.splice(4,0,8);coords.forEach((p,i)=>balls.push(ball(p[0],p[1],rackIds[i])));scores=[0,0];groups=[null,null];pocketHistory=[];renderPocketHistory();turn=0;shooting=false;gameOver=false;spin={x:0,y:0};ballInHand=false;updateScoreUI();drawSpinPicker();clock=[START_MS,START_MS];stopClock();startClock(0);$("pool-one-score").textContent="0";$("pool-two-score").textContent="0";$("pool-shoot").disabled=false;$("pool-shoot").textContent="HOLD TO CHARGE";$("pool-power-value").textContent="0%";$("pool-charge-fill").style.width="0%";draw();renderClock();}
function reset(modeName){cancelCharge();if(matchChannel&&client){client.removeChannel(matchChannel);matchChannel=null;}activeMatchId=null;mode=modeName;opponentName=modeName==="ai"?"Computer":"Opponent";$("pool-one-name").textContent=modeName==="online"?"YOU":"YOU";$("pool-two-name").textContent=opponentName.toUpperCase();$("pool-player-list").style.opacity="1";rack();if(modeName==="none"){gameOver=true;stopClock();$("pool-shoot").disabled=true;status("Choose a game mode to begin.");}else status(modeName==="ai"?"Your turn. Aim and take your shot.":"New game ready.");}
function ballColor(id){if(id===0)return "#f4f1e8";if(id===8)return "#171717";if(id<=7)return "#d84d4d";return "#f6d45d";}
function drawBall(b){ctx.beginPath();ctx.arc(b.x,b.y,b.r,0,Math.PI*2);ctx.fillStyle=ballColor(b.id);ctx.fill();ctx.lineWidth=1.5;ctx.strokeStyle="#b8b5aa";ctx.stroke();ctx.beginPath();ctx.arc(b.x-4,b.y-5,4,0,Math.PI*2);ctx.fillStyle="#ffffff99";ctx.fill();if(b.id>=1){ctx.beginPath();ctx.arc(b.x,b.y,5,0,Math.PI*2);ctx.fillStyle="#fff";ctx.fill();ctx.fillStyle="#111";ctx.font="bold 7px Arial";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(String(b.id),b.x,b.y);}}
function previewEndpoint(cue,ux,uy){
let best=Infinity,bestTarget=null;
const left=R+30,right=W-R-30,top=R+30,bottom=H-R-30;
if(ux>0)best=Math.min(best,(right-cue.x)/ux);else if(ux<0)best=Math.min(best,(left-cue.x)/ux);
if(uy>0)best=Math.min(best,(bottom-cue.y)/uy);else if(uy<0)best=Math.min(best,(top-cue.y)/uy);
for(const target of balls){if(!target.alive||target.id===0)continue;const rx=target.x-cue.x,ry=target.y-cue.y,along=rx*ux+ry*uy,perp2=rx*rx+ry*ry-along*along,radius=R*2,inside=radius*radius-perp2;if(along>0&&inside>=0){const hit=along-Math.sqrt(inside);if(hit>0&&hit<best){best=hit;bestTarget=target;}}}
if(!Number.isFinite(best)||best<0)best=0;
return {x:cue.x+ux*best,y:cue.y+uy*best,target:bestTarget,ux,uy,distance:best};
}
function draw(){
ctx.clearRect(0,0,W,H);ctx.fillStyle="#55351f";ctx.fillRect(0,0,W,H);ctx.fillStyle="#c28c51";ctx.fillRect(12,12,W-24,H-24);ctx.fillStyle="#0d6248";ctx.fillRect(30,30,W-60,H-60);ctx.strokeStyle="#ffffff20";ctx.lineWidth=2;ctx.strokeRect(43,43,W-86,H-86);pockets.forEach(p=>{ctx.beginPath();ctx.arc(p.x,p.y,POCKET_R,0,Math.PI*2);ctx.fillStyle="#07110e";ctx.fill();ctx.strokeStyle="#b98b50";ctx.lineWidth=4;ctx.stroke();});balls.filter(b=>b.alive).forEach(drawBall);
const cueBall=balls[0];if(ballInHand&&cueBall?.alive){ctx.save();ctx.beginPath();ctx.arc(cueBall.x,cueBall.y,R+8,0,Math.PI*2);ctx.strokeStyle="#5ee7ef";ctx.lineWidth=3;ctx.setLineDash([5,4]);ctx.stroke();ctx.setLineDash([]);const tagW=132,tagH=22,tagX=clamp(cueBall.x-tagW/2,36,W-tagW-36),tagY=Math.max(48,cueBall.y-48);ctx.fillStyle="#063b40";ctx.fillRect(tagX,tagY,tagW,tagH);ctx.strokeStyle="#5ee7ef";ctx.lineWidth=1;ctx.strokeRect(tagX,tagY,tagW,tagH);ctx.fillStyle="#d8ffff";ctx.font="bold 11px Arial";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText("SCRATCH · BALL IN HAND",tagX+tagW/2,tagY+tagH/2);ctx.restore();}
const cue=balls[0];if(cue&&cue.alive&&!shooting&&!gameOver&&isMyTurn()){
const dx=aim.x-cue.x,dy=aim.y-cue.y,len=Math.hypot(dx,dy)||1,ux=dx/len,uy=dy/len,hit=previewEndpoint(cue,ux,uy);
ctx.setLineDash([8,7]);ctx.strokeStyle="#ffffffaa";ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(cue.x,cue.y);ctx.lineTo(hit.x,hit.y);ctx.stroke();ctx.setLineDash([]);
if(hit.target){const tx=hit.target.x,ty=hit.target.y;const nx0=tx-hit.x,ny0=ty-hit.y,normalLength=Math.hypot(nx0,ny0)||1,nx=nx0/normalLength,ny=ny0/normalLength;const incoming=Math.max(0,ux*nx+uy*ny),arrowLength=incoming>0?18+power*.55:0;const sx=tx+nx*(R+3),sy=ty+ny*(R+3),ex=sx+nx*arrowLength,ey=sy+ny*arrowLength;if(arrowLength>0){ctx.strokeStyle="#ffe58a";ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(sx,sy);ctx.lineTo(ex,ey);ctx.stroke();ctx.beginPath();ctx.moveTo(ex,ey);ctx.lineTo(ex-nx*9-ny*5,ey-ny*9+nx*5);ctx.lineTo(ex-nx*9+ny*5,ey-ny*9-nx*5);ctx.closePath();ctx.fillStyle="#ffe58a";ctx.fill();}}
ctx.beginPath();ctx.arc(hit.x,hit.y,R,0,Math.PI*2);ctx.fillStyle="#ffffff35";ctx.fill();ctx.lineWidth=2;ctx.setLineDash([4,4]);ctx.strokeStyle="#ffffffdd";ctx.stroke();ctx.setLineDash([]);
ctx.strokeStyle="#d6b17a";ctx.lineWidth=7;ctx.beginPath();ctx.moveTo(cue.x-ux*42,cue.y-uy*42);ctx.lineTo(cue.x-ux*(85+power*.75),cue.y-uy*(85+power*.75));ctx.stroke();
}
}
function isMyTurn(){return mode==="ai"?turn===0:mode==="online"?turn===(user?.id===playersOnline[0]?.id?0:1):false;}
let playersOnline=[];
function clamp(v,a,b){return Math.max(a,Math.min(b,v));}
function moving(){return balls.some(b=>b.alive&&Math.hypot(b.vx,b.vy)>.001);}
function physicsStep(){let pocketed=0,scratch=false,pocketedBalls=[];for(const b of balls){if(!b.alive)continue;b.x+=b.vx;b.y+=b.vy;const speed=Math.hypot(b.vx,b.vy);if(b.id===0&&speed>.02){const curve=b.spinX*.0018*speed;b.vx+=(-b.vy/(speed||1))*curve;b.vy+=(b.vx/(speed||1))*curve;}const drag=b.id===0?(.9918-b.spinY*.00015):.9925;b.vx*=drag;b.vy*=drag;b.spinX*=.994;b.spinY*=.994;if(Math.hypot(b.vx,b.vy)<.018){b.vx=0;b.vy=0;}for(const p of pockets){if(Math.hypot(b.x-p.x,b.y-p.y)<POCKET_R+2){b.alive=false;if(b.id===0)scratch=true;else{pocketed++;pocketedBalls.push(b.id);}break;}}if(!b.alive)continue;if(b.x<R+30){b.x=R+30;b.vx=Math.abs(b.vx)*.88;}if(b.x>W-R-30){b.x=W-R-30;b.vx=-Math.abs(b.vx)*.88;}if(b.y<R+30){b.y=R+30;b.vy=Math.abs(b.vy)*.88;}if(b.y>H-R-30){b.y=H-R-30;b.vy=-Math.abs(b.vy)*.88;}}
for(let i=0;i<balls.length;i++){const a=balls[i];if(!a.alive)continue;for(let j=i+1;j<balls.length;j++){const b=balls[j];if(!b.alive)continue;let dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);if(d===0)d=.01;if(d<a.r+b.r){const nx=dx/d,ny=dy/d,over=a.r+b.r-d;a.x-=nx*over/2;a.y-=ny*over/2;b.x+=nx*over/2;b.y+=ny*over/2;const rel=(a.vx-b.vx)*nx+(a.vy-b.vy)*ny;if(rel>0){if(a.id===0||b.id===0)shotContacted=true;const impulse=rel*.96;a.vx-=impulse*nx;a.vy-=impulse*ny;b.vx+=impulse*nx;b.vy+=impulse*ny;}}}}
return {pocketed,scratch,pocketedBalls};}
function snapshot(){return {pocketHistory:[...pocketHistory],balls:balls.map(b=>({...b})),scores:[...scores],groups:[...groups],ballInHand,turn,clock:[...clock],clockRunning,clockStartedAt,gameOver};}
function applySnapshot(s){if(!s||!Array.isArray(s.balls))return;balls=s.balls;scores=s.scores||[0,0];groups=s.groups||[null,null];pocketHistory=Array.isArray(s.pocketHistory)?s.pocketHistory:[];renderPocketHistory();ballInHand=!!s.ballInHand;turn=Number(s.turn)||0;updateScoreUI();clock=s.clock||[START_MS,START_MS];gameOver=!!s.gameOver;$("pool-one-score").textContent=scores[0];$("pool-two-score").textContent=scores[1];if(gameOver)stopClock();else startClock(turn,Number(s.clockStartedAt)||Date.now());shooting=false;$("pool-shoot").disabled=gameOver||!isMyTurn();draw();renderClock();}
function endGame(){gameOver=true;stopClock();$("pool-shoot").disabled=true;const result=scores[0]===scores[1]?"It's a tie!":(scores[0]>scores[1]?"You":"Your opponent")+" win!";status("Table cleared. "+result+" Final score: "+scores[0]+"–"+scores[1]+".");if(mode==="online"&&matchChannel&&user)matchChannel.send({type:"broadcast",event:"pool-finished",payload:{by:user.id,state:snapshot(),message:result}});}
function renderPocketHistory(){const list=$("pool-pocket-history");if(!list)return;list.replaceChildren();if(!pocketHistory.length){const empty=document.createElement("span");empty.className="pool-history-empty";empty.textContent="No balls pocketed yet.";list.append(empty);return;}pocketHistory.forEach((id,index)=>{const item=document.createElement("span");item.className="pool-history-ball"+(id===8?" is-eight":id<=7?" is-red":" is-yellow");item.textContent=String(id);item.title=(id===8?"8 ball":id<=7?"Red ball":"Yellow ball")+" · pocketed #"+(index+1);list.append(item);});}
function updateScoreUI(){for(let i=0;i<2;i++){const score=$(i===0?"pool-one-score":"pool-two-score");if(score)score.textContent=String(scores[i]);const group=$(i===0?"pool-one-group":"pool-two-group");if(group)group.textContent=groups[i]===null?"OPEN TABLE":groups[i]==="red"?"REDS":"YELLOWS";}}
function showResultScreen(won,title,message){const overlay=$("pool-result-overlay");if(!overlay)return;$("pool-result-title").textContent=title;$("pool-result-message").textContent=message;$("pool-result-outcome").textContent=won?"VICTORY":"DEFEAT";overlay.classList.remove("hidden");overlay.dataset.result=won?"win":"loss";}
function settleShot(result){
shooting=false;if(!shotContacted)result.scratch=true;shotContacted=false;
power=0;$("pool-power-value").textContent="0%";$("pool-charge-fill").style.width="0%";
if(clockRunning===turn)clock[turn]=clockValue(turn);
const pocketedThisTurn=result.pocketedBalls||[],eightBall=pocketedThisTurn.includes(8),regular=pocketedThisTurn.filter(id=>id!==8),current=turn;
if(result.scratch){const cue=balls[0];cue.alive=true;cue.x=245;cue.y=260;cue.vx=cue.vy=0;cue.spinX=cue.spinY=0;ballInHand=true;}
if(groups[current]===null&&regular.length){groups[current]=regular[0]<=7?"red":"yellow";groups[1-current]=groups[current]==="red"?"yellow":"red";}
const ownPocketed=regular.filter(id=>groups[current]==="red"?id<=7:id>=9);
const opponentPocketed=regular.filter(id=>groups[current]==="red"?id>=9:id<=7);
for(const id of regular){const ballGroup=id<=7?"red":"yellow";const scoringPlayer=groups[0]===ballGroup?0:groups[1]===ballGroup?1:current;scores[scoringPlayer]++;}
pocketHistory.push(...pocketedThisTurn);renderPocketHistory();updateScoreUI();
if(eightBall){
const ownLeft=balls.some(b=>b.alive&&b.id!==0&&b.id!==8&&(groups[current]==="red"?b.id<=7:groups[current]==="yellow"?b.id>=9:true));
const won=!result.scratch&&groups[current]!==null&&!ownLeft;
gameOver=true;stopClock();$("pool-shoot").disabled=true;
const localWon=mode==="online"?(current===myIndex()?won:!won):(current===0?won:!won);
const message=won?"You cleared your group and legally pocketed the 8 ball.":"The 8 ball was pocketed before your group was cleared, or the shot was a scratch.";
status((localWon?"You win! ":"You lose! ")+message);showResultScreen(localWon,localWon?"You won the match":"You lost the match",message);
if(mode==="online"&&matchChannel&&user)matchChannel.send({type:"broadcast",event:"pool-finished",payload:{by:user.id,state:snapshot(),winner:won?current:1-current,message}});
draw();return;
}
if(!balls.slice(1).some(b=>b.alive)){gameOver=true;stopClock();$("pool-shoot").disabled=true;status("The table is clear.");showResultScreen(true,"Table cleared","All object balls have been pocketed.");draw();return;}
const keepTurn=!result.scratch&&ownPocketed.length>0;
if(!keepTurn)turn=1-turn;
if(result.scratch)status("SCRATCH — BALL IN HAND. Drag the cue ball to an open spot.");
else if(mode==="ai"&&turn===1)status("Computer is lining up a shot…");
else status(mode==="online"?(turn===myIndex()?"Your turn. Aim and take your shot.":opponentName+"'s turn."):(turn===0?"Your turn. Aim and take your shot.":opponentName+"'s turn."));
if(mode==="online"&&matchChannel&&user){const snap=snapshot();snap.clockStartedAt=Date.now();matchChannel.send({type:"broadcast",event:"pool-state",payload:{by:user.id,state:snap}});startClock(turn,snap.clockStartedAt);}else startClock(turn);
draw();renderClock();if(mode==="ai"&&turn===1){placeComputerCueBall();setTimeout(computerShot,700);}
}

function animateShot(){if(!shooting)return;if(!shotResult)shotResult={pocketed:0,pocketedBalls:[],scratch:false};for(let i=0;i<3;i++){const r=physicsStep();shotResult.pocketed+=r.pocketed;shotResult.pocketedBalls.push(...r.pocketedBalls);shotResult.scratch=shotResult.scratch||r.scratch;}draw();if(moving()){animFrame=requestAnimationFrame(animateShot);}else{const finalResult=shotResult;shotResult=null;settleShot(finalResult);}}
function shoot(isComputer=false){if(gameOver||shooting||ballInHand||(!isMyTurn()&&!(isComputer&&mode==="ai"&&turn===1)))return;if(!Number.isFinite(power)||power<10){power=0;$("pool-power-value").textContent="0%";$("pool-charge-fill").style.width="0%";status("Shot cancelled — build up at least 10% power before releasing.");draw();return;}const cue=balls[0];if(!cue?.alive)return;if(mode==="online"){clock[turn]=clockValue(turn);if(clock[turn]<=0){timeExpired(turn);return;}}const dx=aim.x-cue.x,dy=aim.y-cue.y,len=Math.hypot(dx,dy)||1;ballInHand=false;shotContacted=false;const force=power/100*9.5;const side=spin.x*.16;cue.vx=(dx/len*force)-(dy/len*side);cue.vy=(dy/len*force)+(dx/len*side);cue.spinX=spin.x;cue.spinY=spin.y;shooting=true;$("pool-shoot").disabled=true;status("Balls are moving…");if(mode==="online"&&matchChannel&&user){clock[turn]=clockValue(turn);clockStartedAt=Date.now();matchChannel.send({type:"broadcast",event:"pool-shot",payload:{by:user.id,aim,power,cuePosition:{x:cue.x,y:cue.y},clock:[...clock],startedAt:clockStartedAt}});}animateShot();}
function computerShot(){
if(mode!=="ai"||gameOver||turn!==1)return;
const cue=balls[0],targets=balls.filter(b=>b.id>0&&b.id!==8&&b.alive);
if(!cue?.alive){endGame();return;}
const pocketsForAI=pockets;
const ownGroup=groups[1];
const ownTargets=ownGroup?targets.filter(b=>ownGroup==="red"?b.id<=7:b.id>=9):targets;
const allowed=ownGroup?(ownTargets.length?ownTargets:balls.filter(b=>b.id===8&&b.alive)):targets;
if(!allowed.length){endGame();return;}
const candidates=[];
function segmentBlocked(x1,y1,x2,y2,ignoreId){
const dx=x2-x1,dy=y2-y1,len2=dx*dx+dy*dy;
for(const b of balls){if(!b.alive||b.id===ignoreId||b.id===0)continue;
const t=clamp(((b.x-x1)*dx+(b.y-y1)*dy)/(len2||1),0,1);
const px=x1+t*dx,py=y1+t*dy;
if(Math.hypot(b.x-px,b.y-py)<R*2+2)return true;
}return false;
}
for(const target of allowed){
for(const pocket of pocketsForAI){
const ox=pocket.x-target.x,oy=pocket.y-target.y,olen=Math.hypot(ox,oy);
if(olen<1)continue;
const ux=ox/olen,uy=oy/olen;
const contactX=target.x-ux*(R*2+1),contactY=target.y-uy*(R*2+1);
if(contactX<55||contactX>W-55||contactY<55||contactY>H-55)continue;
if(segmentBlocked(target.x,target.y,pocket.x,pocket.y,target.id))continue;
if(segmentBlocked(cue.x,cue.y,contactX,contactY,target.id))continue;
const cueDistance=Math.hypot(contactX-cue.x,contactY-cue.y);
const cutAngle=Math.abs((cue.x-contactX)*uy-(cue.y-contactY)*ux)/(cueDistance||1);
const score=cueDistance*0.7+olen*0.35+cutAngle*95+(Math.random()*7);
candidates.push({score,x:contactX,y:contactY,distance:cueDistance+olen});
}}
let choice=candidates.sort((a,b)=>a.score-b.score)[0];
if(!choice){
const target=allowed.slice().sort((a,b)=>Math.hypot(a.x-cue.x,a.y-cue.y)-Math.hypot(b.x-cue.x,b.y-cue.y))[0]||targets[0];
choice={x:target.x,y:target.y,distance:Math.hypot(target.x-cue.x,target.y-cue.y)};
}
aim={x:choice.x,y:choice.y};
power=clamp(32+choice.distance*.055,32,72);
$("pool-power-value").textContent=Math.round(power)+"%";
$("pool-charge-fill").style.width=Math.round(power)+"%";
draw();shoot(true);
}
function pointerPosition(e){const rect=canvas.getBoundingClientRect();return {x:clamp((e.clientX-rect.left)/rect.width*W,55,W-55),y:clamp((e.clientY-rect.top)/rect.height*H,55,H-55)};}
function pointer(e){aim=pointerPosition(e);draw();}
function placeCueAt(x,y){const cue=balls[0];if(!cue)return false;const blocked=balls.some(b=>b.alive&&b.id!==0&&Math.hypot(b.x-x,b.y-y)<R*2+3);if(blocked)return false;cue.x=x;cue.y=y;cue.vx=cue.vy=0;cue.alive=true;draw();return true;}
function placeComputerCueBall(){if(!ballInHand)return;for(let x=100;x<430;x+=26){for(let y=80;y<450;y+=26){if(placeCueAt(x,y)){ballInHand=false;status("Computer placed the cue ball.");return;}}}ballInHand=false;}
const spinCanvas=$("pool-spin-canvas");const spinCtx=spinCanvas?.getContext("2d");function drawSpinPicker(){if(!spinCtx)return;spinCtx.clearRect(0,0,160,160);spinCtx.beginPath();spinCtx.arc(80,80,66,0,Math.PI*2);spinCtx.fillStyle="#f4f1e8";spinCtx.fill();spinCtx.strokeStyle="#a9a9a9";spinCtx.lineWidth=2;spinCtx.stroke();spinCtx.beginPath();spinCtx.arc(80+spin.x*48,80+spin.y*48,8,0,Math.PI*2);spinCtx.fillStyle="#16a6ad";spinCtx.fill();spinCtx.strokeStyle="#075b60";spinCtx.stroke();}
function setSpinFromPointer(e){const r=spinCanvas.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*160-80,y=(e.clientY-r.top)/r.height*160-80,d=Math.hypot(x,y)||1,k=Math.min(1,58/d);spin={x:x/58*k,y:y/58*k};drawSpinPicker();}
spinCanvas?.addEventListener("pointerdown",e=>{e.preventDefault();setSpinFromPointer(e);spinCanvas.setPointerCapture(e.pointerId);});spinCanvas?.addEventListener("pointermove",e=>{if(e.buttons)setSpinFromPointer(e);});
canvas.addEventListener("pointerdown",e=>{if(shooting||gameOver||!isMyTurn())return;e.preventDefault();if(ballInHand){cueDragging=true;const p=pointerPosition(e);placeCueAt(p.x,p.y);try{canvas.setPointerCapture(e.pointerId);}catch(_){}status("Place the cue ball in an open spot, then release.");return;}pointer(e);cueDragging=true;cueDragOrigin={x:e.clientX,y:e.clientY};try{canvas.setPointerCapture(e.pointerId);}catch(_){}});
canvas.addEventListener("pointermove",e=>{if(shooting||gameOver||!isMyTurn())return;if(ballInHand&&cueDragging){const p=pointerPosition(e);placeCueAt(p.x,p.y);return;}if(cueDragging){const dx=e.clientX-cueDragOrigin.x,dy=e.clientY-cueDragOrigin.y;power=clamp(Math.hypot(dx,dy)*.9,0,100);$("pool-power-value").textContent=Math.round(power)+"%";$("pool-charge-fill").style.width=power+"%";draw();}else pointer(e);});
canvas.addEventListener("pointerup",e=>{if(!cueDragging)return;e.preventDefault();cueDragging=false;if(ballInHand){ballInHand=false;cueDragOrigin=null;status("Cue ball placed. Aim and take your shot.");draw();return;}cueDragOrigin=null;shoot();});
canvas.addEventListener("pointercancel",()=>{cueDragging=false;cueDragOrigin=null;});
function updateCharge(){if(!charging)return;power=Math.min(100,((performance.now()-chargeStartedAt)/2200)*100);$("pool-power-value").textContent=Math.round(power)+"%";$("pool-charge-fill").style.width=power+"%";chargeFrame=requestAnimationFrame(updateCharge);}
function beginCharge(e){if(gameOver||shooting||!isMyTurn()||charging)return;e?.preventDefault?.();charging=true;chargeStartedAt=performance.now();power=0;$("pool-shoot").classList.add("is-charging");$("pool-shoot").textContent="RELEASE TO SHOOT";updateCharge();try{if(e?.pointerId!==undefined)$("pool-shoot").setPointerCapture(e.pointerId);}catch(_){}}
function releaseCharge(e){if(!charging)return;e?.preventDefault?.();charging=false;if(chargeFrame)cancelAnimationFrame(chargeFrame);chargeFrame=null;$("pool-shoot").classList.remove("is-charging");$("pool-shoot").textContent="HOLD TO CHARGE";if(power>=99)power=100;shoot();}
function cancelCharge(){cueDragging=false;cueDragOrigin=null;if(!charging)return;charging=false;if(chargeFrame)cancelAnimationFrame(chargeFrame);chargeFrame=null;$("pool-shoot")?.classList.remove("is-charging");if($("pool-shoot"))$("pool-shoot").textContent="HOLD TO CHARGE";}
const shootButton=$("pool-shoot");
shootButton.addEventListener("pointerdown",beginCharge);
shootButton.addEventListener("pointerup",releaseCharge);
shootButton.addEventListener("pointercancel",cancelCharge);
shootButton.addEventListener("lostpointercapture",()=>{if(charging)releaseCharge();});
shootButton.addEventListener("keydown",e=>{if((e.key===" "||e.key==="Enter")&&!e.repeat){beginCharge(e);}});
shootButton.addEventListener("keyup",e=>{if(e.key===" "||e.key==="Enter")releaseCharge(e);});
shootButton.addEventListener("contextmenu",e=>e.preventDefault());
$("pool-play-ai").addEventListener("click",()=>{if(mode==="online"&&activeMatchId&&!gameOver){status("Finish your online match before starting a computer game.");return;}reset("ai");});
$("pool-reset").addEventListener("click",()=>{if(mode==="online"&&activeMatchId&&!gameOver){status("Finish your online match before starting a new one.");return;}reset("ai");});
function flattenPresence(){if(!lobby)return[];const found=new Map();Object.values(lobby.presenceState()).flat().forEach(p=>{if(p?.userId&&p.userId!==user?.id&&p.isPublic===true)found.set(p.userId,{id:p.userId,username:String(p.username||"Player")});});return [...found.values()].sort((a,b)=>a.username.localeCompare(b.username));}
function renderPlayers(){if(!user)return;const ps=flattenPresence();$("pool-player-list").replaceChildren();if(!ps.length){const p=document.createElement("p");p.className="chess-empty";p.textContent="No other public players are in Pool right now."; $("pool-player-list").append(p);return;}ps.forEach(p=>{const row=document.createElement("div");row.className="chess-player-row";const name=document.createElement("span");name.className="chess-player-name";name.textContent=p.username;const btn=document.createElement("button");btn.className="secondary-button chess-challenge-button";btn.textContent="CHALLENGE";btn.addEventListener("click",()=>sendChallenge(p));row.append(name,btn);$("pool-player-list").append(row);});}
async function sendChallenge(p){if(!lobby||!user){$("pool-online-status").textContent="Sign in to challenge another player.";return;}if(mode==="online"&&activeMatchId){$("pool-online-status").textContent="Finish your current match first.";return;}const challengeId=crypto.randomUUID();outgoingChallenge={challengeId,targetName:p.username};$("pool-online-status").textContent="Challenge sent to "+p.username+"…";const {error}=await lobby.send({type:"broadcast",event:"pool-challenge",payload:{challengeId,targetId:p.id,fromId:user.id,fromName:profile.username}});if(error){outgoingChallenge=null;$("pool-online-status").textContent="Could not send challenge. Try again.";}}
function showInvite(p){if(mode==="online"&&activeMatchId)return;pendingInvite=p;$("pool-invite-text").textContent=p.fromName+" challenged you to a Pool game. Each player gets five minutes total."; $("pool-invite-card").classList.remove("hidden");}
async function answerInvite(accept){if(!pendingInvite)return;const p=pendingInvite;pendingInvite=null;$("pool-invite-card").classList.add("hidden");await lobby.send({type:"broadcast",event:"pool-challenge-response",payload:{challengeId:p.challengeId,targetId:p.fromId,fromId:user.id,accepted:accept}});if(accept)beginOnline({id:p.challengeId,opponent:p.fromName,seat:1});else $("pool-online-status").textContent="Challenge declined.";}
async function beginOnline(info){if(!user||!client)return;if(matchChannel)await client.removeChannel(matchChannel);activeMatchId=info.id;mode="online";opponentName=info.opponent;playersOnline=info.seat===0?[{id:user.id},{id:info.opponentId}]:[{id:info.opponentId},{id:user.id}];$("pool-one-name").textContent=info.seat===0?"YOU":opponentName.toUpperCase();$("pool-two-name").textContent=info.seat===0?opponentName.toUpperCase():"YOU";rack();turn=0;clock=[START_MS,START_MS];stopClock();startClock(0);$("pool-online-status").textContent="Online match with "+opponentName+". You have five minutes total.";matchChannel=client.channel("arcade-pool-match-"+info.id);
matchChannel.on("broadcast",{event:"pool-shot"},msg=>{const p=msg.payload;if(!p||p.by===user.id||activeMatchId!==info.id)return;aim=p.aim;power=p.power;clock=p.clock||clock;if(clockRunning===turn)clockStartedAt=Date.now();const cue=balls[0];if(p.cuePosition){cue.x=p.cuePosition.x;cue.y=p.cuePosition.y;cue.alive=true;}ballInHand=false;const dx=aim.x-cue.x,dy=aim.y-cue.y,len=Math.hypot(dx,dy)||1;shotContacted=false;cue.vx=dx/len*(power/100*9.5)-(dy/len*spin.x*.16);cue.vy=dy/len*(power/100*9.5)+(dx/len*spin.x*.16);cue.spinX=spin.x;cue.spinY=spin.y;shooting=true;$("pool-shoot").disabled=true;animateShot();})
.on("broadcast",{event:"pool-state"},msg=>{const p=msg.payload;if(p?.by!==user.id&&activeMatchId===info.id)applySnapshot(p.state);})
.on("broadcast",{event:"pool-timeout"},msg=>{const p=msg.payload;if(p?.by!==user.id&&activeMatchId===info.id){gameOver=true;stopClock();status("Your opponent ran out of time. You win!");$("pool-shoot").disabled=true;}})
.on("broadcast",{event:"pool-finished"},msg=>{const p=msg.payload;if(p?.by!==user.id&&activeMatchId===info.id){applySnapshot(p.state);gameOver=true;stopClock();const localWon=p.winner===myIndex();status("Match finished. "+(p.message||""));showResultScreen(localWon,localWon?"You won the match":"You lost the match",p.message||"The match has ended.");}})
.subscribe(st=>{if(st==="SUBSCRIBED"){status(turn===myIndex()?"Online match connected. Your turn.": "Online match connected. "+opponentName+" starts.");startClock(turn);}else if(st==="CHANNEL_ERROR"||st==="TIMED_OUT")status("Connection lost. Do not close this page until the match reconnects.");});}
async function setupRealtime(){const {data}=await client.auth.getSession();user=data?.session?.user||null;if(!user){$("pool-online-status").textContent="Sign in to see other players and challenge them. Computer mode is available without an account.";return;}const {data:row,error}=await client.from("profiles").select("id,username,is_profile_public").eq("id",user.id).maybeSingle();if(error||!row){$("pool-online-status").textContent="Could not load your Arcade profile. Refresh to retry.";return;}profile=row;lobby=client.channel("arcade-pool-lobby");lobby.on("presence",{event:"sync"},renderPlayers).on("broadcast",{event:"pool-challenge"},msg=>{const p=msg.payload;if(p?.targetId===user.id&&p.fromId!==user.id)showInvite(p);}).on("broadcast",{event:"pool-challenge-response"},msg=>{const p=msg.payload;if(!outgoingChallenge||p?.challengeId!==outgoingChallenge.challengeId||p.targetId!==user.id)return;if(p.accepted){const info={id:p.challengeId,opponent:outgoingChallenge.targetName,opponentId:p.fromId,seat:0};outgoingChallenge=null;beginOnline(info);}else{$("pool-online-status").textContent=outgoingChallenge.targetName+" declined.";outgoingChallenge=null;}}).subscribe(async st=>{if(st==="SUBSCRIBED"){await lobby.track({userId:user.id,username:profile.username,isPublic:profile.is_profile_public===true,joinedAt:new Date().toISOString()});$("pool-online-status").textContent=profile.is_profile_public?"You're in the Pool room. Public players can challenge you.":"Your profile is private, so you won't appear in the public player list.";renderPlayers();}else if(st==="CHANNEL_ERROR"||st==="TIMED_OUT")$("pool-online-status").textContent="Could not connect to the Pool room. Refresh to retry.";});}
$("pool-accept").addEventListener("click",()=>answerInvite(true));$("pool-decline").addEventListener("click",()=>answerInvite(false));
$("pool-result-close")?.addEventListener("click",()=>{$("pool-result-overlay")?.classList.add("hidden");});
const cfg=window.SUPABASE_CONFIG||{};if(window.supabase&&cfg.url&&cfg.anonKey){client=window.supabase.createClient(cfg.url,cfg.anonKey);setupRealtime().catch(e=>{console.error(e);$("pool-online-status").textContent="Online room unavailable.";});}else $("pool-online-status").textContent="Online play is unavailable because Arcade account services are not configured.";
reset("none");$("pool-shoot").disabled=true;drawSpinPicker();updateScoreUI();
window.addEventListener("beforeunload",()=>{if(lobby)lobby.untrack();if(clockInterval)clearInterval(clockInterval);if(animFrame)cancelAnimationFrame(animFrame);if(matchChannel&&client)client.removeChannel(matchChannel);});
})();