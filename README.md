<p align="center">
  <img src="icons/icon-192.png" alt="BlindSide logo" width="96" height="96">
</p>

<h1 align="center">BlindSide</h1>

<p align="center">
  <strong>Learn and play Texas Hold'em and blackjack, plus French Bank.</strong><br>
  Against bots with a coach, or with friends from your phones. Practice chips only, never real money.
</p>

<p align="center">
  <img alt="Web, Android and iPhone" src="https://img.shields.io/badge/Web%20%C2%B7%20Android%20%C2%B7%20iPhone-1c1c1c?style=flat-square">
  <a href="https://tako-77.github.io/BlindSide/"><img alt="Web app" src="https://img.shields.io/badge/web%20app-open-b7f23a?style=flat-square"></a>
</p>

<p align="center">
  <a href="https://tako-77.github.io/BlindSide/"><strong>Play in the browser</strong></a>
  &nbsp;·&nbsp;
  <a href="#install"><strong>Install on your phone</strong></a>
</p>

<p align="center">
  <img src="docs/images/poker.png" alt="A poker table against four bots, with the odds assistant recommending an action" width="900">
</p>

## Why BlindSide

- **Learn while you play.** An odds assistant at the poker table and a basic-strategy coach at blackjack explain each decision.
- **Play with friends.** Create a room and share the link or the 5-letter code. Bots can fill empty poker seats.
- **Works offline.** Practice poker, solo blackjack and solo French Bank run without a connection, and results sync later.
- **Home games too.** A money counter for a real-life night works out who pays whom.
- **One account.** A single wallet of practice chips and your stats for both games, with only a username and password.
- **No real money.** The app never moves money. The play wallet starts at 10,000 chips and refills for free when it drops under 100.

## Features

### Texas Hold'em

No-limit Hold'em against 1 to 8 bots on three difficulties, or online with up to 9 seats. The odds assistant shows win, tie and lose odds from Monte Carlo run-outs, hand strength, the price to call and a recommended action. A cheat sheet lists the hand rankings, and the View menu hides any helper.

### Blackjack

Solo against the dealer or online with up to 7 players. 6 decks, blackjack pays 3 to 2, the dealer stands on soft 17, with double, split, insurance and surrender.

<p align="center"><img src="docs/images/blackjack.png" alt="A blackjack hand with the strategy coach recommending a move" width="900"></p>

### French Bank

The Portuguese dice game Banca Francesa, solo or online with up to 7 players. Small (5, 6, 7) and Big (14, 15, 16) pay 1 to 1, three aces pay 61 to 1, and any other total is thrown again.

### Roulette

European roulette with one zero and the full betting table, from single numbers to red or black, solo or online with up to 7 players.

### Home game

A money counter for a real-life night, in euros. Set the buy-in and chips, add players and rebuys, then type each final stack to see who pays whom. Saved nights build up all-time results per player. After you have signed in once it works offline, and it never moves money.

<p align="center"><img src="docs/images/homegame.png" alt="Home game with four players, their final chips and who pays whom" width="900"></p>

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>Shop</h3>
      <p>Avatars, card backs, chips, tables and win effects. Looks only, paid with winnings above 10,000 chips.</p>
      <img src="docs/images/shop.png" alt="The shop with avatars of different rarities">
    </td>
    <td width="50%" valign="top">
      <h3>Profile</h3>
      <p>Your avatar, your wallet and your stats for each game, kept across devices.</p>
      <img src="docs/images/profile.png" alt="Profile with wallet and stats for poker and blackjack">
    </td>
  </tr>
</table>

### Phone

<p align="center">
  <img src="docs/images/phone-home.png" alt="Home screen on a phone" width="240">
  &nbsp;
  <img src="docs/images/phone-shop.png" alt="Shop on a phone" width="240">
  &nbsp;
  <img src="docs/images/phone-homegame.png" alt="Home game results on a phone" width="240">
</p>

<p align="center">
  <img src="docs/images/phone-table.png" alt="Poker table on a phone in landscape" width="600">
</p>

Tables open in landscape on phones, with a portrait layout on request.

> The screenshots use demo data.

## Install

BlindSide is a web app (PWA), so it installs from [the browser](https://tako-77.github.io/BlindSide/):

- **Android (Chrome):** open the address and choose **⋮ → Install app**.
- **iPhone (Safari):** open the address and choose **Share → Add to Home Screen**.

## Shortcuts

| Key | Action |
| --- | --- |
| `F` `C` `R` | Poker: fold, check or call, bet or raise |
| `H` `S` `D` `P` `R` | Blackjack: hit, stand, double, split, surrender |
| `N` | Next hand |

## Accounts and data

Sign up with a username and password, no email, so a password can't be reset. Wallet and stats are stored in Supabase. Games on the device update the wallet at once and sync when there is a connection. Home game nights are kept only on the device where you record them, under your account.

In online rooms the server deals the cards. Each player only receives their own, and other hands become visible at showdown.

## Updates

New versions install on their own. A practice table is saved and reloads at once; in an online room the update waits for the lobby, then reconnects you to the same seat.

## Development

The app is a single `index.html` with no build step. Supabase provides accounts, the database and the Edge Function that deals online games. More detail is in the [PRD](docs/PRD.md), the [design system](docs/DESIGN_SYSTEM.md) and the [architecture](docs/ARCHITECTURE.md).

Serve the folder with any static server and open http://localhost:8000:

```sh
python -m http.server 8000
```

Run the engine tests (Node 22.18 or later):

```sh
node scripts/test-engine.ts
node scripts/test-blackjack.ts
node scripts/test-banca.ts
node scripts/test-roulette.ts
```

To use your own Supabase project, link it and deploy, then set `SBURL` and `SBKEY` in `index.html`:

```sh
supabase link --project-ref <your-project-ref>
supabase db push
supabase functions deploy poker --no-verify-jwt
```

Change `VERSION` in `sw.js` whenever you change `index.html`, the icons or the manifest, so installed apps fetch the new files.
