# Design System

## 01 Brand Identity
A game-night card table: black room, black felt with a white rail, white cards and chips in red, green and black. A lime accent marks the player's turn and the primary actions; red and violet mark the arrows of the two game rows. Dark theme only.

The look is based on the Cards Against Humanity style (heavy Helvetica, white 2px edges, pill buttons, slightly tilted hole cards). Motion and materials stay: glass bars, segmented controls, Apple's dark system colours for the actions, and buttons that shrink on press and spring back. Items bought in the shop (tables, card backs, chips, avatars, effects) are drawn over this base look.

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
| `--bg` | #000000 | Page background |
| `--pan` | #0E0E0E | Panels |
| `--pan2` | #181818 | Inputs, choice cards |
| `--line` | #3D3D3D | Borders, dividers |
| `--edge` | #FFFFFF | Edges of panels, dialogs and buttons |
| `--hair` | rgba(255,255,255,.16) | Hairline edges of glass |
| `--fill` | rgba(255,255,255,.12) | Segmented controls, wallet pill |
| `--glass` | rgba(14,14,14,.82) | Glass surfaces (with `backdrop-filter`) |
| `--ink` | #FFFFFF | Main text |
| `--mute` | #B4B4B4 | Secondary text, labels |
| `--felt` / `--felt2` | #151515 / #000000 | Table felt gradient (Classic table) |
| `--wood` | #F2F2F2 | Table rail (Classic table) |
| `--ivory` | #FFFFFF | Card faces |
| `--lime` | #B7F23F | Accent (lime; text on it is `--onlime`, near-black): your turn, primary buttons, focus ring |
| `--red` | #FE2F2F | Signal red (the raise tag uses a darker `#C4161C` for contrast) |

The felt and rail tokens are overwritten by the table chosen in the shop (`tableApply()`), so change the Classic table in `js/shop.js`, in the `ITEM` fallback in `index.html` and in `:root`.

Action colours (cheat sheet and recommended action), from Apple's dark system palette: fold `#FF453A`, call `#409CFF`, raise `#FFD60A`, check `#30D158`. Neutral buttons are `#3A3A3C`; the selected segment is `#636366`.

Chip denominations in stacks: 100 black `#25272B`, 25 green `#1F9A5C`, 5 red `#D8323A`.

## 03 Typography
- Helvetica Neue, falling back to Helvetica and Arial. No web fonts are loaded.
- `--fd` for headings (weight 800), numbers on the table and the logo name; `--f` for everything else.
- The smallest interface text is 11px (card faces scale with the card). Field edges are `#767676`. On touch screens, controls are at least 44px high, except on a phone held sideways.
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

Screens: sign-in, home (three game rows and a room-code box), the poker, blackjack and French Bank lobbies (each opens on two cards, Offline and Online; the profile opens from the wallet pill), the tables, the shop and the profile. The shop shows the spendable winnings, a segmented control of categories and a grid of item cards (two columns on a phone). The top bar has the Play and Home game tabs, a shop icon next to the wallet and the wallet pill (avatar and balance). The blackjack table is a half-moon felt with the dealer at the top and each player's hands in a row below. The French Bank table is on that felt too, with three white 3D dice that a cup picks up, shakes and throws onto the cloth, where they land scattered with a shadow, a small panel of the last 50 results as dashes with a total per line (B, A, S) in the top right corner (below the dice on narrow screens), curved betting zones (Big above, Small below, Aces on the left) printed under BANCA FRANCESA, and the players below.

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
- **Buttons:** 48px high (52px in the phone bar), pills with a 2px white edge. Fold is outlined, Call is white, Raise and `.prim` are lime. The main actions (`.prim`, `.go2`, Call, Raise, Next hand, Take a seat, Hit, Stand) have a solid drop edge, `.ghost` is a lime outline, Stand in blackjack stays lime `#B7F23F`, its colour in the blackjack cheat sheet. Segmented controls have no edge.
- **Top tabs:** Play and Home game are plain text; the current one is white with a lime underline. The shop is a bag icon next to the wallet.
- **Looks:** the shop only sells; owned avatars, card backs, chips, tables and win effects are picked on the profile. Avatar and colour open in a dialog from the profile picture.
- **Menus:** flat. Game choices are rows split by a hairline with an arrow, and panels outside the tables have no box, except on the profile, where each section has a thin one.
- **Segmented controls:** Sign in/Create account and the shop categories sit on `--fill`, with the selected segment in `#636366`.
- **Recommended action:** a coloured ring around the matching button and a coloured card in the odds assistant.
- **Shop art:** SVG files in `assets/shop/` (avatars 200×200, card backs 100×140, chip faces 100×100, table overlays 400×240, effect icons 100×100), replaceable file by file. Rarity colours: grey, blue, purple, gold, red; legendary and mythic get a light sweep in the shop, and legendary and mythic avatars glow.
- **Avatar frames:** SVG ornaments in `assets/shop/frame/` (100×100, the avatar fills radius 34.7), drawn at 144% of the avatar: a still layer and a `-fx` layer that CSS animates. Reduced motion leaves both still.
- **Avatar:** an emoji on a round coloured background (`.av`, small `.s`, large `.xl`). 16 emoji and 8 colours.
- **Dialog:** `.modal` with a `.dlg` card (22px corners) over a blurred backdrop, used to join a room and to confirm leaving a table or signing out. On phones it is a bottom sheet.
- **Blackjack chips:** round bet buttons for 10, 25, 100 and 500, with Clear, Last bet and ×2.
- **Toast:** a glass capsule at the bottom centre, 3.5 s, for errors and confirmations.
- **Update notice:** a lime-bordered pill at the top. A new version installs straight away; in an online room it says it will install once the room is back in the lobby, then reloads into the same seat.
