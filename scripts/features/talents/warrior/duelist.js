// @ts-check
/**
 * Duelist specialty talents (Handbook pp. 117-118) that the module automates.
 *
 * - Feinting Strike: after a hit or graze with its Cognitive-defense attack, offers the focus loss (and a note about the lost
 *   reaction on a hit). Wary on the target softens the loss (core/focus.js).
 * - Signature Weapon: the weapon type is picked once in a small dialog (stored on the talent item); tests with that weapon type
 *   get a wider Opportunity range.
 * - Wit's End: warns when a targeted character still has focus, after a hit adds the extra dice (unless the action's damage already
 *   has them) and marks the card so its damage skips deflect, and hides the graze option on its card.
 *
 * Surefooted and Swift Strikes are shared with other paths (talents/agent/thief.js, talents/hunter/assassin.js).
 */
import { MODULE_ID } from '../../../constants.js';
import { addMessageNote } from '../../../core/chat-notes.js';
import { addDamageRider, hasRider } from '../../../core/damage-riders.js';
import { askChoice } from '../../../core/dialogs.js';
import { currentFocus, loseFocus, refundFocus } from '../../../core/focus.js';
import { error } from '../../../core/log.js';
import { registerPromptHandler } from '../../../core/prompt.js';
import { run as relayRun } from '../../../core/relay.js';
import { postActorNote } from '../../../core/stances.js';
import { matchFor } from '../../../data/handbook-ids.js';
import { attackFacts } from '../../../rules/attacks.js';
import { isDamageApplication } from '../../../rules/attack-outcome.js';
import { formulaIncludes } from '../../../rules/damage-riders.js';
import { firstTime } from '../../../rules/stances.js';
import { damageIgnoringDeflect, feintingFocusLoss, signatureOpportunity, weaponTypeOf, weaponTypeOptions, witsEndDice } from '../../../rules/warrior.js';
import { targetedActors } from '../shared.js';
import { answerKey, isTalentItem, skillRank, t } from './common.js';

/** Results already answered, by talent, message and target. @type {Set<string>} */
const answered = new Set();

/* --- Feinting Strike --- */

/** Prompt handler of `talent.feinting-strike.drain`. */
export const feintingHandler = {
  async apply({ data }) {
    const target = await fromUuid(data.targetUuid);
    if (!target) throw new Error('the target is gone');
    const lost = data.amount > 0 ? await loseFocus(target, data.amount) : 0;
    if (data.reaction) await postActorNote(target, t('SARGAS_CA.Talents.FeintingStrike.Note', { target: target.name }));
    return { lost };
  },
  async undo({ data, undoData }) {
    const target = await fromUuid(data.targetUuid);
    if (target && undoData?.lost > 0) await refundFocus(target, undoData.lost);
  },
};

registerPromptHandler('talent.feinting-strike.drain', feintingHandler);

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const feintingStrike = {
  id: 'talent.feinting-strike',
  group: 'talents.warrior',
  match: matchFor('talent.feinting-strike'),
  defaultMode: 'prompt',
  hooks: {
    attackResolved(ctx) {
      if (ctx.outcome === 'miss' || !isTalentItem(ctx.item, 'talent.feinting-strike') || !firstTime(answered, answerKey(ctx, 'feinting-strike', true))) return;
      const amount = feintingFocusLoss({ outcome: ctx.outcome, ranks: skillRank(ctx.actor, 'inm') });
      const target = ctx.target?.name ?? '';
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.FeintingStrike.Title', { name: ctx.actor.name, target }),
        summary: t(ctx.outcome === 'hit' ? 'SARGAS_CA.Talents.FeintingStrike.SummaryHit' : 'SARGAS_CA.Talents.FeintingStrike.SummaryGraze', { target, amount }),
        handler: 'talent.feinting-strike.drain',
        data: { targetUuid: ctx.target?.uuid, amount, reaction: ctx.outcome === 'hit' },
      });
    },
  },
};

/* --- Signature Weapon --- */

/** The flag (on the talent item) that holds the chosen weapon type. */
const SIGNATURE_FLAG = 'signatureWeapon';

/** The weapon type chosen on a Signature Weapon item, or null. @param {any} item */
export const chosenWeaponType = (item) => {
  const value = item?.getFlag?.(MODULE_ID, SIGNATURE_FLAG);
  return typeof value === 'string' && value ? value : null;
};

/** The weapon expertises of an actor as plain data. @param {any} actor */
function expertiseList(actor) {
  const collection = actor?.system?.expertises;
  const list = Array.isArray(collection?.contents) ? collection.contents : Object.values(collection ?? {});
  return list.filter((/** @type {any} */ e) => e && typeof e === 'object').map((/** @type {any} */ e) => ({ type: e.type, id: e.id, label: e.label }));
}

/** @param {string} id */
function weaponLabel(id) {
  const key = globalThis.CONFIG?.COSMERE?.weapons?.[id]?.label;
  return key ? game.i18n.localize(key) : id;
}

/**
 * Asks which weapon type is the signature one and stores it on the talent item. Exported for the tests.
 * @param {any} actor @param {any} talent The Signature Weapon item.
 * @returns {Promise<string | null>} The chosen type, or null when nothing was chosen.
 */
export async function chooseSignatureWeapon(actor, talent) {
  const weapons = Array.from(actor?.items ?? [])
    .filter((/** @type {any} */ item) => item.type === 'weapon' && item.system?.id)
    .map((/** @type {any} */ item) => ({ id: String(item.system.id), name: item.name }));
  const options = weaponTypeOptions(expertiseList(actor), weapons, weaponLabel);
  if (options.length === 0) {
    ui.notifications.info(t('SARGAS_CA.Talents.SignatureWeapon.NoWeapons', { name: actor.name }));
    return null;
  }
  const current = chosenWeaponType(talent);
  const ordered = current ? [...options.filter((o) => o.value === current), ...options.filter((o) => o.value !== current)] : options;
  const chosen = await askChoice({ title: t('SARGAS_CA.Talents.SignatureWeapon.Title', { name: actor.name }), label: t('SARGAS_CA.Talents.SignatureWeapon.Label'), options: ordered });
  if (!chosen) return null;
  const result = await relayRun('setFlag', { uuid: talent.uuid, scope: MODULE_ID, key: SIGNATURE_FLAG, value: chosen });
  if (!result.ok) throw new Error(result.error ?? 'could not store the weapon type');
  return chosen;
}

/** @param {any} ctx */
function askForSignature(ctx) {
  const talent = ctx.item;
  if (!isTalentItem(talent, 'talent.signature-weapon')) return;
  chooseSignatureWeapon(ctx.actor, talent).catch((err) => error('Signature Weapon: could not choose a weapon type', err));
}

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const signatureWeapon = {
  id: 'talent.signature-weapon',
  group: 'talents.warrior',
  match: matchFor('talent.signature-weapon'),
  defaultMode: 'auto',
  rollMods(ctx) {
    const type = weaponTypeOf(attackFacts(ctx.item));
    if (!type) return null;
    const chosen = (ctx.matched ?? []).map(chosenWeaponType).find(Boolean);
    if (!chosen || chosen !== type) return null;
    return { opportunity: signatureOpportunity(Number(ctx.actor.system?.tier ?? 1)), label: t('SARGAS_CA.Talents.SignatureWeapon.RollLabel') };
  },
  hooks: {
    itemAdded: askForSignature,
    // Using the talent's own item again lets the player change the choice.
    useItem: askForSignature,
  },
};

/* --- Wit's End --- */

/** The message flag that says the card's damage skips deflect. */
const IGNORE_FLAG = 'ignoreDeflect';

/** Prompt handler of `talent.wits-end.strike`: the extra dice (unless already in the formula) and the deflect mark. */
export const witsEndHandler = {
  async apply({ data }) {
    const message = await fromUuid(data.messageUuid);
    if (!message?.damageRolls?.length) throw new Error('the card has no damage');
    let added = false;
    if (data.dice && !hasRider(message, 'wits-end') && !formulaIncludes(message.damageRolls[0].formula, data.dice)) {
      const result = await addDamageRider(message, { id: 'wits-end', label: t('SARGAS_CA.Talents.WitsEnd.Label'), dice: data.dice });
      if (!result.ok) throw new Error(result.error ?? 'could not add the damage');
      added = true;
    }
    const marked = await relayRun('setFlag', { uuid: message.uuid, scope: MODULE_ID, key: IGNORE_FLAG, value: true });
    if (!marked.ok) throw new Error(marked.error ?? 'could not mark the card');
    await addMessageNote(message, 'wits-end-deflect', { key: 'SARGAS_CA.Talents.WitsEnd.Deflect', icon: 'fa-solid fa-shield-halved' });
    return { added };
  },
};

registerPromptHandler('talent.wits-end.strike', witsEndHandler);

/** Damage a Wit's End card is about to apply, by actor uuid: `{ total, at }`. */
const pendingIgnore = new Map();
/** How long a press of Apply counts, in milliseconds. */
const PENDING_MS = 60_000;

/** The actors a press on a damage button acts on: the selected and the targeted tokens. @returns {any[]} */
function applyTargetActors() {
  const tokens = new Set([...(globalThis.canvas?.tokens?.controlled ?? []), ...(game.user?.targets ?? [])]);
  return Array.from(tokens, (/** @type {any} */ token) => token.actor).filter(Boolean);
}

/** @param {any} message */
const cardTotal = (message) => Array.from(message?.damageRolls ?? []).reduce((sum, /** @type {any} */ roll) => sum + (Number(roll?.total) || 0), 0);

/** Exposed for tests: forgets the remembered presses. */
export const clearPendingIgnore = () => pendingIgnore.clear();

/** @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor} */
export const witsEnd = {
  id: 'talent.wits-end',
  group: 'talents.warrior',
  match: matchFor('talent.wits-end'),
  defaultMode: 'prompt',
  hooks: {
    preUseItem(ctx) {
      if (!isTalentItem(ctx.item, 'talent.wits-end')) return undefined;
      const focused = targetedActors().filter((target) => currentFocus(target) > 0);
      if (focused.length > 0) ui.notifications.warn(t('SARGAS_CA.Talents.WitsEnd.HasFocus', { targets: focused.map((target) => target.name).join(', ') }));
      return undefined;
    },
    attackResolved(ctx) {
      if (ctx.outcome !== 'hit' || !isTalentItem(ctx.item, 'talent.wits-end') || !ctx.message?.damageRolls?.length) return;
      if (!firstTime(answered, answerKey(ctx, 'wits-end'))) return;
      const dice = witsEndDice(Number(ctx.actor.system?.tier ?? 1));
      const included = formulaIncludes(ctx.message.damageRolls[0].formula, dice) || hasRider(ctx.message, 'wits-end');
      void ctx.prompt({
        title: t('SARGAS_CA.Talents.WitsEnd.Title', { name: ctx.actor.name }),
        summary: t(included ? 'SARGAS_CA.Talents.WitsEnd.SummaryDeflect' : 'SARGAS_CA.Talents.WitsEnd.Summary', { dice }),
        handler: 'talent.wits-end.strike',
        data: { messageUuid: ctx.message.uuid, dice: included ? null : dice },
      });
    },
    // The card only allows full damage.
    renderChatMessage(ctx) {
      if (!ctx.html || !isTalentItem(ctx.message?.itemSource, 'talent.wits-end')) return;
      for (const element of ctx.html.querySelectorAll('.dice-roll-damage .dice-subtotal.right')) /** @type {HTMLElement} */ (element).style.display = 'none';
      const tooltip = ctx.html.querySelector('.dice-roll .dice-tooltip');
      if (tooltip && tooltip.children.length > 1) /** @type {HTMLElement} */ (tooltip.children[1]).style.display = 'none';
    },
    // Pressing Apply on a marked card: remember the damage so the next application skips deflect.
    messageInteract(ctx) {
      try {
        const dataset = /** @type {HTMLElement | undefined} */ (ctx.event?.currentTarget)?.dataset;
        if (!dataset || !isDamageApplication(dataset) || ctx.message?.getFlag?.(MODULE_ID, IGNORE_FLAG) !== true) return undefined;
        const total = cardTotal(ctx.message);
        for (const target of applyTargetActors()) pendingIgnore.set(target.uuid, { total, at: Date.now() });
      } catch (err) {
        error("Wit's End: could not note the damage press", err);
      }
      return undefined;
    },
  },
};

/**
 * Gives back the deflect a Wit's End card's damage lost. It applies to every character (the target owns no talent) and only acts on a
 * character whose damage was just applied from a marked card.
 * @type {import('../../../rules/feature-descriptor.js').FeatureDescriptor}
 */
export const ignoreDeflect = {
  id: 'warrior.ignore-deflect',
  group: 'talents.warrior',
  defaultMode: 'auto',
  hooks: {
    preApplyDamage(ctx) {
      const pending = pendingIgnore.get(ctx.actor.uuid);
      if (!pending) return undefined;
      pendingIgnore.delete(ctx.actor.uuid);
      if (Date.now() - pending.at > PENDING_MS || !ctx.damage || !(ctx.damage.calculated > 0 || pending.total > 0)) return undefined;
      ctx.damage.calculated = damageIgnoringDeflect({ calculated: ctx.damage.calculated, deflect: Number(ctx.actor.deflect ?? ctx.actor.system?.deflect?.value ?? 0), cardTotal: pending.total });
      return undefined;
    },
  },
};
