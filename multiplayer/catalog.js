import fixed from '../Power_Crystals_Fixed_Decks.json' with { type: 'json' };
import rival from '../assets/power-crystals-rival-only.json' with { type: 'json' };
import generated from '../assets/power-crystals-generated.json' with { type: 'json' };
import expansionA from '../assets/power-crystals-expansion-a.json' with { type: 'json' };
import expansionB from '../assets/power-crystals-expansion-b.json' with { type: 'json' };
import expansionC from '../assets/power-crystals-expansion-c.json' with { type: 'json' };
import expansionD from '../assets/power-crystals-expansion-d.json' with { type: 'json' };
import expansionE from '../assets/power-crystals-expansion-e.json' with { type: 'json' };
import expansionF from '../assets/power-crystals-expansion-f.json' with { type: 'json' };
import expansionG from '../assets/power-crystals-expansion-g.json' with { type: 'json' };
import expansionH from '../assets/power-crystals-expansion-h.json' with { type: 'json' };
import expansionI from '../assets/power-crystals-expansion-i.json' with { type: 'json' };
import expansionJ from '../assets/power-crystals-expansion-j.json' with { type: 'json' };
import expansionK from '../assets/power-crystals-expansion-k.json' with { type: 'json' };
import expansionL from '../assets/power-crystals-expansion-l.json' with { type: 'json' };
import expansionM from '../assets/power-crystals-expansion-m.json' with { type: 'json' };
import expansionN from '../assets/power-crystals-expansion-n.json' with { type: 'json' };
import expansionO from '../assets/power-crystals-expansion-o.json' with { type: 'json' };
import expansionP from '../assets/power-crystals-expansion-p.json' with { type: 'json' };
import expansionQ from '../assets/power-crystals-expansion-q.json' with { type: 'json' };
import expansionR from '../assets/power-crystals-expansion-r.json' with { type: 'json' };
import expansionS from '../assets/power-crystals-expansion-s.json' with { type: 'json' };
import expansionT from '../assets/power-crystals-expansion-t.json' with { type: 'json' };
import expansionU from '../assets/power-crystals-expansion-u.json' with { type: 'json' };
import expansionV from '../assets/power-crystals-expansion-v.json' with { type: 'json' };
import { validateFixedDecks } from '../fixed-decks.js';
import { createPlayableCatalog, validateExpansionCards, validateGeneratedCards, validateRivalOnlyCards } from '../playable-catalog.js';
import { PLAYER_DECK_KEY, RIVAL_DECK_KEY } from '../match-deck.js';
import { validateDeck } from '../profile.js';

const expansions = [
  expansionA, expansionB, expansionC, expansionD, expansionE, expansionF, expansionG,
  expansionH, expansionI, expansionJ, expansionK, expansionL, expansionM, expansionN,
  expansionO, expansionP, expansionQ, expansionR, expansionS, expansionT, expansionU,
  expansionV,
];

export const catalog = createPlayableCatalog(validateFixedDecks(fixed), {
  ordinary: expansions.flatMap(validateExpansionCards),
  rivalOnly: validateRivalOnlyCards(rival),
  generated: validateGeneratedCards(generated),
});

export function validateRoomRecipe(recipe) {
  // Collection ownership lives on the browser. Here the recipe itself bounds
  // the ownership check while the shared rules enforce size and eligibility.
  return validateDeck({ cards: recipe }, recipe, catalog.deckCardsById);
}

export function createRoomDecks(player, rival) {
  if (!validateRoomRecipe(player).valid || !validateRoomRecipe(rival).valid) {
    throw new TypeError('Each participant needs a legal 50-card deck.');
  }
  return Object.freeze({
    [PLAYER_DECK_KEY]: Object.freeze({ recipe: Object.freeze({ ...player }) }),
    [RIVAL_DECK_KEY]: Object.freeze({ recipe: Object.freeze({ ...rival }) }),
  });
}
