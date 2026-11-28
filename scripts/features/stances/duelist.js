// @ts-check
/**
 * Duelist stances (Handbook pp. 116-118): Flamestance, Ironstance, Vinestance.
 *
 * - Flamestance: advantage on Intimidation tests; a reminder about its lone-enemy bonus (no geometry is checked).
 * - Ironstance: advantage on Insight tests; when a melee attacker misses or grazes the character, prompts a Reactive Strike
 *   against them. Whether the attacker is really within reach is not measured: a melee attack is taken as within reach.
 * - Vinestance: Physical and Cognitive defense +1; after a melee attack hits or grazes the character, prompts the Athletics
 *   response (the roll is made with the attacker targeted, so the card shows the result against their defenses).
 *
 * The attack outcomes come from core/attack-outcome.js. A miss that is later grazed reports twice, so each trigger
 * de-duplicates per attack and target.
 */
import { registerPromptHandler } from '../../core/prompt.js';
import { targetActor } from '../../core/stances.js';
import { HANDBOOK_IDS } from '../../data/handbook-ids.js';
import { isMeleeAttack } from '../../rules/condition-rolls.js';
import { add } from '../../rules/effect-changes.js';
import { SKILLS, firstTime, skillAdvantageMod } from '../../rules/stances.js';
import { defineStance, t } from './framework.js';

/** Attacks already answered, per stance, attack and target. @type {Set<string>} */
const answered = new Set();

/** @param {any} ctx */
const attackKey = (ctx, stanceId) => ({ messageId: ctx.message?.id, targetUuid: ctx.target?.uuid, stanceId });

export const flamestance = defineStance({
  stance: 'flamestance',
  rollMods: (ctx) => skillAdvantageMod(ctx, SKILLS.intimidation, t('SARGAS_CA.Stances.Flamestance.RollLabel')),
  reminderKey: 'SARGAS_CA.Stances.Flamestance.Reminder',
});

/* --- Ironstance --- */

registerPromptHandler('stance.ironstance.reactiveStrike', {
  async apply({ actor, data }) {
    const strike = Array.from(actor.items).find((/** @type {any} */ i) => i.type === 'action' && i.system?.id === HANDBOOK_IDS['action.reactive_strike'].id);
    if (!strike) {
      ui.notifications.warn(t('SARGAS_CA.Stances.Ironstance.NoStrike', { name: actor.name }));
      return;
    }
    targetActor(data.attackerUuid);
    await strike.use({ actor });
  },
});

export const ironstance = defineStance({
  stance: 'ironstance',
  defaultMode: 'prompt',
  rollMods: (ctx) => skillAdvantageMod(ctx, SKILLS.insight, t('SARGAS_CA.Stances.Ironstance.RollLabel')),
  hooks: {
    attackResolvedAsTarget(ctx) {
      if (ctx.outcome === 'hit' || !isMeleeAttack(ctx.item) || !firstTime(answered, attackKey(ctx, 'ironstance'))) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Stances.Ironstance.Title', { name: ctx.actor.name, attacker: ctx.attacker?.name ?? '' }),
        summary: t(ctx.outcome === 'graze' ? 'SARGAS_CA.Stances.Ironstance.SummaryGraze' : 'SARGAS_CA.Stances.Ironstance.SummaryMiss'),
        handler: 'stance.ironstance.reactiveStrike',
        data: { attackerUuid: ctx.attacker?.uuid },
      });
    },
  },
});

/* --- Vinestance --- */

registerPromptHandler('stance.vinestance.athletics', {
  async apply({ actor, data }) {
    targetActor(data.attackerUuid);
    await actor.rollSkill(SKILLS.athletics);
  },
});

export const vinestance = defineStance({
  stance: 'vinestance',
  defaultMode: 'auto',
  effects: () => [
    {
      key: 'defense',
      name: t('SARGAS_CA.Stances.Vinestance.EffectName'),
      changes: [add('system.defenses.phy.bonus', 1), add('system.defenses.cog.bonus', 1)],
    },
  ],
  hooks: {
    attackResolvedAsTarget(ctx) {
      if (ctx.outcome === 'miss' || !isMeleeAttack(ctx.item) || !firstTime(answered, attackKey(ctx, 'vinestance'))) return;
      void ctx.prompt({
        title: t('SARGAS_CA.Stances.Vinestance.Title', { name: ctx.actor.name, attacker: ctx.attacker?.name ?? '' }),
        summary: t('SARGAS_CA.Stances.Vinestance.Summary'),
        handler: 'stance.vinestance.athletics',
        data: { attackerUuid: ctx.attacker?.uuid },
      });
    },
  },
});
