// Tests for the blackjack engine (supabase/functions/poker/blackjack.js).
// Run from the repo root: node scripts/test-blackjack.ts
import assert from "node:assert/strict";
import * as B from "../supabase/functions/poker/blackjack.js";

let passed = 0;
const test = (name, fn) => { try { fn(); passed++; } catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; } };
const SUITS = "SHDC";
const C = (txt) => txt.trim().split(/\s+/).map((t) => ({ r: { J: 11, Q: 12, K: 13, A: 14 }[t.slice(0, -1)] || +t.slice(0, -1), s: SUITS.indexOf(t.slice(-1)) }));

// A table whose shoe deals the given cards in order (the engine pops from the end).
function table(players, cards, chips = 1000) {
  const st = B.newState("TEST", { stack: chips }, "p0"), sec = B.newSecret();
  st.players = Array.from({ length: players }, (_, i) => B.seat({ id: "p" + i, name: "P" + i, chips }));
  sec.deck = B.newShoe();
  B.openBetting(st, sec, 0);
  sec.deck = sec.deck.concat(C(cards).reverse());
  return { st, sec };
}

test("hand values count aces as 11 or 1", () => {
  assert.deepEqual(B.handValue(C("AS 6D")), { total: 17, soft: true });
  assert.deepEqual(B.handValue(C("AS 6D 10C")), { total: 17, soft: false });
  assert.deepEqual(B.handValue(C("AS AD 9C")), { total: 21, soft: true });
  assert.equal(B.handValue(C("KS QD 5C")).total, 25);
  assert.ok(B.isBJ(C("AS KD")) && !B.isBJ(C("7S 7D 7C")));
});

test("blackjack pays 3:2", () => {
  // deal order: player, dealer up, player, dealer hole
  const { st, sec } = table(1, "AS 9D KH 7C");
  B.placeBet(st, sec, 0, 100, 0);
  assert.equal(st.phase, "over");
  assert.equal(st.players[0].hands[0].result, "bj");
  assert.equal(st.players[0].chips, 1150);
});

test("the dealer peeks: a dealer blackjack ends the round at once", () => {
  const { st, sec } = table(2, "10S 9H AS 8D QC KD");
  B.placeBet(st, sec, 0, 100, 0); B.placeBet(st, sec, 1, 50, 0);
  assert.equal(st.phase, "over");
  assert.deepEqual(st.players.map((p) => p.hands[0].result), ["lose", "lose"]);
  assert.equal(st.players[0].chips, 900);
});

test("the dealer stands on soft 17 and draws to 16", () => {
  const { st, sec } = table(1, "10S AD 8H 6C");
  B.placeBet(st, sec, 0, 100, 0);
  B.act(st, sec, 0, "stand", 0);
  assert.equal(B.handValue(st.dealer.cards).total, 17);
  assert.equal(st.dealer.cards.length, 2);
  assert.equal(st.players[0].hands[0].result, "win");

  const t = table(1, "10S 10D 8H 6C 5S");
  B.placeBet(t.st, t.sec, 0, 100, 0);
  B.act(t.st, t.sec, 0, "stand", 0);
  assert.equal(B.handValue(t.st.dealer.cards).total, 21);
  assert.equal(t.st.players[0].hands[0].result, "lose");
});

test("double takes a second bet and exactly one card", () => {
  const { st, sec } = table(1, "6S 10D 5H 7C 10H 2C");
  B.placeBet(st, sec, 0, 100, 0);
  B.act(st, sec, 0, "double", 0);
  const h = st.players[0].hands[0];
  assert.equal(h.bet, 200); assert.equal(h.cards.length, 3);
  // player 21, dealer 17 + 2? dealer stands on 17 so 2C stays in the shoe
  assert.equal(h.result, "win");
  assert.equal(st.players[0].chips, 1200);
});

test("split makes two hands with their own bets; split aces get one card", () => {
  const { st, sec } = table(1, "8S 10D 8H 7C 3C 10H");
  B.placeBet(st, sec, 0, 100, 0);
  B.act(st, sec, 0, "split", 0);
  const p = st.players[0];
  assert.equal(p.hands.length, 2); assert.equal(p.chips, 800);
  assert.deepEqual(p.hands.map((h) => h.cards.length), [2, 2]);

  const a = table(1, "AS 10D AH 7C KC 9H");
  B.placeBet(a.st, a.sec, 0, 100, 0);
  B.act(a.st, a.sec, 0, "split", 0);
  assert.equal(a.st.phase, "over", "both ace hands stand after one card");
  assert.deepEqual(a.st.players[0].hands.map((h) => h.result), ["win", "win"], "21 after a split is not a blackjack, still beats 17");
  assert.equal(a.st.players[0].chips, 1200);
});

test("bad moves are refused without changing anything", () => {
  const { st, sec } = table(2, "9S 10D 5H 7C 2D 3D");
  assert.throws(() => B.placeBet(st, sec, 0, 5, 0), /minimum/);
  assert.throws(() => B.placeBet(st, sec, 0, 5000, 0), /maximum/);
  assert.equal(st.players[0].chips, 1000);
  B.placeBet(st, sec, 0, 100, 0); B.placeBet(st, sec, 1, 100, 0);
  assert.throws(() => B.act(st, sec, 1, "hit", 0), /not your turn/);
  assert.throws(() => B.act(st, sec, 0, "split", 0), /same value/);
});

test("the dealer's hole card stays secret until it is turned over", () => {
  const { st, sec } = table(1, "9S 10D 7H 6C");
  B.placeBet(st, sec, 0, 100, 0);
  assert.equal(st.phase, "playing");
  assert.equal(st.dealer.cards.length, 1);
  assert.ok(!JSON.stringify(st).includes('"holes"'));
  B.act(st, sec, 0, "stand", 0);
  assert.ok(st.dealer.cards.length >= 2);
});

test("timeouts: betting closes, a slow player stands, the next round opens", () => {
  const { st, sec } = table(2, "9S 10D 7H 6C 10C");
  B.placeBet(st, sec, 0, 100, 0);
  assert.equal(st.phase, "betting");
  assert.ok(B.tick(st, sec, st.deadline));
  assert.equal(st.phase, "playing");
  assert.equal(st.players[1].hands.length, 0, "no bet, no hand");
  B.tick(st, sec, st.deadline);
  assert.equal(st.phase, "over");
  B.tick(st, sec, st.deadline);
  assert.equal(st.phase, "betting");
});

test("leaving returns the chips that are not in play", () => {
  const { st, sec } = table(2, "9S 10D 7H 6C 10C");
  B.placeBet(st, sec, 0, 100, 0); B.placeBet(st, sec, 1, 100, 0);
  assert.equal(B.leave(st, sec, 0, 0), 900);
  assert.equal(st.cur.p, 1, "the turn moves on");
});

test("money only moves between players and the house over 2,000 rounds", () => {
  const { st, sec } = table(3, "");
  let house = 0;
  const total = () => st.players.reduce((a, p) => a + p.chips + p.bet + p.hands.reduce((b, h) => b + (st.phase === "over" ? 0 : h.bet), 0), 0);
  const start = total();
  for (let r = 0; r < 2000; r++) {
    if (st.phase !== "betting") B.openBetting(st, sec, 0);
    if (st.phase !== "betting") { st.players.forEach((p) => (p.chips += 1000)); house -= 3000; B.openBetting(st, sec, 0); }
    st.players.forEach((p, i) => { if (!p.out && st.phase === "betting") B.placeBet(st, sec, i, Math.min(p.chips, 10 + (r % 5) * 40), 0); });
    for (let g = 0; g < 50 && st.phase === "playing"; g++) {
      const p = st.players[st.cur.p], h = p.hands[st.cur.h];
      B.act(st, sec, st.cur.p, B.advise(h.cards, st.dealer.cards[0], B.canDouble(p, h), B.canSplit(p, h)), 0);
    }
    assert.equal(st.phase, "over");
    house -= st.players.reduce((a, p) => a + p.net, 0);
    assert.equal(total() + house, start, "chips + house stay constant");
  }
});

test("basic strategy picks the textbook moves", () => {
  const up = (t) => C(t)[0];
  assert.equal(B.advise(C("8S 8D"), up("10C"), true, true), "split");
  assert.equal(B.advise(C("10S 10D"), up("6C"), true, true), "stand");
  assert.equal(B.advise(C("6S 5D"), up("10C"), true, false), "double");
  assert.equal(B.advise(C("10S 6D"), up("10C"), true, false), "hit");
  assert.equal(B.advise(C("10S 6D"), up("5C"), true, false), "stand");
  assert.equal(B.advise(C("AS 7D"), up("9C"), true, false), "hit");
  assert.equal(B.advise(C("AS 7D"), up("4C"), false, false), "stand", "soft 18: stand when you can't double");
  assert.equal(B.advise(C("AS AD"), up("6C"), true, false), "hit", "soft 12 always hits");
});

console.log(`${passed} tests passed${process.exitCode ? ", some failed" : ""}`);
