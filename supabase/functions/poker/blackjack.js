// BlindSide blackjack engine: pure rules with no I/O.
// Used three ways: by the Edge Function for online tables, by index.html for solo play,
// and by scripts/test-blackjack.ts. Plain JavaScript so browsers, Deno and Node all load it.
//
// st  = public table state (everyone sees it)
// sec = secrets: sec.deck is the shoe, sec.holes.dealer is the dealer's face-down card
//
// Rules: 6 decks, dealer stands on soft 17, blackjack pays 3:2, the dealer peeks for blackjack,
// double on any first two cards (also after a split), split up to 4 hands per bet, split aces get one card each.
// A player may also play up to 4 hands in one round (p.spots), each with the same bet.
// Insurance when the dealer shows an ace: it costs half the bet and pays 2:1 if the dealer has blackjack.
// Late surrender: after the peek, on the first two cards of an unsplit hand, half the bet comes back.

export const MIN_BET = 10, MAX_BET = 5000, BET_MS = 20000, TURN_MS = 30000, NEXT_MS = 6000, INS_MS = 15000;
export const MAX_SEATS = 7, DECKS = 6, LOG_MAX = 40;
const SU = ["♠", "♥", "♦", "♣"], RN = { 11: "J", 12: "Q", 13: "K", 14: "A" };

const fail = (msg, status = 400) => { const e = new Error(msg); e.status = status; throw e; };
const rnd = (n) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
const nf = (n) => Math.round(n).toLocaleString("en-US");
export const cs = (c) => (RN[c.r] || String(c.r)) + SU[c.s];
const log = (st, t) => { st.log.unshift(t); st.log.length = Math.min(st.log.length, LOG_MAX); };

export function newShoe(decks = DECKS) {
  const d = [];
  for (let k = 0; k < decks; k++) for (let r = 2; r <= 14; r++) for (let s = 0; s < 4; s++) d.push({ r, s });
  for (let i = d.length - 1; i > 0; i--) { const j = rnd(i + 1); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}
export const cardVal = (c) => (c.r === 14 ? 11 : Math.min(10, c.r));
export function handValue(cards) {
  let total = 0, aces = 0;
  for (const c of cards) { total += cardVal(c); if (c.r === 14) aces++; }
  while (total > 21 && aces) { total -= 10; aces--; }
  return { total, soft: aces > 0 };
}
export const isBJ = (cards) => cards.length === 2 && handValue(cards).total === 21;

// ins: insurance stake (null = still deciding, 0 = declined). insPay: what it paid back.
// bet is the stake on each hand; spots is how many hands are dealt (1 to 4), so the total stake is bet * spots.
export const seat = (p) => ({ chips: 0, bet: 0, spots: 1, hands: [], net: 0, left: false, out: false, ins: 0, insPay: 0, ...p });
export const newState = (code, settings, hostId) => ({
  game: "blackjack", code, settings, hostId, players: [], phase: "lobby", round: 0,
  dealer: { cards: [], hidden: false }, cur: null, res: "", deadline: null, log: [],
});
export const newSecret = () => ({ deck: [], holes: {}, tokens: {} });

function draw(sec) {
  if (sec.deck.length < 1) sec.deck = newShoe();
  return sec.deck.pop();
}
const active = (st) => st.players.filter((p) => !p.left && !p.out);
export const MAX_SPOTS = 4;
const sp = (p) => p.spots || 1;
// Largest bet per hand a player can make with the chips on the table.
export const betCap = (p) => Math.min(MAX_BET, Math.floor((p.chips + p.bet * sp(p)) / sp(p)));
export const canDouble = (p, h) => !!h && !h.done && h.cards.length === 2 && p.chips >= h.bet;
export const canSurrender = (p, h) => !!h && !h.done && h.cards.length === 2 && !h.split;
export const insCost = (p) => Math.floor(p.hands.reduce((a, h) => a + h.bet, 0) / 2);
export const canInsure = (st, p) => st.phase === "insurance" && !p.left && p.ins === null && p.chips >= insCost(p);
// Each bet (spot) can be split into at most 4 hands. Hands without a spot (older state) count together.
const inSpot = (p, h) => p.hands.filter((x) => x.spot === h.spot).length;
export const canSplit = (p, h) => !!h && !h.done && h.cards.length === 2 && cardVal(h.cards[0]) === cardVal(h.cards[1]) && inSpot(p, h) < 4 && p.chips >= h.bet;

// A new round: clear the table, open betting.
export function openBetting(st, sec, now = Date.now()) {
  st.players = st.players.filter((p) => !p.left);
  if (st.hostId && !st.players.some((p) => p.id === st.hostId)) st.hostId = (st.players[0] || {}).id || null;
  for (const p of st.players) { p.chips += p.bet * sp(p); p.bet = 0; p.hands = []; p.net = 0; p.ins = 0; p.insPay = 0; p.out = p.chips < MIN_BET; }
  st.dealer = { cards: [], hidden: false }; st.cur = null; sec.holes = {};
  if (!active(st).length) {
    st.phase = "lobby"; st.deadline = null;
    st.res = st.players.length ? "Nobody has enough chips for the minimum bet." : "";
    return;
  }
  if (sec.deck.length < DECKS * 52 * 0.25) { sec.deck = newShoe(); log(st, "The dealer shuffles a new shoe"); }
  st.phase = "betting"; st.round++; st.res = ""; st.deadline = now + BET_MS;
  log(st, `Round #${st.round}: place your bets`);
}

// Place (or change) a bet during betting. 0 takes the bet back.
export function placeBet(st, sec, i, amount, now = Date.now()) {
  const p = st.players[i];
  if (st.phase !== "betting") fail("Betting is closed.");
  if (!p || p.out) fail("You need more chips. Rebuy to play.");
  amount = Math.round(Number(amount) || 0);
  const max = betCap(p), n = sp(p);
  if (amount !== 0 && amount < MIN_BET) fail(`The minimum bet is ${MIN_BET}.`);
  if (amount > max) fail(`The maximum bet is ${nf(max)}${n > 1 ? " per hand" : ""}.`);
  p.chips += (p.bet - amount) * n; p.bet = amount;
  if (amount) log(st, `${p.name} bets ${nf(amount)}${n > 1 ? ` on each of ${n} hands` : ""}`);
  if (active(st).every((q) => q.bet > 0)) deal(st, sec, now);
}

// Choose how many hands to play this round (1 to 4). A bet already placed is kept if the chips still cover it.
export function setSpots(st, sec, i, n) {
  const p = st.players[i];
  if (st.phase !== "betting") fail("Betting is closed.");
  if (!p || p.out) fail("You need more chips. Rebuy to play.");
  n = Math.round(Number(n) || 0);
  if (n < 1 || n > MAX_SPOTS) fail(`You can play 1 to ${MAX_SPOTS} hands.`);
  p.chips += p.bet * sp(p); p.spots = n;
  const fit = Math.min(p.bet, betCap(p));
  p.bet = fit >= MIN_BET ? fit : 0;
  p.chips -= p.bet * n;
}

export function deal(st, sec, now = Date.now()) {
  const bettors = st.players.filter((p) => p.bet > 0 && !p.left);
  if (!bettors.length) {
    st.phase = "lobby"; st.deadline = null; st.res = "Nobody placed a bet.";
    return;
  }
  for (const p of st.players) {
    p.hands = p.bet > 0 && !p.left ? Array.from({ length: sp(p) }, (_, k) => ({ spot: k, cards: [], bet: p.bet, done: false, doubled: false, split: false, surrendered: false, result: "", pay: 0 })) : [];
    p.bet = 0; p.ins = 0; p.insPay = 0;
  }
  for (let k = 0; k < 2; k++) {
    for (const p of bettors) for (const h of p.hands) h.cards.push(draw(sec));
    if (k === 0) st.dealer = { cards: [draw(sec)], hidden: true };
    else sec.holes = { dealer: draw(sec) };
  }
  st.phase = "playing";
  for (const p of bettors) for (const h of p.hands) if (isBJ(h.cards)) { h.done = true; log(st, `${p.name} has blackjack`); }
  log(st, `Dealer shows ${cs(st.dealer.cards[0])}`);
  // An ace up: everyone who can afford it may insure first. Then the dealer peeks.
  if (st.dealer.cards[0].r === 14) {
    for (const p of bettors) p.ins = p.chips >= insCost(p) && insCost(p) > 0 ? null : 0;
    if (bettors.some((p) => p.ins === null)) {
      st.phase = "insurance"; st.cur = null; st.deadline = now + INS_MS;
      log(st, "Insurance is open");
      return;
    }
  }
  peek(st, sec, now);
}

// The dealer peeks under a 10 or an ace, so nobody plays on against a blackjack.
function peek(st, sec, now) {
  st.phase = "playing";
  const dBJ = cardVal(st.dealer.cards[0]) >= 10 && isBJ([st.dealer.cards[0], sec.holes.dealer]);
  for (const p of st.players) if (p.ins > 0) {
    p.insPay = dBJ ? p.ins * 3 : 0;
    if (!p.left) p.chips += p.insPay;
    log(st, `${p.name}'s insurance ${dBJ ? `pays ${nf(p.ins * 2)}` : "loses"}`);
  }
  if (dBJ) { reveal(st, sec); log(st, "Dealer has blackjack"); return settle(st, now); }
  if (st.dealer.cards[0].r === 14) log(st, "Dealer does not have blackjack");
  advance(st, sec, now);
}

// Take (true) or decline (false) insurance. The dealer peeks once everyone has decided.
export function insure(st, sec, i, take, now = Date.now()) {
  const p = st.players[i];
  if (st.phase !== "insurance" || !p || p.left || p.ins !== null) fail("Insurance is not open for you.");
  if (take) {
    const c = insCost(p);
    if (p.chips < c) fail("Not enough chips for insurance.");
    p.chips -= c; p.ins = c; log(st, `${p.name} takes insurance (${nf(c)})`);
  } else p.ins = 0;
  if (!st.players.some((q) => !q.left && q.ins === null)) peek(st, sec, now);
}

function nextOpen(st) {
  for (let i = 0; i < st.players.length; i++) {
    const p = st.players[i];
    if (p.left) continue;
    for (let h = 0; h < p.hands.length; h++) if (!p.hands[h].done) return { p: i, h };
  }
  return null;
}
function reveal(st, sec) {
  if (st.dealer.hidden && sec.holes.dealer) st.dealer.cards.push(sec.holes.dealer);
  st.dealer.hidden = false; sec.holes = {};
}

// Moves the turn on; when every hand is finished the dealer plays and the round settles.
export function advance(st, sec, now = Date.now()) {
  const n = nextOpen(st);
  if (n) { st.cur = n; st.deadline = now + TURN_MS; return; }
  st.cur = null;
  reveal(st, sec);
  const waiting = st.players.some((p) => !p.left && p.hands.some((h) => !h.surrendered && handValue(h.cards).total <= 21 && !(isBJ(h.cards) && !h.split)));
  if (waiting) while (handValue(st.dealer.cards).total < 17) st.dealer.cards.push(draw(sec));
  const dv = handValue(st.dealer.cards).total;
  log(st, `Dealer has ${dv > 21 ? `${dv}, bust` : dv}: ${st.dealer.cards.map(cs).join(" ")}`);
  settle(st, now);
}

function settle(st, now) {
  const d = st.dealer.cards, dv = handValue(d).total, dBJ = isBJ(d), lines = [];
  for (const p of st.players) {
    if (!p.hands.length) continue;
    let net = 0;
    for (const h of p.hands) {
      const v = handValue(h.cards).total, nat = isBJ(h.cards) && !h.split;
      let r, pay;
      if (h.surrendered) { r = "surrender"; pay = Math.floor(h.bet / 2); }
      else if (v > 21) { r = "bust"; pay = 0; }
      else if (nat && !dBJ) { r = "bj"; pay = h.bet + Math.floor((h.bet * 3) / 2); }
      else if (dBJ) { r = nat ? "push" : "lose"; pay = nat ? h.bet : 0; }
      else if (dv > 21 || v > dv) { r = "win"; pay = h.bet * 2; }
      else if (v === dv) { r = "push"; pay = h.bet; }
      else { r = "lose"; pay = 0; }
      h.result = r; h.pay = pay; h.done = true;
      if (!p.left) p.chips += pay;
      net += pay - h.bet;
    }
    net += (p.insPay || 0) - (p.ins || 0);
    p.net = net;
    if (!p.left) lines.push(net > 0 ? `${p.name} wins ${nf(net)}` : net < 0 ? `${p.name} loses ${nf(-net)}` : `${p.name} pushes`);
  }
  st.phase = "over"; st.deadline = now + NEXT_MS; st.cur = null;
  st.res = (lines.join(". ") || "Round over") + ".";
  log(st, st.res);
}

export function act(st, sec, i, type, now = Date.now()) {
  if (st.phase !== "playing" || !st.cur || st.cur.p !== i) fail("It's not your turn.");
  const p = st.players[i], h = p.hands[st.cur.h], many = p.hands.length > 1 ? ` (hand ${st.cur.h + 1})` : "";
  if (type === "hit") {
    h.cards.push(draw(sec));
    const v = handValue(h.cards).total;
    log(st, `${p.name} hits${many}: ${cs(h.cards[h.cards.length - 1])}, ${v > 21 ? "bust" : v}`);
    if (v >= 21) h.done = true;
  } else if (type === "stand") {
    h.done = true; log(st, `${p.name} stands on ${handValue(h.cards).total}${many}`);
  } else if (type === "double") {
    if (h.cards.length !== 2) fail("You can only double on your first two cards.");
    if (p.chips < h.bet) fail("Not enough chips to double.");
    p.chips -= h.bet; h.bet *= 2; h.doubled = true; h.cards.push(draw(sec)); h.done = true;
    log(st, `${p.name} doubles${many}: ${cs(h.cards[2])}, ${handValue(h.cards).total}`);
  } else if (type === "split") {
    if (!canSplit(p, h)) fail(inSpot(p, h) >= 4 ? "You can split a bet into at most 4 hands." : h.cards.length === 2 && cardVal(h.cards[0]) === cardVal(h.cards[1]) ? "Not enough chips to split." : "You can only split two cards of the same value.");
    p.chips -= h.bet;
    const aces = h.cards[0].r === 14, nh = { spot: h.spot, cards: [h.cards.pop()], bet: h.bet, done: false, doubled: false, split: true, result: "", pay: 0 };
    h.split = true; h.cards.push(draw(sec)); nh.cards.push(draw(sec));
    p.hands.splice(st.cur.h + 1, 0, nh);
    for (const x of [h, nh]) if (aces || handValue(x.cards).total === 21) x.done = true;
    log(st, `${p.name} splits${aces ? " aces" : ""}`);
  } else if (type === "surrender") {
    if (!canSurrender(p, h)) fail("You can only surrender your first two cards, before splitting.");
    h.surrendered = true; h.done = true;
    log(st, `${p.name} surrenders and gets ${nf(Math.floor(h.bet / 2))} back`);
  } else fail("Unknown action.");
  advance(st, sec, now);
}

// Runs whatever a deadline was waiting for. Returns true if something happened.
export function tick(st, sec, now = Date.now()) {
  if (!st.deadline || now < st.deadline) return false;
  if (st.phase === "betting") deal(st, sec, now);
  else if (st.phase === "insurance") { for (const p of st.players) if (p.ins === null) p.ins = 0; peek(st, sec, now); }
  else if (st.phase === "playing" && st.cur) { const p = st.players[st.cur.p]; log(st, `${p.name} ran out of time`); act(st, sec, st.cur.p, "stand", now); }
  else if (st.phase === "over") openBetting(st, sec, now);
  else return false;
  return true;
}

// A player leaves. Returns the chips to give back; bets already dealt into a hand are lost.
export function leave(st, sec, i, now = Date.now()) {
  const p = st.players[i], pay = p.chips + p.bet * sp(p);
  p.chips = 0; p.bet = 0;
  log(st, `${p.name} leaves the table`);
  if (st.phase === "playing" || st.phase === "insurance") {
    p.left = true; p.hands.forEach((h) => (h.done = true));
    if (st.phase === "insurance") { if (p.ins === null) p.ins = 0; if (!st.players.some((q) => !q.left && q.ins === null)) peek(st, sec, now); }
    else if (st.cur && st.cur.p === i) advance(st, sec, now);
  } else {
    st.players.splice(i, 1);
    if (st.hostId === p.id) st.hostId = (st.players[0] || {}).id || null;
    if (st.phase === "betting") {
      if (!active(st).length) { st.phase = "lobby"; st.deadline = null; }
      else if (active(st).every((q) => q.bet > 0)) deal(st, sec, now);
    }
  }
  return pay;
}

// One player's result for the round, in the shape the profile stats expect.
export function roundStats(p) {
  const s = { hands: p.hands.length, won: 0, lost: 0, push: 0, blackjacks: 0, net: p.net, best: Math.max(0, p.net) };
  for (const h of p.hands) {
    if (h.result === "win" || h.result === "bj") s.won++;
    else if (h.result === "push") s.push++;
    else s.lost++;
    if (h.result === "bj") s.blackjacks++;
  }
  return s;
}

// Basic strategy for these rules (6 decks, S17, double after split, late surrender).
// Returns hit/stand/double/split/surrender. Insurance is never worth it without counting cards.
export function advise(cards, up, canDbl, canSpl, canSur) {
  const u = cardVal(up), { total, soft } = handValue(cards);
  if (canSpl && cards.length === 2 && cardVal(cards[0]) === cardVal(cards[1])) {
    const v = cardVal(cards[0]);
    const split = v === 11 || v === 8 || (v === 9 && ![7, 10, 11].includes(u)) || (v === 7 && u <= 7) ||
      (v === 6 && u <= 6) || (v === 4 && (u === 5 || u === 6)) || ((v === 2 || v === 3) && u <= 7);
    if (split) return "split";
  }
  if (canSur && !soft && cards.length === 2 && ((total === 16 && u >= 9) || (total === 15 && u === 10))) return "surrender";
  const dbl = (ok) => (ok && canDbl ? "double" : null);
  if (soft && cards.length >= 2) {
    if (total >= 20) return "stand";
    if (total === 19) return dbl(u === 6) || "stand";
    if (total === 18) return dbl(u >= 2 && u <= 6) || (u <= 8 ? "stand" : "hit");
    if (total === 17) return dbl(u >= 3 && u <= 6) || "hit";
    if (total >= 15) return dbl(u >= 4 && u <= 6) || "hit";
    if (total >= 13) return dbl(u === 5 || u === 6) || "hit";
    return "hit";
  }
  if (total >= 17) return "stand";
  if (total >= 13) return u <= 6 ? "stand" : "hit";
  if (total === 12) return u >= 4 && u <= 6 ? "stand" : "hit";
  if (total === 11) return dbl(u <= 10) || "hit";
  if (total === 10) return dbl(u <= 9) || "hit";
  if (total === 9) return dbl(u >= 3 && u <= 6) || "hit";
  return "hit";
}
