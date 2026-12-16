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
  const { st, sec } = table(2, "10S 9H KS 8D QC AD");
  B.placeBet(st, sec, 0, 100, 0); B.placeBet(st, sec, 1, 50, 0);
  assert.equal(st.phase, "over");
  assert.deepEqual(st.players.map((p) => p.hands[0].result), ["lose", "lose"]);
  assert.equal(st.players[0].chips, 900);
});

test("the dealer stands on soft 17 and draws to 16", () => {
  const { st, sec } = table(1, "10S 6D 8H AC");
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
  assert.throws(() => B.placeBet(st, sec, 0, 5001, 0), /maximum/);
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
    // Some take insurance, some decline, some let the clock run out.
    if (st.phase === "insurance") st.players.forEach((p, i) => { if ((r + i) % 3 < 2 && p.ins === null) B.insure(st, sec, i, (r + i) % 3 === 0, 0); });
    if (st.phase === "insurance") { st.deadline = 1; B.tick(st, sec, 2); }
    for (let g = 0; g < 50 && st.phase === "playing"; g++) {
      const p = st.players[st.cur.p], h = p.hands[st.cur.h];
      B.act(st, sec, st.cur.p, B.advise(h.cards, st.dealer.cards[0], B.canDouble(p, h), B.canSplit(p, h), B.canSurrender(p, h)), 0);
    }
    assert.equal(st.phase, "over");
    house -= st.players.reduce((a, p) => a + p.net, 0);
    assert.equal(total() + house, start, "chips + house stay constant");
  }
});

test("insurance pays 2:1 when the dealer has blackjack", () => {
  const { st, sec } = table(1, "10S AH 9D KC");
  B.placeBet(st, sec, 0, 100, 0);
  assert.equal(st.phase, "insurance");
  assert.equal(st.dealer.cards.length, 1, "the dealer has not peeked yet");
  assert.ok(B.canInsure(st, st.players[0]));
  B.insure(st, sec, 0, true, 0);
  assert.equal(st.phase, "over");
  assert.equal(st.players[0].hands[0].result, "lose");
  assert.equal(st.players[0].chips, 1000, "lost 100 on the hand, won 100 on the 50 insurance");
  assert.equal(st.players[0].net, 0);
});

test("insurance is lost when the dealer has no blackjack, and play goes on", () => {
  const { st, sec } = table(2, "10S 9C AH 9D 10D 7C");
  B.placeBet(st, sec, 0, 100, 0); B.placeBet(st, sec, 1, 40, 0);
  assert.equal(st.phase, "insurance");
  B.insure(st, sec, 0, true, 0);
  assert.equal(st.phase, "insurance", "waits for everyone");
  assert.throws(() => B.insure(st, sec, 0, true, 0), /not open/);
  B.insure(st, sec, 1, false, 0);
  assert.equal(st.phase, "playing");
  assert.equal(st.players[0].chips, 850);
  B.act(st, sec, 0, "stand", 0); B.act(st, sec, 1, "stand", 0);
  assert.equal(st.phase, "over");
  assert.equal(st.players[0].hands[0].result, "win", "19 beats the dealer's soft 18");
  assert.equal(st.players[0].chips, 1050);
  assert.equal(st.players[0].net, 50);
  assert.equal(st.players[1].net, 40);
});

test("insurance closes on the clock and counts as declined", () => {
  const { st, sec } = table(1, "10S AH 9D 7C");
  B.placeBet(st, sec, 0, 100, 1000);
  assert.equal(st.deadline, 1000 + B.INS_MS);
  assert.ok(B.tick(st, sec, 1000 + B.INS_MS));
  assert.equal(st.phase, "playing");
  assert.equal(st.players[0].ins, 0);
});

test("no insurance is offered under a 10, and the peek still happens", () => {
  const { st, sec } = table(1, "10S KH 9D 7C");
  B.placeBet(st, sec, 0, 100, 0);
  assert.equal(st.phase, "playing");
});

test("surrender gives half the bet back on the first two cards only", () => {
  const { st, sec } = table(1, "10S 9H 6D 7C");
  B.placeBet(st, sec, 0, 100, 0);
  const p = st.players[0];
  assert.ok(B.canSurrender(p, p.hands[0]));
  B.act(st, sec, 0, "surrender", 0);
  assert.equal(st.phase, "over");
  assert.equal(p.hands[0].result, "surrender");
  assert.equal(p.chips, 950);
  assert.equal(st.dealer.cards.length, 2, "the dealer draws nothing for a surrendered hand");
  const t = table(1, "10S 9H 2D 7C 3S 8S 8H");
  B.placeBet(t.st, t.sec, 0, 100, 0);
  B.act(t.st, t.sec, 0, "hit", 0);
  assert.throws(() => B.act(t.st, t.sec, 0, "surrender", 0), /first two cards/);
  const u = table(1, "8S 9H 8D 7C 2S 3S");
  B.placeBet(u.st, u.sec, 0, 100, 0);
  B.act(u.st, u.sec, 0, "split", 0);
  assert.ok(!B.canSurrender(u.st.players[0], u.st.players[0].hands[0]), "no surrender after a split");
});

test("basic strategy picks the textbook moves", () => {
  assert.equal(B.advise(C("10S 6D"), C("10C")[0], true, false, true), "surrender");
  assert.equal(B.advise(C("10S 6D"), C("AC")[0], true, false, true), "surrender");
  assert.equal(B.advise(C("10S 5D"), C("10C")[0], true, false, true), "surrender");
  assert.equal(B.advise(C("10S 5D"), C("9C")[0], true, false, true), "hit");
  assert.equal(B.advise(C("8S 8D"), C("10C")[0], true, true, true), "split", "8s split, never surrender");
  assert.equal(B.advise(C("AS 5D"), C("10C")[0], true, false, true), "hit", "soft 16 never surrenders");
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

test("up to 4 hands per round, each with its own bet", () => {
  const { st, sec } = table(1, "10S 9H KS 8D 10C 7C");
  B.setSpots(st, sec, 0, 2);
  B.placeBet(st, sec, 0, 100, 0);
  assert.equal(st.players[0].chips, 800, "both hands are paid for up front");
  assert.equal(st.players[0].hands.length, 2);
  B.act(st, sec, 0, "stand", 0); B.act(st, sec, 0, "stand", 0);
  assert.equal(st.phase, "over");
  assert.deepEqual(st.players[0].hands.map((h) => h.result), ["win", "win"]);
  assert.equal(st.players[0].chips, 1200);
  assert.throws(() => B.setSpots(st, sec, 0, 2), /closed/);
});

test("changing the number of hands is limited by what the chips cover", () => {
  const t = table(1, "", 300);
  B.setSpots(t.st, t.sec, 0, 4);
  assert.equal(B.betCap(t.st.players[0]), 75);
  assert.throws(() => B.placeBet(t.st, t.sec, 0, 100, 0), /maximum/);
  assert.throws(() => B.setSpots(t.st, t.sec, 0, 5), /1 to 4/);
  B.openBetting(t.st, t.sec, 0);
  assert.equal(t.st.players[0].chips, 300);
});

test("with several hands, each bet can still be split", () => {
  // two hands: 8S 8D and 9H 3C; the split deals 2S then 3D
  const { st, sec } = table(1, "8S 9H KS 8D 3C 7C 2S 3D");
  B.setSpots(st, sec, 0, 2);
  B.placeBet(st, sec, 0, 100, 0);
  assert.equal(st.players[0].chips, 800);
  assert.ok(B.canSplit(st.players[0], st.players[0].hands[0]));
  B.act(st, sec, 0, "split", 0);
  const p = st.players[0];
  assert.equal(p.hands.length, 3);
  assert.equal(p.chips, 700);
  assert.deepEqual(p.hands.map((h) => h.spot), [0, 0, 1]);
});

test("a bet splits into at most 4 hands", () => {
  const p = { chips: 1000, hands: [0, 1, 2, 3].map(() => ({ spot: 0, cards: C("8S 8D"), bet: 10, done: false })) };
  assert.equal(B.canSplit(p, p.hands[0]), false);
  p.hands.pop(); p.hands.push({ spot: 1, cards: C("8S 8D"), bet: 10, done: false });
  assert.equal(B.canSplit(p, p.hands[0]), true);
});

console.log(`${passed} tests passed${process.exitCode ? ", some failed" : ""}`);
