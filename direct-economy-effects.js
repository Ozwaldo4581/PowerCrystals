import { resetDestructionCount } from './destruction.js';
import { hasAffinity } from './affinities.js';
import { deployedCreatureSources } from './deployed-effects.js';
import { deriveEconomy, ownedTerritoryCount, unmetOwnedTerrainThreshold } from './economy.js';
import { applySharePriceChange, applyShareReduction, deriveShareMarket, quoteSharePriceChange, SHARE_ELEMENTS, shareQuantity } from './shares.js';
import { getParticipantStatuses } from './shared-status.js';
import { usesPhase40 } from './config.js';

const economy = (scope, operation, parameters) => Object.freeze({ effect: 'economy', scope, operation, ...parameters });

export const ECONOMY_SPELLS = Object.freeze({
  card_330: economy('area', 'share-prices', { numerator: 120, denominator: 100 }),
  card_345: economy('opposing-player', 'share-tax', { amount: 10 }),
  card_354: economy('area', 'share-tax', { amount: 5 }),
  card_369: economy('area', 'territory-income', { amount: 50 }),
  card_376: economy('player-share', 'sell-holdings'),
  card_398: economy('caster', 'destruction-income', { amount: 20 }),
  card_417: economy('opposing-player', 'fixed-loss', { amount: 100 }),
  card_420: economy('caster', 'checkpoint-pass'),
  card_426: economy('area', 'share-prices', { numerator: 70, denominator: 100 }),
  card_442: economy('opposing-player', 'crystal-transfer', { numerator: 50, denominator: 100 }),
  card_443: economy('area', 'status-tax', { numerator: 30, denominator: 100 }),
  card_446: economy('caster', 'bank-income', { amount: 500, ownedTerrainThreshold: { terrains: Object.freeze(['Fire', 'Earth']), count: 5 } }),
});

const orderedParticipants = state => (state.turnOrder?.length ? state.turnOrder : Object.keys(state.participants))
  .map(id => state.participants[id]);

function participantTarget(player) {
  return { id: player.id, label: player.name, playerId: player.id, destination: { kind: 'participant', id: player.id } };
}

export function economySpellTargets(state, actor, spell) {
  const participants = orderedParticipants(state);
  if (spell.scope === 'player-share') {
    return participants.flatMap(player => {
      const minimum = spell.operation === 'reduce-leading-shares' ?
        Math.max(1, ...SHARE_ELEMENTS.map(element => player.shares[element])) : 1;
      return SHARE_ELEMENTS.filter(element => player.shares[element] >= minimum).map(element => ({
        ...participantTarget(player), id: `${player.id}/${element}`, label: `${player.name} · ${element} shares`, element,
      }));
    });
  }
  if (spell.scope === 'caster') return [participantTarget(state.participants[actor])];
  if (spell.scope === 'opposing-player') return participants.filter(player => player.id !== actor).map(participantTarget);
  return [{ id: 'area', label: 'Crystal Circuit', destination: { kind: 'participant', id: actor } }];
}

export function grantCrystals(state, participantId, amount) {
  state.participants[participantId].crystals += amount;
  return amount;
}

const reject = reason => ({ ok: false, reason });
const loss = (debtor, amount) => ({ debtor, amount, creditor: null });
const plan = (summary, changes) => ({ ok: true, summary, ...changes, commitKey: JSON.stringify(changes) });

/** Pure preview and plan. A preview can include the caster's still-unpaid card cost. */
export function previewEconomySpell(state, actor, spell, target, { cost = 0, cardsById, committed = false } = {}) {
  const selected = economySpellTargets(state, actor, spell).find(option => option.id === target?.id);
  if (!selected) return reject('Choose a current legal target.');
  const noEffect = unmetOwnedTerrainThreshold(state, actor, spell.ownedTerrainThreshold);
  if (noEffect) return plan(noEffect, {});
  const affected = spell.scope === 'area' ? orderedParticipants(state) : [state.participants[selected.playerId]];
  switch (spell.operation) {
    case 'share-prices': {
      const marketChanges = quoteSharePriceChange(state, spell.numerator, spell.denominator);
      const changes = marketChanges.map(({ element, price, priceAfter }) => `${element} ${price} → ${priceAfter} C`).join(', ');
      return plan(`Change the current elemental share prices (${changes}).`, { marketChanges });
    }
    case 'sell-holdings': {
      const { playerId, element } = selected;
      const player = state.participants[playerId];
      const count = player.shares[element];
      const price = deriveShareMarket(state)[element].price;
      const amount = count * price;
      return plan(`${player.name} sells all ${count} ${element} shares at ${price} C and receives ${amount} C.`,
        { sale: { playerId, element, count, price, amount } });
    }
    case 'reduce-leading-shares': {
      const { playerId, element } = selected;
      const player = state.participants[playerId];
      const before = player.shares[element];
      const amount = Math.floor(before * spell.numerator / spell.denominator);
      return plan(`Destroy ${amount} of ${player.name}’s ${element} shares without compensation (${before} → ${before - amount}).`,
        { shareReduction: { playerId, element, before, after: before - amount } });
    }
    case 'crystal-theft': {
      const target = state.participants[selected.playerId];
      if (usesPhase40(state) && !committed) {
        return plan(`Steal ${spell.amount} C per spell and item card from ${target.name}, limited by their wallet. Count cards on resolution.`, {});
      }
      const count = target.hand.filter(copy => ['item', 'spell'].includes(cardsById[copy.cardId]?.kind)).length;
      const amount = Math.min(target.crystals, count * spell.amount);
      return plan(`Steal ${amount} C from ${target.name} (${count} spell and item cards at ${spell.amount} C each, limited by their wallet).`,
        { theft: { playerId: target.id, count, amount } });
    }
    case 'crystal-transfer': {
      const target = state.participants[selected.playerId];
      const amount = Math.floor(Math.max(0, target.crystals) * spell.numerator / spell.denominator);
      return plan(`Steal ${amount} C from ${target.name} (${target.crystals} → ${target.crystals - amount} C).`,
        { theft: { playerId: target.id, amount } });
    }
    case 'bank-income':
      return plan(`Gain ${spell.amount} C from the bank.`, { gains: [{ playerId: actor, amount: spell.amount }] });
    case 'territory-income': {
      const gains = affected.map(player => ({ playerId: player.id, amount: ownedTerritoryCount(state, player.id) * spell.amount }));
      return plan(gains.map(({ playerId, amount }) => `${state.participants[playerId].name} gains ${amount} C from the bank.`).join(' '), { gains });
    }
    case 'standing-income': {
      const { participants } = deriveEconomy(state);
      const ownPower = participants[actor].totalPower - cost;
      const leadingPower = Math.max(...Object.entries(participants).filter(([id]) => id !== actor).map(([, totals]) => totals.totalPower));
      const standing = ownPower >= leadingPower ? 1 : 2;
      const amount = standing * spell.amount;
      return plan(`Gain ${amount} C from the bank at standing ${standing}.`, { gains: [{ playerId: actor, amount }], standing });
    }
    case 'creature-income': {
      const count = deployedCreatureSources(state).filter(({ cardId }) => hasAffinity(cardsById?.[cardId], spell.affinity)).length;
      const amount = count * spell.amount;
      return plan(`Gain ${amount} C from ${count} deployed ${spell.affinity} creatures.`,
        { gains: [{ playerId: actor, amount }] });
    }
    case 'destruction-income': {
      const count = state.destructionCount ?? state.creatureDeaths?.length ?? 0;
      const amount = count * spell.amount;
      return plan(`Gain ${amount} C from ${count} creature destructions and reset the shared count.`,
        { gains: [{ playerId: actor, amount }], destructionCount: count, resetDestructions: true });
    }
    case 'checkpoint-pass': {
      const before = { ...state.participants[actor].checkpoints };
      const after = { A: true, B: true };
      const summary = before.A && before.B ? 'Both checkpoints are already cleared.' :
        'Clear both checkpoints. Checkpoint income still requires actual passage.';
      return plan(summary, { checkpointPass: { playerId: actor, before, after } });
    }
    case 'share-tax':
      return compulsoryPlan(state, affected.map(player => loss(player.id, shareQuantity(player.shares) * spell.amount)));
    case 'fixed-loss':
      return compulsoryPlan(state, affected.map(player => loss(player.id, spell.amount)));
    case 'status-tax':
      return compulsoryPlan(state, affected.filter(player => getParticipantStatuses(player).length).map(player => {
        const crystals = player.crystals - (player.id === actor ? cost : 0);
        return loss(player.id, Math.floor(crystals * spell.numerator / spell.denominator));
      }));
    default:
      return reject('This economy effect is unavailable.');
  }
}

function compulsoryPlan(state, losses) {
  const due = losses.filter(({ amount }) => amount > 0);
  const summary = due.length ? due.map(({ debtor, amount }) => `${state.participants[debtor].name} owes ${amount} C to the bank.`).join(' ') :
    'There are no crystals due to the bank.';
  return plan(summary, { losses: due });
}

/** Called after the spell card and its price are committed by the shared spell resolver. */
export function applyEconomySpell(state, actor, spell, target, { mandatoryLosses, cardsById, project } = {}) {
  const effect = previewEconomySpell(state, actor, spell, target, { cardsById, committed: !project });
  if (!effect.ok) return effect;
  if (effect.losses?.length) {
    if (!mandatoryLosses) return reject('Compulsory payments are unavailable.');
    const result = mandatoryLosses(effect.losses);
    if (result?.ok === false) return result;
    return { ...effect, ...result };
  }
  if (effect.marketChanges) applySharePriceChange(state, effect.marketChanges);
  if (effect.sale) {
    const { playerId, element, amount } = effect.sale;
    state.participants[playerId].shares[element] = 0;
    grantCrystals(state, playerId, amount);
  }
  if (effect.shareReduction) applyShareReduction(state, effect.shareReduction);
  if (effect.theft) {
    const { playerId, amount } = effect.theft;
    state.participants[playerId].crystals -= amount;
    grantCrystals(state, actor, amount);
  }
  if (effect.checkpointPass) {
    const { playerId, after } = effect.checkpointPass;
    Object.assign(state.participants[playerId].checkpoints, after);
  }
  for (const { playerId, amount } of effect.gains ?? []) grantCrystals(state, playerId, amount);
  if (effect.resetDestructions) resetDestructionCount(state);
  return effect;
}
