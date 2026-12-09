# BlindSide

Learn and play no-limit Texas Hold'em in the browser. Practice against bots with a live odds assistant, or open a room and play with friends from your phones. Practice chips only, no real money.

**Play:** https://tako-77.github.io/blindside/

## Features

- **Practice against bots:** 1 to 8 bots, three difficulties (Easy, Medium, Hard), buy-in of 1,000, 2,000 or 5,000 chips.
- **Odds assistant:** win, tie and lose odds from Monte Carlo run-outs, hand strength, price to call and a live recommended action.
- **Outs panel:** the exact cards that improve your hand and how often they arrive.
- **Cheat sheet:** hand rankings, the actions on your turn and the order of a hand.
- **Play with friends:** create a room, share the link or the 5-letter code, and add bots to fill seats. Each player gets 30 seconds per turn.
- **Animated start-up:** chips drop into a stack and the BlindSide chip spins out on top when the app opens.
- **Installable app (PWA):** works offline in practice mode and resumes your table when you come back.

## Install on your phone

- **Android (Chrome):** open the link, then ⋮ → *Install app*.
- **iPhone (Safari):** open the link, then Share → *Add to Home Screen*.

## How it is built

| Part | Where | What it does |
|---|---|---|
| App | `index.html`, `sw.js`, `manifest.webmanifest`, `icons/` | One HTML file with the table, the bots and the odds assistant. The service worker caches the app for offline use. |
| Dealer | `supabase/functions/poker/index.ts` | Supabase Edge Function. It shuffles, deals, checks every action, plays the bots and settles the pots. It is the only code that sees the deck and the hole cards. |
| Rules | `supabase/functions/poker/engine.ts` | The pure table engine used by the dealer: betting rules, hand ranking, side pots and bots. |
| Tests | `scripts/test-engine.ts` | `node:assert` tests of the engine. Run `node scripts/test-engine.ts` (Node 22.18 or later). |
| Database | `supabase/migrations/` | `rooms` holds the public table state and streams it to players with Realtime. `room_secrets` holds the deck, the hole cards and the hashed player tokens; it has no access policies, so only the Edge Function can read it. |

Each player only ever receives their own two cards. Other players' cards become visible only at showdown.

More detail is in [`docs/`](docs/): the product ([PRD](docs/PRD.md)), the [design system](docs/DESIGN_SYSTEM.md) and the [architecture](docs/ARCHITECTURE.md).

## Run it yourself

1. Serve the folder with any static server, for example `python -m http.server 8000`, and open http://localhost:8000. Practice mode needs nothing else.
2. For online rooms, create a Supabase project, then link it and deploy:

   ```sh
   supabase link --project-ref <your-project-ref>
   supabase db push
   supabase functions deploy poker --no-verify-jwt
   ```

3. In `index.html`, set `SBURL` and `SBKEY` to your project URL and publishable key.

## Updating the app

Change `VERSION` in `sw.js` (for example `blindside-v6`) whenever you change `index.html` or the icons, so installed apps fetch the new files.
