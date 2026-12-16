// @ts-nocheck
// BlindSide dealer: the only place that sees the deck and everyone's hole cards.
// Clients call it with { action, room, token, ... } and read public table state from `rooms` via Realtime.
// It also creates accounts and moves money between a player's wallet and the tables.
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  BB, DIFF, MAX_SEATS, HttpError, fail, rnd, inPlay, log, mkBot, seat, startHand, act, advance,
} from "./engine.ts";
import * as BJ from "./blackjack.js";
import * as BF from "./banca.js";
import * as RL from "./roulette.js";
import { idleIds, SAVE_MS } from "./idle.js";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const STACKS = [1000, 2000, 5000];
// Returned by an action that changed nothing, so the room is not written or broadcast again.
const SKIP = Symbol("skip");
// Games played against the house, each with its own engine. Anything else is poker.
const HOUSE = { blackjack: BJ, banca: BF, roulette: RL };
const gameOf = (g) => (Object.hasOwn(HOUSE, g) ? g : "poker");
export const AVATARS = ["🦊", "🐼", "🐯", "🦁", "🐸", "🐙", "🦉", "🐺", "🐻", "🐨", "🐵", "🦄", "🐲", "🤠", "😎", "🃏"];
export const COLORS = ["#d8323a", "#1f9a5c", "#2f6fdb", "#f2bf4a", "#8b5cf6", "#ec4899", "#14b8a6", "#f97316"];
// Accounts have a username and a password only. Supabase Auth needs an email, so each username
// maps to an address on a reserved domain that can never receive mail.
const emailOf = (u) => `${String(u).toLowerCase()}@users.blindside.invalid`;
const nf = (n) => Math.round(n).toLocaleString("en-US");

// ---------- storage ----------
async function sha(t) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function roomCode() { const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; let s = ""; for (let i = 0; i < 5; i++) s += A[rnd(A.length)]; return s; }
async function load(room) {
  const { data, error } = await db.rpc("load_room", { p_id: String(room || "").toUpperCase() });
  if (error) fail(error.message, 500);
  if (!data) fail("Room not found.", 404);
  data.secret.uids = data.secret.uids || {};
  return data;
}
// Changes a room with optimistic locking. fn may run more than once, so it only edits st/sec and
// lists money and stats to move in fx; those run once, after the save succeeds.
async function mutate(room, fn) {
  for (let tries = 0; tries < 5; tries++) {
    const { state: st, secret: sec, version } = await load(room);
    const fx = { pay: [], stats: [] };
    const out = await fn(st, sec, fx);
    if (out === SKIP) return { st, sec, out: null };
    harvest(st, sec, fx);
    const { data: ok, error } = await db.rpc("save_room", { p_id: st.code, p_version: version, p_state: st, p_secret: sec });
    if (error) fail(error.message, 500);
    if (ok) { await effects(fx); return { st, sec, out }; }
  }
  fail("The table is busy, try again.", 409);
}
async function effects(fx) {
  for (const { uid, amount } of fx.pay) if (uid && amount > 0) await db.rpc("wallet_give", { p_uid: uid, p_amount: amount });
  for (const { uid, game, stats } of fx.stats) await db.rpc("stats_add", { p_uid: uid, p_game: game, p_stats: stats });
}
// Once per finished hand or round, record each account's result for its profile stats.
function harvest(st, sec, fx) {
  // A running French Bank table has no "over" phase: a round is finished when it has a result.
  if (st.phase !== "over" && !(st.game === "banca" && st.phase === "rolling" && st.result)) return;
  const house = HOUSE[st.game], key = house ? st.round : st.handNo;
  if ((sec.statsDone || 0) >= key) return;
  sec.statsDone = key;
  for (const p of st.players) {
    const uid = sec.uids[p.id];
    if (!uid || p.bot || p.left) continue;
    if (house) { if (st.game === "blackjack" ? p.hands.length : house.staked(p)) fx.stats.push({ uid, game: st.game, stats: house.roundStats(p) }); continue; }
    if (!p.inHand || p.start == null) continue;
    const net = p.chips - p.start;
    fx.stats.push({ uid, game: "poker", stats: { hands: 1, won: st.winners.includes(p.id) ? 1 : 0, net, best: Math.max(0, net) } });
  }
}
async function who(st, sec, token) {
  if (!token) fail("Missing token.", 401);
  const h = await sha(token), id = Object.keys(sec.tokens).find((k) => sec.tokens[k] === h);
  const i = st.players.findIndex((p) => p.id === id);
  if (i < 0) fail("You are not at this table.", 403);
  return i;
}
const isHost = (st, i) => st.players[i].id === st.hostId;

// ---------- accounts and wallet ----------
async function user(req, body = null) {
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!jwt) fail("Sign in first.", 401);
  const { data, error } = await db.auth.getUser(jwt);
  if (error || !data?.user) fail("Your session has expired. Sign in again.", 401);
  const { data: prof } = await db.from("profiles").select("id, username, avatar, color, balance, gear, owned").eq("id", data.user.id).maybeSingle();
  if (!prof) fail("Profile not found. Sign in again.", 404);
  // A player who set a slot to Random sends the skins picked for this table. Only owned ones are accepted; null is a free default.
  const o = body?.gear;
  if (o && typeof o === "object") {
    const g = { ...(prof.gear || {}) };
    for (const k of GEAR_KEYS) {
      if (!Object.hasOwn(o, k)) continue;
      const v = o[k];
      if (v === null) delete g[k];
      else if (typeof v === "string" && /^[a-z]{1,12}$/.test(v) && (prof.owned || []).includes(`${k}:${v}`)) g[k] = v;
    }
    prof.gear = g;
  }
  return prof;
}
async function take(uid, amount) {
  const { data, error } = await db.rpc("wallet_take", { p_uid: uid, p_amount: amount });
  if (error) fail(error.message, 500);
  if (!data) fail(`You need ${nf(amount)} in your wallet for this table. Refill it from your profile.`, 402);
}
// Shop items a player has in use, shown to the whole table. Only short names, only these keys.
const GEAR_KEYS = ["back", "chips", "win", "frame", "title", "bet", "emote"];
// Reactions a seat may send: the free ones plus those of the pack it has in use.
const EMOTES = {
  classic: ["clap", "laugh", "sweat", "gg", "think", "fire"],
  casino: ["chips", "dice", "cool", "cheers"],
  cyber: ["robot", "zap", "alien", "brain"],
  underworld: ["skull", "devil", "ghost", "coffin"],
  royal: ["crown", "bow", "gem", "rose"],
};
const EMOTE_GAP = 3000;
const gearOf = (me) => Object.fromEntries(GEAR_KEYS.map((k) => [k, me.gear?.[k]]).filter(([, v]) => typeof v === "string" && /^[a-z]{1,12}$/.test(v)));
const give = (uid, amount) => db.rpc("wallet_give", { p_uid: uid, p_amount: amount });
// Takes a buy-in, runs fn, and gives the money back if fn fails.
async function withBuyIn(uid, amount, fn) {
  await take(uid, amount);
  try { return await fn(); } catch (e) { await give(uid, amount); throw e; }
}
async function signup(b) {
  const username = String(b.username || "").trim(), password = String(b.password || "");
  if (!/^[A-Za-z0-9_]{3,16}$/.test(username)) fail("Usernames have 3 to 16 letters, numbers or _.");
  if (password.length < 6 || password.length > 72) fail("Passwords need at least 6 characters.");
  const avatar = AVATARS.includes(b.avatar) ? b.avatar : AVATARS[0], color = COLORS.includes(b.color) ? b.color : COLORS[0];
  const { data, error } = await db.auth.admin.createUser({ email: emailOf(username), password, email_confirm: true, user_metadata: { username } });
  if (error) fail(/already|exists|registered/i.test(error.message) ? "That username is taken." : error.message, 409);
  const { error: e2 } = await db.from("profiles").insert({ id: data.user.id, username, avatar, color });
  if (e2) { await db.auth.admin.deleteUser(data.user.id); fail(e2.code === "23505" ? "That username is taken." : e2.message, 409); }
  return { ok: true };
}
// Chips a player has at the table, including what is in play, for when a room closes.
function chipsHeld(st, p) {
  if (st.game === "banca" || st.game === "roulette") return HOUSE[st.game].held(st, p);
  if (st.game === "blackjack") return p.chips + p.bet + (st.phase === "playing" || st.phase === "insurance" ? p.hands.reduce((a, h) => a + h.bet, 0) + (st.phase === "insurance" ? p.ins || 0 : 0) : 0);
  return p.chips + (st.phase === "playing" ? p.total || 0 : 0);
}
// Rooms idle for 2 days close; everyone's chips go back to their wallets.
async function cleanup() {
  const { data: old } = await db.from("rooms").select("id").lt("updated_at", new Date(Date.now() - 2 * 864e5).toISOString()).limit(20);
  for (const { id } of old || []) {
    const { data: d } = await db.rpc("load_room", { p_id: id });
    if (!d) continue;
    const { data: gone } = await db.from("rooms").delete().eq("id", id).eq("version", d.version).select("id");
    if (!gone?.length) continue;
    const uids = d.secret.uids || {};
    for (const p of d.state.players || []) if (uids[p.id] && !p.left) { const v = chipsHeld(d.state, p); if (v > 0) await give(uids[p.id], v); }
  }
}

// Profit or loss of people who left, kept in the room so its leaderboard still counts them.
function keepResult(st, p, cashed) {
  const net = cashed - st.settings.stack * (1 + (p.rebuys || 0));
  st.past = st.past || [];
  const old = st.past.find((x) => x.name === p.name);
  if (old) Object.assign(old, { av: p.av, col: p.col, net: old.net + net });
  else st.past.push({ name: p.name, av: p.av, col: p.col, net });
}

// Takes a seat out of the room and sends its chips back to the wallet.
function removeSeat(st, sec, fx, i) {
  const me = st.players[i], uid = sec.uids[me.id];
  delete sec.tokens[me.id];
  if (sec.seen) delete sec.seen[me.id];
  if (HOUSE[st.game]) {
    const amount = HOUSE[st.game].leave(st, sec, i);
    keepResult(st, me, amount); fx.pay.push({ uid, amount }); return;
  }
  keepResult(st, me, me.chips);
  if (st.phase === "playing") {
    // Keep the seat until the hand ends so indices (dealer, blinds, turn) stay valid.
    if (inPlay(me)) { if (st.cur === i) act(st, i, "fold"); else { me.folded = true; me.tag = "Fold"; me.tk = "f"; } }
    fx.pay.push({ uid, amount: me.chips }); me.chips = 0;
    me.left = true; log(st, `${me.name} leaves the table`); advance(st, sec);
  } else { fx.pay.push({ uid, amount: me.chips }); log(st, `${me.name} leaves the table`); st.players.splice(i, 1); }
  if (me.id === st.hostId) st.hostId = (st.players.find((p) => !p.bot && !p.left) || {}).id || null;
}

// ---------- actions ----------
async function handle(b, req) {
  const a = b.action;
  if (a === "signup") return signup(b);
  if (a === "peek") {
    const { state: st } = await load(b.room);
    return { room: st.code, game: gameOf(st.game), stack: st.settings.stack,
      players: st.players.filter((p) => !p.bot && !p.left).length, full: st.players.length >= (HOUSE[st.game]?.MAX_SEATS ?? MAX_SEATS) };
  }
  if (a === "create") {
    const me = await user(req, b);
    await cleanup();
    const game = gameOf(b.game), stack = STACKS.includes(+b.stack) ? +b.stack : 1000;
    return withBuyIn(me.id, stack, async () => {
      const id = crypto.randomUUID(), token = crypto.randomUUID(), base = { id, name: me.username, av: me.avatar, col: me.color, gear: gearOf(me), bot: false, chips: stack };
      let st;
      if (HOUSE[game]) { st = HOUSE[game].newState("", { stack }, id); st.players.push(HOUSE[game].seat(base)); }
      else {
        const dif = DIFF[b.dif] ? b.dif : "easy", bots = Math.max(0, Math.min(MAX_SEATS - 1, +b.bots || 0));
        st = { game, code: "", settings: { dif, stack }, hostId: id, players: [seat(base)],
          phase: "lobby", dealerId: null, dealer: 0, sb: -1, bb: -1, cur: -1, curBet: 0, minR: BB, board: [], street: 0, show: false,
          winners: [], res: "", handNo: 0, deadline: null, log: [] };
        for (let k = 0; k < bots; k++) st.players.push(mkBot(st));
      }
      for (let tries = 0; tries < 6; tries++) {
        st.code = roomCode();
        const { error } = await db.from("rooms").insert({ id: st.code, state: st });
        if (error) { if (error.code === "23505") continue; fail(error.message, 500); }
        const { error: e2 } = await db.from("room_secrets").insert({ room_id: st.code, tokens: { [id]: await sha(token) }, data: { uids: { [id]: me.id } } });
        if (e2) { await db.from("rooms").delete().eq("id", st.code); fail(e2.message, 500); }
        return { room: st.code, playerId: id, token, state: st };
      }
      fail("Could not create a room, try again.", 500);
    });
  }
  if (a === "join") {
    const me = await user(req, b), { state: st0, secret: sec0 } = await load(b.room);
    const token = crypto.randomUUID(), h = await sha(token);
    // Already seated (another device, or a lost token): hand out a new token for the same seat.
    const mine = (st, sec) => st.players.find((p) => sec.uids[p.id] === me.id && !p.left);
    if (mine(st0, sec0)) {
      const { st, out } = await mutate(b.room, (st, sec) => {
        const p = mine(st, sec); if (!p) fail("Try joining again.", 409);
        sec.tokens[p.id] = h; (sec.seen = sec.seen || {})[p.id] = Date.now(); Object.assign(p, { av: me.avatar, col: me.color, gear: gearOf(me), dev: (p.dev || 0) + 1 }); return p.id;
      });
      return { room: st.code, playerId: out, token, state: st };
    }
    return withBuyIn(me.id, st0.settings.stack, async () => {
      const id = crypto.randomUUID();
      const { st } = await mutate(b.room, (st, sec) => {
        const house = HOUSE[st.game];
        if (st.players.length >= (house?.MAX_SEATS ?? MAX_SEATS)) fail("This table is full.");
        if (mine(st, sec)) fail("You are already at this table.", 409);
        const base = { id, name: me.username, av: me.avatar, col: me.color, gear: gearOf(me), bot: false, chips: st.settings.stack };
        st.players.push(house ? house.seat(base) : seat(base));
        sec.tokens[id] = h; sec.uids[id] = me.id; (sec.seen = sec.seen || {})[id] = Date.now();
        if (!st.hostId) st.hostId = id;
        log(st, `${me.username} sits down` + (st.phase === "playing" ? (house ? " and plays from the next round" : " and plays from the next hand") : ""));
      });
      return { room: st.code, playerId: id, token, state: st };
    });
  }
  // Signing in on another device: find this account's seat and hand it a new token, which shuts the
  // old device out. It never takes a buy-in, so it cannot seat anyone who is not already there.
  if (a === "resume") {
    const me = await user(req), token = crypto.randomUUID(), h = await sha(token);
    const { data, error } = await db.from("room_secrets").select("room_id, data, rooms(state, updated_at)").like("data->>uids", `%${me.id}%`);
    if (error) fail(error.message, 500);
    const seatOf = (st, uids) => st.players.find((p) => uids[p.id] === me.id && !p.left);
    const found = (data || []).filter((r) => r.rooms && seatOf(r.rooms.state, r.data.uids || {}))
      // The room this device was last in comes first, then the one touched most recently.
      .sort((x, y) => (y.room_id === b.room) - (x.room_id === b.room) || Date.parse(y.rooms.updated_at) - Date.parse(x.rooms.updated_at))[0];
    if (!found) return { room: null };
    const { st, out } = await mutate(found.room_id, (st, sec) => {
      const p = seatOf(st, sec.uids); if (!p) return SKIP;
      sec.tokens[p.id] = h; (sec.seen = sec.seen || {})[p.id] = Date.now(); p.dev = (p.dev || 0) + 1; return p.id;
    });
    if (!out) return { room: null };
    return { room: st.code, playerId: out, token, state: st };
  }
  if (a === "cards") {
    const { state: st, secret: sec } = await load(b.room);
    const i = await who(st, sec, b.token);
    return { cards: (sec.holes || {})[st.players[i].id] || [], state: st };
  }
  // Every open page reports in. "active" means its player touched it since the last report.
  // Each report also removes whoever has been quiet too long, closed pages included.
  if (a === "here") {
    const { st, out } = await mutate(b.room, async (st, sec, fx) => {
      const me = st.players[await who(st, sec, b.token)].id, now = Date.now(), seen = sec.seen || (sec.seen = {});
      let changed = false;
      // Only pages that report are swept: an older page still open would otherwise be thrown out.
      const reports = sec.reports || (sec.reports = {});
      if (!reports[me]) { reports[me] = true; changed = true; }
      if (b.active === true && now - (seen[me] || 0) >= SAVE_MS) { seen[me] = now; changed = true; }
      for (const p of st.players) if (!p.bot && !p.left && !seen[p.id]) { seen[p.id] = now; changed = true; }
      const idle = idleIds(st, seen, now).filter((id) => reports[id]);
      for (const id of idle) {
        const i = st.players.findIndex((p) => p.id === id && !p.left);
        if (i < 0) continue;
        log(st, `${st.players[i].name} was idle for 3 minutes`);
        removeSeat(st, sec, fx, i);
      }
      return changed || idle.length ? { gone: idle.includes(me) } : SKIP;
    });
    return { state: st, gone: !!out?.gone };
  }
  if (a === "tick") {
    const { st } = await mutate(b.room, (st, sec) => {
      // A French Bank room opened before tables ran continuously moves over to the running table.
      if (st.game === "banca" && (st.phase === "betting" || st.phase === "over")) { BF.start(st, sec); return; }
      if (HOUSE[st.game]) return HOUSE[st.game].tick(st, sec) ? undefined : SKIP;
      if (!st.deadline || Date.now() < st.deadline) return;
      if (st.phase === "playing") {
        const p = st.players[st.cur]; if (!p || p.bot) return;
        act(st, st.cur, st.curBet - p.bet > 0 ? "fold" : "check"); p.tag += " (time)";
        advance(st, sec);
      } else if (st.phase === "over") startHand(st, sec);
    });
    return { state: st };
  }
  if (a === "rebuy") {
    const { state: st0, secret: sec0 } = await load(b.room);
    const uid = sec0.uids[st0.players[await who(st0, sec0, b.token)].id];
    if (!uid) fail("This seat has no account.", 403);
    return withBuyIn(uid, st0.settings.stack, async () => {
      const { st } = await mutate(b.room, async (st, sec) => {
        const me = st.players[await who(st, sec, b.token)], stack = st.settings.stack;
        const house = HOUSE[st.game];
        if (house ? (st.game === "blackjack" ? me.chips + me.bet : chipsHeld(st, me)) >= house.MIN_BET : me.chips > 0) fail("You still have chips.");
        me.chips += stack; me.out = false; me.rebuys = (me.rebuys || 0) + 1;
        log(st, `${me.name} rebuys for ${nf(stack)}`);
      });
      return { state: st };
    });
  }
  // Everything below needs a seat.
  const res = await mutate(b.room, async (st, sec, fx) => {
    const i = await who(st, sec, b.token), me = st.players[i], uid = sec.uids[me.id];
    (sec.seen = sec.seen || {})[me.id] = Date.now();
    if (a === "leave") { removeSeat(st, sec, fx, i); return null; }
    if (a === "emote") {
      // Every pack the player owns is allowed, not just one.
      const { data: pr } = await db.from("profiles").select("owned").eq("id", uid).maybeSingle();
      const owned = pr?.owned || [];
      if (!EMOTES.classic.includes(b.k) && !Object.keys(EMOTES).some((n) => owned.includes(`emote:${n}`) && EMOTES[n].includes(b.k))) fail("You don't have that reaction.");
      if (Date.now() - (me.em?.at || 0) < EMOTE_GAP) fail("Wait a moment before reacting again.", 429);
      me.em = { k: b.k, at: Date.now(), n: (me.em?.n || 0) + 1 };
      return me.id;
    }
    const house = HOUSE[st.game];
    if (house) {
      switch (a) {
        case "start":
          if (!isHost(st, i)) fail("Only the host can start.");
          if (st.phase !== "lobby") fail("A round is already running.");
          if (house.start) house.start(st, sec); else house.openBetting(st, sec); break;
        case "bet": house.placeBet(st, sec, i, st.game === "blackjack" ? b.amount : b.bets); break;
        case "act": if (st.game !== "blackjack") fail("Unknown action."); BJ.act(st, sec, i, b.type); break;
        case "insure": if (st.game !== "blackjack") fail("Unknown action."); BJ.insure(st, sec, i, b.take === true); break;
        case "next":
          if (st.phase !== "over") fail("The round is not over yet.");
          if (st.game === "banca" || st.game === "roulette") fail("The table keeps running.");
          house.openBetting(st, sec); break;
        default: fail("Unknown action.");
      }
      return me.id;
    }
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
      case "sitout": me.out = !!b.out; break;
      default: fail("Unknown action.");
    }
    return me.id;
  });
  if (HOUSE[res.st.game] || !res.out) return { state: res.st };
  return { state: res.st, cards: (res.sec.holes || {})[res.out] || [] };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    if (req.method !== "POST") fail("Use POST.", 405);
    const body = await req.json().catch(() => fail("Bad JSON."));
    const out = await handle(body, req);
    return new Response(JSON.stringify(out), { headers: { ...CORS, "Content-Type": "application/json" } });
  } catch (e) {
    const status = e instanceof HttpError || e.status ? e.status : 500;
    if (status === 500) console.error(e);
    return new Response(JSON.stringify({ error: e.message || "Server error" }), { status, headers: { ...CORS, "Content-Type": "application/json" } });
  }
});
