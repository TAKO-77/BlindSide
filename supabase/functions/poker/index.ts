// @ts-nocheck
// BlindSide dealer: the only place that sees the deck and everyone's hole cards.
// Clients call it with { action, room, token, ... } and read public table state from `rooms` via Realtime.
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  BB, DIFF, MAX_SEATS, HttpError, fail, rnd, inPlay, log, mkBot, seat, startHand, act, advance,
} from "./engine.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
// ---------- storage ----------
async function sha(t) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function roomCode() { const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; let s = ""; for (let i = 0; i < 5; i++) s += A[rnd(A.length)]; return s; }
const cleanName = (n) => (String(n || "").replace(/[^\p{L}\p{N} _.-]/gu, "").trim().slice(0, 16)) || "Player";
async function load(room) {
  const { data, error } = await db.rpc("load_room", { p_id: String(room || "").toUpperCase() });
  if (error) fail(error.message, 500);
  if (!data) fail("Room not found.", 404);
  return data;
}
async function mutate(room, fn) {
  for (let tries = 0; tries < 5; tries++) {
    const { state: st, secret: sec, version } = await load(room);
    const out = await fn(st, sec);
    const { data: ok, error } = await db.rpc("save_room", { p_id: st.code, p_version: version, p_state: st, p_secret: sec });
    if (error) fail(error.message, 500);
    if (ok) return { st, sec, out };
  }
  fail("The table is busy, try again.", 409);
}
async function who(st, sec, token) {
  if (!token) fail("Missing token.", 401);
  const h = await sha(token), id = Object.keys(sec.tokens).find((k) => sec.tokens[k] === h);
  const i = st.players.findIndex((p) => p.id === id);
  if (i < 0) fail("You are not at this table.", 403);
  return i;
}
const isHost = (st, i) => st.players[i].id === st.hostId;

// ---------- actions ----------
async function handle(b) {
  const a = b.action;
  if (a === "create") {
    await db.from("rooms").delete().lt("updated_at", new Date(Date.now() - 2 * 864e5).toISOString());
    const dif = DIFF[b.dif] ? b.dif : "easy", stack = [1000, 2000, 5000].includes(+b.stack) ? +b.stack : 1000;
    const bots = Math.max(0, Math.min(MAX_SEATS - 1, +b.bots || 0));
    const id = crypto.randomUUID(), token = crypto.randomUUID();
    const st = { code: "", settings: { dif, stack }, hostId: id, players: [seat({ id, name: cleanName(b.name), bot: false, chips: stack })],
      phase: "lobby", dealerId: null, dealer: 0, sb: -1, bb: -1, cur: -1, curBet: 0, minR: BB, board: [], street: 0, show: false,
      winners: [], res: "", handNo: 0, deadline: null, log: [] };
    for (let k = 0; k < bots; k++) st.players.push(mkBot(st));
    for (let tries = 0; tries < 6; tries++) {
      st.code = roomCode();
      const { error } = await db.from("rooms").insert({ id: st.code, state: st });
      if (error) { if (error.code === "23505") continue; fail(error.message, 500); }
      const { error: e2 } = await db.from("room_secrets").insert({ room_id: st.code, tokens: { [id]: await sha(token) } });
      if (e2) fail(e2.message, 500);
      return { room: st.code, playerId: id, token, state: st };
    }
    fail("Could not create a room, try again.", 500);
  }
  if (a === "join") {
    const id = crypto.randomUUID(), token = crypto.randomUUID(), h = await sha(token);
    const { st } = await mutate(b.room, (st, sec) => {
      if (st.players.length >= MAX_SEATS) fail("This table is full.");
      const p = seat({ id, name: cleanName(b.name), bot: false, chips: st.settings.stack });
      if (st.players.some((q) => q.name === p.name)) p.name = (p.name + " " + (st.players.length + 1)).slice(0, 16);
      st.players.push(p); sec.tokens[id] = h;
      log(st, `${p.name} sits down` + (st.phase === "playing" ? " and plays from the next hand" : ""));
    });
    return { room: st.code, playerId: id, token, state: st };
  }
  if (a === "cards") {
    const { state: st, secret: sec } = await load(b.room);
    const i = await who(st, sec, b.token);
    return { cards: sec.holes[st.players[i].id] || [], state: st };
  }
  if (a === "tick") {
    const { st } = await mutate(b.room, (st, sec) => {
      if (!st.deadline || Date.now() < st.deadline) return;
      if (st.phase === "playing") {
        const p = st.players[st.cur]; if (!p || p.bot) return;
        act(st, st.cur, st.curBet - p.bet > 0 ? "fold" : "check"); p.tag += " (time)";
        advance(st, sec);
      } else if (st.phase === "over") startHand(st, sec);
    });
    return { state: st };
  }
  // Everything below needs a seat.
  const res = await mutate(b.room, async (st, sec) => {
    const i = await who(st, sec, b.token), me = st.players[i];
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
      case "rebuy":
        if (me.chips > 0) fail("You still have chips.");
        me.chips = st.settings.stack; me.out = false; me.rebuys = (me.rebuys || 0) + 1;
        log(st, `${me.name} rebuys for ${st.settings.stack}`); break;
      case "sitout": me.out = !!b.out; break;
      case "leave":
        delete sec.tokens[me.id];
        if (st.phase === "playing") {
          // Keep the seat until the hand ends so indices (dealer, blinds, turn) stay valid.
          if (inPlay(me)) { if (st.cur === i) act(st, i, "fold"); else { me.folded = true; me.tag = "Fold"; me.tk = "f"; } }
          me.left = true; log(st, `${me.name} leaves the table`); advance(st, sec);
        } else { log(st, `${me.name} leaves the table`); st.players.splice(i, 1); }
        if (me.id === st.hostId) st.hostId = (st.players.find((p) => !p.bot && !p.left) || {}).id || null;
        break;
      default: fail("Unknown action.");
    }
    return st.players.find((p) => p.id === me.id)?.id;
  });
  const myId = res.out;
  return { state: res.st, cards: myId ? res.sec.holes[myId] || [] : [] };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    if (req.method !== "POST") fail("Use POST.", 405);
    const body = await req.json().catch(() => fail("Bad JSON."));
    const out = await handle(body);
    return new Response(JSON.stringify(out), { headers: { ...CORS, "Content-Type": "application/json" } });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (status === 500) console.error(e);
    return new Response(JSON.stringify({ error: e.message || "Server error" }), { status, headers: { ...CORS, "Content-Type": "application/json" } });
  }
});
