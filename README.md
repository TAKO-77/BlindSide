# BlindSide

Learn and play no-limit Texas Hold'em and blackjack in the browser. Practice against bots or the dealer with a coach, or open a room and play with friends from your phones. Practice chips only, no real money.

**Play:** https://tako-77.github.io/BlindSide/

## Features

- **Account and wallet:** sign up with a username and password (no email). One wallet of practice chips for both games, starting at 10,000, with a free refill when it drops under 100.
- **Profile:** pick an avatar and a colour, and see your stats for each game.
- **Blackjack:** solo against the dealer or online with up to 7 friends. 6 decks, 3 to 2 blackjack, the dealer stands on soft 17, double, split, insurance and surrender, and a basic-strategy coach. Above the table, session stats show the net result, hands, hands won and biggest win since you sat down; they reset when you leave.
- **Practice against bots:** 1 to 8 bots, three difficulties (Easy, Medium, Hard), buy-in of 1,000, 2,000 or 5,000 chips.
- **Odds assistant:** win, tie and lose odds from Monte Carlo run-outs, hand strength, price to call and a live recommended action.
- **Outs panel:** the exact cards that improve your hand and how often they arrive.
- **Cheat sheet:** hand rankings, the actions on your turn and the order of a hand.
- **View menu:** show or hide the odds assistant, the cheat sheet, the recommended actions and the bots' cards. **Just the table** hides every helper at once and brings them back when turned off. At the blackjack table the menu has Just the table, the rules panel and the recommended actions.
- **Play with friends:** create a room, share the link or the 5-letter code, and add bots to fill seats. Each player gets 30 seconds per turn.
- **Animated start-up:** chips drop into a stack and the BlindSide chip spins out on top when the app opens.
- **Phone layout:** the table opens in landscape on phones, with a portrait layout on request.
- **Installable app (PWA):** works offline in practice mode and resumes your table when you come back. New versions install on their own: a practice table is saved and reloads at once; in an online room the update waits until the room is back in the lobby, then reconnects you to the same seat.
- **Link previews:** shared links show the BlindSide title and image (`og-image.png`).

## Install on your phone

- **Android (Chrome):** open the link, then ⋮ → *Install app*.
- **iPhone (Safari):** open the link, then Share → *Add to Home Screen*.

## How it is built

| Part | Where | What it does |
|---|---|---|
| App | `index.html`, `sw.js`, `manifest.webmanifest`, `icons/` | One HTML file with the table, the bots and the odds assistant. The service worker caches the app for offline use. |
| Dealer | `supabase/functions/poker/index.ts` | Supabase Edge Function. It shuffles, deals, checks every action, plays the bots and settles the pots. It is the only code that sees the deck and the hole cards. |
| Rules | `supabase/functions/poker/engine.ts`, `supabase/functions/poker/blackjack.js` | The pure engines used by the dealer: poker betting, hand ranking, side pots and bots; blackjack dealing, payouts and basic strategy (also used in the page for solo play). |
| Tests | `scripts/test-engine.ts`, `scripts/test-blackjack.ts` | `node:assert` tests of both engines. Run `node scripts/test-engine.ts` and `node scripts/test-blackjack.ts` (Node 22.18 or later). |
| Database | `supabase/migrations/` | `profiles` holds each account's avatar, wallet and stats. `rooms` holds the public table state and streams it to players with Realtime. `room_secrets` holds the deck, the hole cards and the hashed player tokens; it has no access policies, so only the Edge Function can read it. |

Each player only ever receives their own two cards. Other players' cards become visible only at showdown.

More detail is in [`docs/`](docs/): the product ([PRD](docs/PRD.md)), the [design system](docs/DESIGN_SYSTEM.md) and the [architecture](docs/ARCHITECTURE.md).

## Run it yourself

1. Serve the folder with any static server, for example `python -m http.server 8000`, and open http://localhost:8000.
2. Accounts, wallets and online rooms need a Supabase project. Create one, then link it and deploy:

   ```sh
   supabase link --project-ref <your-project-ref>
   supabase db push
   supabase functions deploy poker --no-verify-jwt
   ```

3. In `index.html`, set `SBURL` and `SBKEY` to your project URL and publishable key.

## Updating the app

Change `VERSION` in `sw.js` (for example from `blindside-v11` to `blindside-v12`) whenever you change `index.html` or the icons, so installed apps fetch the new files.
