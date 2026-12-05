// @ts-check
/**
 * Roll modifier pipeline: features add advantage, disadvantage, flat bonuses and wider Opportunity ranges to a
 * test, with or without the roll dialog. The findings that shaped this file are in docs/spike-roll-hooks.md.
 *
 * Where it hooks in, and why (cosmere-rpg 3.1.2):
 *
 * - `cosmere-rpg.preSkillRoll`, `preItemRoll`, `preAttackRoll` fire from `d20Roll` for every d20 test, with the
 *   roll object, before the dialog is decided. This is the one place that sees the roll with and without the
 *   dialog, so flat bonuses and the Opportunity range are applied here.
 * - Advantage set on the roll at that point is overwritten when the dialog closes (the dialog result replaces
 *   `advantageMode`). So for Skill and Item tests, the dialog's own state is pre-filled when it opens.
 * - Attacks made through `Item#rollAttack` run the dialog first and roll the d20 afterwards without it, so for
 *   attacks the `preAttackRollConfiguration` hook edits `config.skillTest` (advantage, extra formula part,
 *   Opportunity) before the attack dialog shows them, and `preAttackRoll` then skips what was already applied.
 * - The `preRollConfiguration` hooks of Skill and Item tests run after the roll was built from a copy of the
 *   configuration, so editing that configuration there has no effect on advantage, parts or Opportunity.
 */
import { MODULE_ID, SYSTEM_HOOKS } from '../constants.js';
import { bonusPart, combineModifiers } from '../rules/roll-mods.js';
import { floorAtZero } from '../rules/condition-rolls.js';
import { registry } from './registry.js';
import { localizeOr } from './env.js';
import { error } from './log.js';

/**
 * Combined modifiers of d20 rolls waiting for their dialog, keyed by the roll data object the dialog receives.
 * @type {WeakMap<object, import('../rules/roll-mods.js').Combined>}
 */
const forDialog = new WeakMap();

/** @param {import('./feature-store.js').Feature} feature */
const featureLabel = (feature) => localizeOr(feature.labelKey, feature.id);

/**
 * Asks every feature for its modifiers: the roller's own, and for attacks those of each targeted actor.
 * @param {{ actor: any, context: string, item?: any, skillId?: string | null, attributeId?: string | null, base: { advantageMode?: string, opportunity?: number } }} info
 * @returns {import('../rules/roll-mods.js').Combined | null} Null when no feature has anything to say.
 */
function gather({ actor, context, item, skillId, attributeId, base }) {
  const isAttack = context === 'Attack';
  // Whoever the roller has targeted, for any kind of test: features such as Sleuth's Instincts care about the target of a
  // plain skill test. Every test with targets also asks each targeted actor for its own modifiers (`targetRollMods`);
  // a feature that only concerns attacks checks `ctx.isAttack`.
  const targets = Array.from(game.user?.targets ?? []).map((/** @type {any} */ t) => t.actor).filter(Boolean);
  const common = { context, item, skillId, attributeId, targets, isAttack };

  /** @type {import('../rules/roll-mods.js').ModEntry[]} */
  const entries = [];
  for (const { feature, modifier } of registry.collect('rollMods', actor, common)) {
    entries.push({ featureId: feature.id, featureLabel: featureLabel(feature), modifier });
  }
  for (const target of targets) {
    for (const { feature, modifier } of registry.collect('targetRollMods', target, { ...common, attacker: actor, target })) {
      entries.push({ featureId: feature.id, featureLabel: featureLabel(feature), modifier });
    }
  }
  // `entries` and `base` stay with the result so the roll dialog can recompute it when the player switches a modifier off.
  return entries.length ? { ...combineModifiers(entries, base), entries, base } : null;
}

/**
 * Sets the advantage mode on a built d20 roll. Uses the roll's own method when it exists, else does the same by hand.
 * @param {any} roll
 * @param {string} mode
 */
function setAdvantage(roll, mode) {
  roll.options.advantageMode = mode;
  if (typeof roll.configureModifiers === 'function') {
    roll.configureModifiers();
    return;
  }
  const d20 = roll.terms[0];
  d20.modifiers = [];
  d20.number = mode === 'none' ? 1 : 2;
  if (mode === 'advantage') d20.modifiers.push('kh');
  if (mode === 'disadvantage') d20.modifiers.push('kl');
  roll._formula = Roll.getFormula(roll.terms);
}

/**
 * Applies combined modifiers to a d20 roll that has not been evaluated yet.
 * @param {any} roll
 * @param {import('../rules/roll-mods.js').Combined} combined
 */
function applyToRoll(roll, combined) {
  if (combined.advantageMode !== (roll.options.advantageMode ?? 'none')) setAdvantage(roll, combined.advantageMode);
  if (combined.bonus !== 0) {
    const { OperatorTerm, NumericTerm } = foundry.dice.terms;
    roll.terms.push(new OperatorTerm({ operator: combined.bonus < 0 ? '-' : '+' }), new NumericTerm({ number: Math.abs(combined.bonus) }));
    roll.resetFormula();
  }
  if (combined.opportunity !== undefined) roll.options.opportunity = combined.opportunity;
}

/**
 * What a d20 roll is about, read from the hook arguments.
 * @param {any} roll
 * @param {any} source Item or actor the hook passes.
 * @param {any} config The configuration `d20Roll` was called with.
 */
function describeRoll(roll, source, config) {
  const data = config?.data ?? roll.data ?? {};
  const context = String(data.context ?? '');
  const isActor = source?.documentName === 'Actor';
  const item = isActor ? null : (source ?? data.source ?? null);
  const actor = isActor ? source : (config?.actor ?? item?.actor ?? null);
  return { actor, context, item, skillId: data.skill?.id ?? null, attributeId: data.skill?.attribute ?? null, data };
}

/**
 * `cosmere-rpg.pre<Skill|Item|Attack>Roll`: runs for every d20 test, dialog or not.
 * @param {any} roll
 * @param {any} source
 * @param {any} config
 */
function onPreRoll(roll, source, config) {
  try {
    if (roll?.terms?.[0]?.faces !== 20 || roll._evaluated) return;
    // The attack configuration hook already applied the modifiers to the configuration this roll was built from.
    if (roll.options?.[MODULE_ID]?.applied || config?.[MODULE_ID]?.applied) return;

    const { actor, context, item, skillId, attributeId, data } = describeRoll(roll, source, config);
    if (!actor) return;
    const combined = gather({ actor, context, item, skillId, attributeId, base: { advantageMode: roll.options.advantageMode, opportunity: roll.options.opportunity } });
    if (!combined) return;

    if (combined.changed) applyToRoll(roll, combined);
    roll.options[MODULE_ID] = { applied: true, notes: combined.notes };
    if (data && typeof data === 'object') forDialog.set(data, { ...combined, roll });
  } catch (err) {
    error('Roll modifiers failed on a roll; the roll goes ahead unchanged', err);
  }
}

/**
 * `cosmere-rpg.preAttackRollConfiguration`: the attack dialog is about to open. The dialog starts from
 * `options.skillTest`, so the modifiers go there, and the attack roll later skips them (see the marker).
 * @param {any} options Configuration of `Item#rollAttack`.
 * @param {any} item
 */
function onAttackConfiguration(options, item) {
  try {
    const skillTest = options?.skillTest;
    const actor = options?.actor ?? item?.actor;
    if (!skillTest || !actor) return;
    const test = item?.system?.skillTest ?? {};
    const skillId = skillTest.skill ?? test.resolvedSkill ?? null;
    const attributeId = skillTest.attribute ?? test.resolvedAttribute ?? null;
    const baseOpportunity = skillTest.opportunity ?? test.opportunity ?? undefined;

    const combined = gather({ actor, context: 'Attack', item, skillId, attributeId, base: { advantageMode: skillTest.advantageMode, opportunity: baseOpportunity } });
    if (!combined) return;

    if (combined.changed) {
      skillTest.advantageMode = combined.advantageMode;
      if (combined.bonus !== 0) skillTest.parts = [...(skillTest.parts ?? []), bonusPart(combined.bonus)];
      if (combined.opportunity !== undefined) skillTest.opportunity = combined.opportunity;
    }
    skillTest[MODULE_ID] = { applied: true, notes: combined.notes };
  } catch (err) {
    error('Roll modifiers failed in the attack configuration; the attack goes ahead unchanged', err);
  }
}

/**
 * `cosmere-rpg.<skill|item|attack>Roll`, after the roll was evaluated: a test result never drops below 0, so a penalty
 * that would push the total under 0 stops at 0. Only rolls this module modified are touched.
 * @param {any} roll
 */
function onRoll(roll) {
  try {
    if (!roll?.options?.[MODULE_ID]?.applied || !roll._evaluated) return;
    if (typeof roll.total === 'number' && roll.total < 0) roll._total = floorAtZero(roll.total);
  } catch (err) {
    error('Could not floor a roll result at 0', err);
  }
}

/* --- Notes --- */

/** @param {import('../rules/roll-mods.js').Effect} effect */
function effectText(effect) {
  const i18n = game.i18n;
  switch (effect.type) {
    case 'advantage':
      return i18n.localize('SARGAS_CA.RollMods.Advantage');
    case 'disadvantage':
      return i18n.localize('SARGAS_CA.RollMods.Disadvantage');
    case 'bonus':
      return effect.value > 0 ? `+${effect.value}` : String(effect.value);
    default:
      return i18n.format('SARGAS_CA.RollMods.Opportunity', { value: effect.value });
  }
}

/** @param {import('../rules/roll-mods.js').Note[]} notes */
function notesText(notes) {
  return notes.map((note) => (note.effects.length ? `${note.label} (${note.effects.map(effectText).join(', ')})` : note.label)).join('; ');
}

/**
 * Checkboxes for modifiers the player may switch off for this test (Restrained's escape test), or on when they start off
 * (Elsecaller's Perspicacity when peering between realms). Changing one recomputes the advantage the dialog starts from; the
 * note on the roll is rewritten to match.
 * @param {any} app
 * @param {any} combined The record kept for this roll (combined modifiers plus entries, base and the roll).
 */
function buildToggles(app, combined) {
  const disabled = (app._sargasDisabled ??= new Set());
  const enabled = (app._sargasEnabled ??= new Set());
  const box = document.createElement('div');
  box.className = 'sargas-ca-dialog-toggles';
  for (const toggle of combined.toggles) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    const set = toggle.defaultOff ? enabled : disabled;
    input.checked = set.has(toggle.id);
    input.addEventListener('change', () => {
      if (input.checked) set.add(toggle.id);
      else set.delete(toggle.id);
      const next = combineModifiers(combined.entries, combined.base, { disabled, enabled });
      app.data.skillTest.advantageMode = next.advantageMode;
      if (combined.roll?.options?.[MODULE_ID]) combined.roll.options[MODULE_ID].notes = next.notes;
      combined.notes = next.notes;
      void app.render();
    });
    label.append(input, ` ${toggle.label}`);
    box.append(label);
  }
  return box;
}

/**
 * The roll configuration dialog opened for a roll we modified: pre-fill its advantage and show what changed.
 * Works for any ApplicationV2 that carries `data.skillTest.data`; the attack dialog does not match (its data is
 * a different object), which is right because attacks are handled in the configuration hook.
 * @param {any} app
 * @param {HTMLElement} element
 */
function onRenderDialog(app, element) {
  try {
    const skillTest = app?.data?.skillTest;
    const combined = skillTest?.data ? forDialog.get(skillTest.data) : undefined;
    if (!combined) return;

    if (!app._sargasSynced) {
      app._sargasSynced = true;
      if (combined.advantageMode !== 'none' && (skillTest.advantageMode ?? 'none') === 'none') {
        skillTest.advantageMode = combined.advantageMode;
        // Draw again so the die shows the advantage; this hook runs once more and adds the note then.
        void app.render();
        return;
      }
    }
    for (const old of element.querySelectorAll('.sargas-ca-dialog-note, .sargas-ca-dialog-toggles')) old.remove();
    const form = element.querySelector('form') ?? element;
    if (combined.toggles?.length) form.append(buildToggles(app, combined));
    if (!combined.notes.length) return;
    const note = document.createElement('div');
    note.className = 'sargas-ca-dialog-note';
    note.textContent = `${game.i18n.localize('SARGAS_CA.RollMods.AppliedBy')} ${notesText(combined.notes)}`;
    form.append(note);
  } catch (err) {
    error('Could not add roll modifier notes to the roll dialog', err);
  }
}

/**
 * A chat message with a d20 roll we modified: add a small note saying which features changed it.
 * @param {any} message
 * @param {HTMLElement} html
 */
function onRenderChat(message, html) {
  try {
    /** @type {import('../rules/roll-mods.js').Note[]} */
    const notes = [];
    for (const roll of message.rolls ?? []) {
      const stored = roll.options?.[MODULE_ID]?.notes;
      if (Array.isArray(stored)) notes.push(...stored);
    }
    if (!notes.length) return;
    const target = html.querySelector('.message-content') ?? html;
    if (target.querySelector('.sargas-ca-roll-note')) return;
    const note = document.createElement('div');
    note.className = 'sargas-ca-roll-note';
    note.textContent = `${game.i18n.localize('SARGAS_CA.RollMods.AppliedBy')} ${notesText(notes)}`;
    target.append(note);
  } catch (err) {
    error('Could not add the roll modifier note to a chat message', err);
  }
}

/** Binds the roll hooks. Call once from the `init` hook. */
export function initRollMods() {
  for (const hook of [SYSTEM_HOOKS.preSkillRoll, SYSTEM_HOOKS.preItemRoll, SYSTEM_HOOKS.preAttackRoll]) Hooks.on(hook, onPreRoll);
  Hooks.on(SYSTEM_HOOKS.preAttackRollConfiguration, onAttackConfiguration);
  for (const hook of [SYSTEM_HOOKS.skillRoll, SYSTEM_HOOKS.itemRoll, SYSTEM_HOOKS.attackRoll]) Hooks.on(hook, onRoll);
  Hooks.on('renderApplicationV2', onRenderDialog);
  Hooks.on('renderChatMessageHTML', onRenderChat);
}

/** Exposed for tests only. */
export const _testing = { onRoll, onPreRoll, onAttackConfiguration, onRenderDialog, onRenderChat };
