import { matchesAnyAffinity } from './affinities.js';
import { deployedCombatModifier } from './combat-stat-abilities.js';
import { territoryOwner } from './economy.js';
import { usesPhase40 } from './config.js';

const effects = Object.freeze({
  hush: { cards: { card_5: 'Hush Stone' }, label: 'Combat followups blocked',
    description: 'Neither creature can begin new After combat or On defeat effects.' },
  bounty: { cards: { card_8: 'Bounty Stone' }, label: 'Two turn-start draws',
    description: 'Either participant draws two cards at the start of their turn.' },
  ward: { cards: { card_9: 'Ward Stone' }, label: 'Magical damage reduced',
    description: 'Creatures controlled by either participant take up to 10 less damage from spells and activated abilities.' },
  silence: { cards: { card_15: 'Silence Stone' }, label: 'Activated abilities blocked',
    description: 'Creatures controlled by either participant cannot use activated abilities.' },
  'summon-requirements': { cards: { card_20: 'Gate Stone' }, label: 'Summoning requirements waived',
    description: 'Either participant may deploy a hand creature without meeting its terrain ownership or additional discard requirements.' },
  sanctuary: { cards: { card_21: 'Sanctuary Stone' }, label: 'Instant player targeting blocked',
    description: 'Neither participant can be targeted by instant spells or activated abilities, except for status cleansing.' },
  stride: { cards: { card_25: 'Stride Stone' }, label: 'Normal rolls restricted to 4–6',
    description: 'Either participant’s normal die yields only 4, 5 or 6.' },
  tithe: { cards: { card_26: 'Tithe Stone' }, label: 'Tithe prices',
    description: 'Either participant pays 1.5× for Uncommon cards and 2× for Rare or Special cards.' },
  bedrock: { cards: { card_27: 'Bedrock Stone' }, label: 'Territory protection',
    description: 'Spell and activated terrain changes and effects that lower territory levels are blocked.' },
  anchor: { cards: { card_28: 'Anchor Stone' }, label: 'Move and Exchange blocked',
    description: 'Either participant’s Move Creature and Exchange Creature commands are blocked.' },
  solitude: { cards: { card_38: 'Solitude Stone' }, label: 'Duplicate hand deployment blocked',
    description: 'A hand creature can deploy only if another copy of its permanent definition will not remain on the board.' },
  renewal: { cards: { card_43: 'Renewal Stone' }, label: 'Combat regeneration',
    description: 'Surviving creatures regenerate during combat while an active Renewal Stone remains on the board.' },
  'defending-first-strike': { cards: { card_49: 'Watch Stone' }, label: 'Defending First strike',
    description: 'All defending creatures gain First strike during combat preparation.' },
  'combat-modifier': { label: 'Combat stat modifiers',
    description: 'Deployed creatures provide their printed combat stat modifiers to eligible fighters during preparation.' },
});

function isGlobalSource(id, cardId) {
  if (id === 'combat-modifier') return Boolean(deployedCombatModifier(cardId));
  const cards = effects[id]?.cards;
  return Boolean(cards && Object.hasOwn(cards, cardId));
}

function creatureSources(state, accepts) {
  return Object.entries(state.territories ?? {}).flatMap(([spaceId, tile]) => {
    const instance = tile.creature?.instance;
    if (!instance || !accepts(instance.cardId) || !(tile.creature.health > 0)) return [];
    const controller = territoryOwner(state, spaceId);
    if (!controller) return [];
    const { cardId, instanceId } = instance;
    return [{ spaceId: Number(spaceId), controller, cardId, instanceId, terrain: tile.element }];
  });
}

/** The currently occupied board, also used as the input to fixed combat snapshots. */
export function deployedCreatureSources(state) {
  return creatureSources(state, () => true);
}

export function activeGlobalSources(state, id) {
  const accepts = cardId => isGlobalSource(id, cardId);
  const sources = state.deployed ? state.deployed.filter(source => accepts(source.cardId)) : creatureSources(state, accepts);
  return sources.map(source => ({ ...source, cardName: effects[id].cards?.[source.cardId] ?? source.cardName ?? source.cardId }));
}

export function hasGlobalEffect(state, id) {
  if (state.deployed) return state.deployed.some(source => isGlobalSource(id, source.cardId));
  return Object.entries(state.territories ?? {}).some(([spaceId, tile]) => {
    const creature = tile.creature;
    return creature?.health > 0 && isGlobalSource(id, creature.instance?.cardId) && territoryOwner(state, spaceId);
  });
}

export function hasDeployedEffect(cardId) {
  return Boolean(deployedCombatModifier(cardId) || Object.values(effects).some(effect => effect.cards?.[cardId]));
}

export function activeGlobalEffects(state, cardsById) {
  const snapshot = { deployed: deployedCreatureSources(state).map(source => ({ ...source,
    cardName: cardsById?.[source.cardId]?.name ?? source.cardId })) };
  return Object.entries(effects).flatMap(([id, { label, description }]) => {
    const sources = activeGlobalSources(snapshot, id);
    if (id === 'stride' && usesPhase40(state)) {
      label = 'First selected die becomes 6–8';
      description = 'The first committed die yields 6, 7 or 8. The second die keeps its value. A fixed movement distance takes precedence.';
    }
    return sources.length ? [{ id, label, description, sources }] : [];
  });
}

export function combatModifierSources(snapshot, fighter, role) {
  const deployed = snapshot.deployed ?? deployedCreatureSources(snapshot);
  const isDeployed = deployed.some(source => source.instanceId === fighter.instanceId);
  const applied = new Set();
  return activeGlobalSources({ deployed }, 'combat-modifier').filter(source => {
    const aura = deployedCombatModifier(source.cardId);
    if (source.instanceId === fighter.instanceId || applied.has(source.cardId)) return false;
    // Named roles are printed exceptions that can aid a fighter without an occupied territory.
    if (aura.role ? aura.role !== role : !isDeployed) return false;
    if (aura.cardIds && !aura.cardIds.includes(fighter.cardId)) return false;
    if (aura.affinities && !matchesAnyAffinity(fighter, aura.affinities)) return false;
    if (aura.minimumBaseAttack !== undefined &&
      !((fighter.currentBaseAttack ?? fighter.permanentAttack) >= aura.minimumBaseAttack)) return false;
    applied.add(source.cardId);
    return true;
  });
}
