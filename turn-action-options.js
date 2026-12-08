import { canDeclineQuickAction, canEndTurn, canPassPostMovement, canRoll, canUseSpellPhase, checkInvasion, checkSpell,
  checkSummon, checkSummonSite, commandSpacesFor, getLandingDecision, PHASES } from './rules.js';
import { legalTerritoryCommands } from './territory-view.js';
import { matchViewActor, matchViewInputBlocked } from './match-view-state.js';
import { usesPhase40 } from './config.js';
import { turnAllowanceStatus } from './turn-allowances.js';

export function playerTurnActions(state, cardsById, paused, actor = matchViewActor(state)) {
  const spells = new Map();
  const summons = new Map();
  const invasions = new Map();
  const territory = new Map();
  const postMove = !state.matchResult && state.activeParticipant === actor && state.phase === PHASES.POST_MOVE;
  if (paused || state.matchResult || matchViewInputBlocked(state)) return { spells, summons, invasions, territory, postMove };

  const hand = state.participants[actor].hand;
  const canCast = canUseSpellPhase(state, actor);
  const passSpell = canCast && state.phase === PHASES.SPELL;
  const passPostMove = postMove && canPassPostMovement(state, actor, cardsById);
  const summonSite = checkSummonSite(state, actor);
  const landing = getLandingDecision(state, actor);
  const quick = canDeclineQuickAction(state, actor) ? state.quickAction : null;
  const discard = state.pendingDiscard?.actor === actor ? state.pendingDiscard : null;
  for (const { cardId, instanceId } of hand) {
    const card = cardsById[cardId];
    if (canCast && card.kind === 'spell') {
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
  if (postMove || quick || (usesPhase40(state) && state.phase === PHASES.MOVE)) for (const id of commandSpacesFor(state, actor)) {
    const commands = legalTerritoryCommands(state, id, cardsById, actor);
    if (commands.length) territory.set(id, commands);
  }
  const allowances = usesPhase40(state) && postMove && {
    summon: summons.size ? null : turnAllowanceStatus(state, 'summon') ??
      (quick ? 'Resolve Quick action' : summonSite.ok ? 'No legal creature' : summonSite.reason),
    spell: [...spells.values()].some(quote => quote.ok) ? null :
      (!state.postMovementExtraCast && turnAllowanceStatus(state, 'spell')) || (quick ? 'Resolve Quick action' : 'No legal spell'),
    territory: territory.size && !quick ? null : turnAllowanceStatus(state, 'territory') ??
      (quick ? 'Resolve Quick action' : 'No legal command'),
  };
  return { spells, summons, invasions, territory, postMove, passSpell, passPostMove, quick, discard,
    allowances, landing: landing.ok ? landing : null, roll: canRoll(state, actor), end: canEndTurn(state, actor, cardsById) };
}
