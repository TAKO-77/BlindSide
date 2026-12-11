// BlindSide roulette engine: pure rules with no I/O.
// Used three ways: by the Edge Function for online tables, by index.html for solo play,
// and by scripts/test-roulette.ts. Plain JavaScript so browsers, Deno and Node all load it.
//
// Rules: European wheel, one zero. A bet covering n numbers pays 36/n - 1 to 1, and zero beats
// every bet that does not cover it.
//
// A round is betting, then one spin. Online the table keeps going: the wheel spins when everyone has
// bet or when the clock runs out, and the next round opens on its own.

export const MIN_BET = 10, BET_MS = 30000, NEXT_MS = 11000;
export const MAX_SEATS = 7, LOG_MAX = 40, HISTORY_MAX = 50;
export const MAX_INSIDE = 500, MAX_OUTSIDE = 5000;
// Pockets in wheel order.
export const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export const color = (n) => (n === 0 ? "green" : RED.has(n) ? "red" : "black");

// Every bet on the table. Inside bets are named by their numbers ("17", "1-2-4-5"), outside bets by name.
// at: where the chips sit, as [along the streets (zero is -1 to 0), across them (1, 2, 3 rows)].
export const BETS = {};
const inside = (nums, at, name) => { BETS[nums.join("-")] = { nums, at, name, inside: true }; };
inside([0], [-0.5, 1.5], "0");
for (let n = 1; n <= 36; n++) {
  const s = Math.floor((n - 1) / 3), r = (n - 1) % 3;
  inside([n], [s + 0.5, r + 0.5], String(n));
  if (r < 2) inside([n, n + 1], [s + 0.5, r + 1], `Split ${n}/${n + 1}`);
  if (s < 11) inside([n, n + 3], [s + 1, r + 0.5], `Split ${n}/${n + 3}`);
  if (r < 2 && s < 11) inside([n, n + 1, n + 3, n + 4], [s + 1, r + 1], `Corner ${n}/${n + 1}/${n + 3}/${n + 4}`);
  if (r === 0) inside([n, n + 1, n + 2], [s + 0.5, 0], `Street ${n} to ${n + 2}`);
  if (r === 0 && s < 11) inside([n, n + 1, n + 2, n + 3, n + 4, n + 5], [s + 1, 0], `Line ${n} to ${n + 5}`);
}
for (let n = 1; n <= 3; n++) inside([0, n], [0, n - 0.5], `Split 0/${n}`);
inside([0, 1, 2], [0, 1], "Trio 0/1/2");
inside([0, 2, 3], [0, 2], "Trio 0/2/3");
inside([0, 1, 2, 3], [0, 0], "First four");

const numbers = Array.from({ length: 36 }, (_, i) => i + 1);
// box: the area on the cloth, as [along from, across from, along to, across to].
const outside = (key, name, label, test, box) => {
  BETS[key] = { nums: numbers.filter(test), name, label, box, at: [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2], inside: false };
};
for (let k = 1; k <= 3; k++) outside(`col${k}`, `Column ${k}`, "2 to 1", (n) => (n - 1) % 3 === k - 1, [12, k - 1, 13, k]);
["1st 12", "2nd 12", "3rd 12"].forEach((label, d) => outside(`doz${d + 1}`, label, label, (n) => Math.ceil(n / 12) === d + 1, [d * 4, -0.8, d * 4 + 4, 0]));
[
  ["low", "1 to 18", "1-18", (n) => n <= 18], ["even", "Even", "EVEN", (n) => n % 2 === 0], ["red", "Red", "RED", (n) => RED.has(n)],
  ["black", "Black", "BLACK", (n) => !RED.has(n)], ["odd", "Odd", "ODD", (n) => n % 2 === 1], ["high", "19 to 36", "19-36", (n) => n > 18],
].forEach(([key, name, label, test], j) => outside(key, name, label, test, [j * 2, -1.6, j * 2 + 2, -0.8]));

export const pays = (key) => 36 / BETS[key].nums.length - 1;
export const maxBet = (key) => (BETS[key].inside ? MAX_INSIDE : MAX_OUTSIDE);

const fail = (msg, status = 400) => { const e = new Error(msg); e.status = status; throw e; };
// 4294967264 is the largest multiple of 37 under 2^32, so every pocket is equally likely.
const spinWheel = () => { const a = new Uint32Array(1); do crypto.getRandomValues(a); while (a[0] >= 4294967264); return a[0] % 37; };
const nf = (n) => Math.round(n).toLocaleString("en-US");
const log = (st, t) => { st.log.unshift(t); st.log.length = Math.min(st.log.length, LOG_MAX); };

export const noBets = () => ({});
export const staked = (p) => Object.values(p.bets).reduce((a, v) => a + v, 0);
export const seat = (p) => ({ chips: 0, net: 0, out: false, left: false, ...p, bets: noBets() });
// Chips that still belong to the player: the stack and a bet the wheel has not decided.
export const held = (st, p) => p.chips + (st.phase === "betting" ? staked(p) : 0);
export const newState = (code, settings, hostId) => ({
  game: "roulette", code, settings, hostId, players: [], phase: "lobby", round: 0,
  result: null, history: [], res: "", deadline: null, log: [],
});

const active = (st) => st.players.filter((p) => !p.out);
const allIn = (st) => active(st).every((p) => staked(p) > 0);

// A new round: clear the table, open betting.
export function openBetting(st, sec, now = Date.now()) {
  for (const p of st.players) {
    p.chips = held(st, p);
    p.bets = noBets(); p.net = 0; p.out = p.chips < MIN_BET;
  }
  st.result = null;
  if (!active(st).length) {
    st.phase = "lobby"; st.deadline = null;
    st.res = st.players.length ? "Nobody has enough chips for the minimum bet." : "";
    return;
  }
  st.phase = "betting"; st.round++; st.res = ""; st.deadline = now + BET_MS;
  log(st, `Round #${st.round}: place your bets`);
}
export const start = openBetting;

// Place (or change) all of a seat's bets: { betKey: amount }. An empty object takes them back.
export function placeBet(st, sec, i, bets, now = Date.now(), pick = spinWheel) {
  const p = st.players[i];
  if (st.phase !== "betting") fail("Betting is closed.");
  if (!p || p.out) fail("You need more chips. Rebuy to play.");
  const next = noBets();
  for (const [k, raw] of Object.entries(bets && typeof bets === "object" ? bets : {})) {
    if (!Object.hasOwn(BETS, k)) fail("Unknown bet.");
    const v = Math.round(Number(raw) || 0);
    if (v === 0) continue;
    if (v < MIN_BET) fail(`The minimum bet is ${MIN_BET}.`);
    if (v > maxBet(k)) fail(`The maximum bet on ${BETS[k].name} is ${nf(maxBet(k))}.`);
    next[k] = v;
  }
  const total = staked({ bets: next }), have = p.chips + staked(p);
  if (total > have) fail("Not enough chips for that bet.");
  p.chips = have - total; p.bets = next;
  if (total) log(st, `${p.name} bets ${nf(total)}`);
  if (total && allIn(st)) spin(st, now, pick);
}

// Spins the wheel and pays every bet that covers the number.
export function spin(st, now = Date.now(), pick = spinWheel) {
  const n = pick(), lines = [];
  st.result = n;
  st.history = [n, ...st.history].slice(0, HISTORY_MAX);
  for (const p of st.players) {
    const bet = staked(p);
    p.net = 0;
    if (!bet) continue;
    let pay = 0;
    for (const [k, v] of Object.entries(p.bets)) if (BETS[k].nums.includes(n)) pay += v * (pays(k) + 1);
    p.chips += pay; p.net = pay - bet;
    lines.push(p.net > 0 ? `${p.name} wins ${nf(p.net)}` : p.net < 0 ? `${p.name} loses ${nf(-p.net)}` : `${p.name} breaks even`);
  }
  st.res = [`${n} ${color(n)}`, ...lines].join(". ") + ".";
  log(st, st.res);
  st.phase = "over"; st.deadline = now + NEXT_MS;
}

// Runs whatever a deadline was waiting for. Returns true if something happened.
export function tick(st, sec, now = Date.now(), pick = spinWheel) {
  if (!st.deadline || now < st.deadline) return false;
  if (st.phase === "betting") spin(st, now, pick);
  else if (st.phase === "over") openBetting(st, sec, now);
  else return false;
  return true;
}

// A player leaves. Returns the chips to give back, including bets not decided yet.
export function leave(st, sec, i, now = Date.now(), pick = spinWheel) {
  const p = st.players[i], pay = held(st, p);
  p.chips = 0; p.bets = noBets();
  log(st, `${p.name} leaves the table`);
  st.players.splice(i, 1);
  if (st.hostId === p.id) st.hostId = (st.players[0] || {}).id || null;
  if (st.phase === "betting") {
    if (!active(st).length) { st.phase = "lobby"; st.deadline = null; }
    else if (allIn(st)) spin(st, now, pick);
  }
  return pay;
}

// One player's result for the round, in the shape the profile stats expect.
export const roundStats = (p) => ({
  hands: 1, won: p.net > 0 ? 1 : 0, lost: p.net < 0 ? 1 : 0, push: p.net === 0 ? 1 : 0, net: p.net, best: Math.max(0, p.net),
});
