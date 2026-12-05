# Spike R1: changing a roll before it happens

Issue #9. Source read: cosmere-rpg **3.1.2** (`src/system/...`, paths below are relative to `src/`).
Nothing here was run: the spike was answered from the system source, and the last section lists what to confirm in Foundry.

## Short answer

1. The plan assumed `cosmere-rpg.pre<Context>RollConfiguration` is the place to edit `advantageMode`, `parts` and
   `opportunity`. **That is only true for attacks, and only through a different config shape.** For Skill and Item tests the
   roll is built from a *copy* of the configuration before that hook runs, so editing the configuration there changes nothing.
2. `cosmere-rpg.pre<Context>Roll(roll, source, config)` fires for **every** d20 test, with and without the dialog, and hands
   over the actual `D20Roll`. Flat bonuses and the Opportunity range can be applied there and they survive the dialog.
3. **Advantage set on the roll in `preRoll` is lost when the dialog closes**: the dialog result overwrites `advantageMode`.
   For Skill and Item tests the dialog's own state has to be pre-filled when it opens (`renderApplicationV2` on the
   `RollConfigurationDialog`, `app.data.skillTest.advantageMode`).
4. Attacks made through `Item#rollAttack` roll the d20 *after* the dialog and *without* a dialog, so the dialog path for
   attacks is `preAttackRollConfiguration` editing `config.skillTest`, and `preAttackRoll` must not apply a second time.
5. `cosmere-rpg.preUseItem` receives a **copy** of the use options, so it can cancel but cannot change them
   (relevant to the Focused condition, see `spike-findings.md`).

`scripts/core/roll-mods.js` implements exactly this.

## The call order of a d20 test

`d20Roll(config)` in `system/dice/index.ts`:

| Step | Line | What happens |
|---|---|---|
| 1 | 85 | `determineConfigurationMode` decides `fastForward`, `advantageMode`, `plotDie` from `config.configurable`, `config.advantageMode`, `config.plotDie` and the held keys. |
| 2 | 101 | `new D20Roll(formula, config.data, { ...config })`. The options are a **shallow copy** of `config`. |
| 3 | 112 | Hook `pre<Context>Roll(roll, config.data.source, config)`; `Hooks.call`, so returning `false` cancels. |
| 4 | 120 | Only when **not** fast-forward: hook `pre<Context>RollConfiguration(config, config.data.source)`. |
| 5 | 136 | Only when not fast-forward and `config.configurable !== false`: `roll.configureDialog({ title, raiseStakes: config.plotDie, defaultRollMode, defaultAttribute, skillTest: { data: config.data, parts: [] }, plotDie: {} })`. |
| 6 | 157 | `roll<Context>Configuration` (post), then `roll.evaluate()` (166), then `<context>Roll` (172), then `roll.toMessage` (179). |

`<Context>` is `config.data.context`: `'Skill'` (set in `documents/actor.ts:1076`), and `'Item'` or `'Attack'`
(`documents/item.ts:1906`, from the `isAttack` argument of `getSkillTestRollData`).

Inside `D20Roll` (`dice/d20-roll.ts`):

- The constructor calls `configureModifiers()` (line 100) which turns `options.advantageMode` into the d20 term
  (`number = 2` plus `kh` or `kl`) and adds the plot die term. So advantage is baked into the terms at construction.
- `configureDialog` (252) reads the dialog result and writes `this.options.advantageMode = result.advantageMode`
  (277), appends the temporary modifier terms (279-284) and runs `configureModifiers()` again (286). A changed attribute
  replaces `terms[2]` (270).
- The Opportunity threshold is read from `this.options.opportunity ?? 20` (197, 229); a d20 result at or above it counts.
  The Complication threshold is `options.complication ?? 1` (169, 244).

## Why the configuration hook does not work for Skill and Item tests

- The roll is constructed at step 2 from `{ ...config }`. Later edits to `config.advantageMode`, `config.parts` or
  `config.opportunity` (step 4) do not reach `roll.options` or `roll.terms`.
- The dialog gets `skillTest: { data: config.data, parts: [] }` (step 5): **no `advantageMode`**. Its constructor sets
  `this.data.skillTest.advantageMode ??= None` (`applications/dialogs/roll-configuration.ts:147`) and `onSubmit` returns
  that value (224). So nothing set on `config` can start the dialog with advantage.
- What the configuration hook *can* still change for these tests: `config.plotDie`, `config.rollMode`,
  `config.defaultAttribute`, `config.title`, and the contents of `config.data` (only the dialog's displayed formula reads
  `data`; the terms were already parsed).

## Attacks are a two-phase flow

`Item#use` -> `Item#rollAttack` (`documents/item.ts`):

1. 1073-1085: `determineConfigurationMode` again, writing `options.skillTest.advantageMode` and `.plotDie`.
2. 1093 (only when not fast-forward), then 1099: hook `preAttackRollConfiguration(options, item)`. Here `options` is the *rollAttack*
   configuration: `{ skillTest: { parts, advantageMode, opportunity, plotDie, ... }, damage: {...}, actor, ... }`.
3. 1110: `AttackConfigurationDialog.show({ skillTest: { ...options.skillTest, parts, data }, ... })`. The attack dialog **does**
   start from `options.skillTest.advantageMode` (`applications/dialogs/attack-configuration.ts:193`), and the formula it shows
   comes from `options.skillTest.parts`.
4. 1153-1155: the dialog result is written back to `options.skillTest`.
5. 1195-1205: `this.roll({ ...options.skillTest, configurable: false, isAttack: true, ... })` -> `d20Roll` with
   `configurable: false`, which is a **fast-forward** call: `preAttackRoll` fires, `preAttackRollConfiguration` never does.
   `Item#roll` reads `options.opportunity ?? system.skillTest.opportunity` (857-858) and `options.parts` (837).

So for an attack:

- **Dialog path:** edit `config.skillTest.advantageMode`, push the bonus onto `config.skillTest.parts`, set
  `config.skillTest.opportunity`, in `preAttackRollConfiguration`. The dialog shows the result and the user can still
  change it. The later inner `preAttackRoll` must see a marker and skip. Because the inner roll's options are a copy of
  `{ ...options.skillTest, ... }`, a marker stored at `config.skillTest['sargas-cosmere-automations']` arrives in
  `roll.options` and is the skip signal (and carries the notes for the roll card).
- **Fast-forward path:** `preAttackRollConfiguration` never fires; `preAttackRoll` modifies the roll directly.

## Path table

| Test | With dialog | Fast-forward |
|---|---|---|
| Skill test (`rollSkill`) | `preSkillRoll`: bonus terms + Opportunity on the roll; advantage pre-filled into `RollConfigurationDialog` on render | `preSkillRoll`: everything on the roll |
| Item test without damage (`Item#roll` via `use`) | same as Skill, context `Item` | same |
| Attack (`rollAttack`) | `preAttackRollConfiguration` edits `config.skillTest`; `preAttackRoll` skips (marker) | `preAttackRoll` |
| Damage roll | not a d20 test: out of scope for the pipeline (`preDamageRoll` exists, `Hooks.callAll`, cannot cancel) | |

## What the pipeline does to a roll

In `preRoll` (`core/roll-mods.js: applyToRoll`):

- **Advantage:** `roll.options.advantageMode = mode` then `roll.configureModifiers()` (private in TypeScript, present at
  runtime; a hand-written fallback sets `terms[0].number`, `modifiers` and `_formula`).
- **Flat bonus:** append `OperatorTerm('+'|'-')` and `NumericTerm(n)` to `roll.terms` and call `roll.resetFormula()`.
  `configureDialog` keeps terms (it concatenates the temporary modifiers) and only replaces `terms[2]`, so an appended
  term survives; `D20Roll#getHTML` shows every term after the d20 (`bonusTerms = this.terms.slice(1)`, line 308).
- **Opportunity range:** `roll.options.opportunity = max(2, (options.opportunity ?? 20) - widen)`.
- **Net advantage:** one source of advantage and one of disadvantage cancel; the roll's current mode (a held key) counts as one
  source. The result is a single mode, never "double" advantage, like the system's own dialog.
- **Roll note:** `roll.options['sargas-cosmere-automations'] = { applied: true, notes }`. Roll options are serialised with the
  roll, so a `renderChatMessageHTML` hook can read `message.rolls[i].options[...]` after a reload.

## Decisions that differ from the issue text

- The issue says apply modifiers "in `cosmere-rpg.pre<Context>RollConfiguration`". Per the source, that hook is only used for
  **attacks**, and only for `config.skillTest`. Everything else is in `pre<Context>Roll` plus a dialog pre-fill.
- The issue says the config hook receives `advantageMode`, `parts`, `opportunity` at top level. For attacks they are under
  `config.skillTest`.
- Features in mode `prompt` apply their roll modifiers too (only `off` and skipped features do not). A roll has no good place
  for a per-roll confirmation (the dialog is the confirmation, fast-forward has no UI); a feature that needs a real
  question should use `ctx.prompt` from a hook.
- Targets: `targetRollMods` are collected for every token in `game.user.targets` at the moment of any d20 test (attack or not; `ctx.isAttack` lets a feature restrict itself to attacks) (the same
  set the system uses for the hit/miss display, `utils/generic.ts: getTargetDescriptors`).

## Verify in Foundry

Needs: a character with the module's dev sample (see TESTING.md #9). Console: `const api = game.modules.get('sargas-cosmere-automations').api`.

1. `D20Roll.prototype.configureModifiers` is a function: `CONFIG.Dice.rolls.find(r => r.name === 'D20Roll').prototype.configureModifiers`.
   If it is `undefined`, the fallback in `setAdvantage` is used; check a roll with advantage still shows two d20s.
2. Dialog class and hook: open a skill test dialog and run `Hooks.once('renderApplicationV2', (app) => console.log(app.constructor.name, app.data?.skillTest?.advantageMode))`
   before the next render. Expect `RollConfigurationDialog` and `undefined`/`'none'`. If the class is minified, the module still
   works (it matches on `app.data.skillTest.data`), but note the name here.
3. Skill test with dialog: roll Athletics. The dialog opens with the advantage die highlighted (sample gives +2, no advantage for Skill; test advantage with the Item test), the note "Modified by: Developer sample (+2)" at the bottom, and after rolling the chat card shows the same note and the formula has `+ 2`.
4. Skill test fast-forward: hold the system's skip-dialog key (default Shift) and roll Athletics: same +2 and note, no dialog.
5. Item test without damage: use an action with activation `skill_test`, no damage: with the dialog the advantage die is pre-set; fast-forward gives two d20 keep-highest. Confirm the final roll uses advantage after closing the dialog (two d20 in the card).
6. Attack with dialog: use a weapon attack with a target selected. The attack dialog opens with advantage set and the formula showing the extra part; the roll result shows advantage and Opportunity on 19 or 20. Roll once more with fast-forward.
7. Double application: in the attack dialog path the roll card shows the sample **once** in its note, and the formula has a single `+ 2`-style bonus (the sample gives none on attacks; temporarily set the attack case to return `{ bonus: 3 }` and check it appears once).
8. Target modifier: target a token that has the sample item and attack: the card note lists "Dev sample (target)" and the total is 1 lower.
9. Opportunity: roll attacks until a natural 19 shows (or run `roll.options.opportunity` in a hook) and check the card marks an Opportunity at 19.
10. Reload the page: the notes on old chat cards are still there (roll options persisted).
11. With the dev sample set to *Off* in the Automation settings: no change to any roll and no note.

If step 3 or 5 shows no advantage after the dialog closes, the pre-fill did not take: report the output of step 2.
If an attack shows the bonus twice, report whether the marker reached the inner roll:
`Hooks.once('cosmere-rpg.preAttackRoll', (roll, src, cfg) => console.log(roll.options['sargas-cosmere-automations'], cfg['sargas-cosmere-automations']))`.
