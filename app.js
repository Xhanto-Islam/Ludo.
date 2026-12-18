import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, set, get, update, onValue, push, runTransaction, onDisconnect, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

// Firebase Web App configuration for project: ludo-267eb
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyAvtcFCNX6ybqNAXfgnXdba8zbpgPYaPdQ",
  authDomain: "lodo-98486.firebaseapp.com",
  projectId: "lodo-98486",
  storageBucket: "lodo-98486.firebasestorage.app",
  messagingSenderId: "380303143",
  appId: "1:380303143:web:e2e819ff8e12b73769db02",
  measurementId: "G-3E628MLKCV"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);
const $ = id => document.getElementById(id);
const COLORS = ["#ef5350", "#35a86b", "#4285e8", "#f2bd38"];
const COLOR_NAMES = ["লাল", "সবুজ", "নীল", "হলুদ"];
const START = [0, 13, 26, 39];
const SAFE = [0, 8, 13, 21, 26, 34, 39, 47];
let uid = null, myName = "", roomId = "", roomData = null, roomUnsub = null, chatUnsub = null, busy = false;
let canvas, ctx, tokenHitAreas = [];

function status(msg, where="lobbyStatus"){ $(where).textContent = msg; }
function cleanName(s){ return (s || "").trim().slice(0,18); }
function randomPin(){ return String(Math.floor(100000 + Math.random()*900000)); }
function roomRef(){ return ref(db, `rooms/${roomId}`); }
function myPlayer(){ return roomData?.players?.[uid] || null; }
function players(){ return Object.values(roomData?.players || {}).sort((a,b)=>a.seat-b.seat); }
function playerBySeat(seat){ return players().find(p=>p.seat===seat); }
function sayError(e){ console.error(e); status(e?.message || "কাজটি করা যায়নি। আবার চেষ্টা করো।"); }

onAuthStateChanged(auth, user => {
  if(user){ uid=user.uid; $("connection").textContent="● Firebase Connected"; $("connection").style.color="#48d6d0"; }
});
signInAnonymously(auth).catch(e=>{ $("connection").textContent="Firebase Login Error"; console.error(e); status("Firebase Anonymous Authentication চালু করো।"); });

$("createRoom").onclick = async () => {
  if(!uid) return status("Firebase login সম্পন্ন হওয়া পর্যন্ত অপেক্ষা করো।");
  myName=cleanName($("playerName").value);
  if(!myName) return status("আগে তোমার নাম লেখো।");
  busy=true; $("createRoom").disabled=true;
  try{
    const max=Number($("maxPlayers").value);
    let pin, exists=true;
    for(let i=0;i<8 && exists;i++){ pin=randomPin(); const snap=await get(ref(db,`rooms/${pin}`)); exists=snap.exists(); }
    if(exists) throw new Error("নতুন PIN তৈরি করা যায়নি। আবার চেষ্টা করো।");
    roomId=pin;
    const room={pin,host:uid,maxPlayers:max,status:"waiting",createdAt:Date.now(),
      players:{[uid]:{uid,name:myName,seat:0,color:0,online:true,joinedAt:Date.now()}},
      game:{started:false,currentTurn:0,dice:null,rolled:false,winner:null,tokens:{[uid]:[-1,-1,-1,-1]},lastAction:"রুম তৈরি হয়েছে"}};
    await set(roomRef(),room);
    await enterRoom();
  }catch(e){ sayError(e); }finally{busy=false;$("createRoom").disabled=false;}
};

$("joinRoom").onclick = async () => {
  if(!uid) return status("Firebase login সম্পন্ন হওয়া পর্যন্ত অপেক্ষা করো।");
  myName=cleanName($("joinName").value);
  const pin=$("roomPin").value.trim();
  if(!myName) return status("আগে তোমার নাম লেখো।");
  if(!/^\d{6}$/.test(pin)) return status("৬ সংখ্যার সঠিক PIN লেখো।");
  busy=true;$("joinRoom").disabled=true;
  try{
    roomId=pin;
    const result=await runTransaction(roomRef(), room=>{
      if(!room || room.status!=="waiting" || room.players?.[uid]) return room;
      const current=Object.values(room.players||{});
      if(current.length>=room.maxPlayers) return;
      const used=current.map(p=>p.seat);
      const seat=[0,1,2,3].find(n=>!used.includes(n));
      if(seat===undefined) return;
      room.players[uid]={uid,name:myName,seat,color:seat,online:true,joinedAt:Date.now()};
      room.game ||= {started:false,currentTurn:0,dice:null,rolled:false,winner:null,tokens:{}};
      room.game.tokens ||= {};
      room.game.tokens[uid]=[-1,-1,-1,-1];
      return room;
    });
    if(!result.committed) throw new Error("রুমে যোগ দেওয়া যায়নি। PIN ভুল, রুম পূর্ণ অথবা খেলা শুরু হয়ে গেছে।");
    await enterRoom();
  }catch(e){ sayError(e); }finally{busy=false;$("joinRoom").disabled=false;}
};

async function enterRoom(){
  $("lobby").classList.add("hidden"); $("game").classList.remove("hidden");
  $("roomCode").textContent=roomId;
  const onlineRef=ref(db,`rooms/${roomId}/players/${uid}/online`);
  await onDisconnect(onlineRef).set(false);
  if(roomUnsub) roomUnsub();
  roomUnsub=onValue(roomRef(),snap=>{
    roomData=snap.val();
    if(!roomData){ exitRoomUI("রুমটি আর পাওয়া যাচ্ছে না।"); return; }
    renderRoom();
  },e=>status(e.message,"gameStatus"));
  if(chatUnsub) chatUnsub();
  chatUnsub=onValue(ref(db,`rooms/${roomId}/messages`),snap=>renderChat(snap.val()||{}));
}

function renderRoom(){
  const ps=players(), me=myPlayer(), g=roomData.game||{};
  $("roomState").textContent=roomData.status==="playing"?"গেম চলছে": "অপেক্ষা করছে";
  $("playersStrip").innerHTML=ps.map(p=>`<div class="player-chip ${g.started&&p.seat===g.currentTurn?"active":""}"><i class="player-color" style="background:${COLORS[p.color]}"></i>${escapeHtml(p.name)} ${p.uid===uid?"(তুমি)":""} ${p.online?"":"· offline"}</div>`).join("");
  const current=playerBySeat(g.currentTurn);
  $("turnText").textContent=g.winner?`${g.winner.name} জিতেছে!`:current?current.name:"রুমে অপেক্ষা করছে";
  $("turnDot").style.background=current?COLORS[current.color]:"#8091aa";
  $("dice").textContent=g.dice||"–";
  $("startGame").classList.toggle("hidden",roomData.host!==uid||g.started);
  $("startGame").disabled=ps.length<2;
  $("startGame").textContent=`গেম শুরু করো (${ps.length}/${roomData.maxPlayers})`;
  $("rollDice").disabled=!g.started||g.winner||!me||g.currentTurn!==me.seat||g.rolled;
  $("newGame").classList.toggle("hidden",!(g.winner&&roomData.host===uid));
  status(g.lastAction||"খেলার জন্য অপেক্ষা করো।","gameStatus");
  drawBoard();
}

$("startGame").onclick=async()=>{
  if(roomData?.host!==uid)return;
  const ps=players(); if(ps.length<2)return status("কমপক্ষে ২ জন প্লেয়ার লাগবে।","gameStatus");
  const tokens={}; ps.forEach(p=>tokens[p.uid]=[-1,-1,-1,-1]);
  await update(roomRef(),{status:"playing","game/started":true,"game/currentTurn":ps[0].seat,"game/dice":null,"game/rolled":false,"game/winner":null,"game/tokens":tokens,"game/lastAction":"খেলা শুরু হয়েছে! প্রথমে ডাইস ফেলো।"});
};

$("rollDice").onclick=async()=>{
  if(busy||!roomData?.game?.started)return;
  const roll=Math.floor(Math.random()*6)+1;
  const res=await runTransaction(ref(db,`rooms/${roomId}/game`),g=>{
    if(!g||g.winner||g.currentTurn!==myPlayer()?.seat||g.rolled)return;
    g.dice=roll;g.rolled=true;g.lastAction=`${myName} ${roll} পেয়েছে। গুটি বেছে নাও।`;return g;
  });
  if(!res.committed) status("এখন তোমার চাল নয় অথবা ডাইস ইতিমধ্যে ফেলা হয়েছে।","gameStatus");
};

async function moveToken(tokenIndex){
  if(busy)return;
  const me=myPlayer(),g=roomData?.game;
  if(!me||!g?.rolled||g.currentTurn!==me.seat||g.winner)return;
  const current=g.tokens?.[uid]?.[tokenIndex]??-1, dice=g.dice;
  if(current===-1&&dice!==6)return status("ঘর থেকে গুটি বের করতে ৬ লাগবে।","gameStatus");
  if(current>=57)return;
  if(current!==-1&&current+dice>57)return status("এই গুটিটি শেষ ঘরে যেতে পারবে না।","gameStatus");
  busy=true;
  try{
    const res=await runTransaction(ref(db,`rooms/${roomId}/game`),game=>{
      if(!game||!game.rolled||game.currentTurn!==me.seat||game.dice!==dice)return;
      const arr=game.tokens?.[uid]; if(!arr)return;
      const pos=arr[tokenIndex]; if(pos===-1&&dice!==6)return;
      if(pos>=0&&pos+dice>57)return;
      const next=pos===-1?0:pos+dice; arr[tokenIndex]=next;
      game.tokens[uid]=arr;
      let captured=false;
      if(next<52){
        const myTrack=(START[me.seat]+next)%52;
        if(!SAFE.includes(myTrack)){
          Object.entries(game.tokens).forEach(([otherUid,otherArr])=>{
            if(otherUid===uid)return;
            const other=playerByUid(otherUid); if(!other)return;
            otherArr.forEach((op,i)=>{
              if(op>=0&&op<52&&(START[other.seat]+op)%52===myTrack){otherArr[i]=-1;captured=true;}
            });
            game.tokens[otherUid]=otherArr;
          });
        }
      }
      const won=arr.every(v=>v===57);
      game.winner=won?{uid,name:myName}:null;
      const psNow=players().filter(p=>p.online);
      const canPlayAgain=dice===6;
      if(!won&&!canPlayAgain){const idx=psNow.findIndex(p=>p.seat===me.seat);game.currentTurn=psNow[(idx+1)%psNow.length]?.seat??me.seat;}
      game.dice=null;game.rolled=false;
      game.lastAction=won?`${myName} গেম জিতেছে!`:captured?`${myName} একটি গুটি কেটেছে!`:next===57?`${myName} একটি গুটি ঘরে তুলেছে!`:`${myName} গুটি চাল দিয়েছে।`;
      return game;
    });
    if(!res.committed)status("চালটি সম্পন্ন হয়নি। আবার চেষ্টা করো।","gameStatus");
  }finally{busy=false;}
}
function playerByUid(id){return roomData?.players?.[id]||null;}

$("newGame").onclick=async()=>{
  if(roomData?.host!==uid)return;
  const ps=players(),tokens={};ps.forEach(p=>tokens[p.uid]=[-1,-1,-1,-1]);
  await update(roomRef(),{status:"playing","game/started":true,"game/currentTurn":ps[0].seat,"game/dice":null,"game/rolled":false,"game/winner":null,"game/tokens":tokens,"game/lastAction":"নতুন খেলা শুরু হয়েছে!"});
};

$("chatForm").onsubmit=async e=>{
  e.preventDefault();const text=$("chatInput").value.trim();
  if(!text||!roomId||!myPlayer())return;
  $("chatInput").value="";
  await push(ref(db,`rooms/${roomId}/messages`),{uid,name:myName,text:text.slice(0,250),createdAt:Date.now()});
};
function renderChat(data){
  const list=Object.entries(data).sort((a,b)=>(a[1].createdAt||0)-(b[1].createdAt||0)).slice(-100);
  $("chatMessages").innerHTML=list.length?list.map(([id,m])=>`<div class="message ${m.uid===uid?"mine":""}"><b>${escapeHtml(m.name||"Player")}</b><p>${escapeHtml(m.text||"")}</p><time>${new Date(m.createdAt||Date.now()).toLocaleTimeString("bn-BD",{hour:"2-digit",minute:"2-digit"})}</time></div>`).join(""):'<div class="chat-empty">এখানে সবার মেসেজ দেখা যাবে 👋</div>';
  $("chatMessages").scrollTop=$("chatMessages").scrollHeight;
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}

$("copyPin").onclick=async()=>{try{await navigator.clipboard.writeText(roomId);$("copyPin").textContent="কপি হয়েছে ✓";setTimeout(()=>$("copyPin").textContent="PIN কপি",1400);}catch{$("copyPin").textContent=roomId;}};
$("leaveRoom").onclick=async()=>{
  if(!roomId)return;
  const p=ref(db,`rooms/${roomId}/players/${uid}`);
  try{await set(p,null);await set(ref(db,`rooms/${roomId}/game/tokens/${uid}`),null);}catch(e){console.warn(e);}
  if(roomUnsub)roomUnsub();if(chatUnsub)chatUnsub();
  exitRoomUI("তুমি রুম থেকে বের হয়েছ।");
};
function exitRoomUI(msg){
  roomId="";roomData=null;$("game").classList.add("hidden");$("lobby").classList.remove("hidden");status(msg);
}

// Simple circular-track Ludo board. Each player has four tokens and 57 steps to finish.
canvas=$("board");ctx=canvas.getContext("2d");
function trackPoint(i){
  const a=(-Math.PI/2)+(i/52)*Math.PI*2;
  return {x:360+225*Math.cos(a),y:360+225*Math.sin(a)};
}
function homePoint(seat,i){
  const centers=[{x:150,y:150},{x:570,y:150},{x:570,y:570},{x:150,y:570}];
  const c=centers[seat], offsets=[[-32,-32],[32,-32],[-32,32],[32,32]];
  if(i<52){const t=trackPoint((START[seat]+i)%52);return t;}
  const lane=i-52, target={x:360,y:360};
  const start=trackPoint(START[seat]);
  const ratio=(lane+1)/6;
  return {x:start.x+(target.x-start.x)*ratio,y:start.y+(target.y-start.y)*ratio};
}
function drawBoard(){
  if(!ctx)return;
  ctx.clearRect(0,0,720,720);
  ctx.fillStyle="#eef2f6";ctx.fillRect(0,0,720,720);
  const centers=[{x:150,y:150},{x:570,y:150},{x:570,y:570},{x:150,y:570}];
  centers.forEach((c,i)=>{
    ctx.fillStyle=COLORS[i];ctx.globalAlpha=.92;ctx.beginPath();ctx.roundRect(c.x-120,c.y-120,240,240,22);ctx.fill();ctx.globalAlpha=1;
    ctx.fillStyle="#ffffff";ctx.beginPath();ctx.roundRect(c.x-76,c.y-76,152,152,18);ctx.fill();
    for(let t=0;t<4;t++){const x=c.x+(t%2?35:-35),y=c.y+(t<2?-35:35);ctx.fillStyle=COLORS[i];ctx.globalAlpha=.25;ctx.beginPath();ctx.arc(x,y,23,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;}
  });
  // Track spaces
  for(let i=0;i<52;i++){
    const p=trackPoint(i);ctx.fillStyle=SAFE.includes(i)?"#d5e7e9":"#fff";ctx.strokeStyle="#c7d0dc";ctx.lineWidth=2;
    ctx.beginPath();ctx.arc(p.x,p.y,14,0,Math.PI*2);ctx.fill();ctx.stroke();
    if(START.includes(i)){const s=START.indexOf(i);ctx.fillStyle=COLORS[s];ctx.beginPath();ctx.arc(p.x,p.y,7,0,Math.PI*2);ctx.fill();}
  }
  // Center
  ctx.fillStyle="#fff";ctx.beginPath();ctx.arc(360,360,58,0,Math.PI*2);ctx.fill();
  ctx.fillStyle="#253b57";ctx.font="bold 22px Inter";ctx.textAlign="center";ctx.fillText("LUDO",360,368);
  tokenHitAreas=[];
  const ps=players(),g=roomData?.game||{};
  ps.forEach(p=>{
    const arr=g.tokens?.[p.uid]||[-1,-1,-1,-1];
    arr.forEach((pos,idx)=>{
      let pt;
      if(pos===-1){const c=centers[p.seat],offset=[[-34,-34],[34,-34],[-34,34],[34,34]][idx];pt={x:c.x+offset[0],y:c.y+offset[1]};}
      else pt=homePoint(p.seat,pos);
      ctx.fillStyle=COLORS[p.color];ctx.strokeStyle="#fff";ctx.lineWidth=4;
      ctx.beginPath();ctx.arc(pt.x,pt.y,17,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.fillStyle="#fff";ctx.font="bold 14px Inter";ctx.textAlign="center";ctx.fillText(String(idx+1),pt.x,pt.y+5);
      tokenHitAreas.push({x:pt.x,y:pt.y,r:22,uid:p.uid,index:idx});
    });
  });
}
canvas.addEventListener("click",e=>{
  const rect=canvas.getBoundingClientRect(),scaleX=720/rect.width,scaleY=720/rect.height;
  const x=(e.clientX-rect.left)*scaleX,y=(e.clientY-rect.top)*scaleY;
  const hit=tokenHitAreas.slice().reverse().find(t=>Math.hypot(t.x-x,t.y-y)<t.r&&t.uid===uid);
  if(hit)moveToken(hit.index);
});
