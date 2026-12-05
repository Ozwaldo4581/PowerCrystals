import { createCheckReport } from './check-report.js';
import { CONFIG } from './config.js';
import { createInitialState } from './state.js';
import { chooseTurnOrder, lapPayment, processArrival, passSpell, commitRoll, stepMovement, previewTerritoryCommand,
  executeTerritoryCommand, payLandingToll } from './rules.js';
import { deriveEconomy } from './economy.js';
import { expandRecipe } from './opening-deal.js';
import { loadFixedDecks } from './fixed-decks.js';
import { createMatchAudit } from './simulation-audit.js';

const { check, assert, equal, finish, fail } = createCheckReport();
const P = 'player', CARD = 'card_161';
const values = [100, 200, 400, 800, 1600];
const multipliers = [10, 15, 18, 20, 22];
const rates = [20, 30, 40, 60, 80];
const deploy = (s, id, level = 1, health = 20, maxHealth = 47) => Object.assign(s.territories[id], {
  owner: P, level, creature: { instance: expandRecipe({ [CARD]: 1 })[0], attack: 40, health, maxHealth },
});

function run({ cardsById: cards }) {
  check('Initial economy, route awards and victory limits match the foundation spec', () => {
    const s = createInitialState();
    equal([s.participants.player.crystals, s.participants.rival.crystals, CONFIG.checkpointIncome,
      CONFIG.victoryTarget, CONFIG.roundLimit], [200, 200, 50, 5000, 100], 'wallets, checkpoint, target and cap');
    equal(Object.values(deriveEconomy(s).market).map(m => m.price), [15, 15, 15, 15], 'starting Exchange prices');
    for (const id of [6, 6, 18, 18]) processArrival(s, P, id);
    equal([s.participants.player.crystals, s.participants.rival.crystals], [300, 200], 'checkpoint payment once per marker');
  });
  check('Qualified lap separates prior laps, property, share dividends and floored permanent healing', () => {
    equal([lapPayment(1, 0), lapPayment(2, 0), lapPayment(1, 2), lapPayment(3, 2, 7)], [200, 220, 240, 287], 'independent lap terms');
    const s = createInitialState(), p = s.participants.player;
    const a = deploy(s, 1), b = deploy(s, 3, 1, 45);
    p.lapsCompleted = 2;
    p.checkpoints = { A: true, B: true };
    p.shares.Fire = 5; p.shares.Earth = 2; s.participants.rival.shares.Earth = 2;
    processArrival(s, P, 0);
    equal([p.crystals, p.lapsCompleted, p.checkpoints, a.creature.health, b.creature.health],
      [487, 3, { A: false, B: false }, 29, 47], '7 C strict-lead dividend, +9 HP and cap at 47');
    processArrival(s, P, 0);
    equal([p.crystals, a.creature.health], [487, 29], 'no lap effects without markers');
  });
  check('All five land levels crossed with all chain tiers, including a chain over five', () => {
    for (const [index, unchained] of values.entries()) for (let size = 1; size <= 6; size++) {
      const s = createInitialState();
      const ids = [1, 5, 10, 15, 20, 2];
      for (const id of ids.slice(0, size)) { deploy(s, id, index + 1); s.territories[id].element = 'Fire'; }
      const quote = deriveEconomy(s).territories[1];
      const multiplier = multipliers[Math.min(4, size - 1)], value = Math.floor(unchained * multiplier / 10);
      equal([quote.chainSize, quote.unchainedValue, quote.multiplierTenths, quote.value, quote.tollPercent, quote.toll],
        [size, unchained, multiplier, value, rates[index], Math.floor(value * rates[index] / 100)], `Level ${index + 1}, chain ${size}`);
    }
  });
  check('Every valid upgrade and ordinary terrain conversion uses the exact wallet cost', () => {
    for (let level = 1; level <= 5; level++) {
      const s = createInitialState();
      chooseTurnOrder(s, () => 0);
      s.participants.player.crystals = 5000;
      deploy(s, 1, level);
      assert(passSpell(s, P).ok && commitRoll(s, P, () => 0).ok && stepMovement(s).done, 'land on owned tile by real movement');
      const terrain = { kind: 'terrain', spaceId: 1, target: 'Water' };
      equal(previewTerritoryCommand(s, P, terrain, cards).cost, 100 * level + 200, `terrain L${level}`);
      for (let target = level + 1; target <= 5; target++) {
        const cmd = { kind: 'improve', spaceId: 1, target };
        equal(previewTerritoryCommand(s, P, cmd, cards).cost, values[target - 1] - values[level - 1], `upgrade ${level} to ${target}`);
      }
      assert(!previewTerritoryCommand(s, P, { ...terrain, kind: 'improve', target: 6 }, cards).ok, 'cannot raise land above level 5');
      assert(executeTerritoryCommand(s, P, terrain, cards).ok, 'commit terrain conversion');
      equal([s.participants.player.crystals, s.territories[1].level, s.territories[1].element], [5000 - (100 * level + 200), level, 'Water'], 'exact debit and unchanged level');
      assert(!executeTerritoryCommand(s, P, { ...terrain, target: 'Air' }, cards).ok, 'one board action, no second debit');
    }
  });
  check('Invariant observer flags invalid wallets, dead/duplicated copies, and invalid vacant or special land', () => {
    const scenarios = [
      ['Invalid wallet', s => { s.participants.player.crystals = -1; }],
      ['Invalid wallet', s => { s.participants.player.crystals = .5; }],
      ['occupies', s => { s.participants.player.hand.push(deploy(s, 1).creature.instance); }],
      ['confirmed dead', s => { s.creatureDeaths.push({ instance: deploy(s, 1).creature.instance }); }],
      ['Vacant land', s => { s.territories[1].level = 3; }],
      ['Special space', s => { s.territories[12] = { ...s.territories[1] }; }],
      ['persistent Health', s => { deploy(s, 1, 1, 48); }],
      ['hand/overflow', s => { s.participants.player.hand.push(...expandRecipe({ [CARD]: 7 })); }],
      ['More than one board action', s => { s.log.push(...Array.from({ length: 2 }, () => ({ kind: 'summon', text: 'Player summoned a creature' }))); }],
    ];
    for (const [expected, breakState] of scenarios) {
      const s = createInitialState(), audit = createMatchAudit(cards);
      chooseTurnOrder(s, () => 0);
      audit.observe(s);
      breakState(s);
      let message = '';
      try { audit.observe(s); } catch (error) { message = error.message; }
      assert(message.includes(expected), `observer flags ${expected}, got ${message}`);
    }
  });
  check('A real pending toll rejects a replay and the observer detects a changed principal', () => {
    const s = createInitialState(), audit = createMatchAudit(cards);
    chooseTurnOrder(s, () => 0);
    deploy(s, 1, 5).owner = 'rival';
    deploy(s, 3);
    assert(passSpell(s, P).ok && commitRoll(s, P, () => 0).ok, 'commit one-step roll');
    const { decision } = stepMovement(s);
    assert(payLandingToll(s, P, decision).blocked, 'landing creates one real obligation');
    audit.observe(s);
    const debt = s.tollObligation;
    equal([debt.amount, debt.paid, debt.remaining, s.participants.player.crystals], [1280, 200, 1080, 0], 'cash first with frozen original amount');
    assert(!payLandingToll(s, P, decision).ok && debt === s.tollObligation, 'reject duplicate landing charge');
    s.tollObligation = Object.freeze({ ...debt, amount: debt.amount + 10, remaining: debt.remaining + 10 });
    let message = '';
    try { audit.observe(s); } catch (error) { message = error.message; }
    assert(message.includes('repriced'), 'observer rejects a changed principal even when arithmetic agrees');
  });
  finish('Full simulated matches run separately from deterministic fixtures.');
}
loadFixedDecks().then(run).catch(fail);
