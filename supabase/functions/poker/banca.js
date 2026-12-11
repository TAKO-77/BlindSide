// BlindSide French Bank (Banca Francesa) engine: pure rules with no I/O.
// Used three ways: by the Edge Function for online tables, by index.html for solo play,
// and by scripts/test-banca.ts. Plain JavaScript so browsers, Deno and Node all load it.
//
// Rules: three dice are thrown until the total decides. 5, 6 or 7 is Small and 14, 15 or 16 is Big,
// both paying 1:1. Three aces (total 3) pays 61:1 and beats Small and Big. Any other total is thrown again.
//
// Solo plays one round at a time (betting, then every throw at once). Online rooms never stop: one throw
// per tick, and a bet waits in `next` until the round in progress has decided.

export const MIN_BET = 10, BET_MS = 20000, NEXT_MS = 9000, THROW_MS = 3500, RESULT_MS = 4000;
export const MAX_SEATS = 7, LOG_MAX = 40, HISTORY_MAX = 50;
export const SPOTS = ["small", "aces", "big"];
export const MAX_BETS = { small: 5000, aces: 500, big: 5000 };
export const PAYS = { small: 1, aces: 61, big: 1 };
export const NAMES = { small: "Small", aces: "Aces", big: "Big" };

const fail = (msg, status = 400) => { const e = new Error(msg); e.status = status; throw e; };
const rollDie = () => { const a = new Uint32Array(1); do crypto.getRandomValues(a); while (a[0] >= 4294967292); return (a[0] % 6) + 1; };
const nf = (n) => Math.round(n).toLocaleString("en-US");
const log = (st, t) => { st.log.unshift(t); st.log.length = Math.min(st.log.length, LOG_MAX); };

// The spot a throw decides, or null when the dice are thrown again.
export function outcome(dice) {
  const t = dice[0] + dice[1] + dice[2];
  if (t === 3) return "aces";
  if (t >= 5 && t <= 7) return "small";
  if (t >= 14 && t <= 16) return "big";
  return null;
}
export const noBets = () => ({ small: 0, aces: 0, big: 0 });
export const staked = (p) => SPOTS.reduce((a, k) => a + p.bets[k], 0);

export const seat = (p) => ({ chips: 0, net: 0, out: false, left: false, ...p, bets: noBets(), next: noBets() });
const sum = (b) => (b ? SPOTS.reduce((a, k) => a + b[k], 0) : 0);
// Chips that still belong to the player: the stack, a waiting bet and a bet not yet decided.
export const held = (st, p) => p.chips + sum(p.next) + (st.phase === "betting" || (st.phase === "rolling" && !st.result) ? sum(p.bets) : 0);
export const newState = (code, settings, hostId) => ({
  game: "banca", code, settings, hostId, players: [], phase: "lobby", round: 0,
  rolls: [], throws: 0, result: null, history: [], res: "", deadline: null, log: [],
});

const active = (st) => st.players.filter((p) => !p.out);

// A new round: clear the table, open betting.
export function openBetting(st, sec, now = Date.now()) {
  for (const p of st.players) {
    if (st.phase === "betting") p.chips += staked(p);
    p.bets = noBets(); p.net = 0; p.out = p.chips < MIN_BET;
  }
  st.rolls = []; st.result = null;
  if (!active(st).length) {
    st.phase = "lobby"; st.deadline = null;
    st.res = st.players.length ? "Nobody has enough chips for the minimum bet." : "";
    return;
  }
  st.phase = "betting"; st.round++; st.res = ""; st.deadline = now + BET_MS;
  log(st, `Round #${st.round}: place your bets`);
}

// Place (or change) the bets on the three spots. All zero takes them back.
export function placeBet(st, sec, i, bets, now = Date.now(), die = rollDie) {
  const p = st.players[i], live = st.phase === "rolling";
  if (!live && st.phase !== "betting") fail("Betting is closed.");
  if (!p || p.out) fail("You need more chips. Rebuy to play.");
  const next = noBets();
  for (const k of SPOTS) {
    const v = Math.round(Number(bets && bets[k]) || 0);
    if (v !== 0 && v < MIN_BET) fail(`The minimum bet is ${MIN_BET}.`);
    if (v > MAX_BETS[k]) fail(`The maximum bet on ${NAMES[k]} is ${nf(MAX_BETS[k])}.`);
    next[k] = v;
  }
  // On a running table only the waiting bet changes; the one being thrown for is locked.
  const spot = live ? "next" : "bets", total = sum(next), have = p.chips + sum(p[spot]);
  if (total > have) fail("Not enough chips for that bet.");
  p.chips = have - total; p[spot] = next;
  if (total) log(st, `${p.name} bets ${SPOTS.filter((k) => next[k]).map((k) => `${nf(next[k])} on ${NAMES[k]}`).join(", ")}`);
  if (!live && active(st).every((q) => staked(q) > 0)) roll(st, now, die);
}

// Pays every bet in play for the spot that came up.
function settle(st, result) {
  st.result = result;
  st.history = [result, ...st.history].slice(0, HISTORY_MAX);
  const last = st.rolls[st.rolls.length - 1], lines = [];
  log(st, `${NAMES[result]}: ${last.join(" ")} after ${st.rolls.length} throw${st.rolls.length > 1 ? "s" : ""}`);
  for (const p of st.players) {
    const bet = staked(p);
    p.net = 0;
    if (!bet) continue;
    const pay = p.bets[result] * (PAYS[result] + 1);
    p.chips += pay; p.net = pay - bet;
    lines.push(p.net > 0 ? `${p.name} wins ${nf(p.net)}` : p.net < 0 ? `${p.name} loses ${nf(-p.net)}` : `${p.name} breaks even`);
  }
  st.res = [NAMES[result], ...lines].join(". ") + ".";
  log(st, st.res);
}

// Opens an online table that keeps throwing from here on.
export function start(st, sec, now = Date.now()) {
  for (const p of st.players) {
    p.chips = held(st, p);
    p.bets = noBets(); p.next = noBets(); p.net = 0; p.out = p.chips < MIN_BET;
  }
  Object.assign(st, { phase: "rolling", round: (st.round || 0) + 1, rolls: [], result: null, res: "", deadline: now + RESULT_MS });
}

// One throw on a running table. The first throw of a round takes the waiting bets in.
export function throwOnce(st, now = Date.now(), die = rollDie) {
  if (st.result) { st.round++; st.rolls = []; st.result = null; st.res = ""; }
  if (!st.rolls.length) for (const p of st.players) {
    p.bets = p.next || noBets(); p.next = noBets(); p.net = 0;
    p.out = !staked(p) && p.chips < MIN_BET;
  }
  const dice = [die(), die(), die()], result = outcome(dice);
  st.rolls.push(dice); st.throws = (st.throws || 0) + 1;
  if (result) {
    settle(st, result);
    for (const p of st.players) p.out = p.chips + sum(p.next) < MIN_BET;
  }
  st.deadline = now + (result ? RESULT_MS : THROW_MS);
}

// Throws until the dice decide, then pays the table.
export function roll(st, now = Date.now(), die = rollDie) {
  if (!st.players.some((p) => staked(p) > 0)) {
    st.phase = "lobby"; st.deadline = null; st.res = "Nobody placed a bet.";
    return;
  }
  st.rolls = [];
  let result = null;
  while (!result) {
    const dice = [die(), die(), die()];
    st.rolls.push(dice);
    result = outcome(dice);
  }
  settle(st, result);
  st.phase = "over"; st.deadline = now + NEXT_MS;
}

// Runs whatever a deadline was waiting for. Returns true if something happened.
export function tick(st, sec, now = Date.now(), die = rollDie) {
  if (!st.deadline || now < st.deadline) return false;
  if (st.phase === "rolling") throwOnce(st, now, die);
  else if (st.phase === "betting") roll(st, now, die);
  else if (st.phase === "over") openBetting(st, sec, now);
  else return false;
  return true;
}

// A player leaves. Returns the chips to give back, including bets not decided yet.
export function leave(st, sec, i, now = Date.now(), die = rollDie) {
  const p = st.players[i], pay = held(st, p);
  p.chips = 0; p.bets = noBets(); p.next = noBets();
  log(st, `${p.name} leaves the table`);
  st.players.splice(i, 1);
  if (st.hostId === p.id) st.hostId = (st.players[0] || {}).id || null;
  if (st.phase === "betting") {
    if (!active(st).length) { st.phase = "lobby"; st.deadline = null; }
    else if (active(st).every((q) => staked(q) > 0)) roll(st, now, die);
  }
  if (st.phase === "rolling" && !st.players.length) { st.phase = "lobby"; st.deadline = null; }
  return pay;
}

// One player's result for the round, in the shape the profile stats expect.
export const roundStats = (p) => ({
  hands: 1, won: p.net > 0 ? 1 : 0, lost: p.net < 0 ? 1 : 0, push: p.net === 0 ? 1 : 0, net: p.net, best: Math.max(0, p.net),
});
