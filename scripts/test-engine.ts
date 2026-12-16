// Tests for the pure table engine (supabase/functions/poker/engine.ts).
// Run from the repo root: node scripts/test-engine.ts  (Node 22.18+ runs .ts files directly)
import assert from "node:assert/strict";
import { score, cat, NAMES, seat, startHand, act, advance, showdown, potSize, BB, SB } from "../supabase/functions/poker/engine.ts";
import { idleIds, IDLE_MS, SAVE_MS } from "../supabase/functions/poker/idle.js";

let passed = 0;
const test = (name, fn) => { try { fn(); passed++; } catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; } };

// "AS KH 10D" -> cards
const SUITS = "SHDC";
const C = (txt) => txt.trim().split(/\s+/).map((t) => ({ r: { J: 11, Q: 12, K: 13, A: 14 }[t.slice(0, -1)] || +t.slice(0, -1), s: SUITS.indexOf(t.slice(-1)) }));
const hand = (txt) => NAMES[cat(score(C(txt)))];

test("hand categories", () => {
  assert.equal(hand("AS KS QS JS 10S 2D 3C"), "Straight flush");
  assert.equal(hand("9S 9H 9D 9C KS 2D 3C"), "Four of a kind");
  assert.equal(hand("10C 10H 10D 4S 4C 2D 7H"), "Full house");
  assert.equal(hand("KH JH 8H 4H 2H 3C 5D"), "Flush");
  assert.equal(hand("5C 6D 7S 8H 9C KD 2S"), "Straight");
  assert.equal(hand("QC QH QD 3C 7S 9D 2H"), "Three of a kind");
  assert.equal(hand("7C 7H JS JD 2S 4H 9C"), "Two pair");
  assert.equal(hand("7C 7H KS 9D 4S 2C 3H"), "Pair");
  assert.equal(hand("AS JD 8C 5H 2C 3D 9S"), "High card");
});

test("ace plays low in the wheel, but Q-K-A-2-3 is no straight", () => {
  assert.equal(hand("AS 2D 3C 4H 5S 9D KC"), "Straight");
  assert.equal(hand("QS KD AC 2H 3S 8D 9C"), "High card");
  assert.ok(score(C("2S 3D 4C 5H 6S 9D KC")) > score(C("AS 2D 3C 4H 5S 9D KC")), "six-high beats the wheel");
});

test("kickers and ranking order", () => {
  assert.ok(score(C("AS AD KC 7H 4S 2D 3C")) > score(C("AS AD QC 7H 4S 2D 3C")), "better kicker wins");
  assert.ok(score(C("2S 2D 2C 3H 3S 9D KC")) > score(C("AS KS QS JS 9S 2D 3C")), "full house beats flush");
  assert.equal(score(C("AS KD QC JH 9S 2D 3C")), score(C("AH KC QD JS 9H 2C 3D")), "suits never break a tie");
});

// Builds a table with one human (seat 0) and bots, and a fixed seed of chips.
function table(bots, stack = 1000) {
  const st = { code: "TEST", settings: { dif: "medium", stack }, hostId: "h", players: [seat({ id: "h", name: "Ana", bot: false, chips: stack })],
    phase: "lobby", dealerId: null, dealer: 0, sb: -1, bb: -1, cur: -1, curBet: 0, minR: BB, board: [], street: 0, show: false, winners: [], res: "", handNo: 0, deadline: null, log: [] };
  for (let i = 0; i < bots; i++) st.players.push(seat({ id: "b" + i, name: "Bot" + i, bot: true, chips: stack, tight: 1, aggr: 1, bluff: 0.05, cb: 0, semi: 0.2 }));
  return { st, sec: { deck: [], holes: {}, tokens: {} } };
}
const chips = (st) => st.players.reduce((a, p) => a + p.chips + (st.phase === "playing" ? p.total : 0), 0);

test("blinds are posted and every player gets two private cards", () => {
  const { st, sec } = table(3);
  // The button moves to seat 1, so the human is first to act and no bot has bet yet.
  st.dealerId = "h";
  startHand(st, sec);
  assert.equal(st.handNo, 1);
  const posted = st.players.map((p) => p.total).sort((a, b) => a - b);
  assert.deepEqual(posted, [0, 0, SB, BB]);
  for (const p of st.players) assert.equal(sec.holes[p.id].length, 2);
  assert.ok(!JSON.stringify(st).includes('"holes"'), "hole cards never sit in the public state");
});

test("chips are conserved over 200 hands against bots", () => {
  const { st, sec } = table(4);
  let total = chips(st);
  let type = 0, rebuys = 0;
  for (let h = 0; h < 200; h++) {
    if (st.players.filter((p) => p.chips > 0).length < 2 || st.players[0].chips <= 0) break;
    // A bot that lost everything rebuys at the next hand and keeps its seat.
    const broke = st.players.filter((p) => p.bot && p.chips <= 0).length;
    total += broke * 1000; rebuys += broke;
    startHand(st, sec);
    assert.equal(st.players.length, 5, "bots never leave");
    for (let g = 0; g < 200 && st.phase === "playing"; g++) {
      const t = ["call", "call", "raise", "fold"][type++ % 4];
      act(st, st.cur, t, st.curBet + st.minR);
      advance(st, sec);
    }
    assert.equal(st.phase, "over", "every hand finishes");
    assert.equal(chips(st), total, "no chips created or lost, apart from bot rebuys");
  }
});

test("side pot: a short all-in can only win what it covered", () => {
  const { st, sec } = table(2);
  // Ana (100) all-in; two bots with 1000 each put in 300.
  st.phase = "playing"; st.board = C("2S 7D 9C JH 5H"); st.street = 3;
  const [a, b, c] = st.players;
  Object.assign(a, { inHand: true, folded: false, total: 100, chips: 0, allin: true });
  Object.assign(b, { inHand: true, folded: false, total: 300, chips: 700 });
  Object.assign(c, { inHand: true, folded: false, total: 300, chips: 700 });
  sec.holes = { h: C("AS AD"), b0: C("KS KH"), b1: C("3C 4C") };
  showdown(st, sec);
  assert.equal(a.chips, 300, "main pot: 3 × 100");
  assert.equal(b.chips, 700 + 400, "side pot: 2 × 200 to the best remaining hand");
  assert.equal(c.chips, 700);
  assert.equal(potSize(st), 700, "totals stay as contributed; the pot was paid out once");
});

test("a split pot shares the chips", () => {
  const { st, sec } = table(1);
  st.phase = "playing"; st.board = C("AS KD QC JH 10S"); st.street = 3;
  const [a, b] = st.players;
  Object.assign(a, { inHand: true, folded: false, total: 200, chips: 800 });
  Object.assign(b, { inHand: true, folded: false, total: 200, chips: 800 });
  sec.holes = { h: C("2C 3D"), b0: C("4H 5S") };
  showdown(st, sec);
  assert.equal(a.chips, 1000);
  assert.equal(b.chips, 1000);
});

test("a check facing a bet is refused", () => {
  const { st, sec } = table(1);
  startHand(st, sec);
  if (st.phase !== "playing") return;
  const p = st.players[st.cur];
  if (st.curBet > p.bet) assert.throws(() => act(st, st.cur, "check"), /can't check/);
});

test("a seat is idle after three quiet minutes; bots and leavers are ignored", () => {
  const players = [{ id: "a" }, { id: "b" }, { id: "c", bot: true }, { id: "d", left: true }];
  const seen = { a: 0, b: 1, c: 0, d: 0 };
  assert.deepEqual(idleIds({ players }, seen, IDLE_MS + SAVE_MS), ["a"]);
});

test("an idle seat keeps its place while it has cards to play for", () => {
  const seen = { a: 0 }, late = IDLE_MS + SAVE_MS;
  const poker = { phase: "playing", players: [{ id: "a", inHand: true }] };
  assert.deepEqual(idleIds(poker, seen, late), []);
  poker.players[0].folded = true;
  assert.deepEqual(idleIds(poker, seen, late), ["a"]);
  assert.deepEqual(idleIds({ game: "blackjack", phase: "playing", players: [{ id: "a", hands: [{}] }] }, seen, late), []);
});

console.log(`${passed} tests passed${process.exitCode ? ", some failed" : ""}`);
