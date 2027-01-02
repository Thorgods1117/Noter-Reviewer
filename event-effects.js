(() => {
  "use strict";
  if (window.__arcadeEventEffectsLoaded) return;
  window.__arcadeEventEffectsLoaded = true;
  const cfg = window.SUPABASE_CONFIG || {};
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  let dateSource = new Date();
  try {
    const override = localStorage.getItem("arcade-event-test-date");
    if (override && /^\d{4}-\d{2}-\d{2}$/.test(override)) {
      const [oy,om,od] = override.split("-").map(Number);
      const candidate = new Date(Date.UTC(oy,om-1,od,17));
      if(candidate.getUTCFullYear()===oy && candidate.getUTCMonth()===om-1 && candidate.getUTCDate()===od) dateSource=candidate;
    }
  } catch (_) {}
  const dateParts = new Intl.DateTimeFormat("en-US", {timeZone:"America/New_York",month:"numeric",day:"numeric",year:"numeric"}).formatToParts(dateSource).reduce((out,p)=>{if(p.type!=="literal")out[p.type]=Number(p.value);return out;},{});
  const month=dateParts.month,day=dateParts.day,year=dateParts.year;
  function easterDate(y){const a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),n=h+l-7*m+114;return[Math.floor(n/31),n%31+1];}
  function thanksgiving(y){const first=new Date(Date.UTC(y,10,1)).getUTCDay();return 1+((4-first+7)%7)+21;}
  const easter=easterDate(year);
  const events=[
    {key:"new-year",name:"New Year",match:(month===12&&day===31)||(month===1&&day===1),kind:"fireworks",density:44},
    {key:"valentine",name:"Valentine's Day",match:month===2&&day===14,kind:"hearts",density:30},
    {key:"st-patrick",name:"St. Patrick's Day",match:month===3&&day===17,kind:"shamrocks",density:34},
    {key:"easter",name:"Easter",match:month===easter[0]&&day===easter[1],kind:"petals",density:34},
    {key:"april-fools",name:"April Fools’ Day",match:month===4&&day===1,kind:"confetti",density:38},
    {key:"earth-day",name:"Earth Day",match:month===4&&day===22,kind:"leaves",density:24},
    {key:"cinco-de-mayo",name:"Cinco de Mayo",match:month===5&&day===5,kind:"confetti",density:32},
    {key:"mothers-day",name:"Mother’s Day",match:month===5&&day===(function(){const first=new Date(Date.UTC(year,4,1)).getUTCDay();return 1+((0-first+7)%7)+7;})(),kind:"flowers",density:28},
    {key:"memorial",name:"Memorial Day",match:month===5&&day===31-((new Date(Date.UTC(year,4,31)).getUTCDay()+6)%7),kind:"stars",density:24},
    {key:"juneteenth",name:"Juneteenth",match:month===6&&day===19,kind:"sparkle",density:22},
    {key:"fathers-day",name:"Father’s Day",match:month===6&&day===(function(){const first=new Date(Date.UTC(year,5,1)).getUTCDay();return 1+((0-first+7)%7)+14;})(),kind:"stars",density:26},
    {key:"independence",name:"Fourth of July",match:month===7&&day===4,kind:"fireworks",density:42},
    {key:"back-to-school",name:"Back to School Season",match:(month===8&&day>=15)||(month===9&&day<=7),kind:"stars",density:12},
    {key:"labor-day",name:"Labor Day",match:month===9&&day===(function(){const first=new Date(Date.UTC(year,8,1)).getUTCDay();return 1+((1-first+7)%7);})(),kind:"confetti",density:28},
    {key:"halloween",name:"Halloween",match:month===10&&day===31,kind:"pumpkins",density:24},
    {key:"thanksgiving",name:"Thanksgiving",match:month===11&&day===thanksgiving(year),kind:"turkey",density:28},
    {key:"christmas",name:"Christmas Season",match:month===12||(month===1&&day<=2),kind:"snow",density:120}
  ];
  const spring=(month===3&&day>=20)||month===4||month===5||(month===6&&day<21);
  const summer=(month===6&&day>=21)||month===7||month===8||(month===9&&day<22);
  const fall=(month===9&&day>=22)||month===10||month===11||(month===12&&day<21);
  const season=spring?"Spring":summer?"Summer":fall?"Fall":"Winter";
  const active=events.find(e=>e.match)||({Spring:{name:"Spring",kind:"petals",density:10},Summer:{name:"Summer",kind:"sparkle",density:8},Fall:{name:"Fall",kind:"leaves",density:10},Winter:{name:"Winter",kind:"snow",density:18}}[season]);
  const canvas=document.createElement("canvas");canvas.id="arcade-event-canvas";canvas.setAttribute("aria-hidden","true");
  Object.assign(canvas.style,{position:"fixed",inset:"0",width:"100%",height:"100%",pointerEvents:"none",zIndex:"2147483000",transform:"translate3d(0,0,0)",contain:"strict",willChange:"transform",display:"block"});(document.body||document.documentElement).append(canvas);
  const ctx=canvas.getContext("2d");let width=0,height=0,particles=[],raf=0;
  function spawn(initial){return{x:Math.random()*width,y:initial?Math.random()*height:-15-Math.random()*80,size:active.kind==="snow"?2+Math.random()*4:5+Math.random()*7,speed:active.kind==="snow"?0.7+Math.random()*1.9:0.45+Math.random()*1.25,drift:(Math.random()-.5)*1.1,phase:Math.random()*6.28,alpha:.35+Math.random()*.55};}
  let resizeFrame=0;function resize(){if(resizeFrame)return;resizeFrame=requestAnimationFrame(()=>{resizeFrame=0;const dpr=Math.min(window.devicePixelRatio||1,1.5);const nextWidth=Math.max(1,document.documentElement.clientWidth||window.innerWidth);const nextHeight=Math.max(1,window.innerHeight);if(Math.abs(nextWidth-width)<2&&Math.abs(nextHeight-height)<2&&canvas.width)return;width=nextWidth;height=nextHeight;canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);particles=Array.from({length:Math.min(active.density,reducedMotion?8:90)},()=>spawn(true));});}
  function draw(p){ctx.globalAlpha=p.alpha;if(active.kind==="snow"){ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.phase);ctx.strokeStyle="#f7fcff";ctx.lineWidth=Math.max(1,p.size*.22);ctx.lineCap="round";ctx.shadowColor="#c9eaff";ctx.shadowBlur=5;for(let arm=0;arm<6;arm++){ctx.rotate(Math.PI/3);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(0,p.size*2.15);ctx.moveTo(0,p.size*1.15);ctx.lineTo(-p.size*.48,p.size*1.62);ctx.moveTo(0,p.size*1.15);ctx.lineTo(p.size*.48,p.size*1.62);ctx.stroke();}ctx.restore();}else{const glyph={hearts:"♥",shamrocks:"☘",petals:"✿",leaves:"✦",stars:"✧",bats:"✦",sparkle:"✧",fireworks:"✦",confetti:"✦",flowers:"✿",pumpkins:"🎃",turkey:"🦃"}[active.kind]||"✧";ctx.font=(p.size*2)+"px system-ui";ctx.textAlign="center";ctx.fillStyle=({hearts:"#ff6f9c",shamrocks:"#55c879",petals:"#f4a7c8",leaves:"#d69a45",stars:"#f6d56c",bats:"#9b91b8",sparkle:"#f6d56c",fireworks:"#ffdb77",confetti:["#ff6b6b","#ffd166","#6ecbff","#7ee6a2"][Math.floor(Math.random()*4)],flowers:"#ff9fc9",pumpkins:"#ff9b38",turkey:"#e6b56c"})[active.kind]||"#fff";ctx.fillText(glyph,p.x,p.y);}ctx.globalAlpha=1;}
  let fireworkSparks=[],lastFirework=0;
  function launchFirework(now){
    const x=width*(.12+Math.random()*.76),y=height*(.12+Math.random()*.43);
    const colors=["#ffdf70","#ff5d5d","#6fc8ff","#ffffff","#7ee6a2"];
    const color=colors[Math.floor(Math.random()*colors.length)];
    for(let i=0;i<54;i++){const angle=Math.PI*2*i/54+(Math.random()-.5)*.08,speed=1.2+Math.random()*3.1;fireworkSparks.push({x,y,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,life:42+Math.random()*24,max:66,color,size:1.2+Math.random()*1.8});}
    lastFirework=now;
  }
  function animate(now=0){
    ctx.clearRect(0,0,width,height);
    if(active.kind==="fireworks"){
      if(!reducedMotion&&now-lastFirework>850)launchFirework(now);
      for(let i=fireworkSparks.length-1;i>=0;i--){const p=fireworkSparks[i];p.x+=p.vx;p.y+=p.vy;p.vy+=.025;p.vx*=.992;p.life--;ctx.globalAlpha=Math.max(0,p.life/p.max);ctx.fillStyle=p.color;ctx.beginPath();ctx.arc(p.x,p.y,p.size,0,Math.PI*2);ctx.fill();if(p.life<=0)fireworkSparks.splice(i,1);}
      ctx.globalAlpha=1;
      if(reducedMotion&&!fireworkSparks.length)launchFirework(1);
    }else{
      for(const p of particles){draw(p);if(!reducedMotion){p.y+=p.speed;p.x+=p.drift+Math.sin(p.phase+=.012)*.25;}if(p.y>height+20||p.x<-20||p.x>width+20)Object.assign(p,spawn(false));}
    }
    if(!reducedMotion)raf=requestAnimationFrame(animate);
  }
  function addSnowPiles(){
    if(active.key!=="christmas")return;
    if(!document.getElementById("arcade-snow-pile-style")){
      const style=document.createElement("style");style.id="arcade-snow-pile-style";
      style.textContent=`
        .arcade-snow-piled{position:relative!important;isolation:isolate}
        .arcade-snow-piled::after{content:"";position:absolute;z-index:20;pointer-events:none;left:-2px;right:-2px;top:-1px;height:17px;
          background:
            radial-gradient(ellipse 22px 10px at 8% 2px,#fff 0 72%,transparent 76%),
            radial-gradient(ellipse 30px 12px at 28% 1px,#f8fcff 0 72%,transparent 76%),
            radial-gradient(ellipse 25px 10px at 52% 3px,#fff 0 72%,transparent 76%),
            radial-gradient(ellipse 32px 12px at 77% 1px,#f8fcff 0 72%,transparent 76%),
            radial-gradient(ellipse 20px 9px at 96% 3px,#fff 0 72%,transparent 76%),
            linear-gradient(#f8fcff 0 6px,transparent 7px);
          filter:drop-shadow(0 2px 2px #9bb8ce88);
        }
        .arcade-snow-piled.snow-pile-button::after{height:11px;left:2px;right:2px;background:radial-gradient(ellipse 20px 8px at 15% 1px,#fff 0 70%,transparent 75%),radial-gradient(ellipse 25px 9px at 52% 0,#f8fcff 0 70%,transparent 75%),radial-gradient(ellipse 18px 8px at 88% 1px,#fff 0 70%,transparent 75%),linear-gradient(#f8fcff 0 4px,transparent 5px)}
        .arcade-snow-piled>*{position:relative}
      `;
      document.head.append(style);
    }
    const selectors=".game-card,.arcade-original-card,.chess-home-card,.coming-soon-card";
    const apply=()=>document.querySelectorAll(selectors).forEach(el=>{
      if(el.closest("#arcade-event-canvas")||el.closest(".arcade-event-banner")||el.closest("#school-notes-overlay")||el.matches("#school-notes-toggle,.arcade-snow-piled"))return;
      el.classList.add("arcade-snow-piled");
      if(el.matches("button,.hero-button,.theme-toggle"))el.classList.add("snow-pile-button");
    });
    apply();
    if(!window.__arcadeSnowPileObserver){
      window.__arcadeSnowPileObserver=new MutationObserver(()=>apply());
      window.__arcadeSnowPileObserver.observe(document.body,{childList:true,subtree:true});
    }
  }
  function start(){resize();addSnowPiles();cancelAnimationFrame(raf);animate();}
  window.addEventListener("resize",resize,{passive:true});window.visualViewport?.addEventListener("resize",resize,{passive:true});
  const banner=document.createElement("div");banner.className="arcade-event-banner";banner.textContent=active.key==="christmas"?"❄ "+active.name+" ❄":active.name+" celebration";
  Object.assign(banner.style,{position:"fixed",top:"76px",left:"50%",transform:"translateX(-50%)",zIndex:"9997",padding:"8px 14px",borderRadius:"999px",border:"1px solid #ffffff40",background:"rgba(13,20,35,.78)",color:"#fff",font:"700 11px/1.2 system-ui,sans-serif",letterSpacing:".04em",pointerEvents:"none",backdropFilter:"blur(8px)",whiteSpace:"nowrap",boxShadow:"0 4px 22px #0003"});document.body.append(banner);
  if(active.key==="new-year"&&month===12&&day===31){
    const countdown=document.createElement("div");countdown.className="arcade-new-year-countdown";
    Object.assign(countdown.style,{position:"fixed",top:"116px",left:"50%",transform:"translateX(-50%)",zIndex:"9997",padding:"10px 15px",borderRadius:"12px",border:"1px solid #f6d56c88",background:"rgba(13,20,35,.9)",color:"#fff",font:"700 13px system-ui,sans-serif",textAlign:"center",pointerEvents:"none",boxShadow:"0 6px 24px #0004",whiteSpace:"nowrap"});
    document.body.append(countdown);
    const target=Date.UTC(year+1,0,1,5,0,0);
    const updateCountdown=()=>{const left=Math.max(0,target-Date.now());const h=Math.floor(left/3600000),m=Math.floor(left%3600000/60000),s=Math.floor(left%60000/1000);countdown.textContent=left===0?"Happy New Year!":`New Year countdown: ${h}h ${String(m).padStart(2,"0")}m ${String(s).padStart(2,"0")}s`;};
    updateCountdown();window.setInterval(updateCountdown,1000);
  }
  let midnightCelebrated=false;
  window.setInterval(()=>{
    const parts=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",month:"numeric",day:"numeric",hour:"numeric",minute:"numeric",hourCycle:"h23"}).formatToParts(new Date()).reduce((o,p)=>{if(p.type!=="literal")o[p.type]=Number(p.value);return o;},{});
    if(parts.month===1&&parts.day===1&&parts.hour===0&&parts.minute===0&&!midnightCelebrated){midnightCelebrated=true;if(active.key==="new-year"&&!reducedMotion){for(let n=0;n<7;n++)window.setTimeout(()=>launchFirework(performance.now()),n*380);}}
    if(parts.month!==1||parts.day!==1)midnightCelebrated=false;
  },1000);
  async function init(){
    if(!window.supabase||!cfg.url||!cfg.anonKey){start();return;}
    const client=window.supabase.createClient(cfg.url,cfg.anonKey);let enabled=true;
    try{const {data:{session}}=await client.auth.getSession();if(session?.user){const {data}=await client.from("profiles").select("seasonal_effects_enabled").eq("id",session.user.id).maybeSingle();enabled=data?.seasonal_effects_enabled!==false;}}catch(_){}
    if(!enabled){canvas.remove();banner.remove();return;}
    start();
    try{const {data,error}=await client.rpc("get_public_birthday_celebrations");if(error||!Array.isArray(data))return;
      const names=data.filter(p=>Number(p.birthday_month)===month&&Number(p.birthday_day)===day).map(p=>String(p.username||"Player")).filter(Boolean);if(!names.length)return;
      const birthday=document.createElement("div");birthday.className="arcade-birthday-banner";const title=document.createElement("strong");
      title.textContent=names.length===1?"Happy Birthday, "+names[0]+"!":"Happy Birthday to "+names.length+" players!";
      const detail=document.createElement("span");detail.textContent=names.length>1?names.join(", "):"The ARCADE community is celebrating with you.";birthday.append(title,detail);
      Object.assign(birthday.style,{position:"fixed",top:"116px",left:"50%",transform:"translateX(-50%)",zIndex:"9997",display:"grid",gap:"4px",maxWidth:"min(92vw,520px)",padding:"12px 18px",borderRadius:"12px",border:"1px solid #f6c96a88",background:"rgba(28,20,42,.92)",color:"#fff",textAlign:"center",font:"13px system-ui,sans-serif",boxShadow:"0 8px 28px #0004",pointerEvents:"none"});
      detail.style.fontSize="11px";detail.style.opacity=".8";document.body.append(birthday);
    }catch(_){}
  }
  init();
})();