// @ts-check
/**
 * The module API, available as `game.modules.get('sargas-cosmere-automations').api`.
 * It grows with each service; later features and other modules use it instead of importing files.
 */
import { registry } from './core/registry.js';
import { findItem, findItems, findStatusEffects, findMatched, actorHasMatch } from './core/match.js';
import { run as relayRun, operationNames } from './core/relay.js';
import { prompt, registerPromptHandler } from './core/prompt.js';
import * as effects from './core/effects.js';
import { applyCondition, removeCondition, conditionInstances } from './core/conditions.js';
import { askCondition } from './apps/condition-dialog.js';
import { enhancedBonus } from './features/conditions/enhanced.js';
import { standUp } from './features/conditions/movement.js';
import { endScene, getPhaseInfo, ownTurnPosition } from './core/timing.js';
import { compatReport } from './core/compat.js';
import { PATHS, fixedMovementChanges, walkRateForSpeed } from './rules/paths.js';
import { PHASES, phaseOf } from './rules/phase.js';
import { expiryAfter, expiryAtNextTurnEnd, expiryAtNextTurnStart, hasExpired } from './rules/duration.js';
import * as effectChanges from './rules/effect-changes.js';
import { checkHandbookIds, showHandbookCheck } from './core/handbook-check.js';
import { HANDBOOK_IDS, matchFor } from './data/handbook-ids.js';
import { getMode, getModeMap, resetModes, setMode, setModes } from './core/modes.js';
import { currentStanceId, endStance, enterStance, isStanceActive } from './core/stances.js';
import { offerVigilantAtSceneStart } from './features/stances/practiced-kata.js';
import { resetPerSceneUses } from './core/scene-uses.js';
import { refundUse, spendUse, usesLeft } from './core/uses.js';
import { clearMarker, hasMarker, markedTargets, setMarker } from './core/markers.js';
import { endBrace, isBracing, startBrace } from './core/brace.js';
import { distanceBetween, isAllyWithin, plotRolls } from './core/plot-die.js';
import { addDamageRider, addExtraDie, hasRider } from './core/damage-riders.js';
import { applyOngoingDamage } from './core/ongoing-damage.js';
import { alliesOf, isAlly } from './core/allies.js';
import { commandDieSize, giveCommandDie, heldDice, takeCommandDie } from './core/command-die.js';
import { giveFocus, registerFocusBonus } from './core/focus.js';
import { isAppropriatelyDressed, isFashionable } from './core/outfit.js';
import { clearQuarry, getQuarry, isQuarry, quarryHolders, setQuarry } from './core/quarry.js';
import { casterInfusions, infusedSurges, infusionActive, infusionMatches, isInfused, manualInfusions, setManualInfusion } from './core/infusion-bridge.js';
import { radiantSurges, registerSprenRange, sprenBondRange, surgeModifier, surgeRank, withinSprenBond } from './core/surges.js';
import { listInjuries, removeInjury, shortenInjury } from './core/injuries.js';
import { hasSpoken, spokenIdeal } from './core/ideals.js';
import { clearSquire, getSquireLink, radiantHolder, radiantOf, setSquire, squireSpace, squireSurges, squiresOf } from './core/squire.js';
import { clearCompanion, companionDistance, companionWithin, getCompanion, isCompanionOf, ownersOf, setCompanion } from './core/companion.js';

export const api = {
  /** The feature registry: `register(descriptor)`, `list()`, `get(id)`, `isActive(feature)`... */
  registry,
  /** Shortcut for `registry.register`. */
  addFeature: (/** @type {import('./rules/feature-descriptor.js').FeatureDescriptor} */ descriptor) => registry.register(descriptor),
  /** Item matching by type / system.id / system.power / system.modality. */
  match: { findItem, findItems, findStatusEffects, findMatched, actorHasMatch },
  /** GM relay: `relay.run('toggleStatus', { actorUuid, statusId, active })` runs locally or on the GM client. */
  relay: { run: relayRun, operations: operationNames },
  /** Prompt cards: `prompt({ actor, featureId, title, summary, apply, undo })` and named handlers for cross-client cards. */
  prompt,
  registerPromptHandler,
  /**
   * Managed effects: `effects.apply(actor, { feature, origin, key, name, changes })` is idempotent; `effects.remove`,
   * `effects.find`, stack helpers, and `effects.changes.add(path, n)` style change builders.
   */
  effects: {
    apply: effects.applyEffect,
    remove: effects.removeEffects,
    find: effects.findEffects,
    adjustStacks: effects.adjustStacks,
    setStacks: effects.setStacks,
    getStatusStacks: effects.getStatusStacks,
    adjustStatusStacks: effects.adjustStatusStacks,
    removeFeature: effects.removeFeatureEffects,
    changes: {
      MODES: effectChanges.CHANGE_MODES,
      change: effectChanges.change,
      add: effectChanges.add,
      override: effectChanges.override,
      multiply: effectChanges.multiply,
      upgrade: effectChanges.upgrade,
      downgrade: effectChanges.downgrade,
    },
  },
  /**
   * Timing. Hooks (fired once, on the active GM client): sargas-cosmere-automations.turnStart / turnEnd / phaseStart /
   * roundStart / sceneEnd. `timing.endScene()` is what the "End scene" scene-control button calls.
   */
  timing: { endScene, getPhaseInfo, ownTurnPosition, PHASES, phaseOf, expiryAfter, expiryAtNextTurnEnd, expiryAtNextTurnStart, hasExpired },
  /** Environment facts: `compat.report()` has the Foundry, system, Handbook and infusion module state. */
  compat: { report: compatReport },
  /** Actor data paths effects may target (see docs/spike-findings.md) and helpers built on them. */
  paths: { PATHS, fixedMovementChanges, walkRateForSpeed },
  /** Conditions: `applyCondition(actor, status, { rounds, untilEndOfNextTurn, data })`, `removeCondition`, the duration dialog and instance data. */
  conditions: { apply: applyCondition, remove: removeCondition, instances: conditionInstances, ask: askCondition, enhancedBonus, standUp },
  /** Stances: `current(actor)`, `isActive(actor, id)`, `enter(actor, id)`, `end(actor)`, and `offerSceneStart(actor)` for Practiced Kata's free Vigilant Stance. */
  stances: { current: currentStanceId, isActive: isStanceActive, enter: enterStance, end: endStance, offerSceneStart: offerVigilantAtSceneStart },
  /** Per-scene uses: `resetPerSceneUses(actor)` refills Recover and any other item that recharges per scene (GM only). */
  recover: { resetPerSceneUses },
  /** Limited uses per round, turn or scene: `uses.left(actor, key, { scope })`, `uses.spend(...)` (false when none is left), `uses.refund`. */
  uses: { left: usesLeft, spend: spendUse, refund: refundUse },
  /** Actor markers (relationships such as "motivation known"): `markers.set(holder, kind, target, { scope })`, `has`, `clear`, `targets`. */
  markers: { set: setMarker, has: hasMarker, clear: clearMarker, targets: markedTargets },
  /** The Brace marker (set when the Brace action is used, gone at the character's next turn start): `brace.is(actor)`, `start`, `end`. */
  brace: { is: isBracing, start: startBrace, end: endBrace },
  /** Plot die cards: features add buttons with the descriptor function `plotDieActions(ctx)` (see core/plot-die.js). */
  plotDie: { rolls: plotRolls, distanceBetween, isAllyWithin },
  /** Damage riders: `damageRiders.add(message, { id, label, amount })` adds extra damage to a damage card once. */
  damageRiders: { add: addDamageRider, addExtraDie, has: hasRider },
  /** Ongoing damage: `ongoingDamage.apply(target, { amount, type: 'energy', rounds })` puts a flat-damage Afflicted instance on the target. */
  ongoingDamage: { apply: applyOngoingDamage },
  /**
   * Allies on the scene: `allies.of(actor, { within, of })`, `allies.is(a, b)`. The hook `sargas-cosmere-automations.allyTest` fires for
   * every d20 card and each character that could help the roller; features use `hooks.allyTest(ctx)` and `ctx.addButton(...)`.
   */
  allies: { of: alliesOf, is: isAlly },
  /** Focus recovered because of another character: `focus.give(target, amount, { source })`; `focus.registerBonus(fn)` adds to it (Applied Motivation). */
  focus: { give: giveFocus, registerBonus: registerFocusBonus },
  /** What a character wears (Presentable armor or the sheet's outfit toggles). */
  outfit: { isFashionable, isAppropriatelyDressed },
  /** Companion link: `companion.get(owner)`, `set(owner, companion)`, `clear(owner)`, `ownersOf(companion)`, `within(owner, feet)` (token distance). */
  companion: { get: getCompanion, set: setCompanion, clear: clearCompanion, ownersOf, isCompanionOf, distance: companionDistance, within: companionWithin },
  /** Quarry of a Hunter (an actor marker): `quarry.get(hunter)`, `set(hunter, target)`, `clear(hunter)`, `is(hunter, other)`, `holders(target)`. */
  quarry: { get: getQuarry, set: setQuarry, clear: clearQuarry, is: isQuarry, holders: quarryHolders },
  /** Command die of a Leader: `commandDie.give(leader, ally)`, `take`, `held(actor)`, `size(leader)`; the ally's card gets an *Add command die* button. */
  commandDie: { give: giveCommandDie, take: takeCommandDie, held: heldDice, size: commandDieSize },
  /**
   * Infusion bridge: `infusion.isInfused(actor, 'grv')` answers from sargas-cosmere-infusion when it is active (self infusions, targets and
   * marker effects), else from a manual per-actor list (`manual`, `setManual(actor, surge, on)`; a sheet-header button edits it).
   */
  infusion: { isInfused, surges: infusedSurges, matches: infusionMatches, active: infusionActive, casterInfusions, manual: manualInfusions, setManual: setManualInfusion },
  /** Surge helpers: `surges.rank(actor, 'grv')`, `modifier`, `of(actor)` (the surges it has), `sprenRange(actor)` (30 ft, 100 with Deepened Bond; `registerSprenRange(fn)` adds a source), `withinSpren(actor, other)`. */
  surges: { rank: surgeRank, modifier: surgeModifier, of: radiantSurges, sprenRange: sprenBondRange, registerSprenRange, withinSpren: withinSprenBond },
  /** Injury items: `injuries.list(actor, { kind: 'temporary' | 'permanent' })`, `remove(item)`, `shorten(item, amount)` (removes the injury at 0). */
  injuries: { list: listInjuries, remove: removeInjury, shorten: shortenInjury },
  /** Squire link (Take Squire): `squire.set(radiant, squire, surges)`, `clear`, `link(squire)`, `radiantOf`, `of(radiant)`, `space(radiant)`, `holder(actor, owns)`. */
  squire: { set: setSquire, clear: clearSquire, link: getSquireLink, radiantOf, of: squiresOf, surges: squireSurges, space: squireSpace, holder: radiantHolder },
  /** Ideals spoken: `ideals.spoken(actor)` is 0 to 4 (from the completed Ideal goals), `has(actor, level)`. */
  ideals: { spoken: spokenIdeal, has: hasSpoken },
  /** Handbook item ids (data/handbook-ids.js), their `match` criteria, and the GM check against the installed compendia. */
  handbookIds: HANDBOOK_IDS,
  matchFor,
  checkHandbookIds,
  showHandbookCheck,
  /** Automation modes. */
  getMode,
  getModeMap,
  setMode,
  setModes,
  resetModes,
};
