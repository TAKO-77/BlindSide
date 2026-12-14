# Product Requirements Document

## 01 Product Overview
- **Product name:** BlindSide
- **Tagline:** Poker, blackjack, French Bank and roulette with friends.
- **Description:** BlindSide teaches no-limit Texas Hold'em and blackjack by playing, and has the Portuguese dice game Banca Francesa and European roulette. You practise against bots or the dealer with a coach that explains every decision, or open a room and play with friends from your phones. One account keeps a practice-chip wallet and your stats.
- **Platforms:** one installable web app (PWA) for phones and computers, published at https://tako-77.github.io/BlindSide/.

## 02 Problem
Most card game apps are built around real money and ads. Beginners have nowhere simple to learn why a call or a fold is right, and friends have no quick way to play a private game with practice chips.

## 03 Goal
A free table where a beginner learns the maths of each decision while playing, and where a group of friends can start a private game in seconds from a shared link. A simple account (username and password, no email) keeps the wallet and stats across devices.

## 04 Target Users
- Beginners learning the rules, hand rankings and pot odds.
- Casual players who want to practise decisions against bots.
- Groups of friends who want a quick private game with practice chips.

## 05 Core Features
- **Account:** username (3 to 16 letters, numbers or _) and password, no email. There is no password reset.
- **Home screen:** pick Texas Hold'em, blackjack, French Bank or roulette, or join any room by its code.
- **Wallet:** one balance of practice chips shared by all games. It starts at 10,000 and can be refilled to 10,000 for free when it drops under 100. Poker buy-ins and blackjack bets come out of it, and chips left at a table go back to it.
- **Profile:** avatar (an emoji on a coloured background, picked from a set), wallet, refill, and stats per game (hands, wins, win rate, net chips, biggest win; blackjack also counts losses, pushes and blackjacks; French Bank and roulette count rounds, wins, losses and even rounds).
- **Shop:** cosmetics only, no advantage at the table. Avatars, avatar frames, titles, card faces, card backs, chip sets, tables, French Bank dice and dice cups, emote packs, bet effects, win effects and sound packs, each with a rarity (common, rare, epic, legendary, mythic; 1,800 to 12,000 chips), plus six matching collections (Emerald, Velvet Casino, Cyber, Underworld, Royal, Diamond VIP) at 25% off, 30% for Royal and Diamond VIP, charged only on the pieces not yet owned. Items can be previewed, filtered by rarity or ownership, bought; owned looks are picked on the profile (buying also equips); win and bet effects can be turned off in the profile; table sounds and background music each have a switch and a volume (profile and View menu), both off until turned on or a sound pack is bought. The five sound packs are Jazz & Blues, one per rarity, with a 6 s preview in the shop. Only winnings can be spent (chips above 10,000), so the free refill pays for nothing (a refill is refused while chips are still on a table). In online rooms everyone sees your avatar, frame, title, card back, chips, bet effect, win effect and reactions; the table, card faces, dice, dice cup and sound pack are yours only. Reactions are fixed callouts, at most one every 3 s; there is no free text. A bet effect plays on an all-in or from 500 chips.
- **Blackjack:** solo against the dealer or online with up to 7 friends. 6 decks, the dealer stands on soft 17 and peeks for blackjack, blackjack pays 3 to 2, double on any first two cards, split up to 4 hands (split aces take one card), insurance when the dealer shows an ace (half the bet, pays 2 to 1), late surrender on the first two cards (half the bet back). Bets 10 to 5,000. A basic-strategy coach shows the recommended move and why. Above the table, session stats show the net result, hands, hands won and biggest win since you sat down; they reset when you leave.
- **French Bank (Banca Francesa):** solo against the bank or online with up to 6 friends. Three dice are thrown until the total decides: Small (5, 6, 7) and Big (14, 15, 16) pay 1 to 1, three aces pay 61 to 1 and beat both, other totals are thrown again. Bets on one spot or several, 10 to 5,000 on Small and Big, 10 to 500 on Aces. Solo plays one round per Roll. An online table never stops throwing (one throw every few seconds), and a bet made while a round is in progress only counts from the next one. Shows the last 50 results and session stats. There is no coach, since no choice changes the odds.
- **Roulette:** solo against the house or online with up to 6 friends. European wheel (one zero) and the full table: straight, split, street, trio, corner, first four, line, dozens, columns, red/black, even/odd, 1-18/19-36. A bet on n numbers pays 36/n - 1 to 1. Bets from 10, up to 500 per inside spot and 5,000 per outside spot. Solo spins when you press Spin. An online table spins when everyone has bet or after 30 s, then opens the next round on its own. Shows the last numbers and session stats. There is no coach, since no choice changes the odds.
- **Practice table:** 1 to 8 bots, three difficulties (Easy, Medium, Hard), buy-in of 1,000, 2,000 or 5,000 chips, blinds 10/20.
- **Offline and online:** each game first asks which one. Offline is practice poker or a solo game; online is a room.
- **Room leaderboard:** each online room ranks the players now at the table by profit or loss since the room was created.
- **Home game:** a money counter for a real-life night, in euros. Buy-in and chip value, players, rebuys, final chip counts, who pays whom, and a history with all-time results per player. One person keeps it on their device; it works offline and the app never moves money.
- **Skip to result:** in practice poker, after folding, the rest of the hand plays at once.
- **Offline:** without a connection the online-room options are hidden and a notice says why; practice and solo games still work.
- **Odds assistant:** win, tie and lose from Monte Carlo run-outs, hand strength, price to call and a live recommended action.
- **Cheat sheet:** hand rankings, the actions on your turn and the order of a hand.
- **View menu:** show or hide the odds assistant, the cheat sheet, the recommended actions and the bots' cards. **Just the table** hides all the helpers at once and brings them back when turned off. At the blackjack table the menu has Just the table, the rules panel and the recommended actions.
- **Play with friends:** create a room, share the link or the 5-letter code, add or remove bots, 30 seconds per turn, rebuy when out of chips. Up to 9 seats.
- **Phone:** landscape layout at the table, portrait layout on request, installable from the browser, practice mode offline, the table resumes after closing the app.

## 06 Out of Scope
- Real money, deposits, payouts or anything that could be gambling. The home game counter only records what friends owe each other.
- Email, password reset, friends lists, chat and global leaderboards.
- Blackjack side bets and early surrender.
- Tournaments, other poker variants and limit betting.

## 07 Success Metrics
- Players who open the odds assistant keep playing past 20 hands.
- Rooms that start a hand within two minutes of being created.
