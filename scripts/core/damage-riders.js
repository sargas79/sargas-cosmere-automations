// @ts-check
/**
 * Damage riders: extra damage a talent adds to the system's damage card.
 *
 *   await addDamageRider(message, { id: 'mighty', label: 'Mighty', amount: 6 })
 *
 * The extra amount is appended to the card's first damage roll as a flat term and the roll's total is recomputed, the same
 * way the system edits a roll in place (`message.update({ rolls })`). The card draws the new formula and total and the
 * Apply buttons use them. A rider is added once per card (its id is recorded in the message flags) and a note on the card
 * says what was added. Graze damage is left alone: the talents that use this speak of hits only.
 *
 * Writing to a card made by someone else goes through the relay (operation `addDamageRider`).
 */
import { MODULE_ID } from '../constants.js';
import { checkRider, extraDieOf } from '../rules/damage-riders.js';
import { countMaxDice } from '../rules/hunter.js';
import { isUuid } from '../rules/relay-validate.js';
import { registerOperation, run as relayRun } from './relay.js';

/**
 * Adds the rider to the message. Returns the new total of the roll, and for dice the count of dice on their highest face.
 * @param {any} message
 * @param {{ id: string, label: string, amount?: number, dice?: string, roll?: 'damage' | 'd20' }} rider
 */
async function applyRider(message, { id, label, amount, dice, roll: kind }) {
  const toAttack = kind === 'd20';
  const roll = toAttack ? (message.d20Rolls?.[0] ?? Array.from(message.rolls ?? []).find((/** @type {any} */ r) => r?.terms?.[0]?.faces === 20)) : message.damageRolls?.[0];
  if (!roll) throw new Error(toAttack ? 'the card has no attack roll' : 'the card has no damage roll');
  const { OperatorTerm, NumericTerm } = foundry.dice.terms;
  roll.terms.push(new OperatorTerm({ operator: '+' }));
  if (dice) {
    const extra = await new Roll(dice).evaluate();
    roll.terms.push(...extra.terms);
  } else {
    roll.terms.push(new NumericTerm({ number: amount }));
  }
  roll.resetFormula();
  roll._total = roll._evaluateTotal();
  const note = dice
    ? { key: 'SARGAS_CA.Riders.NoteDice', params: { label, dice } }
    : { key: toAttack ? 'SARGAS_CA.Riders.NoteAttack' : 'SARGAS_CA.Riders.Note', params: { label, amount } };
  await message.update({
    rolls: message.rolls,
    [`flags.${MODULE_ID}.riders.${id}`]: dice ? { label, dice } : { label, amount },
    [`flags.${MODULE_ID}.notes.rider-${id}`]: { ...note, icon: 'fa-solid fa-burst' },
  });
  return { total: roll.total, ...(dice ? { maxDice: countMaxDice(roll.terms) } : {}) };
}

registerOperation('addDamageRider', {
  validate: (p) => (isUuid(p?.messageUuid) ? checkRider(p.rider, null) : 'messageUuid is required'),
  async canRunLocally(p) {
    const message = await fromUuid(p.messageUuid);
    return !!message?.canUserModify(game.user, 'update');
  },
  async run(p) {
    const message = await fromUuid(p.messageUuid);
    if (!message) throw new Error('message not found');
    const problem = checkRider(p.rider, message.getFlag(MODULE_ID, 'riders'));
    if (problem) throw new Error(problem);
    return await applyRider(message, p.rider);
  },
});

/**
 * Adds extra damage to a damage card: a flat `amount`, or `dice` (such as `4d4`) rolled and added; with `roll: 'd20'` the
 * amount is added to the attack roll's total instead. `maxDice` is the number of dice of the damage roll that now show their
 * highest face (given for a dice rider).
 * @param {any} message The chat message with the damage roll.
 * @param {{ id: string, label: string, amount?: number, dice?: string, roll?: 'damage' | 'd20' }} rider
 * @returns {Promise<{ ok: boolean, total?: number, maxDice?: number, error?: string }>}
 */
export async function addDamageRider(message, rider) {
  const result = await relayRun('addDamageRider', { messageUuid: message.uuid, rider });
  return { ok: result.ok, total: result.result?.total, ...(result.result?.maxDice !== undefined ? { maxDice: result.result.maxDice } : {}), error: result.error };
}

/** Has this rider already been added to the card? @param {any} message @param {string} id */
export const hasRider = (message, id) => !!message?.getFlag?.(MODULE_ID, `riders.${id}`);

/**
 * Adds one more die of the card's own damage die (a `3d4` roll gets a `1d4`). Nothing is added when the card has no damage, the
 * rider is already there, or the formula already holds more dice than `baseCount`.
 * @param {any} message
 * @param {{ id: string, label: string, baseCount?: number }} rider
 * @returns {Promise<{ ok: boolean, added: boolean, dice?: string, error?: string }>}
 */
export async function addExtraDie(message, { id, label, baseCount }) {
  const dice = extraDieOf(message?.damageRolls?.[0]?.formula, { baseCount });
  if (!dice || hasRider(message, id)) return { ok: true, added: false };
  const result = await addDamageRider(message, { id, label, dice });
  return { ok: result.ok, added: result.ok, dice, error: result.error };
}
