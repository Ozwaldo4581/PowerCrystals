# Power Crystals — Foundation GDD

## Authorized rule update: landing-only Exchange

Rules profile: `foundation_v0_1`. This update supersedes the earlier Exchange pass-through rule in Foundation GDD v0.01.

- **Access:** Player and Rival each get one Exchange visit only when their final step of committed movement lands on space 12. Passing through space 12 continues movement normally, without a visit, interruption, or trade. Starting there or arriving by relocation does not open a visit.
- **Visit:** Buy 0–50 whole shares of one element with wallet crystals, sell a positive quantity of one element already held, or Pass. The visit is consumed once and landing resolves without using the board action. The Player uses the existing trade dialog; the Rival uses its existing trade strategy.
- **Unchanged (Exchange):** Share prices, ownership, market value, dividends, and mandatory debt liquidation stay as implemented. Share sales to cover mandatory debt are separate from Exchange visits. Checkpoint and Base effects still resolve on passage as well as landing under their existing rules.

## Collection, decks and victory rewards

- **Deck construction:** A match deck has exactly 50 cards and may not contain more copies of a card than the player owns. There are no other deck-building restrictions. Saved decks reference owned cards without consuming them, so several decks may share the same copies. Only a legal deck can be selected, and the selected deck is the Player's match deck. The Rival keeps its fixed 50-card deck.
- **Victory reward (temporary foundation rule):** Each completed match the human Player **wins** grants exactly **nine** cards. Each card is drawn independently, with replacement, from every implemented card definition (currently 32) at equal probability. This includes Rival cards and cards the player doesn't own. Duplicates within a pack and cards the player already owns are allowed. There are no rarity quotas, rarity weighting or duplicate protection.
- **No reward:** Defeats, draws and concessions grant nothing.
- **Persistence:** Each rewarded card increases the owned quantity by one, and repeats accumulate. The pack is saved immediately and recorded under the completed match's unique ID, so each match pays out at most once. Rewards are never added to saved decks automatically.
- **Deferred:** The eventual rarity-based reward system, new card definitions, purchases and accounts.
