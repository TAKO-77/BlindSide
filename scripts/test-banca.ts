// Tests for the French Bank engine (supabase/functions/poker/banca.js).
// Run from the repo root: node scripts/test-banca.ts
import assert from "node:assert/strict";
import * as B from "../supabase/functions/poker/banca.js";

let passed = 0;
const test = (name, fn) => { try { fn(); passed++; } catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; } };

function table(players, chips = 1000) {
  const st = B.newState("TEST", { stack: chips }, "p0");
  st.players = Array.from({ length: players }, (_, i) => B.seat({ id: "p" + i, name: "P" + i, chips }));
  B.openBetting(st, {}, 0);
  return st;
}
// Dice that come up in the order written.
const dice = (txt) => { const q = [...txt.replace(/\s/g, "")].map(Number); return () => { if (!q.length) throw new Error("dice ran out"); return q.shift(); }; };
const bet = (o) => ({ ...B.noBets(), ...o });

test("only 3, 5-7 and 14-16 decide", () => {
  const seen = { small: 0, big: 0, aces: 0, null: 0 };
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) for (let c = 1; c <= 6; c++) seen[B.outcome([a, b, c])]++;
  assert.deepEqual(seen, { small: 31, big: 31, aces: 1, null: 153 });
});

test("the dice are thrown again until the total decides", () => {
  const st = table(1);
  B.placeBet(st, {}, 0, bet({ small: 100 }), 0, dice("445 111"));
  assert.equal(st.rolls.length, 2);
  assert.equal(st.result, "aces");
  assert.equal(st.players[0].chips, 900);
  assert.equal(st.players[0].net, -100);
});

test("small and big pay 1:1", () => {
  for (const [spot, d] of [["small", "223"], ["big", "556"]]) {
    const st = table(1);
    B.placeBet(st, {}, 0, bet({ [spot]: 100 }), 0, dice(d));
    assert.equal(st.phase, "over");
    assert.equal(st.players[0].chips, 1100);
  }
});

test("aces pay 61:1", () => {
  const st = table(1);
  B.placeBet(st, {}, 0, bet({ aces: 10, big: 10 }), 0, dice("111"));
  assert.equal(st.players[0].chips, 980 + 620);
  assert.equal(st.players[0].net, 600);
  assert.deepEqual(B.roundStats(st.players[0]), { hands: 1, won: 1, lost: 0, push: 0, net: 600, best: 600 });
});

test("bets are checked", () => {
  const st = table(2, 100), put = (o) => () => B.placeBet(st, {}, 0, bet(o), 0);
  assert.throws(put({ small: 5 }), /minimum/);
  assert.throws(put({ small: -50 }), /minimum/);
  assert.throws(put({ aces: 101 }), /maximum/);
  assert.throws(put({ small: 60, big: 60 }), /Not enough/);
  assert.equal(st.players[0].chips, 100);
  B.placeBet(st, {}, 0, bet({ small: 60 }), 0);
  B.placeBet(st, {}, 0, bet({ big: 100 }), 0); // changing a bet gives the old one back first
  assert.equal(st.players[0].chips, 0);
});

test("the dice wait for everyone, or for the clock", () => {
  const st = table(2);
  B.placeBet(st, {}, 0, bet({ small: 100 }), 0, dice("223"));
  assert.equal(st.phase, "betting");
  assert.equal(B.tick(st, {}, 1, dice("223")), false);
  assert.equal(B.tick(st, {}, B.BET_MS, dice("223")), true);
  assert.equal(st.phase, "over");
  assert.equal(st.players[1].chips, 1000);
  assert.equal(B.tick(st, {}, B.BET_MS + B.NEXT_MS), true);
  assert.equal(st.phase, "betting");
});

test("nobody betting goes back to the lobby", () => {
  const st = table(2);
  B.tick(st, {}, B.BET_MS);
  assert.equal(st.phase, "lobby");
});

test("leaving while betting returns the bet and lets the others throw", () => {
  const st = table(2);
  B.placeBet(st, {}, 0, bet({ big: 100 }), 0);
  assert.equal(B.leave(st, {}, 1, 0, dice("556")), 1000);
  assert.equal(st.phase, "over");
  assert.equal(st.players[0].chips, 1100);
  const back = table(1);
  assert.equal(B.leave(back, {}, 0, 0), 1000);
});

test("leaving after the throw does not pay the bet twice", () => {
  const st = table(1);
  B.placeBet(st, {}, 0, bet({ big: 100 }), 0, dice("556"));
  assert.equal(B.leave(st, {}, 0, 0), 1100);
});

// A running online table with two players, 1,000 chips each.
function live() {
  const st = B.newState("TEST", { stack: 1000 }, "p0");
  st.players = [0, 1].map((i) => B.seat({ id: "p" + i, name: "P" + i, chips: 1000 }));
  B.start(st, {}, 0);
  return st;
}

test("a running table throws once per tick", () => {
  const st = live();
  assert.equal(B.tick(st, {}, B.RESULT_MS - 1), false);
  B.tick(st, {}, B.RESULT_MS, dice("445"));
  assert.equal(st.phase, "rolling");
  assert.equal(st.result, null);
  assert.equal(st.deadline, B.RESULT_MS + B.THROW_MS);
  B.throwOnce(st, 0, dice("223"));
  assert.equal(st.result, "small");
  assert.equal(st.round, 1);
  B.throwOnce(st, 0, dice("445"));
  assert.equal(st.round, 2);
  assert.equal(st.rolls.length, 1);
});

test("a bet made during a round only counts in the next one", () => {
  const st = live();
  B.throwOnce(st, 0, dice("445"));
  B.placeBet(st, {}, 0, bet({ small: 100 }), 0);
  B.throwOnce(st, 0, dice("223"));
  assert.equal(st.players[0].net, 0);
  assert.equal(st.players[0].chips, 900);
  assert.equal(B.held(st, st.players[0]), 1000);
  B.throwOnce(st, 0, dice("223"));
  assert.equal(st.players[0].net, 100);
  assert.equal(st.players[0].chips, 1100);
});

test("the bet being thrown for is locked, the waiting one can change", () => {
  const st = live();
  B.placeBet(st, {}, 0, bet({ big: 100 }), 0);
  B.throwOnce(st, 0, dice("445"));
  B.placeBet(st, {}, 0, bet({ small: 50 }), 0);
  B.placeBet(st, {}, 0, B.noBets(), 0);
  assert.equal(st.players[0].bets.big, 100);
  assert.equal(st.players[0].chips, 900);
  assert.equal(B.held(st, st.players[0]), 1000);
});

test("leaving a running table returns undecided and waiting bets once", () => {
  const st = live();
  B.placeBet(st, {}, 0, bet({ big: 100 }), 0);
  B.throwOnce(st, 0, dice("445"));
  B.placeBet(st, {}, 0, bet({ small: 50 }), 0);
  assert.equal(B.leave(st, {}, 0, 0), 1000);
  const done = live();
  B.placeBet(done, {}, 0, bet({ big: 100 }), 0);
  B.throwOnce(done, 0, dice("556"));
  assert.equal(B.leave(done, {}, 0, 0), 1100);
});

test("restarting a table keeps counting rounds, so stats are still recorded", () => {
  const st = live();
  st.round = 5;
  B.start(st, {}, 0);
  assert.equal(st.round, 6);
});

console.log(`${passed} French Bank tests passed`);
