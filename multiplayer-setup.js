import { SETUP_TOKENS } from './prematch.js';

/** Present snapshots from the room while its two humans complete shared setup. */
export function createMultiplayerSetup({ view, submitToken, onPresentingChange = () => {}, onConcede, onReconnect }) {
  let latest, matchId, stage, submittedPlacement;
  let showCoin = false;
  let displayedChoices = 0;
  let presented = false;
  let presenting = false;
  let generation = 0;

  function setPresenting(active) {
    if (presenting === active) return;
    presenting = active;
    onPresentingChange(active);
  }

  function stopStage() {
    stage = undefined;
    generation++;
    view.cancel();
  }

  function reset() {
    if (matchId === undefined) return;
    latest = matchId = submittedPlacement = undefined;
    stopStage();
    view.setPerspective();
    setPresenting(false);
  }

  function show(key, open, onDone) {
    if (key === stage) return;
    stage = key;
    const current = ++generation;
    const done = open();
    if (onDone) done.then(value => {
      if (current !== generation || value === null) return;
      stage = undefined;
      onDone(value);
      drive();
    });
  }

  function committedChoice(choice) {
    return choice && { ...choice, token: SETUP_TOKENS[choice.tokenId] };
  }

  function drive() {
    if (!latest || presented) return;
    const { setup, actor, connected, canReconnect, pending, error } = latest;
    const { choices, counts } = setup;
    const lastChoice = committedChoice(choices.at(-1));
    if (!connected && setup.status !== 'finalized') {
      showCoin = false;
      displayedChoices = choices.length;
      show(`disconnected:${choices.length}:${canReconnect}`, () => view.showWaiting({ actor: setup.actor, counts, lastChoice,
        canReconnect, message: canReconnect ? 'Connection lost. Reconnect to continue setup.' : 'Waiting for both players to reconnect.' }));
      return;
    }
    if (showCoin) {
      show('coin', () => view.showCoinFlip({ firstParticipant: setup.firstParticipant }), () => { showCoin = false; });
      return;
    }
    if (displayedChoices < choices.length) {
      const index = displayedChoices;
      const choice = committedChoice(choices[index]);
      show(`outcome:${index}`, () => view.showTokenOutcome({ ...choice, counts }), () => { displayedChoices = index + 1; });
      return;
    }
    if (setup.status === 'finalized') {
      const sharePrices = Object.fromEntries(Object.entries(setup.shareMarket).map(([element, quote]) => [element, quote.price]));
      show('final', () => view.showFinal({ counts, wallets: setup.startingWallets, sharePrices, lastChoice }), () => {
        presented = true;
        stopStage();
        setPresenting(false);
      });
      return;
    }
    if (pending || submittedPlacement === choices.length) {
      show(`submitting:${choices.length}`, () => view.showWaiting({ actor: setup.actor, counts, lastChoice,
        message: 'Confirming your token…' }));
      return;
    }
    if (setup.actor !== actor) {
      show(`opponent:${choices.length}`, () => view.showWaiting({ actor: setup.actor, counts, lastChoice,
        message: 'Waiting for the opponent to place a token.' }));
      return;
    }
    show(`choose:${choices.length}:${error ?? ''}`, () => view.chooseToken({
      options: setup.legalTokens, placement: choices.length + 1, protectedElement: setup.protectedElement,
      counts, lastChoice, firstParticipant: setup.firstParticipant, error,
    }), tokenId => {
      submittedPlacement = choices.length;
      if (!submitToken(tokenId)) submittedPlacement = undefined;
    });
  }

  function render(state, { actor, connected, catchUp = false, canReconnect = false, pending = false, error } = {}) {
    const setup = state?.setup;
    if (!setup || !actor || state.matchResult || setup.status === 'cancelled') {
      reset();
      return false;
    }
    const previous = latest;
    if (matchId !== setup.id) {
      stopStage();
      matchId = setup.id;
      submittedPlacement = undefined;
      showCoin = !catchUp && setup.status !== 'finalized' && setup.choices.length === 0;
      displayedChoices = catchUp ? setup.choices.length : 0;
      presented = setup.status === 'finalized';
      view.setPerspective(actor, onConcede, onReconnect);
    } else if (catchUp && !previous?.catchUp) {
      stopStage();
      showCoin = false;
      displayedChoices = setup.choices.length;
      presented = setup.status === 'finalized';
    }
    if (setup.choices.length !== previous?.setup.choices.length || !connected || (previous?.pending && !pending)) {
      submittedPlacement = undefined;
    }
    latest = { setup, actor, connected, pending, catchUp, canReconnect, error };
    setPresenting(!presented);
    drive();
    return presenting;
  }

  return { render, reset, get active() { return presenting; } };
}
