import { usesPhase40, usesPlaytestRules } from './config.js';
import { pendingSetupJump } from './transportation-spells.js';

const defaultRecipe = Object.freeze([6, 6, 6]);
const dieEffects = Object.freeze({
  sprint: { count: 1, sides: 5, faceMin: 8, grantsSelection: true },
  'sky-llama': { count: 1, sides: 6, faceMin: 1, grantsSelection: true },
});
const playtestSprint = Object.freeze({ count: 2, sides: 3, faceMin: 6, grantsSelection: false });
const randomWordCount = 2 ** 32;

function diceGrant(state, effect) {
  return effect === 'sprint' && usesPlaytestRules(state) ? playtestSprint : dieEffects[effect];
}

/** Equal-sized buckets keep every face equally likely with the checkpoint RNG. */
export function sampleDiceIndex(length, rng) {
  const bucketSize = Math.floor(randomWordCount / length);
  const accepted = bucketSize * length;
  let word;
  do {
    const random = rng();
    if (!Number.isFinite(random) || random < 0 || random >= 1) throw new RangeError('Dice RNG must return a fraction in [0, 1).');
    word = Math.floor(random * randomWordCount);
  } while (word >= accepted);
  return Math.floor(word / bucketSize);
}

function rollFace(sides, faceMin, rng) {
  return faceMin + sampleDiceIndex(sides, rng);
}

function addDice(participant, definitions, rng, project = false) {
  const bag = participant.diceBag;
  const nextId = bag.nextId ?? 0;
  const dice = definitions.map(({ sides, faceMin = 1, temporary = false }, index) => ({
    id: project ? `${participant.id}-forecast-${bag.dice.length + index + 1}` : `${participant.id}-die-${nextId + index + 1}`,
    sides, faceMin, temporary,
    value: project ? faceMin + Math.floor((sides - 1) / 2) : rollFace(sides, faceMin, rng),
  }));
  participant.diceBag = { ...bag, dice: [...bag.dice, ...dice], nextId: nextId + dice.length };
  return dice;
}

export function fillEmptyDiceBag(participant, rng) {
  const bag = participant?.diceBag;
  if (!bag || bag.dice.length) return [];
  return addDice(participant, bag.recipe.map(sides => ({ sides })), rng);
}

export function initializeDiceBags(state, choices, rng) {
  if (!usesPhase40(state)) return;
  for (const participant of Object.values(state.participants)) {
    const hasD4 = choices.some(choice => choice.actor === participant.id && choice.tokenId === 'd4');
    participant.diceBag = { recipe: hasD4 ? [...defaultRecipe, 4] : [...defaultRecipe], dice: [], nextId: 0 };
    fillEmptyDiceBag(participant, rng);
  }
}

export function publicDiceBag(bag) {
  if (!bag) return undefined;
  return { recipe: [...bag.recipe], dice: bag.dice.map(({ id, sides, faceMin, value, temporary }) =>
    ({ id, sides, faceMin, value, temporary })) };
}

export function dieDescription({ sides, faceMin, temporary }) {
  const name = faceMin === 1 ? `D${sides}` : `${faceMin}–${faceMin + sides - 1} die`;
  return temporary ? `${name} · temporary` : name;
}

export function canSelectExtraDie(state, actor) {
  return state.activeParticipant === actor && !state.hasRolled && !state.movement && state.extraDieFor === actor && !pendingSetupJump(state, actor);
}

export function selectBagDice(state, actor, ids) {
  const { dice } = state.participants[actor]?.diceBag ?? {};
  const maximum = canSelectExtraDie(state, actor) ? 2 : 1;
  if (!dice || !Array.isArray(ids) || ids.length < 1 || ids.length > maximum || new Set(ids).size !== ids.length) {
    return { ok: false, reason: maximum === 2 ? 'Choose one or two different available dice.' : 'Choose one available die.' };
  }
  const selectedDice = ids.map(id => dice.find(die => die.id === id));
  return selectedDice.every(Boolean) ? { ok: true, selectedDice } : { ok: false, reason: 'Some selected dice are no longer available.' };
}

export function spendBagDice(participant, selectedDice) {
  const spent = new Set(selectedDice.map(die => die.id));
  const bag = participant.diceBag;
  participant.diceBag = { ...bag, dice: bag.dice.filter(die => !spent.has(die.id)) };
}

export function movementDiceChoices(state, actor) {
  const dice = state.participants[actor].diceBag?.dice ?? [];
  const choices = dice.map(die => [die]);
  if (canSelectExtraDie(state, actor)) {
    for (const first of dice) {
      for (const second of dice) {
        if (first !== second) choices.push([first, second]);
      }
    }
  }
  return choices;
}

export function quoteDiceBagEffect(state, actor, id, effect, canMoveThisTurn) {
  const target = state.participants[id];
  const dice = target.diceBag?.dice ?? [];
  const grant = diceGrant(state, effect);
  const extra = Boolean(grant?.grantsSelection && id === actor && canMoveThisTurn && !pendingSetupJump(state, id));
  const name = target.name;
  const subject = id === actor ? 'You' : name;
  const bag = id === actor ? 'your bag' : `${name}’s bag`;
  let summary;
  if (effect === 'drag') {
    summary = `Convert and reroll ${dice.length} available ${dice.length === 1 ? 'die' : 'dice'} as D4s. Future refills use the usual recipe.`;
  } else if (grant.count === 2) {
    summary = `Add two temporary dice to ${bag}. Each shows a value from ${grant.faceMin} to ${grant.faceMin + grant.sides - 1}. Both stay until spent.`;
  } else {
    const die = effect === 'sprint' ? `die with a value from ${grant.faceMin} to ${grant.faceMin + grant.sides - 1}` : 'D6';
    summary = `Add one temporary ${die} to ${bag}. ` +
      (extra ? 'You may select up to two dice this movement.' : `${subject} will keep the die without gaining a selection this turn.`);
  }
  return { id, label: name, destination: { kind: 'token', id }, diceEffect: effect, extra, summary,
    commitKey: JSON.stringify([extra, dice.map(({ id, sides, faceMin, value, temporary }) =>
      [id, sides, faceMin, value, temporary])]) };
}

export function applyDiceBagEffect(state, target, { rng = Math.random, project = false } = {}) {
  const { id, diceEffect, extra } = target;
  const participant = state.participants[id];
  const bag = participant.diceBag;
  if (diceEffect === 'drag') {
    const dice = bag.dice.map(die => ({ ...die, sides: 4, faceMin: 1, value: project ? 2 : rollFace(4, 1, rng) }));
    participant.diceBag = { ...bag, dice };
    const summary = dice.length ? `Rerolled ${dice.length} ${dice.length === 1 ? 'die' : 'dice'} as D4s: ${dice.map(die => die.value).join(', ')}.` :
      'The target’s bag was empty.';
    return { ok: true, summary, diceEffect };
  }
  const grant = diceGrant(state, diceEffect);
  const dice = addDice(participant, Array(grant.count).fill({ ...grant, temporary: true }), rng, project);
  if (extra) state.extraDieFor = id;
  const summary = project ? target.summary : dice.length === 2 ?
    `Added two temporary dice showing ${dice.map(die => die.value).join(' and ')}. Both stay until spent.` :
    `Added a temporary die showing ${dice[0].value}.` +
      (extra ? ' One extra die may be selected this movement.' : ' The die stays in the bag for a future movement.');
  return { ok: true, summary, diceEffect };
}
