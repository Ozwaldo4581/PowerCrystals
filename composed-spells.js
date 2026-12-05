import { BOARD_SPELLS, applyBoardSpell, boardSpellTargets } from './direct-board-effects.js';
import { applyEconomySpell, economySpellTargets, previewEconomySpell } from './direct-economy-effects.js';
import { applyStatusSpell, statusSpellTargets } from './status-spell-effects.js';

export const COMPOSED_SPELLS = Object.freeze({
  card_482: Object.freeze({ effect: 'seven-wishes', scope: 'caster', targetLabel: 'One of the seven wishes' }),
});

const domains = {
  board: { targets: boardSpellTargets, apply: applyBoardSpell },
  economy: { targets: economySpellTargets, apply: applyEconomySpell, preview: previewEconomySpell },
  status: { targets: statusSpellTargets, apply: applyStatusSpell },
};

const wishes = [
  { id: 'market-collapse', label: 'Market Collapse', family: 'economy',
    effect: { scope: 'area', operation: 'share-prices', numerator: 1, denominator: 2 } },
  { id: 'worldquake', label: 'Worldquake', family: 'board', effect: BOARD_SPELLS.card_465 },
  { id: 'clean-slate', label: 'Clean Slate', family: 'status',
    effect: { scope: 'area', operation: 'clear', cleansing: true, ownedByActor: true } },
  { id: 'standing-dividend', label: 'Standing Dividend', family: 'economy',
    effect: { scope: 'caster', operation: 'standing-income', amount: 200 } },
  { id: 'full-recovery', label: 'Full Recovery', family: 'board', effect: { ...BOARD_SPELLS.card_433, ownedByActor: true } },
  { id: 'open-roads', label: 'Open Roads', family: 'status', effect: { scope: 'caster', applyStatusId: 'open-roads' } },
  { id: 'free-casting', label: 'Free Casting', family: 'status', effect: { scope: 'caster', applyStatusId: 'free-casting' } },
];

export function composedSpellTargets(state, actor, _spell, cardsById, ops) {
  const destination = { kind: 'participant', id: actor };
  const options = wishes.map(wish => {
    const { id, label, effect, family } = wish;
    const domain = domains[family];
    const [target] = domain.targets(state, actor, effect, cardsById, ops);
    const details = domain.preview?.(state, actor, effect, target, ops);
    const summary = details?.summary ?? target.summary;
    const commitKey = JSON.stringify([id, details?.commitKey ?? target.commitKey ?? target.signature,
      target.previousStatus]);
    return { id, label, plan: { id: actor, label, destination, wishId: id, effectTarget: target, summary, commitKey } };
  });
  return [{ id: actor, label: state.participants[actor].name, destination, choiceKind: 'seven-wishes', options,
    summary: 'Choose one wish. The listed spell cost covers your selection.' }];
}

export function applyComposedSpell(state, actor, _spell, { wishId, effectTarget }, ops) {
  const wish = wishes.find(({ id }) => id === wishId);
  const result = domains[wish.family].apply(state, actor, wish.effect, effectTarget, ops);
  return { ...result, wishId };
}
