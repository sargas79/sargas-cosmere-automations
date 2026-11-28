# Spike findings: data paths for conditions, stances and Recover (R2, R3)

Issue #10. Source read: cosmere-rpg **3.1.2** (`src/...` paths below). Nothing here was run in Foundry: the answers come from
the system source, and the last section is a checklist to confirm them in a 3.1.2 world. The data paths are also in
`scripts/rules/paths.js` (tested), available as `api.paths`.

## Summary of answers

| Question (issue #10) | Answer | Recommendation |
|---|---|---|
| Does `attributes.<x>.bonus` change defenses or max health/focus/Investiture (R2)? | **No.** Defenses and max health/focus read only `attributes.<x>.value`. | Enhanced can use `attributes.<x>.bonus` (ADD). No skill or movement workaround is needed. |
| What else does an attribute bonus reach? | Tests, initiative sort, senses range, movement (Speed), lift and carry (Strength), recovery die (Willpower). | Check in the M1 triage that Enhanced should reach those too; they come free with the path. |
| How is movement stored, and can effects halve or zero it? | `system.movement.<walk\|swim\|fly>.rate`, a derived value with `bonus`, `override`, `useOverride`. Zero: yes (override). Halve: not directly (see below). | Zero with the two override changes; halve with a computed override or bonus, recomputed when Speed changes. |
| How are focus costs stored; can `preUseItem` reduce them? | `system.activation.consumption[]` entries with `value.{min,max,actual}`. **`preUseItem` cannot**: it gets a copy of the options and consumption is decided afterwards from the item data. | Adjust the clone in the consumption dialog (render hook), or refund in `useItem`. |
| Is the module's compatibility check in place? | Yes: `scripts/core/compat.js`. | |

## 1. Order of data preparation

`documents/actor.ts:303-329`. The system works around base Foundry so that **active effects are applied after the first pass of
derived data and before the secondary pass**:

1. `prepareDerivedData` of the data model (`data/actor/common.ts:622`): skill attribute links, unlocked skills, injury count,
   and (line 645-648) `useOverride = true` forced on swim and fly movement.
2. `applyActiveEffects()`.
3. `system.prepareSecondaryDerivedData()` (`common.ts:711`, plus `character.ts:93`): senses, lift and carry, walk movement,
   **defenses** (728-741), **skill mods** (743-761), **deflect** (768-815), the character's recovery die and **max health and
   max focus** (`character.ts:100-117`), and a final clamp of every resource value to its max (821-838).

Consequences:

- An effect on a `...derived` field is overwritten by step 3. Target the `bonus` field of the derived value, or its
  `override` plus `useOverride`.
- An effect can read first-pass values in a formula but not secondary ones (`defenses`, walk rate, max resources).
- The system's effect class (`documents/active-effect.ts:121-134`) resolves `@` references and formulas in each change value
  against `actor.getRollData()` and multiplies the value by `system.stacks` when `system.isStackable`.

A derived value is `{ derived, override, useOverride, bonus }` with read-only getters `base` (override or derived) and
`value` (`base + bonus`) (`data/fields/derived-value-field.ts`, getters defined in `initialize`).

## 2. R2: attribute bonus and Enhanced

Attribute fields: `system.attributes.<id>.{ value, bonus }` (`common.ts:178-211`), ids `str spd int wil awa pre`.

| Derived thing | Reads | Where |
|---|---|---|
| Skill modifier (`skills.<s>.mod.derived`) | `value + bonus + rank` | `common.ts:743-761` |
| Skill test roll | `skills.<s>.mod.value`, or `value + bonus + rank` when an alternate attribute is chosen (drops `skills.<s>.mod.bonus`) | `actor.ts:1055-1075` |
| Item skill test and damage mod | `rank + skills.<s>.mod.bonus + value + bonus` | `item.ts:1891, 1928` |
| Defenses (`defenses.phy/cog/spi`) | `10 + sum(value)` of the group's attributes: **no bonus** | `common.ts:728-741` |
| Max health (character) | `deriveMaxHealth(rules, str.value)`: **no bonus** (comment in source) | `character.ts:108-112` |
| Max focus (character) | `2 + wil.value`: **no bonus** (comment in source) | `character.ts:114-115` |
| Max Investiture | not derived in the data model; comes from an effect or the actor sheet (the infusion module reads a max from the First Ideal effect) | `character.ts:104-117` |
| Recovery die | `wil.value + bonus` | `character.ts:100, 125` |
| Walk movement | `spd.value + bonus` through a step table | `common.ts:724, 851-858` |
| Senses range | `awa.value + bonus` | `common.ts:713, 844` |
| Lift and carry | `str.value + bonus` | `common.ts:716-719, 860+` |
| Initiative sort in the tracker | `spd.value + bonus` | `documents/combatant.ts:42-47` |

**Answer to R2.** `attributes.<x>.bonus` does **not** feed defenses or max health/focus/Investiture. The plan's worry does not
apply. Enhanced can add to `system.attributes.<x>.bonus` with an ADD change (`PATHS.attributeBonus`), and the bonus then
reaches that attribute's skill tests and, for Speed, movement. It also reaches the items in the "what else" row. If one of
those must not move for Enhanced (for example the recovery die), the alternative is a bonus on each affected skill
(`PATHS.skillModBonus`, noting it is dropped when a test uses an alternate attribute) plus `movementRateBonus`; that is more
work and not needed unless the rules say so.

Related: when a maximum rises, the system raises the current value by the same amount (`hooks/actor.ts:20-76`, `preUpdateActor`
records the old max, `updateActor` adds the difference). When an effect ends the maximum falls and the value is clamped
(`common.ts:838`); the extra is not given back. Expect that for effects that raise `max.bonus`.

Also: `system.defenses.<g>.bonus`, `system.deflect.bonus`, `system.senses.range.bonus`, `system.resources.<r>.max.bonus` and
`system.skills.<s>.mod.bonus` all exist as effect targets. Each resource also has an unused `bonus` next to `max`
(`common.ts:261-266`); nothing reads it, so do not use it.

## 3. Movement

Storage: `system.movement.<type>.rate` for `walk`, `swim`, `fly` (`common.ts:563-595`, types in `config.ts:91-102`). Each is a
derived value. Walk's `derived` is set in the secondary pass from Speed. Swim and fly have `useOverride` forced on, so their
base is their `override`.

The system does **not** apply movement to tokens: the rate is only shown on the sheet (`applications/actor/components/details.ts`),
and `CosmereTokenDocument` (`documents/token.ts`) only changes bar attributes. So "Immobilized blocks token drag" and
similar are the module's job, with `preMoveToken` (new in v13) or `preUpdateToken` as a fallback: confirm in Foundry.

Effects on a rate:

- **Zero:** two OVERRIDE changes, `...rate.useOverride = true` and `...rate.override = 0` (`fixedMovementChanges(0)`).
  Works because walk's base is chosen by `useOverride` after effects run.
- **Subtract a fixed amount:** ADD to `...rate.bonus` (a negative number). The system does not stop `value` from going
  below 0 in prepared data; use `max(0, ...)` where it matters.
- **Halve:** not possible with one change. MULTIPLY on `bonus` multiplies 0. MULTIPLY on `value` is not allowed (getter only),
  and an effect formula cannot read the walk rate because it is not computed yet when effects apply (section 1). Options:
  (a) an OVERRIDE with a value the module computes from Speed (`walkRateForSpeed(spd.value + spd.bonus) / 2`, same step table as
  the system), refreshed when Speed or the Speed bonus changes (`updateActor`); (b) an ADD to `bonus` of
  `-(rate - floor(rate / 2))`, same refresh. Recommendation: (a). When Slowed ends, the effect is removed and the sheet value
  returns by itself.
- Walk base steps are `[20, 25, 30, 40, 60, 80]` by `ceil(speed / 2)`; one Speed point does not always change the rate.

## 4. Focus costs

Storage: `system.activation.consumption`, an array of entries (`data/item/action/fields/activation/index.ts:68`, entry schema
in `.../consumption/schema.ts`): `{ type: 'resource' | 'item_resource' | 'item', resource: 'foc' | 'hea' | 'inv' | 'uses' ..., value: { min, max, actual }, matchDocument }`.
`max = -1` means no upper limit.

How a use runs (`documents/item.ts`, `use()` from 1249):

1. 1282: `Hooks.call('cosmere-rpg.preUseItem', item, { ...options, configurable, advantageMode, plotDie })`. **A copy.** The handler
   can return `false` to cancel; changes to the options object are lost. Nested objects it carries are shared (not useful here).
2. 1295-1303: unless `options.shouldConsume` is set, `ItemConsumeDialog.show(item)` opens.
   The dialog clones the entries and starts every cost at `value.min` (`applications/item/dialogs/item-consume.ts:79-86`),
   then clamps edits to `[min, max]` (141-147). Closing it cancels the use.
3. 1310+: the returned entries are validated against the actor's resources and the writes are queued as `postRoll` actions.
4. The same queue ends with `Hooks.callAll('cosmere-rpg.useItem', item, { ...options, ... })`, where `options.consumeResponse`
   (set in step 3) lists what was consumed. The resource updates are fired without awaiting.

Note: if a caller passes `shouldConsume: true`, no dialog opens and **nothing is consumed**, because `consumeResponse` stays null.

Ways to reduce a focus cost (Focused, stances):

1. **Render hook on the consumption dialog (recommended).** `renderApplicationV2` for an app with `consumeData` and `item`:
   for each entry that costs the actor's focus, lower `value.min`, `value.actual`, and `value.max` too when it equals the old
   `min` (a fixed cost; a variable cost keeps its cap), never below 0. The dialog works on clones, so a cancelled use leaves
   nothing behind. This respects the player's later edits.
2. Mutate `item.system.activation.consumption[i].value.min` in `preUseItem` and restore it in `useItem`. Rejected: if the use
   is cancelled or fails, the item keeps the reduced cost until its data is prepared again.
3. Refund in `useItem` using `options.consumeResponse` (add focus back after the system's write). Workable, but the system's
   update is not awaited, so the refund must be an absolute value computed from a value read before the use, not "current + 1".

Use `preUseItem` only to cancel or to remember context (for example that Focused or a stance applied) for the dialog hook.

## 5. Other facts the later milestones need

- **Stacks.** An effect's stack data is `system.isStackable` (boolean) and `system.stacks` (number or null); the getter
  `stacks` is `system.stacks ?? 1` (`active-effect.ts:17-45`). The status registration passes `count: 1`
  (`index.ts:235-262`), which is **not** a field: the issue text's "count" is `stacks`. Only **Exhausted** is registered as
  stackable (`config.ts:171-181`); Afflicted and Enhanced are not, so their per-instance data must live on module-managed
  effects (`effects.apply(..., { stackable: true })`) or in flags.
- **Status effects** have deterministic ids `cond<status>` padded with zeros to 16 characters (`index.ts:247`), and
  `CosmereActiveEffect#isStatusEffect` relies on that. The relay and `effects.js` use the same rule.
- **Items.** Only items of type `action` fire `cosmere-rpg.useItem` (`actor.ts:1166-1189`): `Item#use` returns early for other
  types. Talents and actions both carry `system.id` and `system.modality`. Setting a mode happens in the action's `use()`
  (`item.ts:1422-1435`) through `actor.setMode(modality, id)` (`actor.ts:661-690`), which stores `flags.cosmere-rpg.mode.<modality>`
  and enables or disables effects on items whose modality matches. Hooks `modeActivateItem` / `modeDeactivateItem`
  (and `pre` versions) fire from `hooks/actor.ts:82-200` with the item.
- **Per-scene uses.** Item resources `uses` have `recharge: 'per_scene' | null` (`data/item/mixins/resources.ts`); nothing in the
  system recharges them automatically. `Item#recharge()` (`item.ts:1626`) refills to max. The module's scene-end hook plus
  `recharge` is the plan for Recover.
- **Rest.** `longRest` restores health and focus and then calls `cosmere-rpg.rest(actor, 'long')`; the Exhausted reduction is
  a TODO in the system (`actor.ts:1274-1279, 1335`), so it is the module's to do.
- **Boss turns.** A boss's fast turn sets `flags.cosmere-rpg.bossFastActivated`, its slow turn `activated`
  (`combatant.ts:82-88`); the tracker draws a boss in two rows (`combat.ts:49-72`).
- **Applying damage.** `Actor#applyDamage(instances, options)` computes deflect and immunities, calls `preApplyDamage(actor, damage)`
  (cancel with `false`, `damage.calculated` is editable), writes health, then `applyDamage(actor, damage)` with
  `damage.dealt`; a chat card is posted unless `options.chatMessage === false` (`actor.ts:884-1010`).

## 6. R3: the Handbook module's own effects

Not answerable from this repository: the premium module `cosmere-rpg-stormlight-handbook` is not in the read-only source. Each
triage issue must read its compendium for conditions, stances and talents that already ship effects, and the feature must not
apply a second copy. The managed-effect marker helps here: `effects.find(actor, { feature })` only returns this module's
effects, so a feature can check for a foreign effect on the same item and stand down.

## 7. Compatibility checks (implemented)

`scripts/core/compat.js` (tested with stubs): on `ready`, for a GM, it logs foundry, system, Handbook and infusion state;
it warns once per situation (stored in the client setting `compatAck`) when the system is not 3.1.x (older, newer or unreadable)
or when the Handbook module is missing or disabled; it does not warn about the infusion module, it only logs whether it is
active. `api.compat.report()` returns the same facts.

## Verify in Foundry

Needs a 3.1.2 world with a character (`actor`), the module enabled, and `const api = game.modules.get('sargas-cosmere-automations').api`.

1. **Effects run before secondary derived data.** Note `actor.system.defenses.phy.value`, `resources.hea.max.value`,
   `resources.foc.max.value`, `skills.ath.mod.value`, `movement.walk.rate.value`, `attributes.str.bonus`. Apply
   `await api.effects.apply(actor, { feature: 'dev.sample', origin: 'spike', key: 'str', name: 'Spike +2 Str', changes: [api.effects.changes.add(api.paths.PATHS.attributeBonus('str'), 2)] })`.
   Expected: `attributes.str.bonus` 2, `skills.ath.mod.value` +2, **defenses, max health and max focus unchanged**.
2. Same with Speed: `PATHS.attributeBonus('spd')` +2: walk rate moves by one table step (or not, depending on the start), initiative in the tracker +2.
3. **Derived fields are overwritten.** An effect with `system.defenses.phy.derived` (ADD 5) must have no lasting effect; `PATHS.defenseBonus('phy')` must add 5.
4. **Zero movement.** Apply `api.paths.fixedMovementChanges(0)` as changes: `actor.system.movement.walk.rate.value` is 0, and goes back when the effect is removed.
5. **Halving.** Compute `api.paths.walkRateForSpeed(speed) / 2` and apply it as an override: matches. Confirm a plain MULTIPLY change on `...rate.bonus` leaves the rate unchanged.
6. **Token movement.** With walk rate 0, drag the token: it is **not** blocked by the system. Run `Hooks.once('preMoveToken', (...a) => console.log('preMoveToken', a))` and drag: confirm the hook exists and see its arguments (needed for Immobilized and Restrained).
7. **Max rises, current follows.** Apply a `PATHS.resourceMaxBonus('hea')` +5 effect: current health rises by 5; remove it: max falls and current is clamped, not restored.
8. **Focus cost.** Use an action with a focus cost. Before the dialog opens run
   `Hooks.once('renderApplicationV2', (app) => console.log(app.constructor.name, app.item?.name, app.consumeData?.map((c) => ({ ...c.value, resource: c.resource }))))`.
   Expect `ItemConsumeDialog` and entries shaped `{ min, max, actual }`. Then `Hooks.once('cosmere-rpg.preUseItem', (item, options) => { options.shouldConsume = true; })` and use the action again: the dialog still opens (the options were a copy).
9. **Per-scene uses.** Open the Recover action's data: `actor.items.find(i => i.system.id === 'recover')?.system.resources.uses` should show `recharge: 'per_scene'`. (Use the id shown on your item.)
10. **Stacks.** `await api.effects.adjustStatusStacks(actor, 'exhausted', 2)`: the effect has `system.stacks` 2 and `system.isStackable` true; `adjustStatusStacks(actor, 'prone', 2)` must report `not-stackable`.
11. **Compat check.** Disable the Stormlight Handbook module (if installed), reload: one warning for the GM, none on the next reload, and `api.compat.report()` shows `handbook.active: false`. Enable `sargas-cosmere-infusion`: the console line says it is active.
12. **Handbook effects (R3).** In the Handbook compendium, open a stance talent and a condition-related item and note whether they carry effects. Report which, so the triage can skip them.
