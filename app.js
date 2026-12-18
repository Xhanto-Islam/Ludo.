import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, set, get, update, onValue, push, runTransaction, onDisconnect } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyAXdwwYL4ImOAAwAG5b4UKSb4mkgSJ6Tc",
  authDomain: "ludo-267eb.firebaseapp.com",
  databaseURL: "https://ludo-267eb-default-rtdb.firebaseio.com",
  projectId: "ludo-267eb",
  storageBucket: "ludo-267eb.firebasestorage.app",
  messagingSenderId: "505605287490",
  appId: "1:505605287490:web:9e89634ae10229ceb807db",
  measurementId: "G-YCZN0RGX4E"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);
const $ = id => document.getElementById(id);

const COLORS = ["#ef5350", "#35a86b", "#4285e8", "#f2bd38"];
const START = [0, 13, 26, 39];
const SAFE = [0, 8, 13, 21, 26, 34, 39, 47];
const FINISH = 57;

const BOARD_GRID = [
  [0,0,0,0,0,0,1,1,1,0,0,0,0,0,0],
  [0,0,0,0,0,0,1,2,2,0,0,0,0,0,0],
  [0,0,0,0,0,0,1,2,1,0,0,0,0,0,0],
  [0,0,0,0,0,0,1,2,1,0,0,0,0,0,0],
  [0,0,0,0,0,0,1,2,1,0,0,0,0,0,0],
  [0,0,0,0,0,0,1,2,1,0,0,0,0,0,0],
  [1,1,1,1,1,1,0,0,0,1,1,1,1,1,1],
  [1,3,3,3,3,3,0,0,0,4,4,4,4,4,1],
  [1,1,1,1,1,1,0,0,0,1,1,1,1,1,1],
  [0,0,0,0,0,0,1,5,1,0,0,0,0,0,0],
  [0,0,0,0,0,0,1,5,1,0,0,0,0,0,0],
  [0,0,0,0,0,0,1,5,1,0,0,0,0,0,0],
  [0,0,0,0,0,0,1,5,1,0,0,0,0,0,0],
  [0,0,0,0,0,0,5,5,1,0,0,0,0,0,0],
  [0,0,0,0,0,0,1,1,1,0,0,0,0,0,0]
];

const OUTER_PATH = [
  [6,1],[6,2],[6,3],[6,4],[6,5],[5,6],[4,6],[3,6],[2,6],[1,6],[0,6],[0,7],[0,8],
  [1,8],[2,8],[3,8],[4,8],[5,8],[6,9],[6,10],[6,11],[6,12],[6,13],[6,14],[7,14],[8,14],
  [8,13],[8,12],[8,11],[8,10],[8,9],[9,8],[10,8],[11,8],[12,8],[13,8],[14,8],[14,7],[14,6],
  [13,6],[12,6],[11,6],[10,6],[9,6],[8,5],[8,4],[8,3],[8,2],[8,1],[8,0],[7,0],[6,0]
];

const HOME_LANES = [
  [[7,1],[7,2],[7,3],[7,4],[7,5],[7,6]],
  [[1,7],[2,7],[3,7],[4,7],[5,7],[6,7]],
  [[7,13],[7,12],[7,11],[7,10],[7,9],[7,8]],
  [[13,7],[12,7],[11,7],[10,7],[9,7],[8,7]]
];

const YARD_CENTERS = [
  {x:144,y:144},{x:576,y:144},{x:576,y:576},{x:144,y:576}
];
const YARD_SLOTS = [[-36,-36],[36,-36],[-36,36],[36,36]];
const CELL = 720 / 15;

let uid = null, myName = "", roomId = "", roomData = null, roomUnsub = null, chatUnsub = null, busy = false;
let canvas, ctx, tokenHitAreas = [];

function status(msg, where = "lobbyStatus") { $(where).textContent = msg; }
function cleanName(s) { return (s || "").trim().slice(0, 18); }
function randomPin() { return String(Math.floor(100000 + Math.random() * 900000)); }
function roomRef() { return ref(db, `rooms/${roomId}`); }
function myPlayer() { return roomData?.players?.[uid] || null; }
function players() { return Object.values(roomData?.players || {}).sort((a, b) => a.seat - b.seat); }
function playerBySeat(seat) { return players().find(p => p.seat === seat); }
function playerByUid(id) { return roomData?.players?.[id] || null; }
function sayError(e) { console.error(e); status(e?.message || "কাজটি করা যায়নি। আবার চেষ্টা করো।"); }

function canMoveToken(pos, dice) {
  if (pos === -1) return dice === 6;
  if (pos >= 0 && pos < FINISH) return pos + dice <= FINISH;
  return false;
}

function hasValidMove(arr, dice) {
  if (!Array.isArray(arr) || !dice) return false;
  return arr.some(pos => canMoveToken(pos, dice));
}

function nextActiveSeat(currentSeat) {
  const ps = players();
  if (!ps.length) return 0;
  const online = ps.filter(p => p.online !== false);
  const pool = online.length ? online : ps;
  const idx = pool.findIndex(p => p.seat === currentSeat);
  return pool[(idx + 1) % pool.length]?.seat ?? pool[0].seat;
}

onAuthStateChanged(auth, user => {
  if (user) {
    uid = user.uid;
    $("connection").textContent = "● Firebase Connected";
    $("connection").style.color = "#48d6d0";
  }
});
signInAnonymously(auth).catch(e => {
  $("connection").textContent = "Firebase Login Error";
  console.error(e);
  status("Firebase Anonymous Authentication চালু করো।");
});

$("createRoom").onclick = async () => {
  if (!uid) return status("Firebase login সম্পন্ন হওয়া পর্যন্ত অপেক্ষা করো।");
  myName = cleanName($("playerName").value);
  if (!myName) return status("আগে তোমার নাম লেখো।");
  busy = true; $("createRoom").disabled = true;
  try {
    const max = Number($("maxPlayers").value);
    let pin, exists = true;
    for (let i = 0; i < 8 && exists; i++) {
      pin = randomPin();
      const snap = await get(ref(db, `rooms/${pin}`));
      exists = snap.exists();
    }
    if (exists) throw new Error("নতুন PIN তৈরি করা যায়নি। আবার চেষ্টা করো।");
    roomId = pin;
    const room = {
      pin, host: uid, maxPlayers: max, status: "waiting", createdAt: Date.now(),
      players: { [uid]: { uid, name: myName, seat: 0, color: 0, online: true, joinedAt: Date.now() } },
      game: {
        started: false, currentTurn: 0, dice: null, rolled: false, sixStreak: 0,
        winner: null, tokens: { [uid]: [-1, -1, -1, -1] }, lastAction: "রুম তৈরি হয়েছে"
      }
    };
    await set(roomRef(), room);
    await enterRoom();
  } catch (e) { sayError(e); } finally { busy = false; $("createRoom").disabled = false; }
};

$("joinRoom").onclick = async () => {
  if (!uid) return status("Firebase login সম্পন্ন হওয়া পর্যন্ত অপেক্ষা করো।");
  myName = cleanName($("joinName").value);
  const pin = $("roomPin").value.trim();
  if (!myName) return status("আগে তোমার নাম লেখো।");
  if (!/^\d{6}$/.test(pin)) return status("৬ সংখ্যার সঠিক PIN লেখো।");
  busy = true; $("joinRoom").disabled = true;
  try {
    roomId = pin;
    const result = await runTransaction(roomRef(), room => {
      if (!room) return room;
      if (room.players?.[uid]) {
        room.players[uid].online = true;
        room.players[uid].name = myName;
        return room;
      }
      if (room.status !== "waiting") return;
      const current = Object.values(room.players || {});
      if (current.length >= room.maxPlayers) return;
      const used = current.map(p => p.seat);
      const seat = [0, 1, 2, 3].find(n => !used.includes(n));
      if (seat === undefined) return;
      room.players[uid] = { uid, name: myName, seat, color: seat, online: true, joinedAt: Date.now() };
      room.game ||= { started: false, currentTurn: 0, dice: null, rolled: false, sixStreak: 0, winner: null, tokens: {} };
      room.game.tokens ||= {};
      room.game.tokens[uid] = [-1, -1, -1, -1];
      return room;
    });
    if (!result.committed) throw new Error("রুমে যোগ দেওয়া যায়নি। PIN ভুল, রুম পূর্ণ অথবা খেলা শুরু হয়ে গেছে।");
    await enterRoom();
  } catch (e) { sayError(e); } finally { busy = false; $("joinRoom").disabled = false; }
};

async function enterRoom() {
  $("lobby").classList.add("hidden"); $("game").classList.remove("hidden");
  $("roomCode").textContent = roomId;
  const playerStatusRef = ref(db, `rooms/${roomId}/players/${uid}/online`);
  await update(ref(db, `rooms/${roomId}/players/${uid}`), { online: true });
  await onDisconnect(playerStatusRef).set(false);
  if (roomUnsub) roomUnsub();
  roomUnsub = onValue(roomRef(), snap => {
    roomData = snap.val();
    if (!roomData) { exitRoomUI("রুমটি আর পাওয়া যাচ্ছে না।"); return; }
    renderRoom();
  }, e => status(e.message, "gameStatus"));
  if (chatUnsub) chatUnsub();
  chatUnsub = onValue(ref(db, `rooms/${roomId}/messages`), snap => renderChat(snap.val() || {}));
}

function renderRoom() {
  const ps = players(), me = myPlayer(), g = roomData.game || {};
  $("roomState").textContent = roomData.status === "playing" ? "গেম চলছে" : "অপেক্ষা করছে";
  $("playersStrip").innerHTML = ps.map(p =>
    `<div class="player-chip ${g.started && p.seat === g.currentTurn ? "active" : ""}">` +
    `<i class="player-color" style="background:${COLORS[p.color]}"></i>` +
    `${escapeHtml(p.name)} ${p.uid === uid ? "(তুমি)" : ""} ${p.online === false ? "· offline" : ""}</div>`
  ).join("");
  const current = playerBySeat(g.currentTurn);
  $("turnText").textContent = g.winner ? `${g.winner.name} জিতেছে!` : current ? current.name : "রুমে অপেক্ষা করছে";
  $("turnDot").style.background = current ? COLORS[current.color] : "#8091aa";
  $("dice").textContent = g.dice || "–";
  $("startGame").classList.toggle("hidden", roomData.host !== uid || g.started);
  $("startGame").disabled = ps.length < 2;
  $("startGame").textContent = `গেম শুরু করো (${ps.length}/${roomData.maxPlayers})`;
  $("rollDice").disabled = !g.started || g.winner || !me || g.currentTurn !== me.seat || g.rolled;
  $("newGame").classList.toggle("hidden", !(g.winner && roomData.host === uid));
  status(g.lastAction || "খেলার জন্য অপেক্ষা করো।", "gameStatus");
  drawBoard();
}

$("startGame").onclick = async () => {
  if (roomData?.host !== uid) return;
  const ps = players();
  if (ps.length < 2) return status("কমপক্ষে ২ জন প্লেয়ার লাগবে।", "gameStatus");
  const tokens = {};
  ps.forEach(p => tokens[p.uid] = [-1, -1, -1, -1]);
  await update(roomRef(), {
    status: "playing",
    "game/started": true,
    "game/currentTurn": ps[0].seat,
    "game/dice": null,
    "game/rolled": false,
    "game/sixStreak": 0,
    "game/winner": null,
    "game/tokens": tokens,
    "game/lastAction": "খেলা শুরু হয়েছে! প্রথমে ডাইস ফেলো।"
  });
};

$("rollDice").onclick = async () => {
  if (busy || !roomData?.game?.started) return;
  const me = myPlayer();
  if (!me) return;
  const roll = Math.floor(Math.random() * 6) + 1;
  busy = true;
  try {
    const res = await runTransaction(ref(db, `rooms/${roomId}/game`), g => {
      if (!g || !g.started || g.winner || g.currentTurn !== me.seat || g.rolled) return;
      const streak = roll === 6 ? (g.sixStreak || 0) + 1 : 0;
      if (streak >= 3) {
        g.dice = roll;
        g.rolled = false;
        g.sixStreak = 0;
        g.currentTurn = nextActiveSeat(me.seat);
        g.lastAction = `${myName} পরপর ৩টা ৬ পেয়েছে — চাল বাতিল, টার্ন পাস।`;
        return g;
      }
      const myTokens = g.tokens?.[uid] || [-1, -1, -1, -1];
      g.dice = roll;
      g.sixStreak = streak;
      if (!hasValidMove(myTokens, roll)) {
        g.rolled = false;
        g.currentTurn = nextActiveSeat(me.seat);
        g.lastAction = `${myName} ${roll} পেয়েছে — কোনো বৈধ চাল নেই, টার্ন পাস।`;
      } else {
        g.rolled = true;
        g.lastAction = `${myName} ${roll} পেয়েছে। গুটি বেছে নাও।`;
      }
      return g;
    });
    if (!res.committed) status("এখন তোমার চাল নয় অথবা ডাইস ইতিমধ্যে ফেলা হয়েছে।", "gameStatus");
  } finally {
    busy = false;
  }
};

async function moveToken(tokenIndex) {
  if (busy) return;
  const me = myPlayer(), g = roomData?.game;
  if (!me || !g?.started || g.winner) return;
  if (g.currentTurn !== me.seat) return status("এখন তোমার চাল নয়।", "gameStatus");
  if (!g.rolled || !g.dice) return status("আগে ডাইস ফেলো।", "gameStatus");

  const dice = g.dice;
  const current = g.tokens?.[uid]?.[tokenIndex] ?? -1;
  if (!canMoveToken(current, dice)) {
    return status(current === -1 ? "ঘর থেকে গুটি বের করতে ৬ লাগবে।" : "এই গুটিটি শেষ ঘরে যেতে পারবে না।", "gameStatus");
  }

  busy = true;
  try {
    const res = await runTransaction(ref(db, `rooms/${roomId}/game`), game => {
      if (!game || !game.started || game.winner) return;
      if (game.currentTurn !== me.seat || !game.rolled || game.dice !== dice) return;

      game.tokens ||= {};
      const arr = Array.isArray(game.tokens[uid]) ? [...game.tokens[uid]] : [-1, -1, -1, -1];
      const pos = arr[tokenIndex] ?? -1;
      if (!canMoveToken(pos, dice)) return;

      const next = pos === -1 ? 0 : pos + dice;
      arr[tokenIndex] = next;
      game.tokens[uid] = arr;

      let captured = false;
      if (next < 52) {
        const myTrack = (START[me.seat] + next) % 52;
        if (!SAFE.includes(myTrack)) {
          Object.entries(game.tokens).forEach(([otherUid, otherArr]) => {
            if (otherUid === uid || !Array.isArray(otherArr)) return;
            const other = playerByUid(otherUid);
            if (!other) return;
            const copy = [...otherArr];
            copy.forEach((op, i) => {
              if (op >= 0 && op < 52 && (START[other.seat] + op) % 52 === myTrack) {
                copy[i] = -1;
                captured = true;
              }
            });
            game.tokens[otherUid] = copy;
          });
        }
      }

      const won = arr.every(v => v === FINISH);
      game.winner = won ? { uid, name: myName } : null;

      const bonusTurn = dice === 6 || captured || next === FINISH;
      if (!won && !bonusTurn) {
        game.currentTurn = nextActiveSeat(me.seat);
        game.sixStreak = 0;
      } else if (dice !== 6) {
        game.sixStreak = 0;
      }

      game.dice = null;
      game.rolled = false;
      game.lastAction = won
        ? `${myName} গেম জিতেছে!`
        : captured
          ? `${myName} একটি গুটি কেটেছে! বোনাস চাল।`
          : next === FINISH
            ? `${myName} একটি গুটি ঘরে তুলেছে! বোনাস চাল।`
            : dice === 6
              ? `${myName} ৬ দিয়ে চাল দিয়েছে! আবার ডাইস ফেলো।`
              : `${myName} ${tokenIndex + 1} নম্বর গুটি চাল দিয়েছে।`;
      return game;
    });
    if (!res.committed) status("চালটি সম্পন্ন হয়নি। আবার চেষ্টা করো।", "gameStatus");
  } finally {
    busy = false;
  }
}

$("newGame").onclick = async () => {
  if (roomData?.host !== uid) return;
  const ps = players(), tokens = {};
  ps.forEach(p => tokens[p.uid] = [-1, -1, -1, -1]);
  await update(roomRef(), {
    status: "playing",
    "game/started": true,
    "game/currentTurn": ps[0].seat,
    "game/dice": null,
    "game/rolled": false,
    "game/sixStreak": 0,
    "game/winner": null,
    "game/tokens": tokens,
    "game/lastAction": "নতুন খেলা শুরু হয়েছে!"
  });
};

$("chatForm").onsubmit = async e => {
  e.preventDefault();
  const text = $("chatInput").value.trim();
  if (!text || !roomId || !myPlayer()) return;
  $("chatInput").value = "";
  await push(ref(db, `rooms/${roomId}/messages`), { uid, name: myName, text: text.slice(0, 250), createdAt: Date.now() });
};

function renderChat(data) {
  const list = Object.entries(data).sort((a, b) => (a[1].createdAt || 0) - (b[1].createdAt || 0)).slice(-100);
  $("chatMessages").innerHTML = list.length
    ? list.map(([, m]) => `<div class="message ${m.uid === uid ? "mine" : ""}"><b>${escapeHtml(m.name || "Player")}</b><p>${escapeHtml(m.text || "")}</p><time>${new Date(m.createdAt || Date.now()).toLocaleTimeString("bn-BD", { hour: "2-digit", minute: "2-digit" })}</time></div>`).join("")
    : '<div class="chat-empty">এখানে সবার মেসেজ দেখা যাবে 👋</div>';
  $("chatMessages").scrollTop = $("chatMessages").scrollHeight;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

$("copyPin").onclick = async () => {
  try { await navigator.clipboard.writeText(roomId); $("copyPin").textContent = "কপি হয়েছে ✓"; setTimeout(() => $("copyPin").textContent = "PIN কপি", 1400); }
  catch { $("copyPin").textContent = roomId; }
};

$("leaveRoom").onclick = async () => {
  if (!roomId) return;
  const wasHost = roomData?.host === uid;
  const remaining = players().filter(p => p.uid !== uid);
  try {
    await set(ref(db, `rooms/${roomId}/players/${uid}`), null);
    await set(ref(db, `rooms/${roomId}/game/tokens/${uid}`), null);
    if (wasHost && remaining.length) {
      await update(roomRef(), { host: remaining[0].uid });
    }
  } catch (e) { console.warn(e); }
  if (roomUnsub) roomUnsub();
  if (chatUnsub) chatUnsub();
  exitRoomUI("তুমি রুম থেকে বের হয়েছ।");
};

function exitRoomUI(msg) {
  roomId = ""; roomData = null;
  $("game").classList.add("hidden"); $("lobby").classList.remove("hidden");
  status(msg);
}

canvas = $("board");
ctx = canvas.getContext("2d");

const BOARD_COLORS = {
  red: "#e5484d",
  green: "#2f9e66",
  blue: "#3b82f6",
  yellow: "#eab308"
};

const START_CELLS = [
  { r: 6, c: 1, color: BOARD_COLORS.red },
  { r: 1, c: 8, color: BOARD_COLORS.green },
  { r: 8, c: 13, color: BOARD_COLORS.blue },
  { r: 13, c: 6, color: BOARD_COLORS.yellow }
];

const SAFE_CELLS = [
  [6, 1], [2, 6], [1, 8], [6, 12],
  [8, 13], [12, 8], [13, 6], [8, 2]
];

const TRACK_COORDS = [
  [6,1],[6,2],[6,3],[6,4],[6,5],[5,6],[4,6],[3,6],[2,6],[1,6],[0,6],[0,7],[0,8],
  [1,8],[2,8],[3,8],[4,8],[5,8],[6,9],[6,10],[6,11],[6,12],[6,13],[6,14],[7,14],[8,14],
  [8,13],[8,12],[8,11],[8,10],[8,9],[9,8],[10,8],[11,8],[12,8],[13,8],[14,8],[14,7],[14,6],
  [13,6],[12,6],[11,6],[10,6],[9,6],[8,5],[8,4],[8,3],[8,2],[8,1],[8,0],[7,0],[6,0]
];

const HOME_PATHS = [
  [[7,1],[7,2],[7,3],[7,4],[7,5],[7,6]],
  [[1,7],[2,7],[3,7],[4,7],[5,7],[6,7]],
  [[7,13],[7,12],[7,11],[7,10],[7,9],[7,8]],
  [[13,7],[12,7],[11,7],[10,7],[9,7],[8,7]]
];

const YARD_BASES = [
  { r: 0, c: 0, color: BOARD_COLORS.red },
  { r: 0, c: 9, color: BOARD_COLORS.green },
  { r: 9, c: 9, color: BOARD_COLORS.blue },
  { r: 9, c: 0, color: BOARD_COLORS.yellow }
];

const TILE = 720 / 15;

function tileCenter(r, c) {
  return { x: c * TILE + TILE / 2, y: r * TILE + TILE / 2 };
}

function drawStar(cx, cy, outerR, innerR, fill) {
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? outerR : innerR;
    const ang = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + Math.cos(ang) * rad;
    const y = cy + Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

function tokenCoord(seat, idx, pos) {
  if (pos === -1) {
    const base = YARD_BASES[seat];
    const slots = [[1.8, 1.8], [4.2, 1.8], [1.8, 4.2], [4.2, 4.2]];
    const [sc, sr] = slots[idx];
    return tileCenter(base.r + sr, base.c + sc);
  }
  if (pos < 52) {
    const [r, c] = TRACK_COORDS[(START[seat] + pos) % 52];
    return tileCenter(r, c);
  }
  if (pos < FINISH) {
    const [r, c] = HOME_PATHS[seat][pos - 52];
    return tileCenter(r, c);
  }
  const finishOffsets = [[-18, 0], [0, -18], [18, 0], [0, 18]];
  const [dx, dy] = finishOffsets[seat] || [0, 0];
  return { x: 360 + dx, y: 360 + dy };
}

function drawBoard() {
  if (!ctx) return;
  ctx.clearRect(0, 0, 720, 720);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 720, 720);

  // ১৫x১৫ সব ঘরের গ্রিড
  for (let r = 0; r < 15; r++) {
    for (let c = 0; c < 15; c++) {
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(c * TILE, r * TILE, TILE, TILE);
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(c * TILE, r * TILE, TILE, TILE);
    }
  }

  // হোম-লেন রঙিন ঘরগুলো
  HOME_PATHS.forEach((lane, seat) => {
    const color = YARD_BASES[seat].color;
    lane.forEach(([r, c]) => {
      ctx.fillStyle = color;
      ctx.fillRect(c * TILE, r * TILE, TILE, TILE);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(c * TILE, r * TILE, TILE, TILE);
    });
  });

  // শুরুর রঙিন ঘরগুলো
  START_CELLS.forEach(({ r, c, color }) => {
    ctx.fillStyle = color;
    ctx.fillRect(c * TILE, r * TILE, TILE, TILE);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(c * TILE, r * TILE, TILE, TILE);
  });

  // সেফ স্টার ঘরগুলো
  SAFE_CELLS.forEach(([r, c]) => {
    const pt = tileCenter(r, c);
    drawStar(pt.x, pt.y, TILE * 0.34, TILE * 0.15, "rgba(15, 23, 42, 0.25)");
  });

  // ৪ কোণার ৬x৬ হোম ইয়ার্ড
  YARD_BASES.forEach(({ r, c, color }) => {
    const x = c * TILE, y = r * TILE, size = TILE * 6;
    ctx.fillStyle = color;
    ctx.fillRect(x, y, size, size);

    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.roundRect(x + TILE * 0.9, y + TILE * 0.9, size - TILE * 1.8, size - TILE * 1.8, 16);
    ctx.fill();

    const slots = [[1.8, 1.8], [4.2, 1.8], [1.8, 4.2], [4.2, 4.2]];
    slots.forEach(([sc, sr]) => {
      const pt = tileCenter(r + sr, c + sc);
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.18;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, TILE * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.stroke();
    });
  });

  // মাঝের ৩x৩ হোম সেন্টার (৪ রঙের ত্রিভুজ)
  const midX = 360, midY = 360;
  const x0 = TILE * 6, x1 = TILE * 9, y0 = TILE * 6, y1 = TILE * 9;
  const tris = [
    { pts: [[x0, y0], [x0, y1], [midX, midY]], color: BOARD_COLORS.red },
    { pts: [[x0, y0], [x1, y0], [midX, midY]], color: BOARD_COLORS.green },
    { pts: [[x1, y0], [x1, y1], [midX, midY]], color: BOARD_COLORS.blue },
    { pts: [[x0, y1], [x1, y1], [midX, midY]], color: BOARD_COLORS.yellow }
  ];
  tris.forEach(({ pts, color }) => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    ctx.lineTo(pts[1][0], pts[1][1]);
    ctx.lineTo(pts[2][0], pts[2][1]);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.stroke();
  });

  // বাইরের বর্ডার
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, 717, 717);

  // গুটিগুলো আঁকা (একই ঘরে থাকলে অফসেট)
  tokenHitAreas = [];
  const groups = new Map();
  const ps = players(), g = roomData?.game || {};
  ps.forEach(p => {
    const arr = g.tokens?.[p.uid] || [-1, -1, -1, -1];
    arr.forEach((pos, idx) => {
      const pt = tokenCoord(p.seat, idx, pos);
      const key = `${Math.round(pt.x)}_${Math.round(pt.y)}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ p, idx, pt, pos });
    });
  });

  const spread = [[-10, -10], [10, -10], [-10, 10], [10, 10]];
  const mySeat = myPlayer()?.seat;
  const canPickMine = Boolean(g.started && !g.winner && g.rolled && g.dice && mySeat === g.currentTurn);

  groups.forEach(items => {
    items.forEach((item, i) => {
      const off = items.length > 1 ? spread[i % spread.length] : [0, 0];
      const x = item.pt.x + off[0], y = item.pt.y + off[1];
      const r = items.length > 1 ? 12 : 15;
      const movable = canPickMine && item.p.uid === uid && canMoveToken(item.pos, g.dice);
      const color = YARD_BASES[item.p.color]?.color || COLORS[item.p.color];

      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = movable ? 4 : 3;
      ctx.strokeStyle = movable ? "#0f172a" : "#ffffff";
      ctx.stroke();

      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 12px Inter";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(item.idx + 1), x, y + 0.5);

      tokenHitAreas.push({ x, y, r: r + 7, uid: item.p.uid, index: item.idx });
    });
  });
}

canvas.addEventListener("click", e => {
  const rect = canvas.getBoundingClientRect();
  const scaleX = 720 / rect.width, scaleY = 720 / rect.height;
  const x = (e.clientX - rect.left) * scaleX, y = (e.clientY - rect.top) * scaleY;
  const hit = tokenHitAreas.slice().reverse().find(t => Math.hypot(t.x - x, t.y - y) < t.r && t.uid === uid);
  if (hit) moveToken(hit.index);
});
