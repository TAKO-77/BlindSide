# Architecture

## 01 Overview
One static page served by GitHub Pages, plus a Supabase project for online rooms.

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
| `index.html` | The whole app: HTML, CSS and one script. Practice engine, bots, odds assistant, outs, rendering, animations, online client. |
| `sw.js` | Service worker. Network first for the page, cache first for icons and fonts, never caches Supabase. Bump `VERSION` on every change. |
| `manifest.webmanifest` | PWA manifest: name, icons, landscape orientation. |
| `icons/`, `og-image.png` | App icons and the link preview image. |
| `supabase/functions/poker/index.ts` | Edge Function: HTTP actions, room storage, player tokens. |
| `supabase/functions/poker/engine.ts` | Pure table engine (dealing, betting rules, bots, showdown, side pots). No I/O. |
| `supabase/migrations/` | Tables, row level security, `load_room` / `save_room`, Realtime publication. |
| `scripts/test-engine.ts` | `node:assert` tests of the engine. |
| `docs/` | Product, design and architecture notes. |

## 03 Practice mode
Everything runs in `index.html`. The table is saved in `localStorage` (`hpt-table`) at the start and end of each hand and when the app goes to the background, and resumed on the next visit. View choices are in `hpt-view`.

## 04 Online rooms
- **Dealer on the server.** Only the Edge Function sees the deck and the hole cards. Clients call it with `{ action, room, token }`; actions are `create`, `join`, `cards`, `start`, `act`, `next`, `tick`, `add_bot`, `remove_bot`, `rebuy`, `leave`.
- **Public state** (`rooms.state`) holds seats, chips, bets, board and results. Everyone in the room reads it through Realtime, with an 8 s poll as backup. A player's own cards come only from the `cards` action or an action response.
- **Secrets** (`room_secrets`) hold the deck, the hole cards and SHA-256 hashes of the player tokens. RLS is on with no policies, so only the service role can read it.
- **Concurrency.** `save_room` writes only if the version is unchanged (optimistic locking, five retries) and stamps `state.rev`, which clients use to drop stale updates.
- **Turn clock.** A human has 30 s. Any client calls `tick` once the deadline passes; the server checks or folds for that player. Six seconds after a hand ends, `tick` starts the next one.
- **Bots** act inside the same request until a human must act, so several bot actions can arrive together.
- **Clean-up.** Rooms idle for more than 2 days are deleted when a new room is created.
- **Reconnecting.** The client keeps `{ room, token, playerId }` in `localStorage` (`bs-online`) and rejoins on the next visit.

## 05 Deploying
- **App:** push to `main`; GitHub Pages publishes in about a minute.
- **Database:** `npx supabase db push --remote` (without `--remote` the CLI targets a local stack).
- **Function:** `npx supabase functions deploy poker --no-verify-jwt`.
- **Tests:** `node scripts/test-engine.ts` (Node 22.18 or later).
