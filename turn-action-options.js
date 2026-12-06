import { canDeclineQuickAction, canEndTurn, canFinishBoardActions, canRoll, canUseSpellPhase, checkInvasion, checkSpell,
  checkSummon, checkSummonSite, commandSpacesFor, getLandingDecision } from './rules.js';
import { legalTerritoryCommands } from './territory-view.js';

export function playerTurnActions(state, cardsById, paused) {
  const spells = new Map();
  const summons = new Map();
  const invasions = new Map();
  const territory = new Map();
  if (paused || state.matchResult) return { spells, summons, invasions, territory };

  const actor = 'player';
  const hand = state.participants[actor].hand;
  const pass = canUseSpellPhase(state, actor);
  const summonSite = checkSummonSite(state, actor);
  const landing = getLandingDecision(state, actor);
  const finish = canFinishBoardActions(state, actor);
  const quick = canDeclineQuickAction(state, actor) ? state.quickAction : null;
  const discard = state.pendingDiscard?.actor === actor ? state.pendingDiscard : null;
  for (const { cardId, instanceId } of hand) {
    const card = cardsById[cardId];
    if (pass && card.kind === 'spell') {
      const quote = checkSpell(state, actor, instanceId, cardsById);
      spells.set(instanceId, quote);
    }
    if (card.kind !== 'creature') continue;
    if (summonSite.ok) {
      const quote = checkSummon(state, actor, instanceId, cardsById);
      if (quote.ok) summons.set(instanceId, quote);
    }
    if (landing.ok) {
      const quote = checkInvasion(state, actor, instanceId, cardsById);
      if (quote.ok) invasions.set(instanceId, quote);
    }
  }
  if (finish || quick) for (const id of commandSpacesFor(state, actor)) {
    const commands = legalTerritoryCommands(state, id, cardsById);
    if (commands.length) territory.set(id, commands);
  }
  return { spells, summons, invasions, territory, pass, finish, quick, discard,
    landing: landing.ok ? landing : null, roll: canRoll(state, actor), end: canEndTurn(state, actor) };
}
