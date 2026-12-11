// Who has gone quiet in a room: no seat action and no touch, click or key on their page.
export const IDLE_MS = 3 * 60 * 1000;
// Activity is saved at most this often, and the same margin is added before anyone is removed.
export const SAVE_MS = 45 * 1000;
// A seat with cards still to play for is left alone until the hand ends.
const inLiveHand = (st, p) =>
  st.game === "blackjack" ? (st.phase === "playing" || st.phase === "insurance") && p.hands.length > 0
    : st.game !== "banca" && st.phase === "playing" && !!p.inHand && !p.folded;
export const idleIds = (st, seen, now) =>
  st.players.filter((p) => !p.bot && !p.left && !inLiveHand(st, p) && now - seen[p.id] >= IDLE_MS + SAVE_MS).map((p) => p.id);
