# Design System

## 01 Brand Identity
A dark card room: near-black shell, green felt table, ivory cards and chips in red, green and black. One lime accent marks the player's turn and the primary actions. Dark theme only.

The interface follows Apple's design language: the system font, translucent glass bars and sheets over the content, soft large corners, segmented controls, Apple's dark system colours for the actions, and buttons that shrink on press and spring back.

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
| `--bg` | #0B0B0C | Page background |
| `--pan` | #1C1C1E | Panels |
| `--pan2` | #2C2C2E | Inputs, choice cards |
| `--line` | #38383A | Borders, dividers |
| `--hair` | rgba(255,255,255,.08) | Hairline edges of panels and glass |
| `--fill` | rgba(118,118,128,.24) | Segmented controls, wallet pill |
| `--glass` | rgba(28,28,30,.72) | Glass surfaces (with `backdrop-filter`) |
| `--ink` | #F5F5F7 | Main text |
| `--mute` | #98989F | Secondary text, labels |
| `--felt` / `--felt2` | #1A7A4C / #0F5233 | Table felt gradient |
| `--wood` | #5A3520 | Table rail |
| `--ivory` | #FBF9F4 | Card faces |
| `--lime` | #B7F23F | Accent: your turn, primary buttons, focus ring |
| `--red` | #D8323A | Raises, the logo chip |

Action colours (cheat sheet and recommended action), from Apple's dark system palette: fold `#FF453A`, call `#409CFF`, raise `#FFD60A`, check `#30D158`. Neutral buttons are `#3A3A3C`; the selected segment is `#636366`.

Chip denominations in stacks: 100 black `#25272B`, 25 green `#1F9A5C`, 5 red `#D8323A`.

## 03 Typography
- The system font: SF Pro on iPhone and Mac, Segoe UI on Windows, Roboto on Android. No web fonts are loaded.
- `--fd` (SF Pro Display first) for headings, numbers on the table and the logo name; `--f` (SF Pro Text first) for everything else.
- Body text is tracked slightly tight (`-.011em`) and antialiased; headings `-.02em`.
- Numbers that change use `font-variant-numeric: tabular-nums`.

## 04 Layouts
| Width / shape | Layout |
|---|---|
| ≥ 1560px | Odds assistant · table · cheat sheet in three columns |
| 1100–1559px | Odds assistant and cheat sheet on the left, table on the right |
| < 1100px | One column: table, actions, odds, cheat sheet |
| ≤ 560px, portrait | Phone: seats on an arc around the player, sticky bottom action bar |
| Landscape, height ≤ 520px | Phone sideways: table on the left, action panel on the right |
| ≥ 1100px wide and ≥ 600px high, **Just the table** on | The table fills the window height, with bigger cards and seats; the action panel sits in a sticky column on the right. |

Screens: sign-in, home (two game cards and a room-code box), the poker and blackjack lobbies (each opens on two cards, Offline and Online; the profile opens from the wallet pill), the tables, the shop and the profile. The shop shows the spendable winnings, a segmented control of categories and a grid of item cards (two columns on a phone). The top bar has the Play/Shop tabs and the wallet pill (avatar and balance). The blackjack table is a half-moon felt with the dealer at the top and each player's hands in a row below.

On a portrait phone at the poker table, a dialog asks to turn the phone, with **Play upright instead**. Fixed UI respects `env(safe-area-inset-*)`.

## 05 Motion
- Chips fly from a seat to its bet, slide to the pot at the end of a round and arc to the winner at the end of the hand (Web Animations API, `flyIn`, `collect`, `flyOut`).
- Cards deal in with a short drop.
- Buttons, cards, tabs and choices shrink to 97% on press and spring back on release. `--spring` is a CSS `linear()` spring curve with a slight overshoot (a cubic-bezier where `linear()` is missing).
- The View menu scales out from its button; toasts rise in; on phones, dialogs slide up as bottom sheets.
- Win effects from the shop (golden glow, confetti, chip shower, fireworks) burst from the winner's seat.
- Every animation has a `prefers-reduced-motion` fallback with no movement.

### Materials and accessibility
- Glass (`--glass` plus `backdrop-filter: blur() saturate(180%)`): the top bar, the View menu, toasts, the update notice and the phone action bar. Dialogs are a dense card over a blurred backdrop. The top bar is sticky, except at a table on a phone, where it scrolls away to leave room for the table.
- `prefers-reduced-transparency`: glass turns solid and the blur is removed.
- `prefers-contrast: more`: borders and secondary text get brighter.

## 06 Components
- **Buttons:** 48px high (52px in the phone bar), 12px corners. Fold is outlined, Call is white, Raise is lime, `.prim` is lime, `.ghost` is a lime outline. In the top bar, View and `.ghost` are capsules, and so are the bet-size chips (`.q`).
- **Segmented controls:** the Play/Shop tabs and Sign in/Create account sit on `--fill`, with the selected segment in `#636366`.
- **Recommended action:** a coloured ring around the matching button and a coloured card in the odds assistant.
- **Shop art:** SVG files in `assets/shop/` (avatars 200×200, card backs 100×140, chip faces 100×100, table overlays 400×240, effect icons 100×100), replaceable file by file. Rarity colours: grey, blue, purple, gold, red; legendary and mythic get a light sweep in the shop, and legendary and mythic avatars glow.
- **Avatar:** an emoji on a round coloured background (`.av`, small `.s`, large `.xl`). 16 emoji and 8 colours.
- **Dialog:** `.modal` with a `.dlg` card (22px corners) over a blurred backdrop, used to join a room and to confirm leaving a table or signing out. On phones it is a bottom sheet.
- **Blackjack chips:** round bet buttons for 10, 25, 100 and 500, with Clear, Last bet and ×2.
- **Toast:** a glass capsule at the bottom centre, 3.5 s, for errors and confirmations.
- **Update notice:** a lime-bordered pill at the top. A new version installs straight away; in an online room it says it will install once the room is back in the lobby, then reloads into the same seat.
