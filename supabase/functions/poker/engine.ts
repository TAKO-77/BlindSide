// @ts-nocheck
// BlindSide table engine: pure game rules with no I/O, shared by the Edge Function (index.ts)
// and the tests (scripts/test-engine.ts). Plain JavaScript syntax, so Node can run it directly.
// st = public table state (stored in `rooms`), sec = secrets (deck, hole cards; stored in `room_secrets`).
const SB = 10, BB = 20, TURN_MS = 30000, NEXT_MS = 6000, MAX_SEATS = 9, LOG_MAX = 40;
const NAMES = ["High card", "Pair", "Two pair", "Three of a kind", "Straight", "Flush", "Full house", "Four of a kind", "Straight flush"];
const SU = ["♠", "♥", "♦", "♣"], RN = { 10: "10", 11: "J", 12: "Q", 13: "K", 14: "A" };
const DIFF = {
  easy: { tight: 0.72, aggr: 0.35, bluff: 0.02, cb: 0.12, semi: 0 },
  medium: { tight: 1.15, aggr: 0.9, bluff: 0.05, cb: 0, semi: 0.2 },
  hard: { tight: 1, aggr: 1.6, bluff: 0.12, cb: 0.02, semi: 0.5 },
};
const BOT_NAMES = ["Maya", "Leo", "Kai", "Theo", "Nina", "Omar", "Iris", "Jonas", "Lena", "Ravi", "Sofia", "Hugo"];

export class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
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
  st.players = st.players.filter((p) => !p.left);
  // A bot that lost everything rebuys and keeps its seat.
  for (const p of st.players) if (p.bot && p.chips <= 0) { p.chips = st.settings.stack; log(st, `${p.name} rebuys ${p.chips}`); }
  for (const p of st.players) if (!p.bot && p.chips <= 0) p.out = true;
  if (!st.players.some((p) => p.id === st.hostId)) st.hostId = (st.players.find((p) => !p.bot) || {}).id || null;
  const ready = st.players.filter((p) => !p.out && p.chips > 0);
  if (ready.length < 2 || !st.players.some((p) => !p.bot && !p.out)) {
    st.phase = "lobby"; st.res = "Waiting for at least two players with chips."; st.deadline = null; return;
  }
  for (const p of st.players) Object.assign(p, { start: p.chips, bet: 0, total: 0, folded: !(!p.out && p.chips > 0), allin: false, acted: false, inHand: !p.out && p.chips > 0, tag: "", tk: "", shown: null });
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
  const levels = [...new Set(st.players.map((p) => p.total).filter((t) => t > 0))].sort((a, b) => a - b), won = new Map(), back = new Map(); let prev = 0;
  for (const L of levels) {
    let amt = 0; for (const p of st.players) amt += Math.max(0, Math.min(p.total, L) - prev); prev = L;
    let el = lv.filter((p) => p.total >= L); if (!el.length) el = [lv.slice().sort((a, b) => b.total - a.total)[0]];
    if (el.length === 1 && st.players.filter((p) => p.total >= L).length === 1) { back.set(el[0], (back.get(el[0]) || 0) + amt); continue; }
    const best = Math.max(...el.map((p) => sc.get(p))), ws = el.filter((p) => sc.get(p) === best), sh = Math.floor(amt / ws.length);
    ws.forEach((p, k) => won.set(p, (won.get(p) || 0) + sh + (k === 0 ? amt - sh * ws.length : 0)));
  }
  for (const p of lv) log(st, `${p.name} shows ${p.shown.map(cs).join(" ")}: ${NAMES[cat(sc.get(p))]}`);
  const msg = [...won].map(([p, v]) => { p.chips += v; p.tag = "Wins " + v; p.tk = "w"; return `${p.name} wins ${v} with ${NAMES[cat(sc.get(p))].toLowerCase()}`; });
  for (const [p, v] of back) { p.chips += v; if (!won.has(p)) { p.tag = "Back " + v; p.tk = ""; } msg.push(`${p.name} gets back ${v} uncalled`); }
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

export {
  SB, BB, TURN_MS, NEXT_MS, MAX_SEATS, LOG_MAX, NAMES, SU, RN, DIFF, BOT_NAMES, fail, rnd, cs, newDeck, straightHi, score, cat, equity, hasDraw, N, inPlay, canAct, potSize, log, put, nextAct, nextDealt, mkBot, seat, startHand, roundDone, nextStreet, act, botAct, endHand, winFold, showdown, advance,
};
