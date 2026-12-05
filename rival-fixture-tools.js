// Narrow adapters for pre-existing fixture scenarios. No production policy lives here.
import { pickRival } from './rival-evaluator.js';
import { rivalPublicState, publicBattle } from './rival-public.js';

function pick(state, kind, cards, predicate) {
  return pickRival(rivalPublicState(state), kind, cards, action => action.type === 'pass' || !predicate || predicate(action));
}
export const chooseRivalMovement = (s, cards) => pick(s, 'board', cards,
  a => ['move', 'activate'].includes(a.command?.kind))?.command;
export const chooseRivalMovementInvasion = (s, cards) => pick(s, 'board', cards, a => Boolean(a.quote?.battle))?.command;
export const chooseRivalImprovement = (s, cards) => pick(s, 'board', cards, a => a.command?.kind === 'improve')?.command;
export function chooseRivalSummon(s, cards) {
  const choice = pick(s, 'board', cards, a => a.type === 'summon');
  return s.participants.rival.hand.find(c => c.instanceId === choice?.instanceId);
}
export function chooseRivalSpell(s, cards) {
  const choice = pick(s, 'spell', cards);
  return choice?.type === 'spell' ? choice : undefined;
}
export function chooseRivalEquipment(s, battle, role, cards) {
  const publicState = rivalPublicState(s);
  // Some unit scenarios exercise the acting human as Rival. Normalize IDs only
  // in that fixture, keeping the real board, matchup and public budgets aligned.
  const view = publicBattle(battle);
  if (view[role].controller !== 'rival') {
    const flip = id => id === 'rival' ? 'player' : 'rival';
    const { rival, player } = publicState.participants;
    publicState.participants = { rival: { ...player, id: 'rival' }, player: { ...rival, id: 'player' } };
    for (const tile of Object.values(publicState.territories)) if (tile.owner) tile.owner = flip(tile.owner);
    view.invader.controller = flip(view.invader.controller);
    view.defender.controller = flip(view.defender.controller);
    publicState.activeParticipant = flip(publicState.activeParticipant);
  }
  publicState.equipmentDecision = { actor: 'rival', role, battle: view };
  return pickRival(publicState, 'equipment', cards)?.instanceId ?? null;
}
