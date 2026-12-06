# Riftbound Flashcards

A small site for learning Riftbound cards. Open `index.html` in a browser. No install or server needed.

## What it does

- Shows a card name; you recall its Energy cost, Power cost, Might, type, domain and text, then flip to check.
- After flipping, rate yourself: Again, Hard, Good or Easy. Cards are scheduled with the SM-2 spaced
  repetition method: 1 day, then 6 days, then a gap that grows with how easy the card is for you.
  "Again" brings the card back in the same session and starts it over.
- "Daily review" shows the cards due today plus a set number of new ones (20 by default).
  "All cards" is free practice and does not change the schedule of cards that are not due yet.
- Filters: set, domain, type, rarity, and a text search. Picking several values in one row shows cards matching any of them.
- Progress is saved in your browser (localStorage).
- Keys: Space flips, 1 to 4 rate the card.

## Card data

All data comes from the official Riftbound card gallery by Riot Games:
https://riftbound.leagueoflegends.com/en-us/card-gallery/

`data/cards.json` holds every printing (1,408 on 6 December 2026, across Origins, Proving Grounds,
Spiritforged, Unleashed, Vendetta and Radiance). The site merges alternate-art and reprint
printings into one flashcard per card and leaves out basic runes.
Card images are loaded from Riot's servers, so they need an internet connection.

The gallery's own data has gaps for some cards. On 6 December 2026, 30 Radiance cards had a missing or
wrong domain and 13 had no card type. `scripts/repair-cards.mjs` corrects these (collector numbers are
grouped by domain, and the image description names the type) and lists every change under
`corrections` in `data/cards.json`.

To refresh after a new set (needs Node 18+):

    node scripts/fetch-cards.mjs

## Legal

Riftbound Flashcards isn't endorsed by Riot Games and doesn't reflect the views or opinions of
Riot Games or anyone officially involved in producing or managing Riot Games properties.
