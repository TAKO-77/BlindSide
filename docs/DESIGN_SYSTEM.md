# Design System

## 01 Brand Identity
A dark card room: near-black shell, green felt table, ivory cards and chips in red, green and black. One lime accent marks the player's turn and the primary actions. Dark theme only.

### Logo
- A red poker chip with eight ivory edge marks and an ivory centre holding a black spade.
- Red `#D8323A`, ivory `#FBF9F4`, spade `#16181C`.
- Icons are generated from the same drawing: `icons/icon-192.png`, `icon-512.png`, `maskable-512.png`, `apple-touch-icon.png` (180) and `favicon.png` (64).
- Link preview image: `og-image.png`, 1200×630.

### Start-up animation (`#splash` in `index.html`)
Seven side-view chips drop into a stack with a small bounce, then the BlindSide chip is flicked off the top and spins to face the player, and the name blurs in. About 2 s. The script at the end of `index.html` waits for the animations and, when an online room is reconnecting, for it too (at most 6 s), then fades the splash out. With reduced motion the stack and the chip appear already in place.

## 02 Colour Tokens (`:root` in `index.html`)
| Token | Hex | Use |
|---|---|---|
| `--bg` | #111214 | Page background |
| `--pan` | #1B1C1F | Panels, dialogs |
| `--pan2` | #141517 | Inputs, inner boxes |
| `--line` | #2D2F34 | Borders, dividers |
| `--ink` | #F3F3F4 | Main text |
| `--mute` | #9A9CA3 | Secondary text, labels |
| `--felt` / `--felt2` | #1A7A4C / #0F5233 | Table felt gradient |
| `--wood` | #5A3520 | Table rail |
| `--ivory` | #FBF9F4 | Card faces |
| `--lime` | #B7F23F | Accent: your turn, primary buttons, focus ring |
| `--red` | #D8323A | Raises, the logo chip |

Action colours (cheat sheet and recommended action): fold `#F0545C`, call `#5AA9FF`, raise `#F2BF4A`, check `#5FD39A`.

Chip denominations in stacks: 100 black `#25272B`, 25 green `#1F9A5C`, 5 red `#D8323A`.

## 03 Typography
- **Archivo** (700/800) for headings, numbers on the table and the logo name.
- **Inter** (400–700) for everything else.
- Numbers that change use `font-variant-numeric: tabular-nums`.

## 04 Layouts
| Width / shape | Layout |
|---|---|
| ≥ 1560px | Odds assistant · table · cheat sheet in three columns |
| 1100–1559px | Odds assistant and cheat sheet on the left, table on the right |
| < 1100px | One column: table, actions, odds, outs, cheat sheet |
| ≤ 560px, portrait | Phone: seats on an arc around the player, sticky bottom action bar |
| Landscape, height ≤ 520px | Phone sideways: table on the left, action panel on the right |

Screens: sign-in, home (two game cards and a room-code box), the poker and blackjack lobbies, the tables, and the profile. The top bar has the Play/Profile tabs and the wallet pill (avatar and balance). The blackjack table is a half-moon felt with the dealer at the top and each player's hands in a row below.

On a portrait phone at the poker table, a dialog asks to turn the phone, with **Play upright instead**. Fixed UI respects `env(safe-area-inset-*)`.

## 05 Motion
- Chips fly from a seat to its bet, slide to the pot at the end of a round and arc to the winner at the end of the hand (Web Animations API, `flyIn`, `collect`, `flyOut`).
- Cards deal in with a short drop.
- Every animation has a `prefers-reduced-motion` fallback with no movement.

## 06 Components
- **Buttons:** 48px high (52px in the phone bar). Fold is outlined, Call is white, Raise is lime, `.prim` is lime, `.ghost` is a lime outline.
- **Recommended action:** a coloured ring around the matching button and a coloured card in the odds assistant.
- **Avatar:** an emoji on a round coloured background (`.av`, small `.s`, large `.xl`). 16 emoji and 8 colours.
- **Dialog:** `.modal` with a `.dlg` card, used to join a room and to confirm leaving a table or signing out.
- **Blackjack chips:** round bet buttons for 10, 25, 100 and 500, with Clear, Last bet and ×2.
- **Toast:** bottom centre, 3.5 s, for errors and confirmations.
- **Update notice:** a lime-bordered pill at the top. A new version installs straight away; in an online room it says it will install once the room is back in the lobby, then reloads into the same seat.
