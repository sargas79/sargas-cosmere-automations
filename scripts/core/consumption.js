// @ts-check
/**
 * Cost changes for item use (Focused, stances...). The system decides what an item costs after `preUseItem` has run on a
 * copy of the options, so a handler there cannot lower a cost (docs/spike-findings.md, section 4). What works is the
 * consume dialog: it holds clones of the cost entries, and this service lowers them when it renders. A cancelled use
 * leaves nothing behind, and the player's own edits afterwards are respected.
 *
 * Not covered: a use that skips the dialog. In cosmere-rpg 3.1.2 such a use (`shouldConsume` set in the options) consumes
 * nothing at all, so there is no cost to reduce there. Costs paid by hand on the sheet are not touched either.
 */
import { applyCostMods } from '../rules/consumption.js';
import { registry } from './registry.js';
import { localizeOr } from './env.js';
import { error } from './log.js';

/** @param {any} app @param {HTMLElement} element */
function onRender(app, element) {
  try {
    if (!Array.isArray(app?.consumeData) || !app?.item?.actor) return;
    if (!app._sargasCost) {
      app._sargasCost = { notes: [] };
      /** @type {import('../rules/consumption.js').CostMod[]} */
      const mods = [];
      for (const { feature, modifier } of registry.collect('consumptionMods', app.item.actor, { item: app.item })) {
        mods.push(modifier);
        app._sargasCost.notes.push(modifier.label ?? localizeOr(feature.labelKey, feature.id));
      }
      if (applyCostMods(app.consumeData, mods)) {
        // Draw again so the form shows the new costs; this hook runs once more and adds the note then.
        void app.render();
        return;
      }
      app._sargasCost.notes = [];
    }
    if (!app._sargasCost.notes.length) return;
    for (const old of element.querySelectorAll('.sargas-ca-dialog-note')) old.remove();
    const note = document.createElement('div');
    note.className = 'sargas-ca-dialog-note';
    note.textContent = `${game.i18n.localize('SARGAS_CA.RollMods.AppliedBy')} ${app._sargasCost.notes.join(', ')}`;
    element.append(note);
  } catch (err) {
    error('Could not change the cost in the consume dialog', err);
  }
}

/** Call once from the `init` hook. */
export function initConsumption() {
  Hooks.on('renderApplicationV2', onRender);
}

/** Exposed for tests only. */
export const _testing = { onRender };
