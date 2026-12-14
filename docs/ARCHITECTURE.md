# Architecture

## 01 Overview
One static page served by GitHub Pages, plus a Supabase project for accounts, wallets and online rooms.

```
Phone / browser ──► index.html (game, bots, odds, UI)        GitHub Pages
      │  practice mode: everything runs in the page
      │
      └─ online mode ─► Edge Function `poker` (dealer) ──► Postgres `room_secrets` (deck, hole cards, tokens)
                        Realtime on `rooms` (public table state) ◄──┘
```

## 02 Files
| Path | What it is |
|---|---|
| `index.html` | The whole app: HTML, CSS and one script. Practice engine, bots, odds assistant, rendering, animations, online client. |
| `js/shop.js`, `assets/shop/` | Shop catalogue and its art. |
| `js/sound.js` | Table sound: procedural Jazz & Blues music and effects (`window.CasinoAudio`). A pack takes recordings instead through its `stems` URLs, which then also go in `SHELL`. |
| `sw.js` | Service worker. Network first for the page, cache first for icons and fonts, never caches Supabase. Bump `VERSION` on every change. |
| `manifest.webmanifest` | PWA manifest: name, icons, landscape orientation. |
| `icons/`, `og-image.png` | App icons and the link preview image. |
| `supabase/functions/poker/index.ts` | Edge Function: HTTP actions, room storage, player tokens. |
| `supabase/functions/poker/engine.ts` | Pure poker engine (dealing, betting rules, bots, showdown, side pots). No I/O. |
| `supabase/functions/poker/blackjack.js` | Pure blackjack engine (shoe, dealing, insurance, hit/stand/double/split/surrender, dealer, payouts, basic strategy). Plain ES module: the Edge Function uses it for rooms and the page imports it for solo play. |
| `supabase/functions/poker/banca.js` | Pure French Bank engine (bets, throws, payouts), shared by the Edge Function and the page like `blackjack.js`. |
| `supabase/migrations/` | Tables, row level security, `load_room` / `save_room`, Realtime publication. |
| `supabase/functions/poker/roulette.js` | Pure roulette engine (bets, spin, payouts), shared by the Edge Function and the page like `blackjack.js`. |
| `scripts/test-engine.ts`, `scripts/test-blackjack.ts`, `scripts/test-banca.ts`, `scripts/test-roulette.ts` | `node:assert` tests of the engines. |
| `docs/` | Product, design and architecture notes. |

## 03 Accounts and wallet
- **Sign-up** goes through the Edge Function (`signup`), which creates a Supabase Auth user with a hidden address `<username>@users.blindside.invalid` and its `profiles` row. Sign-in uses `signInWithPassword` with the same address. The session is kept in `localStorage` (`bs-auth`).
- **`profiles`** holds username, avatar, colour, `balance` and `stats` (per game). RLS lets a user read their own row and change only avatar and colour (a trigger refuses a shop avatar that isn't owned).
- **Shop** items are listed in `js/shop.js` (name, rarity, price, art) with art in `assets/shop/<category>/` (frames, titles, card faces, dice, dice cups, bet effects, and emotes are CSS or SVG in `index.html` and sounds are synthesised in `js/sound.js`, with no art files); the server keeps its own copy of ids and prices in `shop_items` and `shop_bundles`, so a catalogue change needs a migration and new files go in the `SHELL` list of `sw.js`; the `?v=` on `js/shop.js` (in the page and in `SHELL`) changes with the catalogue. `shop_buy`, `shop_buy_bundle` and `shop_equip` are the only writers of `profiles.owned` and `profiles.gear`; buying never takes the balance under 10,000. The Edge Function copies the gear the table sees onto the seat when a player creates or joins a room, and `emote` checks a reaction against the seat's pack (`EMOTES` in `index.ts` matches `EMOTE_PACKS` in `index.html`).
- **Games on the device** (practice poker, solo blackjack, solo French Bank) change the wallet locally first. The changes queue in `localStorage` (`bs-pend-<user id>`) and sync through the `wallet_apply` RPC, so play works offline. `wallet_refill` refills to 10,000 below 100.
- **Online rooms** move chips on the server only: `create`, `join` and `rebuy` take the buy-in (`wallet_take`), `leave` and the idle-room clean-up pay back (`wallet_give`), and stats are added once per finished hand (`stats_add`). These three functions are for the service role only.

## 04 Practice mode
Poker runs in `index.html`; solo blackjack uses `blackjack.js` in the page. The poker table is saved in `localStorage` (`bs-table-<user id>`) and offered again on the poker screen, with Resume or Cash out. Solo blackjack is saved in `bs-bj-<user id>`, solo French Bank, which uses `banca.js`, in `bs-bf-<user id>`, and solo roulette in `bs-rl-<user id>`. Each offline game is also copied to `solo_games`, one row per account and game, owned by one device at a time (`solo_put`, `solo_take`): opening the app or the game on another device moves it there, and the previous device drops its copy. View choices are in `hpt-view`.

## 05 Online rooms
- **Dealer on the server.** Only the Edge Function sees the deck and the hole cards. Clients call it with `{ action, room, token }`; actions are `peek`, `create`, `join`, `resume` (moves a signed-in player's seat to the device that asks), `cards`, `start`, `act`, `bet`, `insure`, `next`, `tick`, `emote`, `add_bot`, `remove_bot`, `rebuy`, `leave`. `create` and `join` need the player's sign-in token; `state.game` is `poker`, `blackjack` or `banca`.
- **Public state** (`rooms.state`) holds seats, chips, bets, board and results. Everyone in the room reads it through Realtime, with an 8 s poll as backup. A player's own cards come only from the `cards` action or an action response.
- **Secrets** (`room_secrets`) hold the deck, the hole cards and SHA-256 hashes of the player tokens. RLS is on with no policies, so only the service role can read it.
- **Concurrency.** `save_room` writes only if the version is unchanged (optimistic locking, five retries) and stamps `state.rev`, which clients use to drop stale updates.
- **Turn clock.** A human has 30 s. Any client calls `tick` once the deadline passes; the server checks or folds for that player. Six seconds after a hand ends, `tick` starts the next one.
- **Bots** act inside the same request until a human must act, so several bot actions can arrive together.
- **Blackjack rooms** have a 20 s betting window, 15 s to decide on insurance when the dealer shows an ace (silence means no), and 30 s per turn; the dealer's hole card stays in `room_secrets` until the dealer plays.
- **French Bank rooms** never stop once the host starts them: each `tick` makes one throw (3.5 s apart, 4 s after a deciding one). A new bet waits in the seat's `next` and moves into play on the first throw of the following round. Every throw is public, so there are no secrets.
- **Clean-up.** Rooms idle for more than 2 days are deleted when a new room is created, and the chips still on them go back to their owners.
- **Reconnecting.** The client keeps `{ room, token, playerId, game }` in `localStorage` (`bs-online`) and rejoins on the next visit.

## 06 Deploying
- **App:** push to `main`; GitHub Pages publishes in about a minute.
- **Database:** `npx supabase db push --remote` (without `--remote` the CLI targets a local stack).
- **Function:** `npx supabase functions deploy poker --no-verify-jwt`.
- **Tests:** `node scripts/test-engine.ts`, `node scripts/test-blackjack.ts`, `node scripts/test-banca.ts` and `node scripts/test-roulette.ts` (Node 22.18 or later).
