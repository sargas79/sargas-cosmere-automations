// @ts-check
/**
 * Shardbearer stances (Handbook pp. 119-121): Stonestance, Windstance, Bloodstance.
 *
 * - Stonestance: deflect +1; a reminder about the extra cost enemies pay to attack allies (not tracked).
 * - Windstance: advantage on Agility tests; a reminder about its multi-enemy bonus (not measured).
 * - Bloodstance: the Opportunity range widens by 2 on attack tests and on physical tests (Strength and Speed), and all
 *   three defenses drop by 2.
 */
import { add } from '../../rules/effect-changes.js';
import { SKILLS, bloodstanceMod, skillAdvantageMod } from '../../rules/stances.js';
import { defineStance, t } from './framework.js';

export const stonestance = defineStance({
  stance: 'stonestance',
  effects: () => [{ key: 'deflect', name: t('SARGAS_CA.Stances.Stonestance.EffectName'), changes: [add('system.deflect.bonus', 1)] }],
  reminderKey: 'SARGAS_CA.Stances.Stonestance.Reminder',
});

export const windstance = defineStance({
  stance: 'windstance',
  rollMods: (ctx) => skillAdvantageMod(ctx, SKILLS.agility, t('SARGAS_CA.Stances.Windstance.RollLabel')),
  reminderKey: 'SARGAS_CA.Stances.Windstance.Reminder',
});

export const bloodstance = defineStance({
  stance: 'bloodstance',
  rollMods: (ctx) => bloodstanceMod(ctx, t('SARGAS_CA.Stances.Bloodstance.RollLabel')),
  effects: () => [
    {
      key: 'defense',
      name: t('SARGAS_CA.Stances.Bloodstance.EffectName'),
      changes: [add('system.defenses.phy.bonus', -2), add('system.defenses.cog.bonus', -2), add('system.defenses.spi.bonus', -2)],
    },
  ],
});
