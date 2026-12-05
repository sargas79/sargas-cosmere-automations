// @ts-check
/**
 * Shardbearer specialty talents (Handbook pp. 119-120) that the module automates.
 *
 * - Meteoric Leap: advantage while wearing Shardplate (an equipped armor item named so); after a hit, doubles the damage dice
 *   with riders and offers Prone on every hit target whose Strength is lower. The leap itself is not tracked.
 * - Shattering Blow: after a melee hit made two-handed or with a hand free, offers 2 focus to take a charge off the target's armor
 *   (when it tracks charges) and leaves a note on the card about the push.
 *
 * Mighty is shared with the Agent path (talents/agent/spy.js). Precise Parry and Shard Training are manual (see the README).
 */
import { addMessageNote } from '../../../core/chat-notes.js';
import { adjustArmorCharges, armorWithCharge } from '../../../core/armor-charges.js';
import { applyCondition, removeCondition } from '../../../core/conditions.js';
import { addDamageRider, hasRider } from '../../../core/damage-riders.js';
import { currentFocus, refundFocus, spendFocus } from '../../../core/focus.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { attackFacts, isUnarmedAttack, isWeaponOrUnarmedAttack } from '../../../rules/attacks.js';
import { isMeleeAttack } from '../../../rules/condition-rolls.js';
import { canAfford } from '../../../rules/focus.js';
import { firstTime } from '../../../rules/stances.js';
import { SHATTERING_BLOW_COST, doubleDiceSpecs, handsInUse, isSmaller, pushDistance, pushFallDice, shatterQualifies, wearsShardplate } from '../../../rules/warrior.js';
import { answerKey, isTalentItem, t } from './common.js';

/** Results already answered, by talent, message and target. @type {Set<string>} */
const answered = new Set();

/** Strength score of an actor. @param {any} actor */
const strengthOf = (actor) => Number(actor?.system?.attributes?.str?.value ?? 0);

/* --- Meteoric Leap --- */

/**
 * Doubles the damage dice of the card with riders. Exported for the tests.
 * @param {{ data: { messageUuid: string } }} context
 */
export async function doubleDamage({ data }) {
  const message = await fromUuid(data.messageUuid);
  const roll = message?.damageRolls?.[0];
  if (!roll) throw new Error('the card has no damage');
  if (hasRider(message, 'meteoric-leap')) return { added: [] };
  const specs = doubleDiceSpecs(roll.terms);
  if (specs.length === 0) {
    ui.notifications.info(t('SARGAS_CA.Talents.MeteoricLeap.NoDice'));
    return { added: [] };
  }
  const added = [];
  for (const [index, dice] of specs.entries()) {
    const result = await addDamageRider(message, { id: index === 0 ? 'meteoric-leap' : `meteoric-leap-${index + 1}`, label: t('SARGAS_CA.Talents.MeteoricLeap.Label'), dice });
    if (!result.ok) throw new Error(result.error ?? 'could not add the damage');
    added.push(dice);
  }
  return { added };
}

registerPromptHandler('talent.meteoric-leap.double', { apply: doubleDamage });

/** Prompt handler of `talent.meteoric-leap.prone`. */
export const proneHandler = {
  async apply({ data }) {
    const target = await fromUuid(data.targetUuid);
    if (!target) throw new Error('the target is gone');
    const result = await applyCondition(target, 'prone');
    if (!result.ok) throw new Error(result.error ?? `could not knock ${target.name} Prone`);
    return { created: result.action === 'created' };
  },
  async undo({ data, undoData }) {
    const target = await fromUuid(data.targetUuid);
    if (target && undoData?.created) await removeCondition(target, 'prone');
  },
};

registerPromptHandler('talent.meteoric-leap.prone', proneHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const meteoricLeap = {
  id: 'talent.meteoric-leap',
  group: 'talents.warrior',
  match: matchFor('talent.meteoric-leap'),
  defaultMode: 'prompt',
  rollMods: (ctx) => (isTalentItem(ctx.item, 'talent.meteoric-leap') && wearsShardplate(Array.from(ctx.actor?.items ?? [])) ? { advantage: true, label: t('SARGAS_CA.Talents.MeteoricLeap.RollLabel') } : null),
  hooks: {
    attackResolved(ctx) {
      if (ctx.outcome !== 'hit' || !isTalentItem(ctx.item, 'talent.meteoric-leap')) return;
      if (ctx.message?.damageRolls?.length && !hasRider(ctx.message, 'meteoric-leap') && firstTime(answered, answerKey(ctx, 'meteoric-leap'))) {
        void ctx.prompt({
          title: t('SARGAS_CA.Talents.MeteoricLeap.Title', { name: ctx.actor.name }),
          summary: t('SARGAS_CA.Talents.MeteoricLeap.Summary'),
          handler: 'talent.meteoric-leap.double',
          data: { messageUuid: ctx.message.uuid },
        });
      }
      if (isSmaller({ attacker: strengthOf(ctx.actor), target: strengthOf(ctx.target) }) && firstTime(answered, answerKey(ctx, 'meteoric-leap-prone', true))) {
        void ctx.prompt({
          title: t('SARGAS_CA.Talents.MeteoricLeap.ProneTitle', { name: ctx.actor.name, target: ctx.target?.name ?? '' }),
          summary: t('SARGAS_CA.Talents.MeteoricLeap.ProneSummary', { target: ctx.target?.name ?? '' }),
          handler: 'talent.meteoric-leap.prone',
          data: { targetUuid: ctx.target?.uuid },
        });
      }
    },
  },
};

/* --- Shattering Blow --- */

/**
 * Did the character attack two-handed or with a hand free? The weapon of a Strike is the item the Strike belongs to.
 * @param {any} actor @param {any} item
 */
function usesFreeHand(actor, item) {
  const weapon = item?.type === 'weapon' ? item : item?.parent?.type === 'weapon' ? item.parent : null;
  const twoHanded = !!weapon && (weapon.system?.equip?.hold === 'two_handed' || weapon.system?.traits?.two_handed?.active === true);
  return shatterQualifies({ unarmed: isUnarmedAttack(attackFacts(item)), twoHanded, handsInUse: handsInUse(Array.from(actor?.items ?? [])) });
}

/** Prompt handler of `talent.shattering-blow.strike`. */
export const shatteringHandler = {
  async apply({ actor, data }) {
    if (!(await spendFocus(actor, SHATTERING_BLOW_COST))) throw new Error(t('SARGAS_CA.Talents.ShatteringBlow.NoFocus', { name: actor.name, cost: SHATTERING_BLOW_COST }));
    const target = await fromUuid(data.targetUuid);
    const armor = target ? armorWithCharge(target) : null;
    let itemUuid = null;
    if (armor && (await adjustArmorCharges(armor, -1))) itemUuid = armor.uuid;
    const message = data.messageUuid ? await fromUuid(data.messageUuid) : null;
    if (message) {
      const feet = pushDistance(data.strength);
      await addMessageNote(message, `shattering-blow-${String(data.targetUuid).replace(/[^A-Za-z0-9_-]/g, '')}`, {
        key: itemUuid ? 'SARGAS_CA.Talents.ShatteringBlow.NoteCharge' : 'SARGAS_CA.Talents.ShatteringBlow.NoteNoCharge',
        params: { target: target?.name ?? '', feet, dice: pushFallDice(feet) },
        icon: 'fa-solid fa-hammer',
      });
    }
    return { itemUuid };
  },
  async undo({ actor, undoData }) {
    await refundFocus(actor, SHATTERING_BLOW_COST);
    const armor = undoData?.itemUuid ? await fromUuid(undoData.itemUuid) : null;
    if (armor) await adjustArmorCharges(armor, 1);
  },
};

registerPromptHandler('talent.shattering-blow.strike', shatteringHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const shatteringBlow = {
  id: 'talent.shattering-blow',
  group: 'talents.warrior',
  match: matchFor('talent.shattering-blow'),
  defaultMode: 'prompt',
  hooks: {
    attackResolved(ctx) {
      if (ctx.outcome !== 'hit' || !isWeaponOrUnarmedAttack(attackFacts(ctx.item)) || !isMeleeAttack(ctx.item)) return;
      if (!canAfford(currentFocus(ctx.actor), SHATTERING_BLOW_COST) || !usesFreeHand(ctx.actor, ctx.item)) return;
      if (!firstTime(answered, answerKey(ctx, 'shattering-blow', true))) return;
      const target = ctx.target?.name ?? '';
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.ShatteringBlow.Title', { name: ctx.actor.name, target }),
        summary: t('SARGAS_CA.Talents.ShatteringBlow.Summary', { target, cost: SHATTERING_BLOW_COST }),
        handler: 'talent.shattering-blow.strike',
        data: { targetUuid: ctx.target?.uuid, messageUuid: ctx.message?.uuid ?? null, strength: strengthOf(ctx.actor) },
      });
    },
  },
};
