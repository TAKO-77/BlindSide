// @ts-nocheck
// BlindSide dealer: the only place that sees the deck and everyone's hole cards.
// Clients call it with { action, room, token, ... } and read public table state from `rooms` via Realtime.
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const SB = 10, BB = 20, TURN_MS = 30000, NEXT_MS = 6000, MAX_SEATS = 9, LOG_MAX = 40;
const NAMES = ["High card", "Pair", "Two pair", "Three of a kind", "Straight", "Flush", "Full house", "Four of a kind", "Straight flush"];
const SU = ["♠", "♥", "♦", "♣"], RN = { 10: "10", 11: "J", 12: "Q", 13: "K", 14: "A" };
const DIFF = {
  easy: { tight: 0.72, aggr: 0.35, bluff: 0.02, cb: 0.12, semi: 0 },
  medium: { tight: 1.15, aggr: 0.9, bluff: 0.05, cb: 0, semi: 0.2 },
  hard: { tight: 1, aggr: 1.6, bluff: 0.12, cb: 0.02, semi: 0.5 },
};
const BOT_NAMES = ["Maya", "Leo", "Kai", "Theo", "Nina", "Omar", "Iris", "Jonas", "Lena", "Ravi", "Sofia", "Hugo"];

class HttpError extends Error { constructor(public status: number, msg: string) { super(msg); } }
const fail = (msg, status = 400) => { throw new HttpError(status, msg); };

// ---------- cards ----------
const rnd = (n) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
const cs = (c) => (RN[c.r] || String(c.r)) + SU[c.s];
function newDeck() {
  const d = [];
  for (let r = 2; r <= 14; r++) for (let s = 0; s < 4; s++) d.push({ r, s });
  for (let i = d.length - 1; i > 0; i--) { const j = rnd(i + 1); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}
function straightHi(ranks) {
  const h = Array(15).fill(false); for (const r of ranks) h[r] = true; if (h[14]) h[1] = true;
  for (let t = 14; t >= 5; t--) { let ok = true; for (let k = 0; k < 5; k++) if (!h[t - k]) { ok = false; break; } if (ok) return t; }
  return 0;
}
function score(cards) {
  const cnt = Array(15).fill(0), sc = [[], [], [], []];
  for (const c of cards) { cnt[c.r]++; sc[c.s].push(c.r); }
  const enc = (c, ks) => { let v = c; for (let i = 0; i < 5; i++) v = v * 16 + (ks[i] || 0); return v; };
  const kick = (ex, n) => { const o = []; for (let r = 14; r >= 2 && o.length < n; r--) if (cnt[r] && !ex.includes(r)) o.push(r); return o; };
  const fl = sc.find((a) => a.length >= 5);
  if (fl) { const h = straightHi(fl); if (h) return enc(8, [h]); }
  const g = []; for (let r = 14; r >= 2; r--) if (cnt[r]) g.push([cnt[r], r]);
  g.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  if (g[0][0] === 4) return enc(7, [g[0][1], ...kick([g[0][1]], 1)]);
  if (g[0][0] === 3) { const p2 = g.slice(1).filter((x) => x[0] >= 2).map((x) => x[1]); if (p2.length) return enc(6, [g[0][1], Math.max(...p2)]); }
  if (fl) return enc(5, fl.slice().sort((a, b) => b - a));
  const s = straightHi(g.map((x) => x[1])); if (s) return enc(4, [s]);
  if (g[0][0] === 3) return enc(3, [g[0][1], ...kick([g[0][1]], 2)]);
  if (g[0][0] === 2 && g[1] && g[1][0] === 2) return enc(2, [g[0][1], g[1][1], ...kick([g[0][1], g[1][1]], 1)]);
  if (g[0][0] === 2) return enc(1, [g[0][1], ...kick([g[0][1]], 3)]);
  return enc(0, kick([], 5));
}
const cat = (v) => Math.floor(v / 16 ** 5);
function equity(hole, board, n, it) {
  const used = new Set([...hole, ...board].map((c) => c.r * 4 + c.s)), rest = [];
  for (let r = 2; r <= 14; r++) for (let s = 0; s < 4; s++) if (!used.has(r * 4 + s)) rest.push({ r, s });
  const need = n * 2 + 5 - board.length; let eq = 0;
  for (let k = 0; k < it; k++) {
    for (let i = 0; i < need; i++) { const j = i + Math.floor(Math.random() * (rest.length - i)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
    const b = board.concat(rest.slice(n * 2, need)), me = score(hole.concat(b)); let ties = 0, lost = false;
    for (let o = 0; o < n; o++) { const v = score([rest[2 * o], rest[2 * o + 1], ...b]); if (v > me) { lost = true; break; } if (v === me) ties++; }
    if (!lost) eq += 1 / (ties + 1);
  }
  return eq / it;
}
function hasDraw(hole, board) {
  if (board.length < 3 || board.length > 4) return false;
  const all = hole.concat(board), c = cat(score(all));
  if (c < 5) for (let s = 0; s < 4; s++) if (all.filter((x) => x.s === s).length === 4 && hole.some((x) => x.s === s)) return true;
  if (c < 4) { const rk = all.map((x) => x.r); for (let r = 2; r <= 14; r++) if (!rk.includes(r) && straightHi([...rk, r])) return true; }
  return false;
}

// ---------- table engine (st = public state, sec = secrets) ----------
const N = (st) => st.players.length;
const inPlay = (p) => p.inHand && !p.folded;
const canAct = (p) => p.inHand && !p.folded && !p.allin;
const potSize = (st) => st.players.reduce((a, p) => a + p.total, 0);
const log = (st, t) => { st.log.unshift(t); st.log.length = Math.min(st.log.length, LOG_MAX); };
function put(p, a) { a = Math.max(0, Math.min(a, p.chips)); p.chips -= a; p.bet += a; p.total += a; if (p.chips === 0) p.allin = true; }
function nextAct(st, i) { for (let k = 1; k <= N(st); k++) { const j = (i + k) % N(st); if (canAct(st.players[j])) return j; } return i; }
function nextDealt(st, i) { for (let k = 1; k <= N(st); k++) { const j = (i + k) % N(st); if (st.players[j].inHand) return j; } return i; }
function mkBot(st) {
  const used = new Set(st.players.map((p) => p.name)), d = DIFF[st.settings.dif] || DIFF.easy, j = () => 0.88 + Math.random() * 0.24;
  return seat({ id: crypto.randomUUID(), name: BOT_NAMES.find((n) => !used.has(n)) || "Bot " + st.players.length, bot: true, chips: st.settings.stack,
    tight: d.tight * j(), aggr: d.aggr * j(), bluff: d.bluff, cb: d.cb, semi: d.semi });
}
const seat = (p) => ({ chips: 0, bet: 0, total: 0, folded: false, allin: false, acted: false, inHand: false, tag: "", tk: "", shown: null, left: false, out: false, ...p });

function startHand(st, sec) {
  // Seats change only between hands.
  st.players = st.players.filter((p) => !p.left && !(p.bot && p.chips <= 0));
  for (const p of st.players) if (!p.bot && p.chips <= 0) p.out = true;
  if (!st.players.some((p) => p.id === st.hostId)) st.hostId = (st.players.find((p) => !p.bot) || {}).id || null;
  const ready = st.players.filter((p) => !p.out && p.chips > 0);
  if (ready.length < 2 || !st.players.some((p) => !p.bot && !p.out)) {
    st.phase = "lobby"; st.res = "Waiting for at least two players with chips."; st.deadline = null; return;
  }
  for (const p of st.players) Object.assign(p, { bet: 0, total: 0, folded: !(!p.out && p.chips > 0), allin: false, acted: false, inHand: !p.out && p.chips > 0, tag: "", tk: "", shown: null });
  sec.deck = newDeck(); sec.holes = {};
  let d = st.players.findIndex((p) => p.id === st.dealerId);
  d = nextDealt(st, d < 0 ? rnd(N(st)) : d);
  st.dealerId = st.players[d].id; st.dealer = d;
  const sb = ready.length === 2 ? d : nextDealt(st, d), bb = nextDealt(st, sb);
  st.sb = sb; st.bb = bb; st.handNo++;
  Object.assign(st, { phase: "playing", board: [], street: 0, show: false, winners: [], res: "", minR: BB });
  log(st, `Hand #${st.handNo} begins`);
  put(st.players[sb], SB); st.players[sb].tag = "Blind";
  put(st.players[bb], BB); st.players[bb].tag = "Blind";
  st.curBet = Math.max(...st.players.map((p) => p.bet));
  for (let k = 0; k < 2; k++) for (let i = 0; i < N(st); i++) {
    const p = st.players[(sb + i) % N(st)]; if (!p.inHand) continue;
    (sec.holes[p.id] = sec.holes[p.id] || []).push(sec.deck.pop());
  }
  st.cur = nextAct(st, bb);
  advance(st, sec);
}
function roundDone(st) {
  const a = st.players.filter(canAct);
  if (!a.length) return true;
  if (a.length === 1 && a[0].bet >= st.curBet) return true;
  return a.every((p) => p.acted && p.bet === st.curBet);
}
function nextStreet(st, sec) {
  for (const p of st.players) { p.bet = 0; p.acted = false; if (canAct(p)) { p.tag = ""; p.tk = ""; } }
  st.curBet = 0; st.minR = BB; st.street++;
  if (st.street > 3) return showdown(st, sec);
  sec.deck.pop();
  for (let k = 0; k < (st.street === 1 ? 3 : 1); k++) st.board.push(sec.deck.pop());
  log(st, `${["", "Flop", "Turn", "River"][st.street]}: ${st.board.map(cs).join(" ")}`);
  st.cur = nextAct(st, st.dealer);
}
function act(st, i, type, to) {
  const p = st.players[i], toCall = st.curBet - p.bet;
  if (type === "call" && toCall <= 0) type = "check";
  if (type === "check" && toCall > 0) fail("You can't check, there is a bet to call.");
  if (type === "raise" && Math.min(to, p.bet + p.chips) <= st.curBet) type = "call";
  let m, t, k = "";
  if (type === "fold") { p.folded = true; m = "folds"; t = "Fold"; k = "f"; }
  else if (type === "check") { m = "checks"; t = "Check"; }
  else if (type === "call") { const c = Math.min(toCall, p.chips); put(p, c); m = p.allin ? `calls all-in ${c}` : `calls ${c}`; t = p.allin ? "All-in" : "Call"; }
  else if (type === "raise") {
    const wasBet = st.curBet === 0, maxTo = p.bet + p.chips;
    to = Math.min(Math.round(Number(to) || 0), maxTo);
    if (to < st.curBet + st.minR && to < maxTo) fail(`Minimum raise is to ${st.curBet + st.minR}.`);
    put(p, to - p.bet);
    const inc = p.bet - st.curBet; if (inc >= st.minR) st.minR = inc; st.curBet = p.bet;
    for (const q of st.players) if (q !== p) q.acted = false;
    m = (wasBet ? `bets ${p.bet}` : `raises to ${p.bet}`) + (p.allin ? " (all-in)" : ""); t = p.allin ? "All-in" : wasBet ? "Bet" : "Raise"; k = "r";
  } else fail("Unknown action.");
  p.acted = true; p.tag = t; p.tk = k; log(st, `${p.name} ${m}`);
  st.cur = nextAct(st, i);
}
function botAct(st, sec, i) {
  const p = st.players[i], hole = sec.holes[p.id], n = st.players.filter((q, j) => j !== i && inPlay(q)).length;
  const e = equity(hole, st.board, n, Math.max(100, Math.round(500 / (n + 1)))), rel = e * (n + 1);
  const toCall = st.curBet - p.bet, pot = potSize(st), po = toCall / (pot + toCall), R = Math.random(), maxTo = p.bet + p.chips;
  const size = () => Math.min(maxTo, st.curBet + Math.max(st.minR, Math.round((pot * (0.45 + 0.35 * p.aggr * Math.random())) / 10) * 10));
  const strong = 1.45 * p.tight, draw = p.semi > 0 && hasDraw(hole, st.board);
  if (toCall <= 0) return (rel > strong || R < p.bluff || (draw && R < p.semi)) ? act(st, i, "raise", size()) : act(st, i, "check");
  if (rel > strong + 0.35 && R < 0.35 + 0.3 * p.aggr && maxTo > st.curBet) return act(st, i, "raise", size());
  if (draw && R < p.semi * 0.5 && maxTo > st.curBet) return act(st, i, "raise", size());
  if (e + p.cb >= po * p.tight || (toCall <= BB && rel > 0.8) || (draw && e >= po * 0.8)) return act(st, i, "call");
  if (R < p.bluff * 0.5 && maxTo > st.curBet) return act(st, i, "raise", size());
  act(st, i, "fold");
}
function endHand(st, msg, winners) {
  st.phase = "over"; st.res = msg; st.winners = winners; st.deadline = Date.now() + NEXT_MS; log(st, msg);
}
function winFold(st, w) {
  const pot = potSize(st); w.chips += pot; w.tag = "Wins " + pot; w.tk = "w";
  endHand(st, `${w.name} wins ${pot}. Everyone else folded.`, [w.id]);
}
function showdown(st, sec) {
  st.show = true;
  const lv = st.players.filter(inPlay), sc = new Map();
  for (const p of lv) { p.shown = sec.holes[p.id]; sc.set(p, score(p.shown.concat(st.board))); p.tag = NAMES[cat(sc.get(p))]; p.tk = ""; }
  const levels = [...new Set(st.players.map((p) => p.total).filter((t) => t > 0))].sort((a, b) => a - b), won = new Map(); let prev = 0;
  for (const L of levels) {
    let amt = 0; for (const p of st.players) amt += Math.max(0, Math.min(p.total, L) - prev); prev = L;
    let el = lv.filter((p) => p.total >= L); if (!el.length) el = [lv.slice().sort((a, b) => b.total - a.total)[0]];
    const best = Math.max(...el.map((p) => sc.get(p))), ws = el.filter((p) => sc.get(p) === best), sh = Math.floor(amt / ws.length);
    ws.forEach((p, k) => won.set(p, (won.get(p) || 0) + sh + (k === 0 ? amt - sh * ws.length : 0)));
  }
  for (const p of lv) log(st, `${p.name} shows ${p.shown.map(cs).join(" ")}: ${NAMES[cat(sc.get(p))]}`);
  const msg = [...won].map(([p, v]) => { p.chips += v; p.tag = "Wins " + v; p.tk = "w"; return `${p.name} wins ${v} with ${NAMES[cat(sc.get(p))].toLowerCase()}`; });
  endHand(st, msg.join(". ") + ".", [...won.keys()].map((p) => p.id));
}
// Run the hand forward until a human has to act or the hand ends.
function advance(st, sec) {
  for (let guard = 0; guard < 400 && st.phase === "playing"; guard++) {
    const live = st.players.filter(inPlay);
    if (live.length === 1) return winFold(st, live[0]);
    if (roundDone(st)) { nextStreet(st, sec); continue; }
    const p = st.players[st.cur];
    if (p.bot) { botAct(st, sec, st.cur); continue; }
    st.deadline = Date.now() + TURN_MS; return;
  }
}

// ---------- storage ----------
async function sha(t) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function roomCode() { const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; let s = ""; for (let i = 0; i < 5; i++) s += A[rnd(A.length)]; return s; }
const cleanName = (n) => (String(n || "").replace(/[^\p{L}\p{N} _.-]/gu, "").trim().slice(0, 16)) || "Player";
async function load(room) {
  const { data, error } = await db.rpc("load_room", { p_id: String(room || "").toUpperCase() });
  if (error) fail(error.message, 500);
  if (!data) fail("Room not found.", 404);
  return data;
}
async function mutate(room, fn) {
  for (let tries = 0; tries < 5; tries++) {
    const { state: st, secret: sec, version } = await load(room);
    const out = await fn(st, sec);
    const { data: ok, error } = await db.rpc("save_room", { p_id: st.code, p_version: version, p_state: st, p_secret: sec });
    if (error) fail(error.message, 500);
    if (ok) return { st, sec, out };
  }
  fail("The table is busy, try again.", 409);
}
async function who(st, sec, token) {
  if (!token) fail("Missing token.", 401);
  const h = await sha(token), id = Object.keys(sec.tokens).find((k) => sec.tokens[k] === h);
  const i = st.players.findIndex((p) => p.id === id);
  if (i < 0) fail("You are not at this table.", 403);
  return i;
}
const isHost = (st, i) => st.players[i].id === st.hostId;

// ---------- actions ----------
async function handle(b) {
  const a = b.action;
  if (a === "create") {
    await db.from("rooms").delete().lt("updated_at", new Date(Date.now() - 2 * 864e5).toISOString());
    const dif = DIFF[b.dif] ? b.dif : "easy", stack = [1000, 2000, 5000].includes(+b.stack) ? +b.stack : 1000;
    const bots = Math.max(0, Math.min(MAX_SEATS - 1, +b.bots || 0));
    const id = crypto.randomUUID(), token = crypto.randomUUID();
    const st = { code: "", settings: { dif, stack }, hostId: id, players: [seat({ id, name: cleanName(b.name), bot: false, chips: stack })],
      phase: "lobby", dealerId: null, dealer: 0, sb: -1, bb: -1, cur: -1, curBet: 0, minR: BB, board: [], street: 0, show: false,
      winners: [], res: "", handNo: 0, deadline: null, log: [] };
    for (let k = 0; k < bots; k++) st.players.push(mkBot(st));
    for (let tries = 0; tries < 6; tries++) {
      st.code = roomCode();
      const { error } = await db.from("rooms").insert({ id: st.code, state: st });
      if (error) { if (error.code === "23505") continue; fail(error.message, 500); }
      const { error: e2 } = await db.from("room_secrets").insert({ room_id: st.code, tokens: { [id]: await sha(token) } });
      if (e2) fail(e2.message, 500);
      return { room: st.code, playerId: id, token, state: st };
    }
    fail("Could not create a room, try again.", 500);
  }
  if (a === "join") {
    const id = crypto.randomUUID(), token = crypto.randomUUID(), h = await sha(token);
    const { st } = await mutate(b.room, (st, sec) => {
      if (st.players.length >= MAX_SEATS) fail("This table is full.");
      const p = seat({ id, name: cleanName(b.name), bot: false, chips: st.settings.stack });
      if (st.players.some((q) => q.name === p.name)) p.name = (p.name + " " + (st.players.length + 1)).slice(0, 16);
      st.players.push(p); sec.tokens[id] = h;
      log(st, `${p.name} sits down` + (st.phase === "playing" ? " and plays from the next hand" : ""));
    });
    return { room: st.code, playerId: id, token, state: st };
  }
  if (a === "cards") {
    const { state: st, secret: sec } = await load(b.room);
    const i = await who(st, sec, b.token);
    return { cards: sec.holes[st.players[i].id] || [], state: st };
  }
  if (a === "tick") {
    const { st } = await mutate(b.room, (st, sec) => {
      if (!st.deadline || Date.now() < st.deadline) return;
      if (st.phase === "playing") {
        const p = st.players[st.cur]; if (!p || p.bot) return;
        act(st, st.cur, st.curBet - p.bet > 0 ? "fold" : "check"); p.tag += " (time)";
        advance(st, sec);
      } else if (st.phase === "over") startHand(st, sec);
    });
    return { state: st };
  }
  // Everything below needs a seat.
  const res = await mutate(b.room, async (st, sec) => {
    const i = await who(st, sec, b.token), me = st.players[i];
    switch (a) {
      case "start":
        if (!isHost(st, i)) fail("Only the host can start.");
        if (st.phase === "playing") fail("A hand is already running.");
        startHand(st, sec); break;
      case "next":
        if (st.phase !== "over") fail("The hand is not over yet.");
        startHand(st, sec); break;
      case "act":
        if (st.phase !== "playing" || st.cur !== i) fail("It's not your turn.");
        act(st, i, b.type, b.amount); advance(st, sec); break;
      case "add_bot":
        if (!isHost(st, i)) fail("Only the host can add bots.");
        if (st.players.length >= MAX_SEATS) fail("This table is full.");
        { const bot = mkBot(st); st.players.push(bot); log(st, `${bot.name} (bot) sits down`); } break;
      case "remove_bot": {
        if (!isHost(st, i)) fail("Only the host can remove bots.");
        const k = st.players.map((p) => p.bot && !p.left).lastIndexOf(true);
        if (k < 0) fail("There are no bots to remove.");
        if (st.phase === "playing") { st.players[k].left = true; log(st, `${st.players[k].name} leaves after this hand`); }
        else { log(st, `${st.players[k].name} leaves`); st.players.splice(k, 1); }
        break;
      }
      case "settings":
        if (!isHost(st, i)) fail("Only the host can change settings.");
        if (DIFF[b.dif]) st.settings.dif = b.dif; break;
      case "rebuy":
        if (me.chips > 0) fail("You still have chips.");
        me.chips = st.settings.stack; me.out = false; me.rebuys = (me.rebuys || 0) + 1;
        log(st, `${me.name} rebuys for ${st.settings.stack}`); break;
      case "sitout": me.out = !!b.out; break;
      case "leave":
        delete sec.tokens[me.id];
        if (st.phase === "playing") {
          // Keep the seat until the hand ends so indices (dealer, blinds, turn) stay valid.
          if (inPlay(me)) { if (st.cur === i) act(st, i, "fold"); else { me.folded = true; me.tag = "Fold"; me.tk = "f"; } }
          me.left = true; log(st, `${me.name} leaves the table`); advance(st, sec);
        } else { log(st, `${me.name} leaves the table`); st.players.splice(i, 1); }
        if (me.id === st.hostId) st.hostId = (st.players.find((p) => !p.bot && !p.left) || {}).id || null;
        break;
      default: fail("Unknown action.");
    }
    return st.players.find((p) => p.id === me.id)?.id;
  });
  const myId = res.out;
  return { state: res.st, cards: myId ? res.sec.holes[myId] || [] : [] };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    if (req.method !== "POST") fail("Use POST.", 405);
    const body = await req.json().catch(() => fail("Bad JSON."));
    const out = await handle(body);
    return new Response(JSON.stringify(out), { headers: { ...CORS, "Content-Type": "application/json" } });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (status === 500) console.error(e);
    return new Response(JSON.stringify({ error: e.message || "Server error" }), { status, headers: { ...CORS, "Content-Type": "application/json" } });
  }
});
