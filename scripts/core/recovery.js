// @ts-check
/**
 * Rolling a character's recovery die outside of Recover and resting (Galvanize, Rallying Shout), with a chat card for the roll.
 */

/**
 * @param {any} actor
 * @param {{ flavor?: string }} [options]
 * @returns {Promise<{ total: number, formula: string } | null>} Null when the actor has no recovery die.
 */
export async function rollRecoveryDie(actor, { flavor = '' } = {}) {
  const die = actor?.system?.recovery?.die?.value;
  if (!die) return null;
  const roll = Roll.create(String(die));
  await roll.evaluate();
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor });
  return { total: Number(roll.total), formula: roll.formula };
}
