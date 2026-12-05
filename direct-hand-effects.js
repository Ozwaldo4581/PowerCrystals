import { buildDrawPile, expandRecipe } from './opening-deal.js';
import { grantCrystals } from './direct-economy-effects.js';

const DEFAULT_HAND_LIMIT = 6;
const FULL_RECIPE_SIZE = 50;
const cardKinds = ['creature', 'item', 'spell'];

function handEffect(action, scope, parameters = {}) {
  return Object.freeze({ effect: 'hand', action, scope, ...parameters });
}

export const HAND_SPELLS = Object.freeze({
  card_339: handEffect('steal', 'opposing-hand', { kind: 'item' }),
  card_340: handEffect('replace-pile', 'opposing-player', { count: 2, replacementCardId: 'card_19' }),
  card_348: handEffect('destroy-filtered', 'all-hands', { kind: 'item' }),
  card_362: handEffect('destroy-duplicates', 'all-hands'),
  card_370: handEffect('draw', 'caster', { count: 1, createdCardId: 'card_370' }),
  card_379: handEffect('draw', 'player', { count: 1, crystals: 100 }),
  card_427: handEffect('seek', 'pile-kind'),
  card_431: handEffect('destroy-filtered', 'all-hands', { minimumCost: 100 }),
  card_434: handEffect('draw', 'caster', { count: 0, crystals: 80, createdCardId: 'card_434' }),
  card_435: handEffect('redraw', 'caster', { extraCast: true }),
  card_440: handEffect('renew', 'player', { requiresDeck: true }),
  card_458: handEffect('destroy', 'player-hand', { crystals: 150 }),
  card_460: handEffect('erase', 'player-hand', { kind: 'spell' }),
  card_467: handEffect('steal', 'opposing-hand', { kind: 'spell' }),
  card_479: handEffect('draw', 'caster', { count: 2 }),
});

const handLimitOf = options => options?.handLimit ?? DEFAULT_HAND_LIMIT;
const cardCountText = count => `${count} card${count === 1 ? '' : 's'}`;
const drawPileCount = (participant, project = false) => project ? participant.drawCount ?? 0 : participant.drawPile?.length ?? 0;
const participantIds = state => state.turnOrder?.length ? state.turnOrder : Object.keys(state.participants);
const discardIds = discards => (discards ?? []).map(discard => typeof discard === 'string' ? discard : discard.instanceId);
const freshCard = cardId => expandRecipe({ [cardId]: 1 })[0];

export function takeHandCard(state, participantId, instanceId) {
  const { hand } = state.participants[participantId];
  const index = hand.findIndex(copy => copy.instanceId === instanceId);
  if (index === -1) return null;
  const [card] = hand.splice(index, 1);
  if (state.selectedInstanceId === instanceId) state.selectedInstanceId = null;
  return card;
}

export function discardHandCard(state, participantId, instanceId) {
  const card = takeHandCard(state, participantId, instanceId);
  if (card) state.participants[participantId].spent.push(card);
  return card;
}

/** Give a card already removed from its source zone. A full hand sends it directly to spent. */
export function returnToHand(participant, instance, handLimit = DEFAULT_HAND_LIMIT) {
  const zone = participant.hand.length < handLimit ? 'hand' : 'spent';
  participant[zone].push(instance);
  return zone;
}

/** Create an ordinary match instance without advancing the match RNG. */
export function addFreshHandCard(participant, cardId, handLimit = DEFAULT_HAND_LIMIT) {
  const instance = freshCard(cardId);
  return { instance, zone: returnToHand(participant, instance, handLimit) };
}

/** Restore the exact instance to a uniformly sampled gap, including both ends. */
export function returnToDrawPile(participant, instance, rng) {
  const { drawPile } = participant;
  const index = drawPile.length ? Math.floor(rng() * (drawPile.length + 1)) : 0;
  drawPile.splice(index, 0, instance);
  return index;
}

export function returnSpentToDrawPile(participant, instance, { rng, project }) {
  const index = participant.spent.indexOf(instance);
  if (index < 0) return;
  participant.spent.splice(index, 1);
  if (project) participant.drawCount = (participant.drawCount ?? 0) + 1;
  else returnToDrawPile(participant, instance, rng);
}

/** A live Seek Card caster may choose any kind represented in that caster's remaining pile. */
export function eligibleSeekKinds(drawPile, cardsById) {
  if (!drawPile) return [];
  const present = new Set(drawPile.map(card => cardsById[card.cardId]?.kind));
  return cardKinds.filter(kind => present.has(kind));
}

function filteredHandSnapshot(state, hands, spell, cardsById) {
  const ids = participantIds(state);
  if (spell.action === 'destroy-duplicates') {
    const counts = new Map();
    for (const id of ids) for (const card of hands[id]) {
      counts.set(card.cardId, (counts.get(card.cardId) ?? 0) + 1);
    }
    return ids.flatMap(id => hands[id].filter(card => counts.get(card.cardId) >= 2).map(card => ({ id, card })));
  }
  return ids.flatMap(id => hands[id].filter(card => {
    const definition = cardsById[card.cardId];
    return definition && (spell.kind ? definition.kind === spell.kind : definition.costCrystals >= spell.minimumCost);
  }).map(card => ({ id, card })));
}

function eligibleHandOptions(state, actor, spell, hands, cardsById) {
  return participantIds(state).flatMap(controller => {
    if (spell.scope === 'opposing-hand' && controller === actor) return [];
    const participant = state.participants[controller];
    return hands[controller].flatMap(instance => {
      const definition = cardsById[instance.cardId];
      if (!definition || (spell.kind && definition.kind !== spell.kind)) return [];
      const slot = participant.hand.findIndex(card => card.instanceId === instance.instanceId) + 1;
      const replacement = spell.replacementDraw ? ` ${participant.name} draws one replacement from the current pile if possible.` : '';
      const payment = spell.crystals ? ` ${participant.name} gains ${spell.crystals} C from the bank.` : '';
      const action = spell.action === 'erase'
        ? `Erase every ${definition.name} from both hands and remaining draw piles.`
        : spell.action === 'steal'
          ? `Take ${definition.name} from ${participant.name}.`
          : `Destroy ${definition.name}.${replacement}${payment}`;
      return [{
        id: instance.instanceId, controller, instance, definition,
        label: `${participant.name} · hand slot ${slot} · ${definition.name}`,
        summary: action, destination: { kind: 'participant', id: controller },
      }];
    });
  });
}

function drawPreview(spell, participant, count, cardsById) {
  const draw = count > 0 ? `Draw up to ${cardCountText(count)} from the current pile.` : '';
  const gain = spell.crystals ? `${participant.name} gains ${spell.crystals} C from the bank.` : '';
  const created = cardsById?.[spell.createdCardId];
  const creation = spell.createdCardId ? `Add a fresh copy of ${created?.kind === 'creature' ? created.name : 'this spell'} to your hand. A full hand discards the incoming copy.` : '';
  return [gain, draw, creation].filter(Boolean).join(' ');
}

export function handSpellTargets(state, actor, spell, cardsById, options = {}) {
  const { instance, discards, project = false, onTargetBlocked } = options;
  const caster = state.participants[actor];
  const paid = new Set([instance?.instanceId, ...discardIds(discards)]);
  const hands = Object.fromEntries(participantIds(state).map(id => [
    id,
    state.participants[id].hand.filter(card => id !== actor || !paid.has(card.instanceId)),
  ]));
  if (spell.scope === 'opposing-hand' || spell.scope === 'player-hand') {
    return eligibleHandOptions(state, actor, spell, hands, cardsById);
  }
  if (spell.scope === 'pile-kind') {
    const kinds = project || !Object.hasOwn(caster, 'drawPile') ?
      (drawPileCount(caster, true) > 0 ? cardKinds : []) : eligibleSeekKinds(caster.drawPile, cardsById);
    return kinds.map(kind => ({
      id: kind, kind, label: kind[0].toUpperCase() + kind.slice(1),
      summary: `Take the first ${kind} from your draw pile. The other cards stay in order.`,
      destination: { kind: 'participant', id: actor },
    }));
  }
  if (spell.scope === 'player' || spell.scope === 'opposing-player') {
    if (spell.replacementCardId && !Object.hasOwn(cardsById, spell.replacementCardId)) return [];
    return participantIds(state).filter(id => spell.scope === 'player' || id !== actor).map(id => {
      const participant = state.participants[id];
      const summary = spell.action === 'renew'
        ? 'Replace the remaining draw pile with the shuffled full starting recipe.'
        : spell.action === 'replace-pile'
          ? `Replace up to ${cardCountText(spell.count)} at random in the remaining pile with fresh ${cardsById[spell.replacementCardId].name} cards.`
          : drawPreview(spell, participant, spell.count, cardsById);
      return { id, label: participant.name, summary, destination: { kind: 'participant', id } };
    });
  }
  if (spell.scope === 'all-hands') {
    const matches = filteredHandSnapshot(state, hands, spell, cardsById);
    return [{ id: 'all', label: 'Both hands', summary: `Destroy ${cardCountText(matches.length)} in the two hands.`,
      commitKey: JSON.stringify(matches.map(({ id, card }) => [id, card.instanceId])),
      destination: { kind: 'participant', id: actor } }];
  }
  const count = hands[actor].length;
  if (spell.needsHandSpace && count >= handLimitOf(options)) {
    onTargetBlocked?.('self', 'This ability requires space in your hand.', caster.name);
    return [];
  }
  const summary = spell.action === 'redraw'
    ? `Discard the remaining ${cardCountText(count)} in your hand and draw up to ${count} from the current pile.`
    : drawPreview(spell, caster, spell.count, cardsById);
  const commitKey = spell.action === 'redraw' ? JSON.stringify(hands[actor].map(card => card.instanceId)) : undefined;
  return [{ id: 'self', label: caster.name, summary, commitKey, destination: { kind: 'participant', id: actor } }];
}

// The draw pile is stored bottom-first; each ordinary draw pops from the end.
function drawCards(participant, count, project) {
  const amount = Math.min(count, drawPileCount(participant, project));
  if (project) {
    participant.drawCount = drawPileCount(participant, true) - amount;
    return { count: amount, lastInstance: null };
  }
  let lastInstance = null;
  for (let i = 0; i < amount; i++) {
    lastInstance = participant.drawPile.pop();
    participant.hand.push(lastInstance);
  }
  return { count: amount, lastInstance };
}

function firstKindIndex(participant, kind, cardsById) {
  return participant.drawPile.findLastIndex(card => cardsById[card.cardId]?.kind === kind);
}

function addCreatedCard(participant, cardId, draw, ops) {
  const limit = handLimitOf(ops);
  if (ops.project) return participant.hand.length + draw.count < limit ? 'hand' : 'spent';
  return returnToHand(participant, (ops.createCard ?? freshCard)(cardId), limit);
}

function requestDrawOverflow(participant, draw, ops) {
  if (ops.project || !draw.lastInstance || participant.hand.length <= handLimitOf(ops)) return null;
  const drawId = draw.lastInstance.instanceId;
  ops.requestDiscard?.(participant.id, drawId);
  return { actor: participant.id, drawId };
}

export function applyCardEffectDraw(participant, count, ops = {}, createdCardId) {
  const draw = drawCards(participant, count, ops.project);
  const creation = createdCardId ? addCreatedCard(participant, createdCardId, draw, ops) : null;
  return { drawn: draw.count, creation, pendingDiscard: requestDrawOverflow(participant, draw, ops) };
}

function eraseCardCopies(state, cardId, ops) {
  let hand = 0;
  let pile = 0;
  for (const id of participantIds(state)) {
    const player = state.participants[id];
    const matches = player.hand.filter(copy => copy.cardId === cardId);
    for (const card of matches) discardHandCard(state, id, card.instanceId);
    hand += matches.length;
    if (!ops.project) {
      const destroyed = player.drawPile.filter(copy => copy.cardId === cardId);
      player.drawPile = player.drawPile.filter(copy => copy.cardId !== cardId);
      player.spent.push(...destroyed);
      pile += destroyed.length;
    }
  }
  return { hand, pile };
}

function replacePileCards(participant, spell, ops) {
  const count = Math.min(spell.count, drawPileCount(participant, ops.project));
  if (ops.project || count === 0) return count;
  const positions = participant.drawPile.map((_, index) => index);
  const rng = ops.rng ?? Math.random;
  for (let i = 0; i < count; i++) {
    const index = positions.length > 1 ? Math.floor(rng() * positions.length) : 0;
    const [position] = positions.splice(index, 1);
    participant.drawPile[position] = (ops.createCard ?? freshCard)(spell.replacementCardId);
  }
  return count;
}

const failure = reason => ({ ok: false, reason });

/** Apply an already validated and paid hand spell. Public projections never consult hidden pile order. */
export function applyHandSpell(state, actor, spell, target, ops) {
  const caster = state.participants[actor];
  const { cardsById, project } = ops;
  const controller = target.controller ?? (spell.scope === 'player' || spell.scope === 'opposing-player' ? target.id : actor);
  const participant = state.participants[controller];
  if (!participant || (spell.scope.startsWith('opposing-') && controller === actor)) return failure('The target participant is unavailable.');
  let drawn = 0;
  let destroyed = 0;
  let pileDestroyed = 0;
  let created = 0;
  let overflowed = 0;
  let transferred = 0;
  let replaced = 0;
  let renewed = 0;
  let gained = 0;
  let pendingDiscard = null;

  switch (spell.action) {
    case 'steal':
    case 'destroy':
    case 'erase': {
      const card = participant?.hand.find(copy => copy.instanceId === target.id);
      if (!card || (spell.kind && cardsById[card.cardId]?.kind !== spell.kind)) return failure('The selected hand card is unavailable.');
      if (spell.action === 'steal') {
        takeHandCard(state, controller, card.instanceId);
        const zone = returnToHand(caster, card, handLimitOf(ops));
        transferred = Number(zone === 'hand');
        overflowed = Number(zone === 'spent');
      } else if (spell.action === 'destroy') {
        discardHandCard(state, controller, card.instanceId);
        destroyed = 1;
        if (spell.crystals) gained = grantCrystals(state, controller, spell.crystals);
        if (spell.replacementDraw) {
          ({ drawn, pendingDiscard } = applyCardEffectDraw(participant, 1, ops));
        }
      } else {
        ({ hand: destroyed, pile: pileDestroyed } = eraseCardCopies(state, card.cardId, ops));
      }
      break;
    }
    case 'destroy-duplicates':
    case 'destroy-filtered': {
      const hands = Object.fromEntries(participantIds(state).map(id => [id, state.participants[id].hand]));
      const matches = filteredHandSnapshot(state, hands, spell, cardsById);
      for (const { id, card } of matches) discardHandCard(state, id, card.instanceId);
      destroyed = matches.length;
      break;
    }
    case 'seek': {
      if (!cardKinds.includes(target.kind)) return failure('Choose a card kind present in the remaining pile.');
      const index = project ? (drawPileCount(caster, true) > 0 ? 0 : -1) : firstKindIndex(caster, target.kind, cardsById);
      if (index < 0) return failure('The chosen kind is absent from the remaining pile.');
      if (project) {
        caster.drawCount = drawPileCount(caster, true) - 1;
      } else {
        const [card] = caster.drawPile.splice(index, 1);
        caster.hand.push(card);
        pendingDiscard = requestDrawOverflow(caster, { lastInstance: card }, ops);
      }
      drawn = 1;
      break;
    }
    case 'redraw':
    case 'draw': {
      if (spell.crystals) gained = grantCrystals(state, controller, spell.crystals);
      let count = spell.count;
      if (spell.action === 'redraw') {
        const rest = caster.hand.slice();
        count = rest.length;
        for (const card of rest) discardHandCard(state, actor, card.instanceId);
        destroyed = rest.length;
      }
      const draw = applyCardEffectDraw(participant, count, ops, spell.createdCardId);
      ({ drawn, pendingDiscard } = draw);
      created = Number(draw.creation === 'hand');
      overflowed = Number(draw.creation === 'spent');
      break;
    }
    case 'renew':
      if (project) {
        participant.drawCount = FULL_RECIPE_SIZE;
      } else {
        if (!ops.decksById) return failure('This match has no starting recipe to renew.');
        participant.drawPile = buildDrawPile(controller, ops.decksById, ops.shuffleRng ?? ops.rng);
      }
      renewed = project ? FULL_RECIPE_SIZE : participant.drawPile.length;
      break;
    case 'replace-pile':
      if (!Object.hasOwn(cardsById, spell.replacementCardId)) return failure('The replacement creature is unavailable.');
      replaced = replacePileCards(participant, spell, ops);
      break;
    default:
      return failure('This hand effect is unavailable.');
  }

  const summary = [
    gained && `${participant.name} gained ${gained} C from the bank.`,
    transferred && `Stole ${cardCountText(transferred)}.`,
    destroyed && `${spell.action === 'redraw' ? 'Discarded' : 'Destroyed'} ${cardCountText(destroyed)} from hand.`,
    pileDestroyed && `Erased ${cardCountText(pileDestroyed)} from remaining draw piles.`,
    (drawn || spell.action === 'redraw' || (spell.action === 'draw' && spell.count > 0)) && `Drew ${cardCountText(drawn)}.`,
    created && 'Added a new copy to hand.',
    overflowed && 'Discarded the incoming card because the hand was full.',
    renewed && `Renewed the draw pile with ${cardCountText(renewed)}.`,
    spell.action === 'replace-pile' && `Replaced ${cardCountText(replaced)} in the draw pile.`,
  ].filter(Boolean).join(' ') || 'Resolved with zero affected cards.';
  return { ok: true, summary, drawn, destroyed, pileDestroyed, created, overflowed, transferred, replaced, renewed, gained, pendingDiscard };
}
