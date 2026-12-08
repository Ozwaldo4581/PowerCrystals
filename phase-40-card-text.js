import { usesPlaytestRules } from './config.js';

// Phase 40 display copy. The historical catalog remains the source for printed definitions.
const PHASE_40_CARD_TEXT = Object.freeze({
  card_10: 'Quick action: after a qualifying hand entry, you may immediately improve or change the new creature’s territory if legal. This uses the local Quick opportunity. / Activated ability (30 C): Target player chooses clockwise or counterclockwise for their next committed movement.',
  card_25: 'Defensive / Global effect: At movement commitment, replace the designated first die’s value with a uniformly chosen 6, 7 or 8. A fixed final distance takes precedence. Additional Stride Stones have no extra effect.',
  card_207: 'Activated ability (30 C): Give a player a publicly rolled temporary D6. If that player can still move this turn, they may select one extra die. You may use this ability before selecting dice when Sky Llama is ready and accessible. / Can move to any vacant Air territory.',
  card_332: 'Target player moves opposite their continuing direction on their next committed movement.',
  card_143: 'Defensive / Activated ability (50 C): Set target player’s next committed movement distance to 0.',
  card_167: 'Quick action: after a qualifying hand entry, you may immediately improve or change the new creature’s territory if legal. This uses the local Quick opportunity. / Activated ability (40 C): Set target player’s next committed movement distance to 1.',
  card_372: 'For 2 rounds, target player moves exactly 5 spaces on each committed movement, subject to route stops.',
  card_382: 'Set each player’s next committed movement distance to 1.',
  card_388: 'Set target player’s next committed movement distance to 0.',
  card_389: 'Set target player’s next committed movement distance to 1.',
  card_390: 'Set target player’s next committed movement distance to 2.',
  card_391: 'Set target player’s next committed movement distance to 3.',
  card_392: 'Set target player’s next committed movement distance to 6.',
  card_393: 'Set target player’s next committed movement distance to 8.',
  card_384: 'Give target player a temporary die with a publicly rolled value of 8, 9, 10, 11 or 12, equally likely. If the target can still move this turn, they may select one extra die.',
  card_453: 'Choose a player. Reroll every die currently in that player’s bag as a D4, including temporary dice. Later grants and refills use their own die sizes.',
  card_363: 'Teleport to the nearest legal vacant territory. Choose among equally near destinations and resolve your landing once. If you have yet to move this turn, skip die selection.',
  card_375: 'Teleport to the nearest legal Earth territory. Choose among equally near destinations and resolve your landing once. If you have yet to move this turn, skip die selection.',
  card_403: 'Teleport to the nearest legal Water territory. Choose among equally near destinations and resolve your landing once. If you have yet to move this turn, skip die selection.',
  card_415: 'Teleport to the nearest legal Fire territory. Choose among equally near destinations and resolve your landing once. If you have yet to move this turn, skip die selection.',
  card_423: 'Teleport to the nearest legal Air territory. Choose among equally near destinations and resolve your landing once. If you have yet to move this turn, skip die selection.',
  card_463: 'Teleport to the nearest legal Base, checkpoint or Exchange. Choose among equally near destinations and resolve your landing once. If you have yet to move this turn, skip die selection.',
  card_480: 'Teleport a player to Base. Resolve a normal Base arrival only for yourself. If you have yet to move this turn, skip die selection.',
  card_62: 'Quick action: after a qualifying hand entry, you may immediately improve or change the new creature’s territory if legal. This uses the local Quick opportunity.',
  card_77: 'Quick action: after a qualifying hand entry, you may immediately improve or change the new creature’s territory if legal. This uses the local Quick opportunity. / Activated ability (60 C): Target creature gains 20 Attack, up to 100.',
  card_101: 'Quick action: after a qualifying hand entry, you may immediately improve or change the new creature’s territory if legal. This uses the local Quick opportunity. / Activated ability (0 C): Release one of your territories and receive its current chain-adjusted value in crystals.',
  card_165: 'Quick action: after a qualifying hand entry, you may immediately improve or change the new creature’s territory if legal. This uses the local Quick opportunity. / Activated ability (50 C): Gain Remote command until next round. Remote command extends reach for your existing Territory action.',
  card_169: 'Quick action: after a qualifying hand entry, you may immediately improve or change the new creature’s territory if legal. This uses the local Quick opportunity. / Activated ability (40 C): Target creature gains 10 Max Health, up to 100.',
  card_177: 'Quick action: after a qualifying hand entry, you may immediately improve or change the new creature’s territory if legal. This uses the local Quick opportunity. / Activated ability (40 C): Give this territory Safe Haven.',
  card_179: 'Quick action: after a qualifying hand entry, you may immediately improve or change the new creature’s territory if legal. This uses the local Quick opportunity. / Activated ability (80 C): Change one of your territories to Earth.',
  card_192: 'Quick action: after a qualifying hand entry, you may immediately improve or change the new creature’s territory if legal. This uses the local Quick opportunity. / This territory charges 1.5 times its normal toll.',
  card_113: 'Activated ability (40 C): Choose an enemy player. Reveal the eligible cards privately to the activating player after commitment. Choose one card to destroy.',
  card_198: 'Activated ability (20 C): Choose a player. Reveal the eligible cards privately to the activating player after commitment. Destroy one chosen card. That player draws one replacement if possible.',
  card_339: 'Choose an enemy player. Reveal the eligible cards privately to the caster after commitment. Take one item from their hand.',
  card_347: 'Choose an enemy player. Reveal the eligible cards privately to the caster after commitment. Destroy one chosen non-creature card. / Extra cast',
  card_438: 'Choose a creature on the board. Reveal the eligible cards privately to the caster after commitment. Replace the creature with one legal choice from its owner’s hand. Return the outgoing creature to that hand and discard its carried item. The replacement is summoning-sick.',
  card_458: 'Choose a player. Reveal the eligible cards privately to the caster after commitment. Destroy one chosen card and give that player 150 C.',
  card_460: 'Choose a player. Reveal the eligible cards privately to the caster after commitment. Choose one spell and destroy all matching copies in both hands and current draw piles.',
  card_467: 'Choose an enemy player. Reveal the eligible cards privately to the caster after commitment. Take one spell from their hand.',
  card_236: 'Activated ability (30 C): Steal up to 20 C for each spell or item in the enemy player’s hand. Only the count is revealed. / Scroll Critical Hit',
  card_53: 'Before combat: If you have no item equipped, steal one eligible opposing item. Check the opponent’s fresh battle item before their carried item.',
  card_196: 'First strike / After combat: A surviving Centaur Archer returns used equipped items to your current draw pile. An item’s explicit hand return takes priority.',
  card_204: 'Before combat: Destroy one eligible opposing item. Check the opponent’s fresh battle item before their carried item.',
  card_209: 'Before combat: Give the opponent one eligible equipped item of your own and force them to use it. Try your fresh battle item before your carried item.',
  card_34: 'During combat: Performs a scroll attack of 20 Attack while it has neither a fresh item nor a carried item. / Equipment creature',
  card_99: 'Scroll Critical Hit / During combat: Performs a scroll attack of 20 Attack while it has neither a fresh item nor a carried item.',
  card_103: 'First strike / Damage immunity: Fire / During combat: Performs a scroll attack of this creature’s base Attack while it has neither a fresh item nor a carried item.',
  card_117: 'First strike / Damage immunity: Water / During combat: Performs a scroll attack of this creature’s base Attack while it has neither a fresh item nor a carried item.',
  card_105: 'Hit effect: Steal 20 C per completed lap if you have no fresh or carried item equipped.',
  card_235: 'After combat: Give the defending creature Half Toll if Mist Stalker has no fresh or carried item equipped.',
  card_282: 'Before combat: Destroy one eligible opposing Weapon, Scroll or Tool. Check their fresh battle play before their carried item.',
  card_283: 'Before combat: Destroy one eligible opposing Armor, Tool or supporting creature. Check their fresh battle play before their carried item.',
  card_318: 'Before combat: Steal and use one eligible opposing item. Check their fresh battle play before their carried item.',
});

export function cardRulesText(card, phase40 = true) {
  if (phase40 && !usesPlaytestRules(card) && Object.hasOwn(PHASE_40_CARD_TEXT, card?.id)) return PHASE_40_CARD_TEXT[card.id];
  return card?.printedText ?? '';
}

export function equipmentUseLabel(card) {
  return card.itemType === 'Scroll' ? 'One fresh battle play' :
    'Attach after movement or play during combat if the creature has no attachment';
}
