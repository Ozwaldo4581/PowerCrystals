import { createCheckReport } from './check-report.js';
import { createCombatView } from './combat-view.js';
import { expandRecipe } from './opening-deal.js';
import { loadPlayableCatalog } from './playable-catalog.js';
import { acknowledgeCombat, checkInvasion, chooseTurnOrder, commitCombatChoice, commitEquipment, commitInvasion, commitRoll, completeInvasion, passSpell,
  stepMovement } from './rules.js';
import { makeStatus } from './shared-status.js';
import { deriveShareMarket } from './shares.js';
import { createInitialState } from './state.js';

const { check, assert, equal, finish, fail } = createCheckReport();
const copy = cardId => expandRecipe({ [cardId]: 1 })[0];

function run(cardsById, markup) {
  function battle({ invaderId, defenderId, defenderStats, defenderStatus, invaderPlayerStatus, defenderPlayerStatus, defenderCrystals = 200,
    terrain, level, invaderItem, defenderItem, invaderDraw, invaderShares, defenderShares, invaderActor = 'player', watch, roll = 0 }, test) {
    const state = createInitialState();
    const tile = state.territories[1];
    const defender = cardsById[defenderId];
    const defenderActor = invaderActor === 'player' ? 'rival' : 'player';
    const { player } = state.participants;
    const invading = state.participants[invaderActor];
    const defending = state.participants[defenderActor];
    defending.crystals = defenderCrystals;
    Object.assign(invading.shares, invaderShares);
    Object.assign(defending.shares, defenderShares);
    Object.assign(tile, { owner: defenderActor, element: terrain ?? tile.element, level: level ?? 1, creature: {
      instance: copy(defenderId), attack: defender.attack, health: defender.health, maxHealth: defender.maxHealth, ...defenderStats,
    } });
    if (invaderId === 'card_209') Object.assign(state.territories[4], { owner: invaderActor, element: 'Air', creature: {
      instance: copy('card_16'), attack: 40, health: 40, maxHealth: 40,
    } });
    if (invaderId === 'card_175') Object.assign(state.territories[3], { owner: invaderActor, creature: {
      instance: copy('card_16'), attack: 40, health: 40, maxHealth: 40,
    } });
    if (invaderId === 'card_248') for (const id of [5, 7]) Object.assign(state.territories[id], { owner: invaderActor, creature: {
      instance: copy('card_16'), attack: 40, health: 40, maxHealth: 40,
    } });
    if (watch) Object.assign(state.territories[3], { owner: defenderActor, creature: {
      instance: copy('card_49'), attack: 0, health: 20, maxHealth: 20,
    } });
    const invader = copy(invaderId);
    const discards = Array.from({ length: cardsById[invaderId].summonRequirements?.discardCount ?? 0 }, () => copy('card_19'));
    const equipment = { invader: invaderItem && copy(invaderItem), defender: defenderItem && copy(defenderItem) };
    invading.hand.push(invader, ...discards);
    const drawCopy = invaderDraw && copy(invaderDraw);
    if (drawCopy) invading.drawPile.push(drawCopy);
    if (equipment.invader) invading.hand.push(equipment.invader);
    if (equipment.defender) defending.hand.push(equipment.defender);
    chooseTurnOrder(state, () => invaderActor === 'player' ? 0 : 0.75);
    if (defenderStatus) tile.status = makeStatus(...defenderStatus, 1, invaderActor, state);
    if (invaderPlayerStatus) invading.statuses = [makeStatus(...invaderPlayerStatus, invaderActor, invaderActor, state)];
    if (defenderPlayerStatus) defending.statuses = [makeStatus(...defenderPlayerStatus, defenderActor, invaderActor, state)];
    assert(passSpell(state, invaderActor).ok && commitRoll(state, invaderActor, () => 0).ok && stepMovement(state).ok, 'land on the defender');

    const dialog = document.importNode(markup.getElementById('combat-dialog'), true);
    const cues = [], frames = [], shown = [];
    const drawOptions = { cardsById, rng: () => 0 };
    const choose = (actor, decisionId, optionId) => {
      assert(commitCombatChoice(state, actor, decisionId, optionId).ok, 'commit the combat choice');
      view.render(state);
      return true;
    };
    const view = createCombatView(dialog, {
      previewInvasion(id) { return checkInvasion(state, 'player', id, cardsById); },
      chooseCombatOption: (decisionId, optionId) => choose('player', decisionId, optionId),
      continueCombat(result) {
        assert(acknowledgeCombat(state, result), 'acknowledge the committed result');
        view.render(state);
      },
    }, cardsById, { reducedMotion: false,
      schedule(fn) { frames.push(fn); return fn; },
      cancel(fn) { const index = frames.indexOf(fn); if (index >= 0) frames.splice(index, 1); },
      sfx: id => cues.push(id),
    });
    document.body.append(dialog);
    const text = (selector = '.combat-body') => dialog.querySelector(selector)?.textContent;
    const button = label => [...dialog.querySelectorAll('button')].find(el => el.textContent === label);
    let samples = 0;
    function prepare() {
      const entry = commitInvasion(state, invaderActor, state.lastLanding, invader.instanceId, cardsById, discards.map(card => card.instanceId));
      assert(entry.ok, entry.reason ?? 'commit the invasion');
      for (const role of ['invader', 'defender']) {
        const decision = state.equipmentDecision;
        assert(commitEquipment(state, decision.actor, decision, equipment[role]?.instanceId ?? null, cardsById,
          () => { samples++; return roll; }).ok, `commit ${role} equipment`);
      }
      view.render(state);
      return state.combatEncounter;
    }
    function resolve(encounter) {
      assert(completeInvasion(state, encounter, drawOptions).ok, 'record the resolved fight');
      view.render(state);
      return (state.combatResult ?? state.combatChoice).record;
    }
    function drainFrames(onFrame) {
      while (frames.length) {
        const old = dialog.querySelector('.combat-step');
        const previous = old?.textContent;
        frames.shift()();
        const step = text('.combat-step');
        if (step && step !== previous) {
          shown.push(step);
          onFrame?.(step);
        }
      }
    }
    try { test({ dialog, state, player, tile, cues, shown, equipment, discards, view, text, button, choose, prepare, resolve, drainFrames,
      invader, drawCopy, get samples() { return samples; } }); }
    finally { dialog.remove(); }
  }

  check('A Shade preview hides its committed setup sample and shows suppressed Health during playback', () => {
    battle({ invaderId: 'card_18', defenderId: 'card_225', terrain: 'Air', level: 2, defenderStats: { health: 24 } }, h => {
      h.view.render(h.state);
      const select = h.dialog.querySelector('select');
      select.value = h.invader.instanceId;
      select.dispatchEvent(new Event('change'));
      h.button('Invade').click();
      assert(h.text().includes('Shade') && /10.*70/.test(h.text()), 'preview explains the available random outcomes');
      assert(!h.text().includes('rolled 10') && !h.dialog.querySelector('.suppressed') && h.samples === 0, 'preview neither samples nor displays a representative Health pool');
      const encounter = h.prepare();
      equal(h.samples, 1, 'commit samples this joint Attack and Health roll once');
      h.resolve(encounter);
      equal([h.text('.defender .persistent strong'), h.text('.defender .suppressed strong'), h.text('.defender .terrain strong')], ['10 / 30', '14', '20'], 'prepare has distinct exposed, suppressed and terrain pools');
      assert(h.text('.defender .combat-pools').includes('Combat Health 30') && h.text('.combat-step').includes('rolled 10'), 'display excludes suppressed Health and reports the committed outcome');
      assert(h.text('.defender .combat-stat-modifiers').includes('24 → 10 (set to 10)'), 'the recorded assignment is explained');
      h.drainFrames();
      equal([h.text('.defender .persistent strong'), h.tile.creature.health, h.samples], ['24 / 30', 24, 1], 'surviving Health is restored without another roll');
      assert(!h.dialog.querySelector('.suppressed') && h.text().includes('Suppressed Health returns to survivors.'), 'result removes the temporary pool and explains cleanup');
    });
  });

  check('Initiative displays the item override, defending grant, and invader tie priority', () => {
    battle({ invaderId: 'card_18', defenderId: 'card_16', invaderItem: 'card_269' }, h => {
      h.resolve(h.prepare());
      assert(h.text('.invader').includes('Last strike (−1) · Heavy Plate') && h.text('.invader').includes('Overrides Rat First strike (+1)'), 'Last strike wins over intrinsic First strike in the preview');
      assert(h.text('.combat-step').includes('Defender strikes first: Ordinary (0) vs Last strike (−1)'), 'prepared order uses the effective ranks');
    });
    battle({ invaderId: 'card_18', defenderId: 'card_16', defenderItem: 'card_269', watch: true }, h => {
      h.resolve(h.prepare());
      assert(h.text('.defender').includes('First strike (+1) · Watch Stone') && h.text('.defender').includes('Overrides Heavy Plate Last strike (−1)'), 'deployed defending grant overrides the item');
      assert(h.text('.combat-step').includes('Invader strikes first') && h.text('.combat-step').includes('Ties favor the invader.'), 'equal ranks favor the invader');
    });
  });

  check('Two numerical scroll strikes each animate and sound, then the defeated defender misses its attack', () => {
    battle({ invaderId: 'card_232', defenderId: 'card_16', invaderItem: 'card_274', defenderStats: { health: 50, maxHealth: 50 } }, h => {
      const encounter = h.prepare();
      const record = h.resolve(encounter);
      assert(h.text('.invader').includes('Base scroll damage30') && h.text('.combat-step').includes('two consecutive strikes'), 'prepared preview identifies the scroll payload and count');
      const snapshot = JSON.stringify(h.state);
      h.drainFrames();
      const strikes = h.shown.filter(frame => frame.includes(' Strike'));
      equal(strikes.map(frame => frame.match(/Invader Scroll Strike [12] of 2/)?.[0]), ['Invader Scroll Strike 1 of 2', 'Invader Scroll Strike 2 of 2'], 'one animation step for each executed attempt');
      equal(h.cues.filter(cue => ['combat_scroll', 'combat_attack', 'card_destroy'].includes(cue)), ['combat_scroll', 'combat_scroll', 'card_destroy'], 'each scroll sounds and there is no defender strike cue');
      equal(h.player.spent, [...h.discards, h.equipment.invader], 'deployment discard and one item consumed');
      equal(h.player.crystals, 200 - cardsById.card_232.costCrystals - cardsById.card_274.costCrystals, 'one deployment and equipment payment');
      const transcript = h.text('.combat-transcript');
      assert(transcript.includes('Defender was defeated before striking.') && h.state.log.filter(event => event.kind === 'combat-effect').every(event => /strike [12] of 2/.test(event.text)), 'transcript and live log show attempts without a fabricated reply');
      const bounds = h.button('Continue').getBoundingClientRect();
      assert(bounds.left >= 0 && bounds.right <= window.innerWidth && bounds.bottom <= window.innerHeight, 'Continue is reachable at the current viewport');
      h.cues.length = 0;
      h.button('Replay presentation').click();
      h.drainFrames();
      equal([h.cues, JSON.stringify(h.state), h.state.battleHistory[0]], [[], snapshot, record], 'replay is silent and reads the same record without paying again');
    });
  });

  check('Duplicate double attack grants stay at two physical strikes, and a lethal first hit stops the second', () => {
    for (const [health, count] of [[25, 2], [10, 1]]) {
      battle({ invaderId: 'card_232', defenderId: 'card_16', invaderItem: 'card_320', defenderStats: { health, attack: 1 } }, h => {
        h.resolve(h.prepare());
        h.drainFrames();
        const transcript = h.text('.combat-transcript');
        assert(transcript.includes('Invader Physical Strike 1 of 2') && transcript.includes('Invader Physical Strike 2 of 2') === (count === 2), 'second attempt appears only when it takes place');
        assert(transcript.includes('Defender Physical Strike') === (count === 2), 'retaliation appears only after surviving both attacks');
        equal(h.cues.filter(cue => cue === 'combat_attack').length, count === 2 ? 3 : 1, 'audio follows the recorded rather than potential attempts');
      });
    }
  });

  check('Zero exposed and temporary Health defeat a fighter during setup even with terrain and suppressed Health', () => {
    battle({ invaderId: 'card_16', defenderId: 'card_90', terrain: 'Fire', level: 3 }, h => {
      h.resolve(h.prepare());
      equal([h.text('.defender .persistent strong'), h.text('.defender .suppressed strong'), h.text('.defender .terrain strong')],
        ['0 / 50', '50', '30'], 'setup frame preserves the separate pools without keeping the defender alive');
      assert(h.text('.combat-step').includes('No strikes occurred.'), 'the setup frame explains defeat without an attack');
      h.drainFrames();
      assert(!h.text('.combat-transcript').includes('Physical Strike'), 'no fabricated attack in the transcript');
      equal(h.cues.filter(cue => ['combat_attack', 'combat_scroll', 'card_destroy'].includes(cue)), ['card_destroy'], 'only the actual defeat sounds');
      assert(h.tile.owner === 'player', 'the final occupant is the surviving invader');
    });
  });

  check('Combat presentation distinguishes transferred scroll payloads and absorption', () => {
    battle({ invaderId: 'card_16', defenderId: 'card_16', invaderItem: 'card_34', defenderStats: { health: 20 } }, h => {
      h.resolve(h.prepare());
      assert(h.text('.invader').includes('Equipment creature: Flying Scroll') && h.text('.invader').includes('Base scroll damage20'), 'the equipped creature is shown as an equipment scroll source');
      h.drainFrames();
      assert(h.text('.combat-transcript').includes('Invader Scroll Strike') && h.cues.includes('combat_scroll'), 'the assigned numerical payload animates as a scroll');
    });
    battle({ invaderId: 'card_96', defenderId: 'card_97', terrain: 'Fire' }, h => {
      h.resolve(h.prepare());
      h.drainFrames();
      assert(h.text('.combat-transcript').includes('Flame Newt converted 30 damage into Health.') && h.cues.includes('combat_block'), 'absorption has its own outcome and prevented-hit sound');
    });
  });

  check('Temptress shows the successful hit and the reduced counterattack on replay', () => {
    battle({ invaderId: 'card_228', defenderId: 'card_16', defenderStats: { attack: 50, health: 80, maxHealth: 80 } }, h => {
      const record = h.resolve(h.prepare());
      h.drainFrames();
      const transcript = h.text('.combat-transcript');
      assert(/Temptress.{0,150}Attack.{0,50}0/i.test(transcript), 'Temptress’s hit reports the combat Attack change');
      assert(transcript.includes('Defender Physical Strike') && transcript.includes('0 physical damage'), 'the counterattack uses the updated Attack');
      equal(h.tile.creature.attack, 50, 'the defender retains its original persistent Attack');
      const snapshot = JSON.stringify(h.state);
      h.button('Replay presentation').click();
      h.drainFrames();
      equal([h.text('.combat-transcript'), h.state.battleHistory[0], JSON.stringify(h.state)], [transcript, record, snapshot], 'replay uses the same committed hit and record');
    });
  });

  check('Lethal Poison is shown before regeneration and the final capture', () => {
    battle({ invaderId: 'card_18', defenderId: 'card_188', defenderStats: { attack: 0, health: 35 },
      defenderStatus: ['poison', 'card_422'], terrain: 'Fire' }, h => {
      h.resolve(h.prepare());
      h.drainFrames();
      const transcript = h.text('.combat-transcript');
      assert(/Poison.{0,140}15|15.{0,140}Poison/i.test(transcript), 'the Poison damage is reported as a separate combat event');
      assert(!transcript.includes('regenerated') && h.tile.owner === 'player', 'Poison prevents regeneration and the settlement shows capture');
      assert(h.dialog.open && h.button('Continue'), 'the completed result awaits dismissal');
    });
  });

  check('Death Sentence distinguishes an armed status from one newly applied', () => {
    const defender = { defenderId: 'card_16', defenderStats: { attack: 0, health: 80, maxHealth: 80 } };
    battle({ invaderId: 'card_18', ...defender, defenderStatus: ['death-sentence', 'card_447'] }, h => {
      h.resolve(h.prepare());
      h.drainFrames();
      assert(h.text('.combat-transcript').includes('Death Sentence') && h.tile.owner === 'player', 'armed Death Sentence is shown and affects settlement');
    });
    battle({ invaderId: 'card_18', ...defender, invaderItem: 'card_270' }, h => {
      h.resolve(h.prepare());
      h.drainFrames();
      assert(h.text('.combat-transcript').includes('Death Sentence') && h.tile.owner === 'rival' &&
        h.tile.status?.id === 'death-sentence', 'the newly applied status is shown and waits for a later battle');
    });
  });

  check('Merman shows the committed after-combat draw exactly once', () => {
    battle({ invaderId: 'card_145', defenderId: 'card_16', defenderStats: { attack: 0, health: 80, maxHealth: 80 },
      invaderItem: 'card_269', invaderDraw: 'card_19' }, h => {
      h.resolve(h.prepare());
      h.drainFrames();
      const transcript = h.text('.combat-transcript');
      assert(/Merman.{0,150}(?:drew|draw)|(?:drew|draw).{0,150}Merman/i.test(transcript), 'the log identifies Merman’s after-combat draw');
      assert(h.player.hand.includes(h.drawCopy) && !h.player.drawPile.includes(h.drawCopy), 'the exact drawn card is in hand');
      h.button('Replay presentation').click();
      h.drainFrames();
      assert(h.player.hand.filter(card => card === h.drawCopy).length === 1 && h.text('.combat-transcript') === transcript, 'replaying does not draw again');
    });
  });

  check('Harvest Plow reports the contested land change before the final toll', () => {
    battle({ invaderId: 'card_18', defenderId: 'card_16', defenderStats: { attack: 0, health: 80, maxHealth: 80 },
      level: 2, invaderItem: 'card_306' }, h => {
      const record = h.resolve(h.prepare());
      h.drainFrames();
      const transcript = h.text('.combat-transcript');
      const change = transcript.indexOf('Harvest Plow');
      const toll = transcript.lastIndexOf('Landing toll');
      assert(change >= 0 && toll > change, 'the transcript reports Harvest Plow before the toll');
      equal([h.tile.level, record.events.find(event => event.type === 'settlement').level, h.tile.owner], [3, 3, 'rival'],
        'the occupied territory keeps the increased level through settlement');
    });
  });

  check('Confirmed victory shows creature and equipment share awards without repeating them on replay', () => {
    battle({ invaderId: 'card_47', defenderId: 'card_16', terrain: 'Fire', invaderItem: 'card_263' }, h => {
      const record = h.resolve(h.prepare());
      h.drainFrames();
      const victory = h.shown.filter(frame => frame.includes('On Victory'));
      equal(victory.length, 2, 'both victory sources have a playback frame');
      assert(victory[0].includes('Crystal Guard') && victory[1].includes('Victory Coin'), 'creature award precedes equipment award');
      assert(h.shown.findIndex(frame => frame.includes('Destruction Confirmed')) < h.shown.indexOf(victory[0]),
        'destruction is confirmed before victory awards');
      equal([h.player.shares.Fire, h.tile.owner, h.state.destructionCount], [15, 'player', 1], 'award and capture commit once');
      h.button('Replay presentation').click();
      h.drainFrames();
      equal([h.player.shares.Fire, h.state.battleHistory.length], [15, 1], 'replay keeps the committed award');
      assert(h.dialog.open && h.state.combatResult?.record === record, 'result awaits manual acknowledgement');
      const next = h.button('Continue');
      const bounds = next.getBoundingClientRect();
      assert(bounds.left >= 0 && bounds.right <= window.innerWidth && bounds.bottom <= window.innerHeight,
        'Continue is reachable at the current viewport');
      next.click();
      equal([h.state.combatResult, h.player.shares.Fire], [null, 15], 'Continue acknowledges the result without another award');
    });
  });

  check('Defeat retaliation confirms a later death before vacancy and skips the landing toll', () => {
    battle({ invaderId: 'card_18', defenderId: 'card_100', defenderStats: { health: 10 }, terrain: 'Air', level: 3 }, h => {
      const record = h.resolve(h.prepare());
      h.drainFrames();
      const confirmed = h.shown.filter(frame => frame.includes('Destruction Confirmed'));
      const revenge = h.shown.findIndex(frame => frame.includes('On Defeat') && frame.includes('Sulfur Wisp removed'));
      equal(confirmed.length, 2, 'both deaths appear in playback');
      assert(h.shown.indexOf(confirmed[0]) < revenge && revenge < h.shown.indexOf(confirmed[1]),
        'defender death, retaliation and invader death play in that order');
      equal(h.state.destructionHistory.map(death => death.cardId), ['card_100', 'card_18'], 'retaliation records the later death');
      equal([h.tile.owner, h.tile.level], [null, 1], 'the territory resets only when it settles vacant');
      assert(record.events.every(event => event.type !== 'landing_toll') && h.button('Continue'),
        'vacancy owes no landing toll and waits for dismissal');
    });
  });

  check('Blight Knife shows anti-regeneration after a defender regenerates at full persistent Health', () => {
    battle({ invaderId: 'card_18', defenderId: 'card_188', defenderStats: { attack: 0 },
      terrain: 'Earth', level: 3, invaderItem: 'card_264' }, h => {
      const record = h.resolve(h.prepare());
      h.drainFrames();
      const anti = h.shown.findIndex(frame => frame.includes('Anti-Regeneration') && frame.includes('Blight Knife destroyed Poison Cap'));
      const confirmed = h.shown.findIndex(frame => frame.includes('Destruction Confirmed'));
      assert(anti >= 0 && anti < confirmed, 'the equipment effect precedes the confirmed death');
      equal(h.state.destructionHistory[0].previousStats.health, 50, 'the defender had full persistent Health at destruction');
      assert(record.events.every(event => event.type !== 'landing_toll') && h.tile.owner === 'player',
        'anti-regeneration is part of the resolved capture');
    });
  });

  check('Floating Mirror shows terminal numerical reflection before confirmed destruction', () => {
    battle({ invaderId: 'card_16', invaderItem: 'card_297', defenderId: 'card_32' }, h => {
      const record = h.resolve(h.prepare());
      h.drainFrames();
      const reflection = h.shown.findIndex(frame => /Floating Mirror.*reflected.*50.*scroll damage/i.test(frame));
      const confirmed = h.shown.findIndex(frame => frame.includes('Destruction Confirmed'));
      assert(reflection >= 0 && confirmed > reflection, 'the reflected packet plays before confirmed destruction');
      assert(h.shown[reflection].includes('zero Health') && h.shown[confirmed].includes('Floating Mirror'),
        'the frames distinguish provisional zero Health from the attributed destruction');
      equal(h.state.destructionHistory.map(death => death.cardId), ['card_16'], 'only the original attacker is destroyed');
      equal([h.tile.owner, h.tile.creature.health], ['rival', 30], 'reflection preserves the original defender');
      const snapshot = JSON.stringify(h.state);
      h.button('Replay presentation').click();
      h.drainFrames();
      equal([h.state.battleHistory[0], JSON.stringify(h.state)], [record, snapshot], 'replaying terminal damage preserves the committed checkpoint');
    });
  });

  check('Floating Mirror reflects a Sleep Scroll payload back to its user', () => {
    battle({ invaderId: 'card_32', defenderId: 'card_16', defenderItem: 'card_307' }, h => {
      h.resolve(h.prepare());
      h.drainFrames();
      const transcript = h.text('.combat-transcript');
      assert(/status.only scroll/i.test(transcript) && transcript.includes(`reflected Sleep back to ${cardsById.card_16.name}`),
        'the transcript identifies a reflected status-only payload and its actual target');
      equal([h.tile.status?.id, h.tile.creature.health, h.state.destructionHistory.length], ['sleep', 40, 0],
        'Sleep persists on its original user without Health injury or destruction');
      equal(h.cues.filter(cue => cue === 'combat_scroll'), ['combat_scroll'], 'the reflected status sounds as one scroll strike');
    });
  });

  check('Scroll immunity takes priority over a second source of scroll reflection', () => {
    battle({ invaderId: 'card_16', invaderItem: 'card_307', defenderId: 'card_220', defenderItem: 'card_32',
      defenderStats: { attack: 0, health: 60, maxHealth: 60 } }, h => {
      h.resolve(h.prepare());
      h.drainFrames();
      const transcript = h.text('.combat-transcript');
      assert(/immune|immunity|blocked/i.test(transcript), 'the view reports the winning immunity response');
      assert(!/reflected Sleep|applied Sleep/i.test(transcript) && !h.tile.status, 'the blocked payload creates no Sleep');
    });
  });

  check('Mirror Ward and Mirror Pendant do not add a second physical reflection', () => {
    battle({ invaderId: 'card_18', defenderId: 'card_16', defenderItem: 'card_265',
      defenderStatus: ['mirror-ward', 'card_432'] }, h => {
      h.resolve(h.prepare());
      h.drainFrames();
      const transcript = h.text('.combat-transcript');
      equal([...transcript.matchAll(/reflected 20 physical damage/gi)].length, 1, 'the duplicated response appears once');
      equal([h.state.destructionHistory.length, h.tile.creature.health], [1, 40], 'only the terminal packet injures a target');
    });
  });

  check('Thorn Shield shows both recipients of an odd split', () => {
    battle({ invaderId: 'card_16', invaderItem: 'card_312', defenderId: 'card_16',
      defenderStats: { attack: 21, health: 80, maxHealth: 80 } }, h => {
      h.resolve(h.prepare());
      h.drainFrames();
      const transcript = h.text('.combat-transcript');
      assert(/Thorn Shield.*reflected 10 physical damage.*leaving 11/i.test(transcript),
        'the view shows floor damage returned and the remaining original attack');
      equal(h.tile.creature.health, 30, 'the defending attacker takes the terminal share in addition to the preceding ordinary strike');
    });
  });

  check('Absorption heals persistent injury and shows temporary excess ahead of paid protection', () => {
    battle({ invaderId: 'card_96', defenderId: 'card_97', defenderStatus: ['paid-shield', 'card_450'],
      defenderStats: { attack: 0, health: 40 }, terrain: 'Fire' }, h => {
      const record = h.resolve(h.prepare());
      h.drainFrames();
      assert(h.text('.combat-transcript').includes('Flame Newt converted 30 damage into Health.'), 'the response explains the conversion');
      equal(record.events.find(event => event.type === 'strike').health.defender.temporaryBonusHealth, 20,
        'the strike frame records the excess as temporary bonus Health');
      equal([h.tile.creature.health, record.events.some(event => event.type === 'combat_obligation')], [50, false],
        'persistent Health recovers to its maximum and the superseded response creates no debt');
    });
  });

  check('Ferryman freezes both consecutive payments with Paid Shield present before manual dismissal', () => {
    battle({ invaderId: 'card_232', defenderId: 'card_115', defenderStatus: ['paid-shield', 'card_450'],
      defenderStats: { attack: 0 }, defenderCrystals: 0 }, h => {
      const record = h.resolve(h.prepare());
      h.drainFrames();
      const transcript = h.text('.combat-transcript');
      equal([...transcript.matchAll(/Ferryman prevented all 10 damage and incurred a 20 C obligation/gi)].length, 2,
        'each attempt shows the winning lower rate and its frozen cost');
      const obligations = record.events.filter(event => event.type === 'combat_obligation');
      equal(obligations.map(event => event.obligation.amount), [20, 20], 'the committed record shows both exact obligations');
      equal([h.tile.owner, h.tile.creature.health], ['rival', 30], 'inability to pay does not compromise Ferryman’s protection');
      const next = h.button('Continue');
      assert(h.dialog.open && h.state.combatResult?.record === record && Boolean(next), 'paid protection waits for manual acknowledgement');
      const bounds = next.getBoundingClientRect();
      assert(bounds.left >= 0 && bounds.right <= window.innerWidth && bounds.bottom <= window.innerHeight,
        'the Continue control fits the viewport');
      next.click();
      equal([h.state.combatResult, h.state.battleHistory.length], [null, 1], 'manual acknowledgment does not repeat the battle');
    });
  });

  check('Free physical immunity still blocks a hit without a paid shield charge', () => {
    battle({ invaderId: 'card_96', defenderId: 'card_16', defenderItem: 'card_273',
      defenderStatus: ['paid-shield', 'card_450'], defenderStats: { attack: 0 } }, h => {
      const record = h.resolve(h.prepare());
      h.drainFrames();
      assert(/immune|immunity|blocked/i.test(h.text('.combat-transcript')), 'the transcript identifies the successful free block');
      equal([h.tile.creature.health, record.events.some(event => event.type === 'combat_obligation')], [40, false],
        'the free block preserves Health and creates no paid obligation');
    });
  });

  check('Half damage reduction appears in the transcript with the committed Health loss', () => {
    battle({ invaderId: 'card_16', invaderItem: 'card_321', defenderId: 'card_16',
      defenderStats: { attack: 21, health: 80, maxHealth: 80 } }, h => {
      const record = h.resolve(h.prepare());
      h.drainFrames();
      assert(h.text('.combat-transcript').includes('Physical damage reduction: floor(21 ÷ 2) = 10.'),
        'the view shows the rounded damage after reduction');
      const strike = record.events.find(event => event.type === 'strike' && event.role === 'defender');
      equal(strike.health.invader.exposedBaseHealth, 30, 'the recorded counterattack removes ten Health');
    });
  });

  check('Bounty appears after a confirmed reflection death and does not pay again on replay', () => {
    battle({ invaderId: 'card_18', defenderId: 'card_16', defenderStatus: ['mirror-ward', 'card_432'],
      defenderPlayerStatus: ['bounty', 'card_394'] }, h => {
      const record = h.resolve(h.prepare());
      h.drainFrames();
      const confirmed = h.shown.findIndex(frame => frame.includes('Destruction Confirmed'));
      const bounty = h.shown.findIndex(frame => frame.includes('Bounty awarded 200 C to Rival'));
      assert(confirmed >= 0 && bounty > confirmed, 'the award plays after the attributed opponent death');
      const baseWallet = 200;
      const toll = record.events.find(event => event.type === 'landing_toll')?.paid ?? 0;
      const rival = h.state.participants.rival;
      equal(rival.crystals, baseWallet + 200 + toll, 'the owner receives the award exactly once');
      h.button('Replay presentation').click();
      h.drainFrames();
      equal([rival.crystals, h.state.battleHistory.length], [baseWallet + 200 + toll, 1],
        'presentation replay neither pays nor records a new battle');
    });
  });

  check('Two original Thief’s Gloves reveal together and the first transfer cancels the second effect', () => {
    battle({ invaderId: 'card_16', defenderId: 'card_16', invaderItem: 'card_318', defenderItem: 'card_318' }, h => {
      const encounter = h.prepare();
      assert(h.text('.invader .combat-loadout').includes("Thief's Glove") &&
        h.text('.defender .combat-loadout').includes("Thief's Glove"), 'both original choices appear on the reveal');
      const record = h.resolve(encounter);
      assert(h.text('.combat-step').includes('Equipment Theft') && h.text('.combat-step').includes('displaced and spent'),
        'the single theft and displacement have a playback frame');
      assert(h.text('.invader .combat-loadout').includes('0 C transfer cost') && h.text('.defender .combat-loadout') === 'Equipment slot empty',
        'the frame shows the updated slots and no recipient charge');
      h.drainFrames();
      equal(record.events.filter(event => event.type === 'equipment_conflict').map(event => [event.sourceInstanceId, event.equipment.instanceId]),
        [[h.equipment.invader.instanceId, h.equipment.defender.instanceId]], 'equal card definitions retain distinct original instances');
      assert(h.text('.combat-result').includes('Original equipment payments: Invader 80 C · Defender 80 C'), 'both original payments remain visible');
      const committed = JSON.stringify(h.state);
      h.button('Replay presentation').click();
      h.drainFrames();
      equal(JSON.stringify(h.state), committed, 'replay preserves the committed result and payments');
    });
  });

  check('Scrap Imp removes unprotected equipment before preparation and Iron Dagger preserves its own Attack bonus', () => {
    for (const [defenderItem, protectedItem] of [['card_288', false], ['card_285', true]]) {
      battle({ invaderId: 'card_204', defenderId: 'card_16', defenderItem }, h => {
        const record = h.resolve(h.prepare());
        assert(h.text('.combat-step').includes(protectedItem ? "Iron Dagger protected Mercenary's equipment" : "Scrap Imp destroyed Mercenary's Sword"),
          'playback uses the committed result of the destruction attempt');
        h.drainFrames();
        equal(record.fighters.defender.equipmentAttack, protectedItem ? 30 : 0, 'only surviving equipment contributes Attack');
        equal(h.cues.includes(protectedItem ? 'combat_block' : 'card_destroy'), true, 'the recorded equipment outcome plays its cue');
      });
    }
  });

  check('Gift Imp displaces the recipient’s original item and the recipient returns the transferred scroll', () => {
    battle({ invaderId: 'card_209', defenderId: 'card_16', invaderItem: 'card_310', defenderItem: 'card_318',
      defenderStats: { attack: 0, health: 100, maxHealth: 100 } }, h => {
      const record = h.resolve(h.prepare());
      assert(h.text('.defender .combat-loadout').includes('Echo Scroll · 0 C transfer cost') &&
        h.text('.invader .combat-loadout') === 'Equipment slot empty', 'the scroll moves in the gift frame');
      h.drainFrames();
      assert(h.text('.combat-transcript').includes('Rival returned Echo Scroll to their hand.'), 'the return follows the scroll’s current controller');
      equal(record.events.filter(event => event.type === 'equipment_conflict').map(event => event.operation), ['gift'],
        'the displaced glove loses its opportunity');
    });
  });

  check('A transferred Halo Scroll uses its numerical critical on a non-Neutral wearer', () => {
    battle({ invaderId: 'card_209', defenderId: 'card_218', invaderItem: 'card_317',
      defenderStats: { attack: 0, health: 80, maxHealth: 80 } }, h => {
      const record = h.resolve(h.prepare());
      h.drainFrames();
      const strike = record.events.find(event => event.type === 'strike' && event.role === 'defender');
      equal([strike.scrollAttack, strike.outgoing], [30, 45], 'the non-Neutral recipient receives the same numerical scroll critical');
      const transcript = h.text('.combat-transcript');
      assert(transcript.includes('Halo Scroll for 80 C') && transcript.includes('Scroll Critical Hit with Air wearer'),
        'reveal and strike explain the price and active critical condition');
    });
  });

  check('Sequential combat choices retain prior frames and require a separate result acknowledgment', () => {
    battle({ invaderId: 'card_175', invaderItem: 'card_281', defenderId: 'card_239',
      defenderShares: { Fire: 10, Water: 10, Earth: 10, Air: 10 } }, h => {
      const prices = deriveShareMarket(h.state);
      const encounter = h.prepare();
      h.resolve(encounter);
      h.drainFrames();
      assert(h.text('#combat-title') === 'Choose shares to destroy' && h.text().includes('Rakshasa · On Victory · Player chooses'),
        'the creature exposes the first mandatory choice');
      const controls = h.dialog.querySelector('.combat-controls');
      equal(controls.children.length, 4, 'all four tied quantities are available');
      for (const option of controls.children) {
        const bounds = option.getBoundingClientRect();
        assert(bounds.left >= 0 && bounds.right <= window.innerWidth && bounds.bottom <= window.innerHeight,
          'all choice controls fit the current viewport');
      }
      const cancel = new Event('cancel', { cancelable: true });
      assert(!h.dialog.dispatchEvent(cancel) && h.dialog.open && !h.button('Continue'), 'Escape cannot dismiss a mandatory choice');
      h.button('Fire · 10 shares · Destroy 3').click();
      assert(h.text('.combat-step').includes('Rakshasa'), 'resume shows the newly committed event first');
      h.drainFrames();
      assert(h.text('#combat-title') === 'Choose a share price to halve' && h.text().includes('Tithe Pike · On Victory · Player chooses'),
        'the current item exposes the second choice');
      equal(h.state.participants.rival.shares.Fire, 7, 'the first effect is already committed');
      equal(controls.children.length, 2, 'the defeated dual affinities are the only eligible prices');
      const { price } = prices.Earth;
      h.button(`Earth · ${price} C → ${Math.floor(price / 2)} C`).click();
      assert(h.text('.combat-step').includes('Tithe Pike'), 'resume starts at the price change');
      h.drainFrames();
      equal(h.cues.filter(cue => cue === 'combat_attack').length, 1, 'the earlier strike sounds only once through both choices');
      equal(deriveShareMarket(h.state).Earth.price, Math.floor(price / 2), 'the second choice commits one price change');
      assert(h.text('.combat-result').includes('Rakshasa') && h.text('.combat-result').includes('Tithe Pike') && h.button('Continue'),
        'the completed result shows both changes and awaits final acknowledgment');
      h.button('Continue').click();
      equal([h.state.combatResult, h.state.battleHistory.length, h.tile.owner], [null, 1, 'player'],
        'acknowledgment retains a single settled battle');
    });
  });

  check('The human defender chooses and keeps priority during Rival’s turn', () => {
    battle({ invaderActor: 'rival', invaderId: 'card_248', defenderId: 'card_175', defenderItem: 'card_281',
      terrain: 'Earth', invaderShares: { Water: 10, Air: 10 } }, h => {
      h.resolve(h.prepare());
      h.drainFrames();
      equal(h.state.activeParticipant, 'rival', 'the Rival owns the turn');
      assert(h.text().includes('Rakshasa · On Victory · Player chooses'), 'the defending Player owns the choice');
      h.button('Water · 10 shares · Destroy 3').click();
      h.drainFrames();
      assert(h.text().includes('Tithe Pike · On Victory · Player chooses'), 'the Player also controls the equipped Pike');
      h.dialog.querySelector('.combat-controls button').click();
      h.drainFrames();
      assert(h.button('Continue') && h.tile.owner === 'player', 'acknowledgment follows the held territory outcome');
    });
  });

  check('Rival choices update the combat sequence without exposing selectable controls or replaying frames', () => {
    battle({ invaderId: 'card_248', defenderId: 'card_175', defenderItem: 'card_281', terrain: 'Earth',
      invaderShares: { Water: 10, Air: 10 } }, h => {
      h.resolve(h.prepare());
      h.drainFrames();
      assert(h.text('#combat-title') === 'Rival is choosing…' && h.text().includes('Rakshasa · On Victory · Rival chooses'),
        'the Rival prompt identifies its controller and source');
      equal(h.dialog.querySelector('.combat-controls').children.length, 0, 'only the entitled human controller receives buttons');
      h.choose('rival', h.state.combatChoice.id, 'Air');
      assert(h.text('.combat-step').includes('Rakshasa'), 'the first committed share effect gets its own frame');
      h.choose('rival', h.state.combatChoice.id, 'Fire');
      assert(h.text('.combat-step').includes('Tithe Pike'), 'early Rival continuation advances from the current frame');
      h.drainFrames();
      equal(h.cues.filter(cue => cue === 'combat_attack').length, 2, 'the two prior physical strikes sound exactly once each');
      assert(h.button('Continue') && h.tile.owner === 'rival', 'Player can dismiss the completed Rival result');
    });
  });

  check('Copycat playback shows the copied creature and the restored landing return', () => {
    battle({ invaderId: 'card_13', defenderId: 'card_18', defenderStats: { attack: 0, health: 25, maxHealth: 50 } }, h => {
      const record = h.resolve(h.prepare());
      const openingFrame = h.text('.combat-step');
      h.drainFrames();
      assert([openingFrame, ...h.shown].some(frame => frame.includes('Copycat into Rat for combat')),
        'the temporary form has its own playback frame');
      assert(h.shown.some(frame => frame.includes('Rat reverted to Copycat with 30/30 persistent Health.')), 'surviving Health is shown after reversion');
      assert(h.text('.invader').includes('Fought as Rat') && h.text('.invader .persistent strong') === '30 / 30',
        'the result shows both forms and the restored persistent Health');
      assert(h.text('.invader').includes('Initiative: First strike (+1) · Rat'),
        'the result attributes the First strike to the combat form');
      equal(record.events.find(event => event.type === 'settlement').returnedCopy.cardId, 'card_13', 'the fresh card is Copycat');
      const before = JSON.stringify(h.state);
      h.button('Replay presentation').click();
      h.drainFrames();
      equal(JSON.stringify(h.state), before, 'replaying the transformation leaves the committed return intact');
      h.button('Continue').click();
      assert(!h.dialog.open, 'the result still requires Continue');
    });
  });

  check('Combat playback orders Copycat, Beast Form and Shape Belt before the first strike', () => {
    battle({ invaderId: 'card_13', defenderId: 'card_16', invaderPlayerStatus: ['beast-form', 'card_413'],
      invaderItem: 'card_293' }, h => {
      const record = h.resolve(h.prepare());
      h.drainFrames();
      const changes = record.events.filter(event => event.type === 'temporary_transformation');
      equal(changes.map(event => event.to.cardId), ['card_16', 'card_56', 'card_293_1'], 'the three layers resolve in order');
      const transcript = h.text('.combat-transcript');
      const names = ['Copycat into Mercenary', 'Mercenary into Thunder Lizard', 'Thunder Lizard into Reed Stalker'];
      const positions = names.map(name => transcript.indexOf(name));
      assert(positions.every(position => position >= 0) && positions[0] < positions[1] && positions[1] < positions[2],
        'the transcript distinguishes the source and resulting form at each layer');
      assert(transcript.indexOf('Physical Strike') > positions[2], 'combat preparation completes before the strike');
      assert(h.text('.invader').includes('Fought as Reed Stalker'), 'the final combat form remains identifiable after exit');
    });
  });

  check('Late Sea Monk suppression follows the displayed transformation without repeating preparation', () => {
    battle({ invaderId: 'card_13', defenderId: 'card_139', invaderItem: 'card_293',
      defenderStatus: ['paralysis', 'card_418'] }, h => {
      const record = h.resolve(h.prepare());
      h.drainFrames();
      const transcript = h.text('.combat-transcript');
      assert(transcript.indexOf('Copycat into Sea Monk') >= 0 && transcript.indexOf('Effect-free Combat') > transcript.indexOf('Copycat into Sea Monk'),
        'the transcript shows when Sea Monk starts suppression');
      assert(!transcript.includes('into Reed Stalker'), 'a later equipment form is suppressed');
      equal(record.events.filter(event => event.type === 'prepare').length, 1, 'preparation recorded once');
      assert(h.button('Continue'), 'the effect-free result still has the manual acknowledgment');
    });
  });

  check('Fusion consumes its revealed assist and temporary cleanup shows the fused permanent creature', () => {
    battle({ invaderId: 'card_23', invaderItem: 'card_51', defenderId: 'card_18',
      invaderPlayerStatus: ['beast-form', 'card_413'], defenderStats: { attack: 0 } }, h => {
      h.resolve(h.prepare());
      assert(h.text('.combat-step').includes('Golem Fusion') && h.text('.combat-step').includes('supporting creature was consumed'),
        'the fusion frame names the committed consumption');
      equal([h.text('.invader h3'), h.text('.invader .persistent strong'), h.text('.invader .combat-loadout')],
        ['Twin Golem', '50 / 50', 'Equipment slot empty'], 'the fused form shows its reset Health and empty assist slot');
      h.drainFrames();
      const transcript = h.text('.combat-transcript');
      assert(transcript.indexOf('Golem Fusion') < transcript.indexOf('Temporary Transformation') &&
        transcript.includes('Thunder Lizard reverted to Twin Golem'), 'the transcript distinguishes permanent fusion from its later temporary form');
      assert(h.text('.combat-result').includes('Invader 70 C') && h.button('Continue'), 'one original payment and manual acknowledgment remain visible');
      const committed = JSON.stringify(h.state);
      h.button('Replay presentation').click();
      h.drainFrames();
      equal(JSON.stringify(h.state), committed, 'fusion replay leaves the live state and spent cards unchanged');
    });
  });

  check('A destroyed assist is shown as lost and does not produce a fusion frame', () => {
    battle({ invaderId: 'card_204', defenderId: 'card_23', defenderItem: 'card_51' }, h => {
      h.resolve(h.prepare());
      h.drainFrames();
      assert(h.text('.combat-transcript').includes("Scrap Imp destroyed Earth Golem's Sky Golem") &&
        !h.text('.combat-transcript').includes('Golem Fusion'), 'playback shows the equipment conflict instead of a fusion');
      equal(h.text('.defender h3'), 'Earth Golem', 'the permanent identity stays the entering Golem');
    });
  });

  check('Flame Dragon permanently becomes Dragonling after combat and replay keeps the printed reset', () => {
    battle({ invaderId: 'card_18', defenderId: 'card_76_1', defenderStats: { attack: 65, health: 42, maxHealth: 80 },
      defenderStatus: ['life-ward', 'card_229'], defenderItem: 'card_296' }, h => {
      h.resolve(h.prepare());
      assert(h.text('.combat-step').includes('strikes first') && h.text('.defender h3') === 'Flame Dragon',
        'the strike sequence begins in Flame Dragon form');
      let reset = null;
      h.drainFrames(step => {
        if (step.includes('Permanent Evolution')) reset = [h.text('.defender h3'), h.text('.defender .persistent strong'),
          h.text('.defender .combat-affinity')];
      });
      equal(reset, ['Dragonling', '30 / 30', 'Neutral affinity'],
        'the evolution frame renders the new form and printed Health while Grey Cloak still affects combat affinity');
      assert(h.text('.defender').includes('Fought as Flame Dragon') && h.text('.combat-transcript').includes('Life Ward was cleared'),
        'the result identifies the form that fought and the committed status clearing');
      equal([h.text('.defender h3'), h.text('.defender .persistent strong'), h.text('.defender .combat-affinity'), h.tile.creature.attack],
        ['Dragonling', '30 / 30', 'Fire affinity', 20], 'settlement retains the permanent reset with printed affinity');
      const committed = JSON.stringify(h.state);
      h.button('Replay presentation').click();
      h.drainFrames();
      equal(JSON.stringify(h.state), committed, 'Flame Dragon replay leaves the original committed record untouched');
    });
  });

  check('Permanent Hit playback preserves pre-Hit identity and shows each reset before the reply', () => {
    battle({ invaderId: 'card_132', invaderItem: 'card_302', defenderId: 'card_16', defenderItem: 'card_296',
      defenderStats: { attack: 70, health: 1, maxHealth: 80 }, defenderStatus: ['poison', 'card_416'] }, h => {
      const record = h.resolve(h.prepare());
      const frames = [];
      h.drainFrames(step => {
        if (step.includes('Strike') || step.includes('Permanent Hit Transformation')) {
          frames.push([step, h.text('.defender h3'), h.text('.defender .persistent strong'), h.text('.defender .combat-loadout')]);
        }
      });
      equal(frames.map(([, form, hp]) => [form, hp]), [['Mercenary', '0 / 80'], ['Stone Figure', '50 / 50'],
        ['Rat', '10 / 10'], ['Rat', '10 / 10']], 'the opening strike, each reset and the defender reply are chronological');
      assert(frames[0][0].includes('Mercenary reached zero Health') && frames[1][0].includes('Poison was cleared') &&
        frames[2][0].includes('Stone Figure into Rat') && frames[3][0].includes('Rat') &&
        frames.every(([, , , loadout]) => loadout.includes('Grey Cloak')), 'playback reports provisional zero, cleared status and retained gear');
      equal([h.tile.creature.instance.cardId, h.tile.creature.health, h.state.battleHistory[0]], ['card_18', 10, record],
        'settlement keeps the last transformation on the board');
      const committed = JSON.stringify(h.state);
      h.button('Replay presentation').click();
      h.drainFrames();
      equal(JSON.stringify(h.state), committed, 'replay never repeats transformation, Health, equipment or payments');
      h.button('Continue').click();
      assert(!h.dialog.open, 'the player retains manual result acknowledgment');
    });
  });

  check('Statue Tome playback separates the physical Hit from the surviving wearer reset', () => {
    battle({ invaderId: 'card_18', defenderId: 'card_129', defenderItem: 'card_249',
      defenderStats: { attack: 60, health: 31, maxHealth: 75 } }, h => {
      const record = h.resolve(h.prepare());
      const transformations = [];
      h.drainFrames(step => {
        if (step.includes('Transformation')) transformations.push([step, h.text('.invader h3'), h.text('.defender h3'),
          h.text('.defender .persistent strong')]);
      });
      equal(transformations.map(frame => frame.slice(1)), [['Stone Figure', 'Lizard Guard', '11 / 75'],
        ['Stone Figure', 'Stone Figure', '50 / 50']], 'the opponent changes first and the wearer resets after surviving');
      assert(transformations[0][0].includes('Permanent Hit Transformation') && transformations[1][0].includes('Wearer Transformation'),
        'separate headings identify the two abilities');
      assert(h.text('.defender').includes('Fought as Lizard Guard') && h.button('Continue'), 'result retains the form that fought');
      equal([h.tile.creature.instance.cardId, h.tile.creature.attack, h.tile.creature.health, h.tile.creature.maxHealth,
        record.events.find(event => event.type === 'settlement').returnedCopy.cardId],
      ['card_52', 0, 50, 50, 'card_52'], 'both legal committed transformations persist through settlement');
    });
  });

  check('A temporary form stays in the Hit playback until combat exits to the new permanent form', () => {
    battle({ invaderId: 'card_132', defenderId: 'card_13' }, h => {
      const record = h.resolve(h.prepare());
      const frames = [];
      h.drainFrames(step => {
        if (step.includes('Permanent Hit Transformation') || step.includes('Temporary Form Ends')) {
          frames.push([step, h.text('.defender h3')]);
        }
      });
      equal(frames.map(([, name]) => name), ['Gorgon', 'Gorgon', 'Stone Figure'], 'current form and permanent identity update on their respective frames');
      assert(frames[0][0].includes('Copycat into Stone Figure') && frames.at(-1)[0].includes('Gorgon reverted to Stone Figure'),
        'the transcript names the transformed underlying creature and its restored definition');
      equal([h.tile.creature.instance.cardId, h.tile.creature.health,
        record.events.find(event => event.type === 'settlement').returnedCopy.cardId], ['card_52', 50, 'card_52'],
      'both permanent resets survive cleanup');
    });
  });
}

Promise.all([loadPlayableCatalog(), fetch('./index.html').then(response => {
  if (!response.ok) throw new Error(`Could not load the combat dialog (HTTP ${response.status}).`);
  return response.text();
})]).then(([{ cardsById }, html]) => {
  run(cardsById, new DOMParser().parseFromString(html, 'text/html'));
  finish('The production combat dialog plays and replays committed battle records.');
}).catch(fail);
