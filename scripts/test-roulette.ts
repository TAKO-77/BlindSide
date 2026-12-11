// Tests for the roulette engine (supabase/functions/poker/roulette.js).
// Run from the repo root: node scripts/test-roulette.ts
import assert from "node:assert/strict";
import * as R from "../supabase/functions/poker/roulette.js";

let passed = 0;
const test = (name, fn) => { try { fn(); passed++; } catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; } };

function table(players, chips = 1000) {
  const st = R.newState("TEST", { stack: chips }, "p0");
  st.players = Array.from({ length: players }, (_, i) => R.seat({ id: "p" + i, name: "P" + i, chips }));
  R.openBetting(st, {}, 0);
  return st;
}
const lands = (n) => () => n;

test("the table has every European bet", () => {
  const count = {};
  for (const [k, b] of Object.entries(R.BETS)) count[b.inside ? b.nums.length : k.replace(/\d/g, "")] = (count[b.inside ? b.nums.length : k.replace(/\d/g, "")] || 0) + 1;
  assert.deepEqual(count, { 1: 37, 2: 60, 3: 14, 4: 23, 6: 11, col: 3, doz: 3, low: 1, high: 1, even: 1, odd: 1, red: 1, black: 1 });
  assert.equal(new Set(R.WHEEL).size, 37);
});

test("every bet returns 36 in 37 over the whole wheel", () => {
  for (const [k, b] of Object.entries(R.BETS)) assert.equal(b.nums.length * (R.pays(k) + 1), 36, k);
});

test("a straight number pays 35 to 1 and zero beats the outside bets", () => {
  let st = table(1);
  R.placeBet(st, {}, 0, { 17: 10 }, 0, lands(17));
  assert.equal(st.players[0].chips, 1350);
  assert.equal(st.players[0].net, 350);
  st = table(1);
  R.placeBet(st, {}, 0, { red: 100, even: 100, low: 100, col3: 100, "0-1-2-3": 10 }, 0, lands(0));
  assert.equal(st.players[0].net, -400 + 80);
});

test("several bets are paid together", () => {
  const st = table(1);
  R.placeBet(st, {}, 0, { "1-2-4-5": 10, doz1: 100, red: 100, black: 50 }, 0, lands(5));
  assert.equal(st.players[0].chips, 1000 - 260 + 90 + 300 + 200);
});

test("bets are checked", () => {
  const st = table(2, 1000), put = (bets) => () => R.placeBet(st, {}, 0, bets, 0);
  assert.throws(put({ 99: 10 }), /Unknown/);
  assert.throws(put({ "1-5": 10 }), /Unknown/);
  assert.throws(put({ constructor: 10 }), /Unknown/);
  assert.throws(put({ 17: 5 }), /minimum/);
  assert.throws(put({ 17: -50 }), /minimum/);
  assert.throws(put({ 17: 501 }), /maximum/);
  assert.throws(put({ red: 5001 }), /maximum/);
  assert.throws(put({ red: 600, black: 600 }), /Not enough/);
  assert.equal(st.players[0].chips, 1000);
  R.placeBet(st, {}, 0, { red: 600 }, 0);
  R.placeBet(st, {}, 0, { black: 1000 }, 0); // changing a bet gives the old one back first
  assert.equal(st.players[0].chips, 0);
  assert.equal(R.held(st, st.players[0]), 1000);
});

test("the wheel waits for everyone, or for the clock, then opens the next round", () => {
  const st = table(2);
  R.placeBet(st, {}, 0, { red: 100 }, 0, lands(1));
  assert.equal(st.phase, "betting");
  assert.equal(R.tick(st, {}, 1, lands(1)), false);
  assert.equal(R.tick(st, {}, R.BET_MS, lands(1)), true);
  assert.equal(st.phase, "over");
  assert.equal(st.players[0].chips, 1100);
  assert.throws(() => R.placeBet(st, {}, 0, { red: 100 }, 0), /closed/);
  R.tick(st, {}, R.BET_MS + R.NEXT_MS);
  assert.equal(st.phase, "betting");
  assert.equal(st.round, 2);
});

test("leaving returns an undecided bet once", () => {
  const st = table(2);
  R.placeBet(st, {}, 0, { red: 100 }, 0);
  assert.equal(R.leave(st, {}, 0, 0), 1000);
  const done = table(1);
  R.placeBet(done, {}, 0, { red: 100 }, 0, lands(1));
  assert.equal(R.leave(done, {}, 0, 0), 1100);
});

test("a player without chips sits out", () => {
  const st = table(2, 10);
  R.placeBet(st, {}, 0, { red: 10 }, 0);
  R.placeBet(st, {}, 1, { black: 10 }, 0, lands(1));
  R.openBetting(st, {}, 0);
  assert.equal(st.players[1].out, true);
  assert.throws(() => R.placeBet(st, {}, 1, { red: 10 }, 0), /Rebuy/);
});

test("a leave can set off the spin, or empty the table", () => {
  const st = table(2);
  R.placeBet(st, {}, 0, { red: 100 }, 0);
  assert.equal(R.leave(st, {}, 1, 0, lands(1)), 1000);
  assert.equal(st.phase, "over");
  assert.equal(st.players[0].chips, 1100);
  assert.equal(R.held(st, st.players[0]), 1100); // a decided bet is not counted twice
  const poor = table(2);
  poor.players[0].out = true;
  R.leave(poor, {}, 1, 0);
  assert.equal(poor.phase, "lobby");
});

test("a table where nobody can bet goes back to the lobby", () => {
  const st = table(2, 5);
  assert.equal(st.phase, "lobby");
  assert.equal(st.deadline, null);
});

console.log(`${passed} roulette tests passed`);
