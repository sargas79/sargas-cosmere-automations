# Manual testing in Foundry

Run these in a **Cosmere RPG 3.1.2** world on Foundry v13 with this module enabled. Unit tests (`npm test`) cover the
pure logic; this file covers what only Foundry can show.

## Setup

1. Link or copy this repo into `Data/modules/sargas-cosmere-automations`, restart Foundry, open a world, enable the module.
2. Open the browser console (F12). Snippets below run there.
3. Handy references:
   ```js
   const mod = game.modules.get('sargas-cosmere-automations');
   const api = mod.api;          // module API, grows with each issue
   const actor = game.actors.getName('Your Test Actor'); // or: canvas.tokens.controlled[0].actor
   ```
4. Useful test actors: one player-owned character, one adversary with no player owner, one adversary with the `Boss` role.
   Log in a second browser as a player for the checks that say "as a player".

## Section template

Copy this for each issue.

```
## #N Title
**Needs:** what must exist (users online, items on the actor, ...)
**Steps:**
1. ...
**Expect:** ...
**Result:** [ ] pass  [ ] fail  (notes)
```

## #1 Scaffold

**Needs:** the module linked into `Data/modules/`.
**Steps:**
1. Enable the module in a cosmere-rpg 3.1.2 world and reload.
2. Open the console and filter by `sargas-cosmere-automations`.

**Expect:** exactly one line starting `sargas-cosmere-automations | ready (0.1.0)` and no red errors.
**Result:** [ ] pass  [ ] fail

## #2 CI and release workflow

**Needs:** push access to the repo; a throwaway tag name such as `v0.0.1-test.1`.
**Steps:**
1. Open a pull request. In the *Checks* tab, `CI / check` should run `npm ci`, `npm run lint` and `npm test`.
2. Push a tag: `git tag v0.0.1-test.1 && git push origin v0.0.1-test.1`. Watch *Actions > Release*.
3. On the new GitHub release, confirm exactly two assets: `module.json` and `module.zip`.
4. Unzip `module.zip`: it should hold `module.json`, `scripts/`, `templates/`, `styles/`, `lang/`, `assets/`, `README.md`, `LICENSE` and nothing else.
5. In Foundry, *Add-on Modules > Install Module*, paste
   `https://github.com/sargas79/sargas-cosmere-automations/releases/latest/download/module.json` and install.
   (`latest` skips pre-releases, so for a `-test` tag mark the release as a normal one or paste
   `https://github.com/sargas79/sargas-cosmere-automations/releases/download/v0.0.1-test.1/module.json`.)
6. Delete the test release and tag afterwards: `git push origin :refs/tags/v0.0.1-test.1`.

**Expect:** the release `module.json` shows `"version": "0.0.1-test.1"` and the matching `download` URL; Foundry installs it.
**Result:** [ ] pass  [ ] fail

## #3 Settings and the Automation settings menu

**Needs:** GM account. The module has no features yet, so register three throwaway ones in the console first:
```js
const api = game.modules.get('sargas-cosmere-automations').api;
api.addFeature({ id: 'dev.sample-a', group: 'conditions', defaultMode: 'prompt' });
api.addFeature({ id: 'dev.sample-b', group: 'stances', defaultMode: 'auto', skipIf: ['sargas-cosmere-infusion'] });
```
**Steps:**
1. *Game Settings > Configure Settings > Sargas Cosmere Automations*. There is a *Send all prompts to the GM* switch (off by default) and an *Automation settings* button.
2. Click *Automation settings*. Rows appear grouped under *Conditions* and *Stances*, each with an Auto / Prompt / Off selector and a "default" tag.
3. Change `dev.sample-a` to *Off*, press *Save*, then run `api.getMode('dev.sample-a')`.
4. Reopen the menu: the row shows *Off* and a "default: Prompt" tag. Press *Reset to defaults*: the row goes back to *Prompt*.
5. Register a third feature while the menu is closed, `api.addFeature({ id: 'dev.sample-c', group: 'conditions' })`, and reopen: it appears without a reload.
6. Listen for changes: `Hooks.on('sargas-cosmere-automations.modeChanged', (id, to, from) => console.log(id, from, '->', to))`, then change a mode in the menu.
7. If you have `sargas-cosmere-infusion` enabled, the `dev.sample-b` row shows "handled by" with that module's title.
8. Log in as a player: the *Automation settings* button must not be visible.

**Expect:** step 3 prints `off`; the choice survives a page reload; step 6 logs `dev.sample-a prompt -> off` on every connected client; no console errors.
**Result:** [ ] pass  [ ] fail

## #4 Feature registry and item matcher

**Needs:** a test actor you own (GM is fine). In *Game Settings > Configure Settings > Sargas Cosmere Automations*, tick
*Enable developer sample features* and reload. Then create two **action** items on the actor, one whose `system.id` is
`sargas-dev-sample` and one with another id. (Only action items fire the system's `useItem` hook; talents do not.)
```js
const actor = canvas.tokens.controlled[0].actor;
await actor.createEmbeddedDocuments('Item', [
  { name: 'Sample (matches)', type: 'action', system: { id: 'sargas-dev-sample' } },
  { name: 'Other action', type: 'action', system: { id: 'some-other-action' } },
]);
const registry = game.modules.get('sargas-cosmere-automations').api.registry;
```
**Steps:**
1. Check the registry: `game.modules.get('sargas-cosmere-automations').api.registry.list().map(f => f.id)` includes `dev.sample`, and the *Automation settings* menu lists it under *Developer samples*.
2. Use the other action: `await actor.useItem(actor.items.getName('Other action'))`. It posts a chat card as usual.
3. Use the sample action: `await actor.useItem(actor.items.getName('Sample (matches)'))`.
4. Rename the sample action to something unrelated (for example "Renamed") and use it again.
5. Set `dev.sample` to *Off* in the menu and use the sample action again.
6. Test the isolation: `registry.register({ id: 'dev.boom', group: 'dev', hooks: { useItem() { throw new Error('boom'); } } })`, then use the sample action.
7. Test the name rule: `registry.register({ id: 'dev.by-name', group: 'dev', match: { name: 'Hardy' } })`.

**Expect:** step 2 shows nothing from the module. Step 3 shows a notification and console line "Dev sample reacted to useItem ..." exactly once. Step 4 still reacts, because matching uses `system.id`, not the name. Step 5 shows nothing. Step 6 logs a red error naming `dev.boom`, the sample still reacts and the item use completes normally. Step 7 throws an error saying items are matched by type, id, power and modality only.
**Result:** [ ] pass  [ ] fail

## #5 Prompt card: Prompt, then apply

**Needs:** developer sample features on (*Game Settings > Sargas Cosmere Automations*, then reload) and the two
test actions from section #4 (`Sample (matches)` has `system.id` `sargas-dev-sample`). Two browsers: GM and a player.
Make one **player-owned character** with the sample action, and one **adversary** (no player owner) with it.
The sample feature `dev.sample` defaults to *Prompt*; its card says "Dev sample" and Apply/Skip/Undo only show a notification.
**Steps:**
1. *Player clicks.* As the player, use the sample action on the player-owned character: `await actor.useItem(actor.items.getName('Sample (matches)'))`.
2. A whispered card "Dev sample" appears for the player only (the GM does not see it). Press **Apply**. The card changes to "Applied by <player>" and shows **Undo**; a notification confirms.
3. Press **Undo**: the card says "Undone by <player>" and a notification names the original apply time.
4. Use the action again and press **Skip**: "Skipped by <player>", no buttons.
5. *GM clicks.* As the GM, use the sample action on the adversary. The card goes to the GM. Press **Apply**.
6. *Reload.* Reload the page (F5) on a pending, an applied and a skipped card (make one of each). Each card must show the same state and buttons after the reload.
7. *Visibility.* While a card for the player is pending, check the GM's chat log: the card is not there (it is whispered to the recipient only). With a second player account, that player must not see it either. (The rule that only the recipient or a GM may claim a card is covered by `npm test`.)
8. *Send all prompts to the GM.* Turn that setting on, use the sample as the player: the card goes to the GM, and the GM's Apply works (it uses a registered handler, so it runs in the GM browser).
9. *Auto.* Set `dev.sample` to *Auto* in the Automation settings menu and use the sample again: no question is asked, the effect happens at once, and a short card "Applied automatically" appears with an **Undo** button.
10. *Off.* Set it to *Off*: using the item produces no card and no notification.
11. Double click **Apply** very fast on a fresh card.

12. *GM-created prompt for a player-owned actor.* With the player online, as the **GM** use the sample action on the player-owned character (an actor with the sample item that the player owns; use the GM client's sheet or `actor.useItem`). The card is whispered to the player. As the player press **Apply**: it works and the notification appears in the **GM's** browser (the closure runs on the GM client). Press **Undo**: also works. Then create another card the same way, reload the GM browser, and press Apply as the player: the card shows "Could not apply: The browser that created this prompt is no longer available." and the warning appears.

**Expect:** each step behaves as described; state survives the reload; step 7 shows the card only to its recipient; step 11 applies exactly once (one notification).
**Result:** [ ] pass  [ ] fail

## #6 GM relay via Foundry v13 queries

**Needs:** two browsers: a GM and a player. In the player's browser, an adversary token that the player does **not** own
must exist on the scene. Copy its actor uuid in the GM console: `canvas.tokens.placeables.find(t => t.name === 'Your Adversary').actor.uuid`.
```js
const api = game.modules.get('sargas-cosmere-automations').api;
const enemy = 'PASTE-ACTOR-UUID-HERE';
```
**Steps (in the player's console unless noted):**
1. Apply a status through the relay: `await api.relay.run('toggleStatus', { actorUuid: enemy, statusId: 'prone', active: true })`.
2. Check the result in the GM's browser: the adversary token shows the Prone icon. The player's call returns `{ ok: true, via: 'gm', ... }`.
3. Remove it again: `await api.relay.run('toggleStatus', { actorUuid: enemy, statusId: 'prone', active: false })`.
4. Apply damage: `await api.relay.run('applyDamage', { actorUuid: enemy, instances: [{ amount: 3, type: 'keen' }] })`. The adversary loses health and a damage card is posted.
5. Try forbidden things; each must come back `{ ok: false }` and change nothing:
   - `await api.relay.run('deleteActor', { actorUuid: enemy })` (not a whitelisted operation)
   - `await api.relay.run('updateActor', { actorUuid: enemy, changes: { name: 'Hacked' } })` (field not allowed)
   - `await api.relay.run('setFlag', { uuid: enemy, scope: 'cosmere-rpg', key: 'mode.stance', value: 'x' })` (wrong flag scope)
   - `await api.relay.run('toggleStatus', { actorUuid: enemy, statusId: 'notastatus' })`
6. Local path: run step 1 against an actor the player owns. The result says `via: 'local'` and the GM's browser sees nothing.
7. Close or log out the GM browser, then repeat step 1 as the player.
8. As the GM, run `api.relay.operations()`.

**Expect:** steps 1 to 4 succeed with `via: 'gm'`. Step 5 refuses everything (the third and fourth with an `invalid` or error message) and the adversary is untouched. Step 6 reports `via: 'local'`. Step 7 shows the warning "No GM is online..." and returns `{ ok: false, error: 'no-gm' }`. Step 8 lists exactly: updateActor, createEffect, updateEffect, deleteEffect, toggleStatus, applyDamage, setFlag (plus any a later issue adds).
**If step 1 times out:** the GM client did not answer the query. Check the GM console for `sargas-cosmere-automations |` warnings and report them.
**Result:** [ ] pass  [ ] fail

## #7 Managed active effects helper

**Needs:** GM account, a test character (`actor` below) and, for step 8, a player account and an adversary the player does not own.
The effect is attached to the feature id `dev.sample`, so enable *developer sample features* (see #4) so that switching that
feature off in the menu triggers the clean-up.
```js
const api = game.modules.get('sargas-cosmere-automations').api;
const fx = api.effects;
const actor = canvas.tokens.controlled[0].actor;
const spec = { feature: 'dev.sample', origin: 'manual-test', key: 'demo', name: 'Managed demo',
               changes: [fx.changes.add('system.attributes.str.bonus', 2)] };
```
**Steps:**
1. `await fx.apply(actor, spec)`: it returns `{ action: 'created', ... }`. Open the actor's effects tab: one effect "Managed demo" appears and Strength shows +2 in the tests (roll Strength-based skill and read the formula).
2. Run `await fx.apply(actor, spec)` again: `{ action: 'unchanged' }` and still one effect. Also try `await Promise.all([fx.apply(actor, spec), fx.apply(actor, spec)])`: still one effect.
3. Change it: `await fx.apply(actor, { ...spec, changes: [fx.changes.add('system.attributes.str.bonus', 3)] })`: `{ action: 'updated' }`, still one effect, now +3.
4. Look at the data: `fx.find(actor, { feature: 'dev.sample' })[0].flags['sargas-cosmere-automations'].effect` shows `{ feature, origin, key, ... }`.
5. Stacks on a managed effect: `const st = { feature: 'dev.sample', origin: 'manual-test', key: 'stacky', name: 'Stacky', changes: [fx.changes.add('system.deflect.bonus', 1)] }`, then `await fx.adjustStacks(actor, st, 1)`, `await fx.adjustStacks(actor, st, 2)`. The effect's `system.stacks` is 3 and Deflect is +3 (the system multiplies the change by the stacks). `await fx.adjustStacks(actor, st, -3)` removes it.
6. Stacks on a system status: `await fx.adjustStatusStacks(actor, 'exhausted', 2)` gives Exhausted with 2 stacks (the token icon shows it); `await fx.adjustStatusStacks(actor, 'exhausted', -2)` removes it. `await fx.adjustStatusStacks(actor, 'prone', 2)` fails with `error: 'not-stackable'`.
7. Off switch: make sure the demo effect from step 3 exists, then in *Automation settings* set `dev.sample` to *Off* and save: within a moment the demo effect (and the Stacky one, if left) disappears from the actor; effects without the module's marker (for example a normal status) stay.
8. As a player, on an adversary you do not own: `await game.modules.get('sargas-cosmere-automations').api.effects.apply(game.actors.getName('Adversary'), { feature: 'dev.sample', origin: 'player-test', name: 'From player', changes: [] })`. The effect appears on the adversary (created on the GM client through the relay).

**Expect:** exactly as described; no console errors; `npm test` covers the change-building and stacking maths.
**Result:** [ ] pass  [ ] fail

## #8 Turn, phase and scene timing

**Needs:** GM account. A scene with a combat that has: one or two player characters (one set to Fast, one to Slow), one
ordinary adversary (Fast) and one adversary with the **Boss** role. (Boss rows show two activation buttons in the tracker.)
Paste this in the GM console to log every signal; it prints one line per hook:
```js
const log = [];
for (const h of ['turnStart', 'turnEnd', 'phaseStart', 'roundStart', 'sceneEnd']) {
  Hooks.on(`sargas-cosmere-automations.${h}`, (p) => {
    const line = `${h} r${p.round} ${p.phase ?? ''} ${p.actor?.name ?? ''}${p.late ? ' (late)' : ''}`.trim();
    log.push(line); console.log(line);
  });
}
```
**Steps:**
1. Start the combat (*Begin Combat*). Expect `roundStart r1` once.
2. In the tracker activate, in this order: the fast PC, the fast adversary, the boss's **fast** turn, the slow PC, the boss's **slow** turn.
3. Press *Next Round*.
4. In round 2 activate only the slow adversary (the boss's slow turn) first, then the fast PC.
5. Delete the combat (*End Combat*).
6. Without a combat: open a scene with tokens, press the new **End scene** button in the Token scene controls (flag icon, GM only).
7. Two GMs: with a second GM logged in, repeat step 2 from the *non-active* GM's browser (the active GM is the GM who connected first). Open both consoles.
8. Reload the GM browser in the middle of a round (after step 2's second activation), then activate the next combatant.

**Expect:** step 2 logs, in order: `phaseStart r1 fastPC`, `turnStart r1 fastPC <PC>`, `turnEnd` for it, `phaseStart r1 fastNPC`, `turnStart r1 fastNPC <adversary>`, `turnEnd`, `turnStart r1 fastNPC <Boss>`, `turnEnd`, `phaseStart r1 slowPC`, `turnStart ... slowPC`, `turnEnd`, `phaseStart r1 slowNPC`, `turnStart ... slowNPC <Boss>`. Step 3 logs `turnEnd` for the boss, then `roundStart r2`. Step 4 logs the earlier phases as `(late)` before the first turn. Step 5 logs `turnEnd` for the open turn, then `sceneEnd`. Step 6 logs one `sceneEnd`. Step 7: lines appear in the **active** GM's console only, each exactly once. Step 8: the tracker carries on without repeating `phaseStart` or `roundStart`, because the state is mirrored to a flag on the combat (check `game.combat.getFlag('sargas-cosmere-automations', 'timing')`).
**Also check:** the boss produces two `turnStart` lines and two `turnEnd` lines per round.
**Result:** [ ] pass  [ ] fail

### Timed effects (optional, uses #7)
With the sample feature on, put an effect on a token that ends at the start of the same phase next round:
```js
const api = game.modules.get('sargas-cosmere-automations').api;
const actor = canvas.tokens.controlled[0].actor;
await api.effects.apply(actor, { feature: 'dev.sample', origin: 'timing-test', name: 'Timed', changes: [],
  expires: api.timing.expiryAfter({ round: game.combat.round, phase: 'fastPC' }, 1) });
```
Advance to the next round and activate someone in the fast PC phase: the effect disappears at that `phaseStart`.

## #9 Roll modifier pipeline (spike R1)

Background and the exact source references are in `docs/spike-roll-hooks.md`; its "Verify in Foundry" list is the longer
version of this section. Please report any step that does not match.

**Needs:** developer sample features on (see #4). A test character that owns the sample action
(`system.id` = `sargas-dev-sample`, see #4), with at least one weapon, and a second token (any adversary).
Create a test action for a test without damage:
```js
const actor = canvas.tokens.controlled[0].actor;
await actor.createEmbeddedDocuments('Item', [
  { name: 'Dev test (no damage)', type: 'action', system: { id: 'sargas-dev-test', activation: { type: 'skill_test' }, skillTest: { skill: 'ath' } } },
]);
```
The sample feature changes rolls like this (so you can see it by eye):

| Test | What the sample does |
|---|---|
| Skill test (sheet skill) | +2 |
| Test from an item without damage | +1 and advantage |
| Attack | advantage and Opportunity on 19 and 20 |
| Attack against a token whose actor also owns the sample | attacker -1 (note "Dev sample (target)") |

**Steps (do each with the roll dialog, then again holding the skip-dialog key, Shift by default):**
1. Skill test: click Athletics on the sheet. Dialog: formula bar unchanged, a note "Modified by: Developer sample (+2)" at the bottom. After rolling: chat card has the note and the formula shows `+ 2`.
2. Item test without damage: use `Dev test (no damage)`. Dialog opens with the advantage die already highlighted; after rolling the card shows two d20 (keep highest) and `+ 1`, plus the note. In the dialog, click the die to remove the advantage and roll: it must roll one d20 (your choice wins).
3. Attack: target the second token, attack with the weapon. Attack dialog opens with advantage on, and the formula shows the extra part. The card shows advantage and a note. A natural 19 counts as an Opportunity.
4. Attack where the target has the sample: give the second token's actor the sample action, attack it. The note adds "Dev sample (target)" and the total is 1 lower.
5. Cancel test: make a second feature give disadvantage, `game.modules.get('sargas-cosmere-automations').api.addFeature({ id: 'dev.dis', group: 'dev', defaultMode: 'auto', match: { id: 'sargas-dev-sample' }, rollMods: () => ({ disadvantage: true }) })`, then do step 2 again: advantage and disadvantage cancel, one d20, and the note names both features.
6. Set `dev.sample` to *Off*: no rolls change, no notes.
7. Reload the page: notes on earlier chat cards are still there.

**Expect:** as described; no console errors; modifiers never apply twice (in particular the attack dialog path shows one note and one bonus).
**Result:** [ ] pass  [ ] fail

## #10 Compatibility checks and data spike (R2, R3)

The data answers (and what to check in Foundry) are in `docs/spike-findings.md`, section "Verify in Foundry". This section
covers the compatibility check itself.

**Needs:** GM account in a cosmere-rpg 3.1.2 world.
```js
const api = game.modules.get('sargas-cosmere-automations').api;
```
**Steps:**
1. Reload and read the console: a line `sargas-cosmere-automations | compat: foundry 13.x, cosmere-rpg 3.1.2 (supported), handbook ..., sargas-cosmere-infusion ...` appears once.
2. `api.compat.report()` returns the same facts as an object (system status `supported`, Handbook and infusion flags).
3. If the Stormlight Handbook module is installed and active: no warning. Disable it in *Manage Modules*, reload: one warning appears for the GM ("The Stormlight Handbook module is not installed or not enabled..."). Reload again: no second warning. Re-enable it and reload: no warning.
4. Enable `sargas-cosmere-infusion` (if you have it) and reload: the console line says it is active and the Automation settings menu shows "handled by" on features that list it in `skipIf` (see #3).
5. Reset the "already warned" memory to see the warning again: `await game.settings.set('sargas-cosmere-automations', 'compatAck', '')`, reload with the Handbook disabled.
6. As a player: no warnings are shown, only the console line.
7. System version line (cannot be done on 3.1.2; read-only check): `api.compat.report().system.status` is `supported` for every 3.1.x. If you ever run another version, expect `older` or `newer` and a warning naming the version.

**Expect:** as described; no console errors.
**Result:** [ ] pass  [ ] fail

## #94 Status matching for condition features

**Needs:** GM account, a test token (`actor` below) and developer sample features on (see #4).
```js
const api = game.modules.get('sargas-cosmere-automations').api;
const actor = canvas.tokens.controlled[0].actor;
api.addFeature({ id: 'dev.prone-watch', group: 'dev', defaultMode: 'auto', match: { status: 'prone' },
  targetRollMods: () => ({ advantage: true, label: 'Target is Prone' }),
  hooks: { applyDamage: (ctx) => console.log('prone feature ran', ctx.actor.name, ctx.matched.map(e => e.name)) } });
```
**Steps:**
1. Without Prone, apply damage to the token (`await actor.applyDamage({ amount: 1, type: 'keen' })`): nothing is logged.
2. Toggle Prone on the token HUD and apply damage again: one log line naming the Prone effect.
3. Target the token with another character and attack: the attack dialog starts with advantage and the note says "Target is Prone".
4. Remove Prone and repeat steps 1 and 3: nothing happens.
5. `api.match.findStatusEffects(actor, { status: 'prone' })` lists the status effect while Prone and is empty after.

**Expect:** the feature reacts only while the status is present, and stops at once when it is removed.
**Result:** [ ] pass  [ ] fail

## #95 Handbook item ids and the ID check

**Needs:** GM account; the Stormlight Handbook module installed and enabled (and once without it).
**Steps:**
1. *Game Settings > Sargas Cosmere Automations > Automation settings*: press **Check Handbook IDs**.
2. Read the dialog: counts, ids not found (with a suggested id), ids that match several items, items that already carry effects, and the list of unverified ids. Press **Copy as JSON** and paste it somewhere.
3. Run `await game.modules.get('sargas-cosmere-automations').api.checkHandbookIds()` in the console: the same report as an object.
4. Disable the Handbook module, reload, press the button again.
5. Optional: `api.matchFor('talent.grv.flying-ace')` returns `{ type: 'talent', id: 'flying-ace', power: 'grv' }`.

**Expect:** the verified ids (for example `vigilant-stance`, `flying-ace` with power `grv`, `binding-strike` with `adh`, `distant-abrasion`) are found; any "not found" line names the feature key to fix in `scripts/data/handbook-ids.js`; step 4 shows the warning that the Handbook module is missing instead of a dialog. Please paste the JSON into an issue so the unverified ids can be corrected.
**Result:** [ ] pass  [ ] fail

## #11 Condition durations

**Needs:** GM account, a started combat with a PC (`pc`) and an adversary (`npc`), both with tokens.
```js
const api = game.modules.get('sargas-cosmere-automations').api;
const npc = canvas.tokens.placeables.find(t => t.name === 'Your Adversary').actor;
```
**Steps:**
1. Activate the adversary (fast) in the tracker so the fast NPC phase is current. Run `await api.conditions.apply(npc, 'prone', { rounds: 1 })`. The effect is named "Prone (until round N+1, fast NPC phase)".
2. Press *Next Round*, activate the fast PC, then the fast adversary again: the Prone effect disappears at the start of the fast NPC phase (as the adversary's turn starts), not earlier.
3. Shift-click a status icon (for example Stunned) in the token HUD: a small dialog opens (the normal click still toggles). Enter 2 rounds, press Apply: the effect shows the end round.
4. Shift-click Afflicted: the dialog also asks for a damage formula and type; the effect name shows `[1d4 vital]`. Shift-click Enhanced: attribute and bonus fields. Shift-click Exhausted: a penalty field.
5. `await api.conditions.apply(npc, 'surprised', { untilEndOfNextTurn: true })` while it is not the adversary's turn: it disappears when the adversary's next turn ends.
6. `await api.conditions.remove(npc, 'prone')` removes every Prone effect.
7. With no combat running, apply a condition with `rounds: 1`: a warning says the duration cannot be tracked and the condition has no end.

**Expect:** as described, no console errors. If Shift-click does nothing, report the HUD markup: `document.querySelector('#token-hud [data-status-id]')?.outerHTML`.
**Result:** [ ] pass  [ ] fail

## #12 Afflicted

**Needs:** GM account, a started combat with a player-owned character (`pc`), ideally a player logged in.
```js
const api = game.modules.get('sargas-cosmere-automations').api;
const pc = canvas.tokens.controlled[0].actor;
await api.conditions.apply(pc, 'afflicted', { data: { formula: '1d4', damageType: 'vital' } });
await api.conditions.apply(pc, 'afflicted', { data: { formula: '2', damageType: 'keen' } });
```
**Steps:**
1. Two Afflicted effects now exist on the actor (names show the bracket). Activate the PC in the tracker, then activate the next combatant (this ends the PC's turn).
2. Two separate prompt cards appear for the PC's owner (or the GM), one per instance. Press **Apply** on the first: a damage roll is posted and health drops by the roll; the card changes to "Applied by ...".
3. Press **Apply** on the second: its own roll and damage (2 keen, reduced by armor deflect).
4. Press **Undo** on one card: that damage is given back.
5. Set *Afflicted* to *Auto* in Automation settings and repeat: damage happens without a question, with Undo on the card.
6. Toggle Afflicted from the token HUD (plain click, no formula) and end the turn: a warning says no damage is set (use Shift-click).

**Expect:** each instance rolls and applies separately; Off produces nothing.
**Result:** [ ] pass  [ ] fail

## #13 Determined

**Needs:** a player-owned character (`pc`) and a second user logged in as that player; an adversary token to attack.
**Note on "failed":** the system has no difficulty for skill tests. The button therefore shows on every d20 test card of a Determined character except an attack that clearly hit (total at or above every target defense). On a skill test with no target the player decides whether it failed.
**Steps:**
1. Give the PC Determined (token HUD, plain click). Roll a skill test: the chat card shows **Add Opportunity (Determined)** under the roll, for the owner and the GM.
2. Another player (not the owner) looks at the same card: no button.
3. Target the adversary and make an attack that clearly beats all its defenses: no button. Make one that misses: the button shows.
4. Press the button: the card gains a note with an Opportunity icon ("Opportunity added (Determined)"), the Determined status disappears from the token, and the button is gone. Reload the page: the note is still on the card.
5. Without Determined, roll again: no button on new cards. Set the feature to *Off* and give Determined again: no button.

**Expect:** as described; no console errors.
**Result:** [ ] pass  [ ] fail

## #14 Disoriented

**Needs:** a test character with a reaction action (for example Reactive Strike) and a weapon.
**Steps:**
1. Toggle Disoriented on the token. Roll Perception from the sheet: the dialog opens with disadvantage set and the note "Modified by: Disoriented (senses count as obscured) (disadvantage)"; the card shows two d20 keep-lowest.
2. Roll Athletics: no disadvantage, no note.
3. Use the Reactive Strike action: a warning appears naming the character, and the action still goes ahead.
4. Remove Disoriented, or set the feature to *Off*: no changes to rolls, no warning.

**Expect:** only Perception is affected; reactions warn but are not blocked.
**Result:** [ ] pass  [ ] fail

## #15 Empowered

**Needs:** a Radiant test character with Investiture below its maximum, a started combat. Test once with `sargas-cosmere-infusion` disabled and once enabled.
**Steps:**
1. Toggle Empowered on the token. Roll any skill test: advantage is set and the note says "Modified by: Empowered (advantage)".
2. Infusion module off: activate the character in the tracker. Investiture jumps to its maximum and a short "Applied automatically" card with Undo appears. Press Undo: the old value returns.
3. Infusion module on: activate the character: nothing is refilled by this module.
4. Press *End scene* (token controls) or delete the combat: Empowered is removed (card "Applied automatically").
5. Set the feature to *Prompt*: step 2 and step 4 show Apply/Skip cards instead.

**Expect:** as described; the refill never happens while the infusion module is active.
**Result:** [ ] pass  [ ] fail

## #16 Enhanced

**Needs:** a test character with Speed 3 (walk 30 ft is shown on the sheet), and the Handbook's Enhance action if you own it.
```js
const api = game.modules.get('sargas-cosmere-automations').api;
const actor = canvas.tokens.controlled[0].actor;
const before = { phy: actor.system.defenses.phy.value, hp: actor.system.resources.hea.max.value, foc: actor.system.resources.foc.max.value, walk: actor.system.movement.walk.rate.value };
await api.conditions.apply(actor, 'enhanced', { data: { attribute: 'spd', bonus: 2 } });
```
**Steps:**
1. After a moment the actor has two effects: "Enhanced [+2 Speed]" (the instance, with the status icon) and a second managed effect with the same name that carries the change.
2. Agility, Light Weaponry, Stealth and Thievery rolls have +2 in the formula. The walk rate moves up (30 to 40 for Speed 3 to 5). `actor.system.defenses.phy.value`, max health and max focus equal `before`.
3. Apply a second instance (`attribute: 'spd', bonus: 1`) and one for `str`: the bonuses add up per attribute (`actor.system.attributes.spd.bonus` is 3).
4. `api.conditions.enhancedBonus(actor, "spd")` returns 3 (talent features use it).
5. Remove the Enhanced status (HUD): all Enhanced effects go and the values return. Set the feature to *Off*: the mechanical effects disappear while the instance stays.
6. If you own the Handbook's Enhance action, use it and add an instance too: both work; the Handbook's own effect is not duplicated or removed by this module.

**Expect:** as described, defenses and maxima never change.
**Result:** [ ] pass  [ ] fail

## #17 Exhausted

**Needs:** a test character.
```js
const api = game.modules.get('sargas-cosmere-automations').api;
const actor = canvas.tokens.controlled[0].actor;
await api.conditions.apply(actor, 'exhausted', { data: { penalty: 2 } });
await api.conditions.apply(actor, 'exhausted', { data: { penalty: 1 } });
```
**Steps:**
1. The token shows Exhausted with 3 stacks (`api.effects.getStatusStacks(actor, 'exhausted')` is 3).
2. Roll any skill test: the formula has `- 3` and the note says "Modified by: Exhausted (-3)". Do it with the dialog and with the skip-dialog key; also an attack.
3. To see the floor: lower the actor's skill so a roll can total under 0 (or apply 10 stacks and roll a low die): the card total shown by the chat roll never goes below 0. (The per-die breakdown in the card may still show the unfloored number; report if the headline total is negative.)
4. Rest: use the sheet's long rest. An "Applied automatically" card appears and the stacks drop to 2; rest again to 1, and again: the status is removed at 0. Short rest does nothing.
5. Press Undo on the rest card: the stack comes back.

**Expect:** exactly as described.
**Result:** [ ] pass  [ ] fail

## #18 Focused

**Needs:** a test character with an action that costs 2 focus (create one on the actor if needed: an action with a focus consumption of 2).
**Steps:**
1. Without Focused, use the action: the consume dialog lists 2 focus. Cancel.
2. Toggle Focused on the token and use the action again: the dialog opens (it may redraw once) showing **1** focus, with a note "Modified by: Focused (-1 focus)". Continue: only 1 focus is spent.
3. Cancel the dialog while Focused, remove Focused, use the action: the full cost of 2 shows (nothing stuck on the item).
4. Try an action with a 1 focus cost: it costs 0. An action with a variable cost (min 1, max none): the minimum becomes 0.
5. Set the feature to *Off*: full cost again.

**Known limit:** the reduction only happens in the consume dialog. In this system version a use that skips the dialog consumes nothing at all, so there is no cost to reduce; focus paid by hand on the sheet is not changed.
**Expect:** as described, no console errors. If the dialog does not redraw, report `Hooks.once('renderApplicationV2', (a) => console.log(a.constructor.name, Object.keys(a)))` output while the dialog opens.
**Result:** [ ] pass  [ ] fail

## #19 Movement conditions: Immobilized, Restrained, Slowed, Prone

**Needs:** GM account and a player account that owns a test character `pc` (Speed 3: walk 30 ft on the sheet) with a token. A second character `foe` with a melee weapon and a ranged weapon. A started combat for the Prone part.
```js
const api = game.modules.get('sargas-cosmere-automations').api;
const pc = game.actors.getName('PC');
const walk = () => pc.system.movement.walk.rate.value;
```
**Steps:**
1. **Slowed.** Toggle Slowed on the token (HUD): after a moment `walk()` is 15. Remove it: 30 again. The managed effect "Slowed (halved movement)" appears and disappears.
2. **Halving follows the base.** While Slowed, apply `api.conditions.apply(pc, 'enhanced', { data: { attribute: 'spd', bonus: 2 } })`: the walk base goes to 40 and `walk()` becomes 20, not stuck at 15.
3. **Immobilized.** Toggle it: `walk()` is 0. Logged in as the player, drag the token: it does not move and a warning says the character cannot move. As the GM, drag it: it moves, with an info notice (the GM override). Remove it: `walk()` is 30 and the player can move.
4. **Slowed and Immobilized together:** `walk()` is 0; remove Immobilized: 15.
5. **Restrained.** Toggle it: `walk()` 0, dragging blocked as above. Roll a skill test with the dialog: it opens with disadvantage, the note "Modified by: Restrained (disadvantage)" and a checkbox "This is a test to escape". Tick it: the die returns to a single d20 and the note disappears; untick: disadvantage again. Rolling with the skip-dialog key keeps the disadvantage (no switch there).
6. **Prone.** Toggle Prone: the token also gets Slowed (`walk()` 15) and a "Slowed (Prone)" effect. Attack the prone token with the melee weapon: the attack dialog starts with advantage and the note "Target is Prone (melee)". With the ranged weapon: no advantage.
7. **Stand up.** In combat, activate the prone PC in the tracker: a card "Prone: PC" with **Stand up** appears for the player (and the GM). Press it: Prone and the Slowed from Prone vanish, `walk()` is 25 ("Just stood up (-5 movement)"). Activate the next combatant, then the PC again in the next round: the penalty disappears at the start of that turn (`walk()` 30). Also `api.conditions.standUp(pc)` does the same.
8. Set a feature to *Off* (for example Slowed) and toggle the condition: nothing changes.

**Expect:** each condition changes movement as described and removing it restores the value.
**If dragging is not blocked:** report `Hooks.once('preUpdateToken', (...a) => console.log(a))` output while dragging (the module blocks through `preUpdateToken`).
**Result:** [ ] pass  [ ] fail

## #20 Stunned and Surprised

**Needs:** GM account, a player-owned character `pc` (set to Slow in the tracker) and an adversary, in a started combat. A reaction action (for example Reactive Strike) on the PC.
**Steps:**
1. **Stunned.** Toggle Stunned on the PC. Activate the PC in the tracker: a card "Stunned: PC" appears for the player and the GM, saying the reduced actions and no reaction (a reminder; nothing is enforced). Use the Reactive Strike action: a warning appears and the action still happens.
2. **Surprised, no fast turn.** Remove Stunned, toggle Surprised on the PC. In the combat tracker, press the PC's Fast/Slow toggle while it is Slow: a warning says a Surprised character cannot take a fast turn and the toggle does not change. Switching Fast to Slow still works.
3. **Surprised ends after the next turn.** With Surprised still on, activate the PC: the notice card appears. Activate the next combatant (this ends the PC's turn): the Surprised status is removed. Check the console for no errors.
4. **Applied mid-turn.** Activate the PC, then toggle Surprised on during its turn and end the turn: it is **not** removed. At its next turn's start the card appears again and it is removed when that turn ends.
5. Set a feature to *Off*: no cards, no warnings, no blocking.

**Expect:** as described. A Surprised PC cannot toggle to Fast and the condition is gone after their next turn.
**Result:** [ ] pass  [ ] fail

## #21 Unconscious

**Needs:** GM account, a player-owned character `pc`, an adversary `npc`, a started combat. Put the PC on Fast in the tracker for step 3.
**Steps:**
1. **At 0 health.** Reduce the PC to 0 health with damage (`await pc.applyDamage({ amount: 999, type: 'keen' })`). A prompt card "Unconscious: PC" appears for the player (or GM). Press **Apply**: the PC gets Unconscious, then Prone (and Slowed from Prone), movement is 0, and the card offers Undo (which removes both). The same with *Auto* removes the question.
2. **Gaining it another way.** Remove both, toggle Unconscious on the HUD: Prone appears as well.
3. **Forced slow.** While the PC is Unconscious and was Fast, it switches to Slow by itself; pressing the Fast toggle in the tracker is refused with a warning.
4. **Regain at turn end.** Activate the PC and then the next combatant: a card "Regain consciousness: PC" with a button appears for the player. At 0 health pressing it restores 1 health and removes Unconscious (Prone stays; use Stand up). It appears again at the end of every turn while still Unconscious.
5. **Healed PC.** Heal the Unconscious PC through the system (`await pc.applyDamage({ amount: 5, type: 'healing' })`): the same Regain card appears (offered, not automatic). Pressing it removes Unconscious without touching health.
6. **Adversary.** Reduce `npc` to 0 (prompt, Apply), then heal it to 1 or more: a prompt "Wakes up" appears; Apply removes Unconscious.
7. As a non-owner player: the cards are not visible; as the GM, buttons work on any card.

**Known limits:** healing that writes health directly (not through the system's damage application) is not noticed; the condition has no tracker effect for an adversary's death.
**Expect:** a PC at 0 health becomes Unconscious and Prone and can wake at the end of their turn.
**Result:** [ ] pass  [ ] fail

## #22 Stance framework

**Needs:** GM account, a player-owned character `pc` with the Warrior path, Vigilant Stance and at least one more stance talent (for example Flamestance) from the Handbook module, a second stance for the switch test, and an adversary for a combat.
**Steps:**
1. **Out of combat, no Practiced Kata.** With no combat started, use the Vigilant Stance action on `pc`. A warning says a stance needs Practiced Kata and `pc.getFlag('cosmere-rpg', 'mode.stance')` stays empty.
2. **In combat.** Add `pc` and the adversary to a combat and press *Start combat*. Use the Vigilant Stance action: the flag becomes `vigilant-stance` and a public chat line says the character enters the stance.
3. **Switching.** Use another stance action (for example Flamestance): two chat lines appear (one for leaving, one for entering) and the flag changes. Any managed stance effect of the old stance on `pc` (see #24 and #25) is gone and the new one's is there after a moment, with no stray copies (look at the effects tab).
4. **End Stance.** Use the End Stance action: the flag becomes `end-stance`, a "leaves" line is posted and all stance effects are gone.
5. **Scene end.** Enter a stance in combat, then end the combat (or press *End scene* in the token controls). A card "Stance ends" appears (or applies by itself in *Auto*): the stance ends. Press **Undo** on the card if offered: the stance comes back.
6. **No double effects.** Open a stance talent or its granted action in the compendium and note whether it carries effects. If it has an effect with the same change a feature of this module would add (for example a Physical defense bonus), activate that stance: the effects tab must show **one** copy of the bonus, not two, and the sheet must show the bonus once.
7. Set *Stances: combat only, notes, end at scene end* to **Off**: out-of-combat entry is allowed again and no notes appear.

**Expect:** as described. Stances are refused out of combat without Practiced Kata, noted in chat, ended at scene end, and switching never leaves two stances' effects behind.
**Result:** [ ] pass  [ ] fail

## #23 Vigilant Stance and Practiced Kata

**Needs:** GM account, a player-owned character `pc` with Vigilant Stance, a second stance talent, and the Dodge and Reactive Strike actions; a second copy of `pc` (or the same one, edited) with Practiced Kata. A started combat for the cost checks.
**Steps:**
1. **Dodge cost.** Put `pc` in a combat and enter Vigilant Stance. Use Dodge: the consume dialog opens with the focus cost already lowered by 1 and a note "Modified by: Vigilant Stance". Same for Reactive Strike. Use Brace or any other action that costs focus: the cost is normal.
2. **Outside the stance.** Enter another stance (or End Stance) and use Dodge again: the full focus cost.
3. **Reminder.** From Vigilant Stance, enter another stance: an info notice says entering it should cost less (nothing is charged or changed; check the action cost yourself).
4. **Practiced Kata, out of combat.** With no combat started, as `pc` with Practiced Kata and 2 focus, use a stance action: it is allowed, focus drops by 1 and a chat line says so. With 0 focus it is refused with a warning.
5. **Scene start offer.** Start a combat with the Kata character (not Surprised): a prompt card "Practiced Kata" offers Vigilant Stance. Press **Apply**: the stance starts with no focus spent. Press Undo: it goes back. Start another combat with the character Surprised: no offer. Start one where it is already in Vigilant Stance: no offer.
6. **Conversation or endeavor scene.** In the console run `await game.modules.get('sargas-cosmere-automations').api.stances.offerSceneStart(actor)` for the Kata character: the same offer card appears, and applying it out of combat costs no focus.
7. Switch each feature to **Off** in turn: the matching behaviour disappears.

**Expect:** Dodge costs 1 less focus in Vigilant Stance and full cost outside it; Kata lets stances work out of combat for 1 focus and offers Vigilant Stance at combat start.
**Known limit:** there is no event for the start of a conversation or endeavor scene, so only combat start raises the offer by itself.
**Result:** [ ] pass  [ ] fail

## #24 Duelist stances (Flamestance, Ironstance, Vinestance) and the attack outcome service

**Needs:** GM account, a player-owned character `pc` with Vigilant Stance, Flamestance, Ironstance and Vinestance (give them in the sheet if the path locks block you) and a Reactive Strike action; an adversary `orc` with a melee weapon Strike; a started combat. As GM, set both attack features to *Auto* or *Prompt* as you prefer.
**Steps:**
1. **Hook check.** In the console, as the player who owns `orc` (or GM): `Hooks.on('sargas-cosmere-automations.attackResolved', (p) => console.log(p.attacker.name, '->', p.target.name, p.outcome))`. Target `pc` with `orc`, use the Strike action and apply the roll. One line per target appears, `hit` or `miss`, on the attacker's browser only. Compare it with the check and cross icons on the card's target tray (Physical column): they must agree, including when the total equals the defense (a hit).
2. **Graze.** Roll an attack that misses, switch the damage card to *Graze* and press an apply button with the target selected or targeted: a second line with `graze` appears. Applying full damage logs nothing more.
3. **Flamestance.** Enter Flamestance and roll an Intimidation test: advantage, with the note "Modified by: Flamestance (advantage)". An Insight test has none. A card "Flamestance: remember" explains the lone-enemy bonus (nothing is measured).
4. **Ironstance.** Enter Ironstance: Insight tests have advantage, Intimidation does not. Have `orc` make a melee attack that misses `pc`: a prompt "Ironstance: PC against Orc" appears for the player. **Apply** targets `orc` and opens the Reactive Strike consume dialog. A hit does not prompt. A graze prompts (one prompt even if the attack first missed and was then grazed). A ranged attack does not prompt.
5. **Vinestance.** Enter Vinestance: the sheet's Physical and Cognitive defense rise by 1 and the effects tab shows one "Vinestance" effect; leave it and both go back. `orc` hits (or grazes) `pc` in melee: a prompt "Vinestance: PC against Orc". **Apply** targets `orc` and opens an Athletics test, the card showing the result against `orc`'s defenses. A miss does not prompt.
6. **Only while active.** Switch from Vinestance to Flamestance: defense bonuses go away and no Athletics prompt comes up on the next hit.
7. If the Handbook module's stance items ship their own defense effect, activate Vinestance and check the bonus is applied once (see #22 step 6).

**Expect:** each stance's bonuses and prompts appear only while that stance is active.
**Known limits:** the attack's defense is assumed to be Physical (the system stores no defense for an attack); distance to the attacker is not measured, a melee attack counts as within reach; a bare `rollAttack` without an action card has no targets and is not reported.
**Result:** [ ] pass  [ ] fail

## #25 Shardbearer stances (Stonestance, Windstance, Bloodstance)

**Needs:** GM account, a player-owned character `pc` with Vigilant Stance, Stonestance, Windstance and Bloodstance, a started combat.
**Steps:**
1. **Stonestance.** Note the sheet's deflect, enter Stonestance: it rises by 1 and the effects tab shows one "Stonestance: deflect +1" effect. A card "Stonestance: remember" reminds about the extra cost to attack allies. Leave the stance (End Stance or another stance): deflect goes back.
2. **Windstance.** Enter Windstance and roll an Agility test: advantage and the note "Modified by: Windstance (advantage)"; an Athletics test has none. A reminder card appears (nothing is measured).
3. **Bloodstance, defenses.** Note Physical, Cognitive and Spiritual defense, enter Bloodstance: each drops by 2 and the effects tab shows one "Bloodstance: all defenses -2" effect. Leave it: they come back.
4. **Bloodstance, Opportunity.** Roll an attack with the dialog: the note says "Opportunity range +2" and an Opportunity (plot die) can be triggered on a d20 of 18 or more (a few rolls, or forcing a natural 18 by editing the roll in chat, will show it). Roll a Strength or Speed based Athletics or Agility test: the same. Roll an Intellect, Willpower, Awareness or Presence test: no change. Leave the stance: no change on any of them.
5. **Switching.** Go from Bloodstance to Stonestance in one step: the three defense penalties disappear and the deflect bonus appears; no leftovers.
6. If the Handbook items ship effects of their own for these stances, check each bonus counts once (see #22 step 6).

**Expect:** Bloodstance changes the Opportunity range on attacks (through roll modifiers) and lowers all three defenses while active.
**Known limits:** the reminders cover the position-based bonuses; they are not measured or enforced.
**Result:** [ ] pass  [ ] fail

## #26 Recover: split between health and focus

**Needs:** a player-owned character `pc` with the Recover action (a basic action on every character) and its recovery die; set `pc` to 3 health below max and 5 focus below max (for example `await pc.update({'system.resources.hea.value': pc.system.resources.hea.max.value - 3, 'system.resources.foc.value': pc.system.resources.foc.max.value - 5})`). The system setting for chat apply buttons must be on (it is by default).
**Steps:**
1. **Roll.** Use the Recover action. A card with the recovery roll appears; nothing is applied by itself (that is the system's behaviour).
2. **Dialog.** Press any of the damage or healing apply buttons on the card (hover the card to see them). The system does **not** heal; a dialog "Recover" opens with the roll, a Health field (starting at the missing health, up to it) and a Focus field (the rest, up to what is missing). Rolling 6 gives 3 and 3. Change Health to 1: Focus becomes 5. Change Focus to 2: Health becomes 3 (the most it can take) and the note says 1 is left unused. Values never exceed what is missing.
3. **Apply.** Press *Recover*. Health and focus on the sheet change by those amounts, a chat line says "Kal recovers 1 health and 5 focus (rolled 6)", and no damage-taken card appears.
4. **Once.** Press an apply button on the same card again: a warning says it was already applied and nothing changes.
5. **Cancel.** On a new roll (use *Recover* again after resetting its uses, see #27) close the dialog: nothing changes and the card can still be applied.
6. **Another actor's selection.** With another token selected, press apply: only the character that used Recover is healed.
7. **Auto mode.** Set *Recover: split the roll between health and focus* to **Auto**: pressing apply applies health first, rest to focus, with no dialog. **Off**: the system's behaviour (everything to health, to the selected tokens).
8. **Waking.** With an Unconscious character healed through Recover, check the Unconscious prompts of #21 still appear (the health goes in as healing damage).

**Expect:** rolling 6 with 3 missing health and 5 missing focus can be split 3/3 or any valid mix.
**If the dialog does not appear:** the apply button was not intercepted; run `Hooks.on('cosmere-rpg.chatMessageInteract', (m, e) => console.log(m, e.currentTarget.dataset))` and report the output.
**Result:** [ ] pass  [ ] fail

## #27 Reset per-scene uses at scene end

**Needs:** GM account, a character `pc` in a combat with the Recover action (and optionally another item with per-scene uses). Check the item first: `pc.items.find(i => i.system.id === 'recover').system.resources.uses` should read `{ value: 1, max: 1, recharge: 'per_scene' }` (in older item data the same numbers sit under `system.activation.uses`).
**Steps:**
1. **Spend it.** Use Recover on `pc` (see #26). The uses drop to 0 and using Recover again is refused ("not enough uses").
2. **End the combat.** Delete the combat (or press *End scene* in the token controls). A notification says per-scene uses were reset on the character, and `...system.resources.uses.value` is 1 again. Using Recover works.
3. **Other items.** Give another action a per-scene use (set its resource recharge to *Per scene*), spend it, end the scene: refilled too. An item with another recharge type (or none) is not touched.
4. **GM button.** Spend Recover again, select the token, and press **Reset per-scene uses of selected tokens** in the token controls (the circular-arrow button under *End scene*): refilled, with a notification. With nothing selected a warning asks you to select a token. As a player the button is not shown.
5. **Off.** Set *Reset per-scene uses at scene end* to **Off**, spend Recover, end the scene: nothing is reset (the button still works).

**Expect:** after combat ends, Recover can be used again.
**Known limit:** only the actors of the combat (or the scene's tokens for *End scene* without a combat) are reset; uses on other characters need the button.
**Result:** [ ] pass  [ ] fail

## #29 Opportunist (Agent key talent)

Also exercises the shared building blocks of #28: the uses tracker and the plot-die buttons on roll cards.

**Needs:** a player-owned character `kal` with the Opportunist talent (Handbook item), in a started combat (round counters only run in combat), and a second character without it. Raise the stakes (plot die) on tests.
**Steps:**
1. **Button.** As `kal`, roll any test with *Raise the stakes* on (a skill test from the sheet, or an action). Under the roll card a **Reroll plot die (Opportunist)** button appears. It does not appear on the second character's cards, nor on a roll without a plot die, nor for another player's character you do not own.
2. **Reroll.** Press it. Only the plot die changes: the card redraws with the new face, the total changes by the new complication value (a complication face adds 2 or 4 to the total, blank and opportunity add nothing), and a line says "Kal rerolled the plot die: X became Y". The d20 is untouched. The button is gone from that card.
3. **Once per round.** Roll another test with the plot die in the same round: no button (the use is spent). Advance to the next round: the button is back.
4. **Opportunity and complication marks.** Reroll until the card goes from a complication to an opportunity and back: the card's own opportunity or complication marker follows the new face (check the plot icons on the card).
5. **Plot die with advantage.** Roll with advantage on the plot die (the plot die dialog toggle): after the reroll only the kept die changed.
6. **Players and GM.** Repeat step 2 for a roll another user's token made while you are the GM (select that token): the card is edited and the note appears. As a player pressing the button on a card made by the GM for your own character, the reroll still works (the write goes through the GM relay).
7. **Prompt mode.** Set *Opportunist* to **Prompt**: pressing the button first asks for confirmation. Cancel: nothing changes and the use is not spent. **Off**: no button.
8. **Out of combat.** Without a started combat the button stays available on every card (round counters need a combat).

**Expect:** one reroll of the plot die per round, the card shows the new result and total, and nothing else on the roll changes.
**Known limit:** an attack hit or miss that was already reported to other features is not recomputed after the plot die changes the total.
**If the button never shows:** check `kal.items` has a talent whose `system.id` is `opportunist`, and run the Handbook ID check in the Automation settings menu.
**Result:** [ ] pass  [ ] fail

## #30 Agent: Investigator specialty

**Needs:** the Agent talents on a player-owned character `spy`: Opportunist, Watchful Eye, Get 'Em Talking, Sleuth's Instincts, Close the Case, Gather Evidence and Hardy (add them from the Handbook compendium), in a started combat; an NPC `guard`; an ally token `ally` (friendly disposition, same scene). Scene units must be feet.
**Steps:**
1. **Hardy.** Note `spy`'s max health, then add Hardy: max health rises by the character's level (a level 6 character gets +6) and current health rises by the same amount. An effect "Hardy: maximum health" is on the character. Change the level by 1: the effect follows within a moment. If the Handbook item already ships its own effect for max health, no second one appears (check the effects tab).
2. **Watchful Eye.** Place `ally` 15 feet from `spy`. Have `ally` roll a test with the plot die: a **Reroll Ally's plot die (Watchful Eye)** button appears on the card for `spy`'s player (select `spy` or set it as their character). Press it: the plot die is rerolled and the note names `spy`. Spend `spy`'s Opportunist the same round (own roll): no button, the once-per-round use is shared. Move `ally` to 25 feet, or give `ally` a hostile disposition: no button. A character without Watchful Eye gets no button on an ally's die.
3. **Get 'Em Talking.** Target `guard` and use *Get 'Em Talking*. When the test succeeds against `guard`'s Spiritual defense, a prompt card offers to mark `guard`'s motivation as known. Apply it. A miss (or a total below Spiritual defense but above Physical) offers nothing, and nothing is offered twice for one card. Undo on the card removes the marker.
4. **Marker visible.** In the console: `game.modules.get('sargas-cosmere-automations').api.markers.has(game.actors.getName('spy'), 'motivation-known', canvas.tokens.placeables.find(t => t.name === 'guard').actor)` is `true`. End the scene (delete the combat or *End scene*): it turns `false`.
5. **Sleuth's Instincts.** With `guard` targeted and the marker set, roll a cognitive test (Intellect or Willpower skill, for example Deduction): the roll dialog is pre-set to advantage and the note says "Sleuth's Instincts". A Presence or Strength test has no advantage; a cognitive test against a character whose motivation is not known has none either; with two targets only when both are known.
6. **Close the Case.** Target `guard` and use *Close the Case*: advantage when the marker is set; disadvantage when it is not (note "Close the Case"). Other actions are not affected. The hit or miss of the card is judged against Cognitive defense (the talent's own defense).
7. **Gather Evidence.** In combat, with `guard` targeted, make a cognitive test that succeeds (an Intellect or Willpower test against a target, from an action with a skill test): a prompt offers Focused. Apply: `spy` becomes Focused and it ends at the end of their next turn. A failed test, a Strength test, or targeting yourself offers nothing. Out of combat the prompt applies nothing and says why.
8. **Modes.** Set Get 'Em Talking and Gather Evidence to **Auto**: the marker or Focused is applied without the card. **Off** for each: nothing happens.

**Expect:** each talent acts only on its own trigger and the Handbook item's own effects are never doubled.
**Known limits:** Get 'Em Talking's "raise the stakes" and Sleuth's lie detection stay narrative; Gather Evidence needs a test that has targets (an action with a skill test, or a skill test with a target selected); Watchful Eye needs tokens on the scene to measure distance. The action ids are assumed to equal the talent ids: if a prompt never appears, check the action used has `system.id` `get-em-talking` or `close-the-case`.
**Manual talents of this issue:** Baleful and Quick Analysis (README).
**Result:** [ ] pass  [ ] fail

## #31 Agent: Spy specialty

**Needs:** a player-owned character `spy` at level 6 (tier 2) with Opportunist, Sure Outcome, Collected and Mighty, in a started combat, with 5 or more focus; an NPC `guard` to attack; a weapon on `spy` (Strike) and an unarmed attack.
**Steps:**
1. **Collected.** Note Cognitive and Spiritual defense, then add Collected: each rises by 2 (an effect "Collected: Cognitive and Spiritual defense"). Physical defense is unchanged. Remove the talent: the effect goes. If the Handbook item ships its own defense effect, no second one appears.
2. **Mighty, hit.** Target `guard` and attack with the weapon (a 2-action attack makes the default easier to check). When it hits, a prompt card "Mighty" appears. Press *Apply*: a dialog asks for the number of actions used, starting from the action's cost (1 for a one-action attack). Enter 2: the damage card gains "+6" (1 + tier 2 = 3 per action), the total and the formula on the card update, a note says "Mighty: +6 damage added to this card", and the Apply damage buttons use the new total.
3. **Mighty, no.** A miss, a graze-only result, an attack that is not a weapon or unarmed attack (a surge or ability attack) and a card without damage offer nothing. Each attack is offered once even with several targets, and a card that already carries Mighty is not offered again. Press *Skip* instead: nothing changes. Enter 0 in the dialog: nothing is added and a notice says so.
4. **Mighty, crit and graze.** Apply a critical (the crit overlay) after Mighty: the extra damage is included once. The graze value on the card is not changed.
5. **Sure Outcome button.** Roll a test as `spy` with the plot die until it shows a complication or a blank face. Next to **Reroll plot die (Opportunist)** there is **Sure Outcome (2 focus)**. With an opportunity face, or with less than 2 focus, it is not shown.
6. **Sure Outcome.** Press it: a confirmation appears (Prompt mode). Confirm: focus drops by 2, the round use is spent (the reroll button is gone too), and the plot die is set: a complication becomes a blank 4, a blank becomes an opportunity. The card total follows and a note says so. Cancel the confirmation: nothing is spent.
7. **Round.** In the next round both buttons are back on new rolls.
8. **Auto.** Set *Sure Outcome* to **Auto**: no confirmation.

**Expect:** Mighty adds (1 + tier) damage per action to the damage card once; Sure Outcome costs 2 focus and one Opportunist use and improves the plot die.
**Check against the book:** the symbols of Sure Outcome did not survive in the text this was built from, so the module sets a complication to a 4 (blank) and a blank to an opportunity, never worse than before. If the printed talent differs, report it.
**Known limits:** whether a weapon or unarmed attack was used is read from the item (a weapon item, or the basic unarmed attack and the Agent unarmed actions); the default action count is the action's cost.
**Manual talents of this issue:** Cover Story, High Society Contacts, Mercurial Facade, Plausible Excuse (README). **Subtle Takedown** is manual: check in v13 that the Handbook action is set up as an Insight test against Cognitive defense; the on-hit effects are resolved at the table. (Its id is already in the module's list of Cognitive-defense talents, so the card's hit or miss is judged correctly.)
**Result:** [ ] pass  [ ] fail

## #32 Agent: Thief specialty

**Needs:** a player-owned character `thief` with Opportunist, Double Down, Cheap Shot and Surefooted, in a started combat with focus of 2 or more; an NPC `guard` in the same combat to attack.
**Steps:**
1. **Surefooted.** Note the walking rate, then add Surefooted: it rises by 10 (an effect "Surefooted: movement +10 feet", visible on the sheet's movement). Remove the talent: it goes. If the Handbook item already ships a movement effect, no second one appears. While Slowed the rate is still halved from the new base.
2. **Cheap Shot, hit.** Target `guard` and use *Cheap Shot* (Thievery against Cognitive defense). The card's hit or miss marks use Cognitive defense. On a hit a prompt card offers Stunned on `guard`. Apply: `guard` becomes Stunned and the condition ends at the end of `guard`'s next turn (check the effect's name, "(until round N)" is not shown for turn-end durations, so advance the turns). Undo on the card removes it.
3. **Cheap Shot, no.** A miss, a graze-only result and a different attack offer nothing. Out of combat the prompt applies nothing and says why. As a player, applying it to an NPC works (the write goes through the GM).
4. **Double Down button.** Roll a test as `thief` with the plot die. Press **Reroll plot die (Opportunist)**. A second button **Reroll again (Double Down)** now appears under the card (only for `thief`, only once, and not when the die was set by Sure Outcome instead of rerolled).
5. **Double Down result.** Press it (confirm in Prompt mode): the plot die is rerolled again and the note says so. If the new face is a complication, `thief` loses 2 focus (a notice says how much, never below 0). With an opportunity or blank face no focus is lost. Neither reroll button is left on the card.
6. **Round limit.** Double Down does not need the round's Opportunist use; the second round's first reroll needs the use again.
7. **Modes.** Set Cheap Shot to **Auto**: Stunned is applied without the card. Set Double Down to **Auto**: no confirmation. **Off**: nothing.

**Expect:** Cheap Shot stuns on a hit through the module's durations, Double Down allows exactly one extra reroll and charges the focus penalty on a complication, Surefooted adds 10 feet.
**Known limits:** stealing an item with Cheap Shot, and reducing falling or terrain damage with Surefooted, are left to the table. The attack must come from an action whose `system.id` is `cheap-shot`; if no prompt appears, check the id of the action the talent grants.
**Manual talents of this issue:** Fast Talker, Risky Behavior (raising the stakes is already in the roll dialog; its focus cost is paid by hand), Shadow Step, Trickster's Hand, Underworld Contacts (README).
**Result:** [ ] pass  [ ] fail

## #34 Envoy: Rousing Presence

**Needs:** a player-owned character `envoy` with Rousing Presence (add it from the Handbook compendium) and at least 6 focus; an ally token `ally` (friendly disposition) and a second one `friend`, in a started combat. Optional for steps 3 and 4: Practiced Oratory and Persuasion 2 on `envoy`, Instill Confidence.
**Steps:**
1. **Use it.** Target `ally` and use *Rousing Presence*. A prompt card offers Determined for `ally` through the end of the scene. Apply: `ally` gets Determined (the effect name says it lasts to the scene end), the existing Determined button then shows on `ally`'s failed tests. Undo removes the condition.
2. **Scene end.** End the scene (*End scene* button, or delete the combat): the Determined from this talent is gone. A Determined from another source is not touched.
3. **No target.** Use it with nothing targeted: the card says so, and Apply asks which allies to pick (up to 1, or 1 + Persuasion ranks with Practiced Oratory).
4. **Extra targets.** With Practiced Oratory, target `ally` and `friend` and use it: the card costs 1 focus. Apply: focus drops by 1 and both are Determined. Without Practiced Oratory only the first target counts and a notice says how many were left out.
5. **Instill Confidence.** With the talent, Apply first asks Determined or Focused; Focused also lasts to the scene end.
6. **Riders.** The module hook `sargas-cosmere-automations.rousingPresence` fires after Apply (`api.registry` features can use the hook key `rousingPresence`). In the console: `Hooks.on('sargas-cosmere-automations.rousingPresence', console.log)`, then Apply: it logs `{ actor, targets, condition, source }`.
7. **Modes.** *Auto* applies without the card, *Off* does nothing.

**Expect:** Determined (or Focused) on each chosen ally until the scene ends; focus is charged only for extra targets.
**Known limits:** the action id is assumed to equal the talent id (`rousing-presence`); if no prompt appears, check the id of the action the talent grants and run the Handbook ID check. Choosing the ally is by targeting a token (or the picker); "can influence" is left to the table.
**Result:** [ ] pass  [ ] fail

## #35 Envoy: Diplomat specialty

**Needs:** a player-owned character `envoy` with Rousing Presence, Steadfast Challenge, Calm Appeal, Peaceful Solution, Practiced Oratory, Well Dressed and Collected (add them from the Handbook compendium), Discipline 3 and Persuasion 2, at least 6 focus; an ally token `ally` (friendly) and two hostile NPCs `guard` (rival) and `captain` (boss), all in a started combat. Scene units must be feet.
**Steps:**
1. **Steadfast Challenge, hit.** Target `guard` and use *Steadfast Challenge* (the item spends 1 focus). The card's hit or miss uses Spiritual defense. On a hit a prompt offers Disoriented. Apply: `guard` is Disoriented through the end of its next turn and is marked. Have `guard` attack `envoy` in that window: the attack dialog is pre-set to disadvantage and the note says "Steadfast Challenge". After `guard`'s next turn ends, the condition and the disadvantage are gone. An attack by `guard` on `ally` is not affected. Undo on the card removes both. Out of combat the prompt applies nothing and says why.
2. **Steadfast Challenge, several targets.** Target `guard`, `captain` and `ally`; use it. Practiced Oratory offers to charge 1 focus for each extra target (up to Persuasion ranks, 2 here); with a fourth target a notice says it is not covered.
3. **Calm Appeal, pacify.** After step 1 is applied, a second prompt offers to pacify `guard` for 1 focus. Apply: focus drops by 1 and `game.modules.get('sargas-cosmere-automations').api.markers.targets(game.actors.getName('envoy'), 'pacified')` lists `guard`. Undo removes the marker and refunds the focus. With 0 focus the card fails and nothing is marked.
4. **Calm Appeal, resisted.** On a *miss* of Steadfast Challenge a prompt offers to drain `guard`'s focus by 3 (Discipline ranks), never below 0.
5. **Scene end.** End the scene: the pacified marker is gone.
6. **Peaceful Solution.** Pacify `guard` and then `captain`: when the last non-minion enemy is pacified a chat notice appears for the owner and the GM. Nothing appears while one non-minion enemy is not pacified, and minions are not counted.
7. **Well Dressed.** Open `envoy`'s sheet: a shirt button in the window header opens *Outfit*. Without Presentable armor and without the *fashionable clothing* box, a Persuasion test has no advantage. Tick the box (or equip armor whose Presentable trait is active): the first Deception, Leadership or Persuasion test of the scene is pre-set to advantage (note "Well Dressed"); the next one is not. Other skills never get it. A cancelled roll dialog does not use it up. End the scene: it is back. Unequipping the armor (or unticking the box) removes the advantage.
8. **Collected.** Cognitive and Spiritual defense are +2 each (shared with the Agent path, no second effect when the Handbook item has one).
9. **Modes.** Set Steadfast Challenge, Calm Appeal and Practiced Oratory to **Auto**: effects apply without the card. **Off**: nothing happens.

**Expect:** each talent acts only on its own trigger; Disoriented is the module's timed condition.
**Known limits:** a pacified character does not stop being pacified when attacked: clear the marker by hand (`api.markers.clear`). The action id is assumed to equal the talent id (`steadfast-challenge`): if no prompt appears, check the id of the action the talent grants.
**Manual talents of this issue:** Withering Retort, High Society Contacts (README).
**Result:** [ ] pass  [ ] fail

## #36 Envoy: Faithful specialty

**Needs:** a player-owned character `envoy` at level 6 (tier 2) with Rousing Presence, Composed, Customary Garb, Applied Motivation, Galvanize, Devoted Presence, Stalwart Presence, Inspired Zeal and Sage Counsel (add them from the Handbook compendium), Lore 3, Discipline 3, at least 6 focus; two allies `ally` and `friend` (player characters or friendly tokens, with some focus missing), all in a started combat. Give `ally` Prone and Slowed for step 4.
**Steps:**
1. **Composed.** Note `envoy`'s maximum and current focus, then add Composed: both rise by the tier (2). An effect "Composed: maximum focus" is on the character. At the next tier both rise again. If the Handbook item already ships a focus effect, no second one appears.
2. **Customary Garb.** Open the sheet and press the shirt button in the window header (*Outfit*). Tick *clothing that suits their station*: Physical and Spiritual defense each rise by 2 (an effect "Customary Garb: Physical and Spiritual defense"); Cognitive does not. Untick it: the effect goes within a moment. Equipping armor whose Presentable trait is active does the same; unequipping it removes the effect. The *fashionable clothing* box does not count here (it is for Well Dressed).
3. **Applied Motivation.** After a rider below restores focus to another character, that character recovers more by half of `envoy`'s Lore ranks, rounded up (Lore 3 gives +2). `envoy`'s own focus is never increased by it. Set the feature to **Off**: the bonus is gone.
4. **Devoted Presence.** Target `ally` and use *Rousing Presence*, apply it. A second prompt offers to lift Prone, Slowed, Stunned and Surprised from `ally` for 1 focus per target that has any of them. Apply: those conditions go, other conditions stay, focus drops by 1. With nothing to lift, no prompt appears.
5. **Stalwart Presence.** The same Rousing Presence also offers +2 to one defense for 1 focus per target. Apply: a dialog asks which defense, then `ally` gets an effect "Stalwart Presence: ... defense +2". It is removed when the next round ends (advance the combat two round changes after applying: it should be gone as the second new round begins). Undo removes it and refunds the focus. Out of combat nothing is applied and a notice says why.
6. **Galvanize.** Target `ally` and use *Galvanize*. A prompt offers to roll `ally`'s recovery die for focus. Apply: the die is rolled in chat and `ally` gains that much focus (plus Applied Motivation), never above their maximum, and a notice says how much. With nothing targeted, Apply asks which ally.
7. **Inspired Zeal.** Give `ally` Determined and let them fail a test, then press *Add Opportunity (Determined)* on the card. `envoy`'s player gets a prompt (once per card): Apply opens a picker for up to 3 other allies (not `ally`); each ticked ally recovers 1 focus (plus Applied Motivation).
8. **Sage Counsel.** Target `ally` and use *Aid* as `envoy`: a prompt offers Rousing Presence on `ally` for 1 focus. Apply: `ally` becomes Determined and focus drops by 1; Devoted and Stalwart then offer their riders as in steps 4 and 5. Another action, or an Aid with no other ally targeted, offers nothing.
9. **Modes.** Set Devoted Presence and Stalwart Presence to **Auto** (they apply without the card, but Stalwart still asks which defense), **Off** for each: nothing happens.

**Expect:** focus is only ever charged for riders that were applied, and recovery never overfills.
**Known limits:** Stalwart Presence is charged 1 focus per target of the Rousing Presence (the talent speaks of one target). "Allies you can influence" and "can sense" are left to the table: the pickers list the scene's allies. The bonus from Customary Garb follows the outfit toggle, which the module cannot check against what the sheet shows. Aid is matched by the action id `aid`.
**Shared talents:** Composed and Customary Garb are done here for every path that offers them; Collected and High Society Contacts were done with the Agent path.
**Result:** [ ] pass  [ ] fail

## #37 Envoy: Mentor specialty

**Needs:** a player-owned character `envoy` with Rousing Presence, Instill Confidence, Lessons in Patience, Rallying Shout, Practical Demonstration, Sound Advice, Guiding Oration and Mighty (add them from the Handbook compendium), Leadership 3, at least 6 focus; allies `ally` and `friend` (friendly tokens, `friend` more than 10 feet from the enemy, `ally` within 10 feet) and a hostile NPC `guard`, in a started combat. Scene units must be feet.
**Steps:**
1. **Instill Confidence.** Target `ally`, use *Rousing Presence* and Apply: a dialog asks Determined or Focused. Choosing Focused makes `ally` Focused through the end of the scene. Without the talent no question is asked.
2. **Lessons in Patience.** After a Rousing Presence is applied, `ally` recovers 1 focus (a short card, applied automatically; Applied Motivation adds to it when the Envoy has it). With the feature on **Prompt** a card asks first.
3. **Rallying Shout.** Make `ally` Unconscious at 0 health, target them and use Rousing Presence: after Apply a second prompt offers to wake them. Apply: Unconscious is gone, their recovery die is rolled in chat and they heal that plus 3 (Leadership ranks). An Unconscious ally with health left is only woken. A conscious target offers nothing.
4. **Practical Demonstration.** Hit `guard` with an attack, or succeed on a Gain Advantage test against `guard` (target it): a prompt offers a Rousing Presence with no action cost and no focus. Apply: a picker asks which ally, then the Rousing Presence applies as in the Rousing Presence section. A miss offers nothing; each card is offered once. Gain Advantage must have a target for the module to see its result.
5. **Sound Advice.** As `envoy`'s player, with `envoy` selected or set as your character, have `ally` roll a skill test: a **Sound Advice for Ally (1 focus)** button appears on the card for `envoy` only (no button on `envoy`'s own tests, none with 0 focus, none on a test against targets that clearly succeeded). Press it: a prompt offers Rousing Presence on `ally` for 1 focus; Apply charges the focus and applies it. The button works once per card.
6. **Guiding Oration.** Succeed on a Gain Advantage test against `guard`: a prompt offers to guide an ally. Apply: a dialog lists the allies within 10 feet of `guard` (not `friend`, not `envoy`); pick `ally`. `ally`'s next test with `guard` targeted is pre-set to advantage (note "Guiding Oration") and the marker is spent by that test (a second test has no advantage). If `ally` does not roll before the end of their next turn, the marker is gone. Undo on the card removes it.
7. **Mighty.** Shared with the Agent path (see #31): hit with a weapon attack and the Mighty prompt appears for `envoy` too.
8. **Modes.** Set Guiding Oration, Practical Demonstration and Sound Advice to **Auto**: the offers apply without a card (the pickers still ask). **Off**: nothing happens. The always-on entry *Guiding Oration: the marked ally's advantage* can be switched off on its own.

**Expect:** each trigger fires once per card; focus is only charged for what was applied.
**Known limits:** "can influence" and distance for Sound Advice are left to the table (any ally of the roller with a button); Guiding Oration measures 10 feet between tokens on the scene; Gain Advantage results are seen only when the roll has a target. The marker is spent by the next test with `guard` targeted, whichever skill it uses. Foresight is manual.
**Manual talents of this issue:** Foresight (README). Mighty was done with the Agent path.
**Result:** [ ] pass  [ ] fail

## #38 Hunter building blocks: companion link, tests against a target

**Needs:** a player-owned character `hunter` with Animal Bond (add it from the Handbook compendium), an NPC `wolf` with a token on the scene, a second NPC `guard`, and a player-owned `envoy` with Steadfast Challenge in a started combat.
**Steps:**
1. **Companion link.** Open `hunter`'s sheet: a paw button in the window header opens *Companion*. With nothing targeted it only says to target the companion. Target `wolf`'s token and press it again: choose *Link wolf as the companion* and confirm. Console: `game.modules.get('sargas-cosmere-automations').api.companion.get(game.actors.getName('hunter'))` returns the wolf; `api.companion.ownersOf(wolf)` returns the hunter; `api.companion.within(hunter, 10)` is `true` with the two tokens 10 feet apart or less (center to center) and `false` farther away. Open the dialog again: *End the link* removes it. The button only shows on sheets of characters that own Animal Bond.
2. **Disadvantage on every test.** Use Steadfast Challenge with `envoy` against `guard` until it lands (Disoriented is applied). Have `guard` roll a skill test (not an attack) with `envoy`'s token targeted: the roll dialog is pre-set to disadvantage, with the note "Steadfast Challenge". An attack at `envoy` does the same. A test with another token targeted, or none, has no disadvantage. When the effect ends (end of `guard`'s next turn) the disadvantage is gone.

**Expect:** the link survives a reload and a re-render of the sheet.
**Known limits:** distances are measured between the first token of each actor on the current scene; a companion without a token is never "near".
**Result:** [ ] pass  [ ] fail

## #39 Hunter key talent: Seek Quarry

**Needs:** a player-owned character `hunter` with Seek Quarry (add it from the Handbook compendium) and a melee or ranged weapon, two NPCs `wolf` and `boar` with tokens, in a started combat.
**Steps:**
1. **Set from the action.** Target `wolf` and use *Seek Quarry*. A prompt offers to make `wolf` the quarry: Apply. Console: `game.modules.get('sargas-cosmere-automations').api.quarry.get(game.actors.getName('hunter'))` returns the wolf. With nothing targeted a notice asks for a target. Undo on the card removes it again (or brings back the earlier quarry).
2. **Set from the sheet.** Open `hunter`'s sheet: a crosshair button in the window header opens *Quarry*. With `boar` targeted choose *Make boar the quarry*: the wolf is released and the boar is the quarry (`api.quarry.get` shows it). The same dialog ends the pursuit. The button only shows on sheets of characters that own Seek Quarry.
3. **Attacks.** With the quarry targeted, `hunter` attacks: the dialog is pre-set to advantage (note "Seek Quarry"). With another token targeted, or none, there is no advantage.
4. **Gain Advantage and finding it.** With the quarry targeted, a Gain Advantage test, and Perception, Survival, Insight or Deduction tests, are pre-set to advantage. A Persuasion test is not.
5. **Persistence.** The quarry survives a reload and the end of the scene. It stays until ended or replaced.
6. **Mode.** Set the feature to **Off**: no advantage (the sheet button stays).

**Expect:** the advantage shows only while the quarry is among your targets.
**Known limits:** "tests to find or study" is read as Perception, Survival, Insight and Deduction tests plus Gain Advantage; other skills never get it. The talent's own item may not offer a *Use* button; the sheet button always works. The Handbook says choosing takes a minute of preparation: that is not enforced.
**Result:** [ ] pass  [ ] fail

## #40 Hunter: Archer specialty

**Needs:** a player-owned character `hunter` at level 6 (tier 2) with Seek Quarry, Tagging Shot, Backstep, Combat Training, Sharp Eye, Steady Aim and Hardy (add them from the Handbook compendium), Perception 3, a longbow (ranged, equipped, range set) and a sword (melee), at least 5 focus; an NPC `wolf` with a token, all in a started combat.
**Steps:**
1. **Tagging Shot.** Target `wolf` and use *Tagging Shot* (the action may need a manual Strike). On a hit or a graze, a card (applied automatically) makes `wolf` the quarry (`api.quarry.get`). A miss does nothing. Undo removes it.
2. **Backstep.** Make a Strike with the longbow at `wolf`: a prompt offers the Disengage for 2 focus (once per attack, whatever the result). Apply: focus drops by 2 and a chat note says `hunter` slips back. A sword attack offers nothing; with under 2 focus nothing is offered. Undo gives the focus back.
3. **Combat Training.** Miss with a weapon attack, then switch the damage card to *Graze* and apply it to `wolf`: a card says this graze costs no focus. In **Auto** it only records the use (nothing in the system charges focus for a graze, so there is nothing to refund) and a second graze the same round gets no card; in **Prompt** the card offers to give 1 focus back, which you press if you paid it by hand. The use returns at the next round. Undo gives it back.
4. **Sharp Eye.** Use *Sharp Eye* with `wolf` targeted (a Perception test against Cognitive defense). On a hit a prompt asks what to learn: lowest attribute, lowest defense, or whether health, focus or Investiture is under half. Apply: a dialog asks the choice and the answer is whispered to you only (the sheet's numbers should agree). A miss offers nothing.
5. **Steady Aim.** Use *Steady Aim*: a prompt starts it, a chat note lists the equipped ranged weapons with ranges half again as long (30/60 becomes 45/90), and it ends with the turn (end the turn: it is over). With it running, a ranged hit offers +3 damage (the Perception ranks) once per card; Apply adds it to the damage card with a note. A melee hit or a miss offers nothing, and neither does a hit after the turn ended.
6. **Hardy.** Shared with the Agent path: maximum health rises by 6 at level 6 (see #29).
7. **Modes.** Set Tagging Shot and Steady Aim to **Auto**/**Off** and check they follow.

**Expect:** each talent reacts to its own action or to weapon attacks only.
**Known limits:** weapon ranges are not changed on the weapon: only a chat note shows the new ones. Movement from Tagging Shot is left to the player. "Ranged" is read from the weapon's attack type. Sharp Eye is matched by its action id (`sharp-eye`) and tests Cognitive defense through the module's talent list; the hit/miss of the Perception test depends on that.
**Manual talents of this issue:** Exploit Weakness, Unrelenting Salvo (README). Hardy was done with the Agent path.
**Result:** [ ] pass  [ ] fail

## #41 Hunter: Assassin specialty

**Needs:** a player-owned character `hunter` at level 6 (tier 2) with Seek Quarry, Cold Eyes, Fatal Thrust, Shadowing, Startling Blow, Swift Strikes and Mighty (add them from the Handbook compendium), a dagger with the Discreet trait active and a sword without it (both equipped), at least 5 focus; NPCs `wolf` and `boar` (hostile) with tokens and `ally` (friendly), all in a started combat. Make `wolf` the quarry.
**Steps:**
1. **Cold Eyes.** Apply enough damage to take `wolf` (the quarry) to 0 health: a prompt appears for `hunter`'s player. Apply: focus rises by 1 and a dialog lists the standing enemies on the scene (`boar`, not `ally`, not `wolf`) plus "No new quarry". Choose `boar`: it becomes the quarry (`api.quarry.get`). Undo takes the focus back and restores the old quarry. Damage that does not reach 0, or to a non-quarry, offers nothing.
2. **Fatal Thrust, advantages.** With the dagger, the test of *Fatal Thrust* is pre-set to advantage with the note "Fatal Thrust (Discreet weapon)". Two advantages count as two sources, so one disadvantage on the same test still leaves it at advantage. With only the sword equipped there is no advantage from the talent.
3. **Fatal Thrust, damage.** Hit with it: a prompt offers 4d4 (tier 2; 6d4 at tier 3, 8d4 at 4, 10d4 at 5). Apply: the dice are rolled into the damage card's formula and total, and a note says how many dice show their highest face and how much that takes off the injury roll (2 each). If the action's own damage formula already contains the dice, nothing is added but the note still appears. A miss or another attack offers nothing; the card is offered once.
4. **Shadowing.** Target `wolf` (the quarry) and roll Stealth: pre-set to advantage (note "Shadowing"). A Stealth test against `boar`, or with no target, gets nothing. Have `wolf` roll a Perception test with `hunter`'s token targeted: it is pre-set to disadvantage (note "Shadowing"); the same roll by `boar` is not, and neither is another skill by `wolf`.
5. **Startling Blow.** Hit or graze `boar` with *Startling Blow* (Cognitive defense): a prompt offers Surprised on `boar`. Apply: `boar` becomes Surprised (the Surprised condition's own rules apply). Undo removes it if the module added it. A miss offers nothing.
6. **Swift Strikes.** Make a Strike with the dagger: a button *Swift Strikes (1 focus)* appears on that card, only for `hunter`'s player and only on the latest Strike card. Press it: focus drops by 1 and the dagger Strike action is used again (its own roll dialog). The same weapon cannot be used a second time this turn (no button); the sword still can. Next turn the dagger is available again. With no focus no button appears. Cancelling the Strike's dialog gives the focus back.
7. **Mighty.** Shared with the Agent path (see #31).
8. **Modes.** Cold Eyes, Fatal Thrust, Startling Blow and Swift Strikes default to **Prompt**; Shadowing to **Auto**. Set Shadowing to **Off**: no advantage and no disadvantage.

**Expect:** nothing happens for characters without the talent or for the wrong action.
**Known limits:** "Discreet" is read from the weapon the Strike belongs to, or any equipped weapon for the talent's own action. Fatal Thrust's other conditions (light weapon, a target who is Surprised or cannot sense you) and the size limit of Startling Blow are left to the table. Shadowing's 3-focus option to take a new quarry needs cover to be judged, so it is not automated. The Surprised from Startling Blow lasts as the Surprised condition does, not "until the end of your next turn". Swift Strikes counts one second Strike per weapon each turn (the book speaks of hands).
**Manual talents of this issue:** Killing Edge, Sidestep (README). Mighty was done with the Agent path.
**Result:** [ ] pass  [ ] fail

## #42 Hunter: Tracker specialty

**Needs:** a player-owned character `hunter` at level 6 (tier 2) with Seek Quarry, Animal Bond, Protective Bond, Feral Connection, Hunter's Edge, Pack Hunting and Surefooted (add them from the Handbook compendium), Survival 3, at least 4 focus; an animal companion NPC `wolf`, a friendly `ally`, an ally `friend` who rolls attacks, and a hostile `boar`, all with tokens on a scene whose units are feet, in a started combat. Link `wolf` to `hunter` first (see #38) and make `boar` the quarry (see #39).
**Steps:**
1. **Animal Bond.** With `wolf`'s token within 10 feet of `hunter`'s, `hunter`'s sheet shows Physical, Cognitive and Spiritual defense each +1 (an effect "Animal Bond: defenses"). Drag `wolf` farther than 10 feet: within a moment the effect is gone. Drag it back: it returns. Unlink the companion: gone. If the Handbook item already ships the same defense changes, no second effect appears.
2. **Track.** Give `wolf` an action whose id is `track` (the animal companion stat block's Track), target `boar` and use it as `wolf`: a card (applied automatically) makes `boar` the quarry for `hunter`. With nothing targeted a notice says so. Another character's Track does nothing.
3. **Protective Bond.** Use *Protective Bond* as `hunter` (the player gets the prompt): Apply opens a picker of allies within 30 feet (`ally`, `friend`; not `wolf`). Choose `ally`. While `wolf` is still beside `hunter` nothing changes. Move `wolf` next to `ally` (within 5 feet, center to center): `hunter` loses the Animal Bond effect and `ally` gains "Animal Bond (guarded): defenses". Move `wolf` away from `ally`: it reverses. Using the talent again offers *End the assignment*. End the scene: the assignment is gone. Undo on the card ends it too.
4. **Feral Connection.** `wolf` gets an effect "Feral Connection: health and defenses": maximum health +10 (5 per tier, current health rises by the same amount as the system does for a maximum bonus) and all three defenses +2. Raising `hunter`'s level to tier 3 makes the health bonus 15. `wolf`'s skill tests get +3 (the Survival ranks, note "Feral Connection"); other actors' tests do not.
5. **Hunter's Edge.** With `boar` as the quarry, have `wolf` roll a test or attack with `boar` targeted: advantage (note "Hunter's Edge"). Targeting another token gives none; neither does a different Hunter's companion.
6. **Pack Hunting.** As `hunter`'s player (character set or token controlled), have `friend` attack `boar` (the quarry) with a target: two buttons appear under the card for `hunter` only: *Pack Hunting: +3 to Friend's attack (1 focus)* and *+3 to Friend's damage*. Press one: focus drops by 1 and the total of the attack roll (or of the damage) rises by 3, with a note on the card. The other button then fails with a notice (once per card) and charges nothing. No buttons appear for an attack on someone else, for `hunter`'s own attack, with 0 focus, or with no Survival ranks. A d20 test that is not an attack offers only the attack button.
7. **Surefooted.** Shared with the Agent path (see #32): movement +10.
8. **Modes.** Animal Bond, Feral Connection and Hunter's Edge default to **Auto**; set one to **Off** and its effect or advantage goes. Protective Bond and Pack Hunting default to **Prompt**.

**Expect:** the bonuses follow the tokens and the quarry without a reload.
**Known limits:** "within 10 feet" and "within reach" are center-to-center distances of the first token of each actor on the current scene (reach is taken as 5 feet). "You can sense them" and "line of effect" are not checked. Pack Hunting changes the attack total on the card but the hit or miss already reported to other talents is not recomputed. The companion link and the quarry are chosen on the sheet buttons; the talents' own items need not have an action. Deadly Trap and Experienced Trapper are manual, so Hunter's Edge does not touch trap damage. The Protective Bond assignment has no check that the companion really moved: it follows the tokens.
**Manual talents of this issue:** Deadly Trap, Experienced Trapper (README). Surefooted was done with the Agent path.
**Result:** [ ] pass  [ ] fail

## #43 and #44 Leader building block and key talent: command die, Decisive Command

**Needs:** a player-owned character `leader` with Decisive Command (add it from the Handbook compendium) and 3 focus, a player-owned `ally` and a second friendly `friend`, a hostile `guard`, all with tokens (friendly disposition for the first three) on a scene whose units are feet, in a started combat. Optional: Authority on `leader` for step 5.
**Steps:**
1. **Give a die.** As `leader`'s player, target `ally` (within 20 feet) and use *Decisive Command* (the system charges 1 focus). The card applies by itself (Auto) and a card says so. Console: `game.modules.get('sargas-cosmere-automations').api.commandDie.held(game.actors.getName('ally'))` lists one die of size 4 from `leader`. Targeting nobody (or someone farther than 20 feet or hostile) opens a picker of allies within 20 feet instead. Undo on the card removes the die again.
2. **Add the die.** As `ally`'s player, roll any skill test: the new card has a button *Add command die (d4 from leader)*. Press it: a d4 is rolled, the d20 roll's total on the card rises by it, and a note says so. The button works once; a second test shows nothing (the die is spent).
3. **Limits.** Roll before the die was given (an older card): no button. Let the end of `ally`'s next turn pass without rolling: the die is gone. With no combat the die lasts to the end of the scene. A second Decisive Command on the same ally replaces the first.
4. **Attacks.** Roll an attack with the die: the total on the card rises (the hit or miss already reported to other talents is not recomputed).
5. **Authority.** With Authority on `leader` (see #46), target `ally` and `friend`, one 35 feet away: both get a die and the reach is 40 feet. Without Authority only one target is used and a notice says the other was skipped.
6. **Modes.** Set the feature to **Prompt**: a card asks first. **Off**: nothing happens.

**Expect:** the die size is d4, plus one step for each of Demonstrative, Confident and Shrewd Command the Leader has switched on (see #45 to #47).
**Known limits:** the die is added to the d20 roll after the test was rolled (the module cannot add it before). "Can influence" is read as an ally on the scene; the reach is measured between tokens (center to center).
**Result:** [ ] pass  [ ] fail

## #45 Leader: Champion specialty

**Needs:** a player-owned character `leader` at level 6 (tier 2) with Decisive Command, Combat Coordination, Demonstrative Command, Hardy, Mighty, Resilient Hero, Resolute Stand and Valiant Intervention (add them from the Handbook compendium), Athletics 3 and Leadership 2, 4 focus and a weapon; a friendly `ally`, a hostile `guard` and a second hostile `thug`, all with tokens on a scene whose units are feet, in a started combat.
**Steps:**
1. **Combat Coordination.** Make a Strike with `leader` against `guard`. On a hit a prompt offers Decisive Command for 1 focus (a miss offers it for no focus, a graze nothing). Apply: a picker lists allies within 20 feet; choose `ally`. Focus drops by 1 after a hit and `ally` holds a command die (see #44). The offer comes once per card. Undo gives the focus back and takes the die. With no focus nothing is offered after a hit.
2. **Demonstrative Command.** The die `leader` gives is now a d6. On `leader`'s own Athletics, Agility or Leadership test card a button *Add your command die (d6, 1 focus)* appears (not on other skills): press it, focus drops by 1, a d6 is added to the d20 roll with a note. It works once per card.
3. **Resilient Hero, Prompt (default).** Take `leader` to 0 health with one damage application: a prompt appears. Apply: health becomes 3 (the Athletics modifier), Unconscious is removed if it was applied. A second time in the scene the prompt is not offered (and Apply refuses). Undo sets health back to 0 and gives the use back.
4. **Resilient Hero, Auto.** Set it to **Auto**. Apply damage that would take `leader` to 0 (for example 9 damage at 6 health): health ends at 3 and a chat note says so, with no Unconscious prompt. Damage that does not reach 0 changes nothing. Once per scene (end the scene to reset).
5. **Valiant Intervention.** Target `guard` and use *Valiant Intervention* (the test is Athletics against Spiritual defense). On a hit a prompt offers a marker. Apply: `guard` has disadvantage on tests that target `leader`'s allies (roll `guard`'s attack at `ally`: the dialog is pre-set to disadvantage, note "Valiant Intervention"). Tests against `leader` or nobody are unaffected. At the end of `guard`'s next turn the marker is gone. A miss offers nothing. Undo clears it.
6. **Resolute Stand.** Target `guard` and `thug` together and use *Valiant Intervention*: a card charges 1 focus for the extra target (up to 2, the Leadership ranks). After a hit a second card posts a chat note that the target makes no Reactive Strikes against `leader`'s allies.
7. **Hardy, Mighty.** Shared with the Agent path (see #29 and #31): maximum health rises by 6 at level 6; hitting with a weapon attack offers the Mighty damage.
8. **Modes.** Combat Coordination, Valiant Intervention and Resolute Stand default to **Prompt**, Resilient Hero to **Prompt** (Auto changes the damage in place). **Off**: nothing happens. The always-on entry *Valiant Intervention: the marked enemy's disadvantage* can be switched off alone.

**Expect:** each trigger fires once per card; focus is only charged for what was applied.
**Known limits:** a target's choice to resist the influence of Valiant Intervention (which gives the Leader an advantage) is not an event the module sees; claim that advantage by hand. The Athletics test of Valiant Intervention is matched by its action id (`valiant-intervention`) and uses Spiritual defense through the module's talent list. The 10 feet of movement is the player's. Resilient Hero has no way to be a reaction here: in Prompt mode the damage lands first and the card puts health back. In Auto mode, damage that reaches 0 in two instances applied separately is judged one at a time.
**Manual talents of this issue:** Imposing Posture (README). Hardy and Mighty were done with the Agent path.
**Result:** [ ] pass  [ ] fail

## #46 Leader: Officer specialty

**Needs:** a player-owned character `leader` at level 6 (tier 2) with Decisive Command, Authority, Composed, Confident Command, Customary Garb, Relentless March and Synchronized Assault (add them from the Handbook compendium; also Demonstrative Command for step 2), Leadership 3, 4 focus; friendly `ally` (25 feet away), `friend` (35 feet away) and `near` (10 feet away), a hostile `guard`, all with tokens on a scene whose units are feet, in a started combat.
**Steps:**
1. **Authority.** Target `ally` and `friend` and use *Decisive Command*: both are within 40 feet, so a card gives both a die (without Authority only a target within 20 feet would be used). Switch Authority to **Off**: the same use skips them with a notice and the picker only offers allies within 20 feet.
2. **Confident Command.** With it (and Demonstrative Command) the die `leader` gives is a d8. On `leader`'s own Intimidation, Leadership or Persuasion test card a button *Add your command die (d8, 1 focus)* appears; not on Deception. It costs 1 focus and adds the roll to the d20 with a note, once per card.
3. **Relentless March.** After Decisive Command lands on `ally`, a second prompt offers +10 feet of movement. Apply: `ally` gets an effect "Relentless March: +10 feet of movement" (their sheet's walking rate rises by 10) and a chat note says Exhausted, Slowed and Surprised do not hold them back. The effect ends with the end of `ally`'s next turn (or the scene without a combat). Undo removes it.
4. **Synchronized Assault.** Target `guard` and use *Synchronized Assault* (a Leadership test against Cognitive defense). On a hit a prompt offers to name allies; Apply: a picker lets you tick up to 6 (Leadership ranks 3, doubled by Authority). On a miss the picker allows 2. A chat note names who strikes `guard` on their next turn. The extra Strike itself is the table's. The offer comes once per card and target; a graze offers nothing.
5. **Composed, Customary Garb.** Shared with the Envoy path (see #36): maximum focus rises by 2 (tier); with Presentable armor on, Physical and Spiritual defense are +2.
6. **Modes.** Authority and Confident Command have no prompt of their own: **Off** removes the doubling or the extra step and own-die button. Relentless March and Synchronized Assault default to **Prompt**.

**Expect:** the command die size matches the talents on (d4 + 1 per Demonstrative, Confident, Shrewd).
**Known limits:** Relentless March adds walking movement only; ignoring Exhausted, Slowed and Surprised is stated in the chat note but not enforced by the module (remove those conditions by hand if they bite). The extra Strike of Synchronized Assault is not tracked. The Handbook asks for a title over at least five people for Authority: that prerequisite is the table's. Synchronized Assault is matched by its action id (`synchronized-assault`) and tests Cognitive defense through the module's talent list.
**Manual talents of this issue:** Through the Fray, Well Supplied (README). Composed and Customary Garb were done with the Envoy path.
**Result:** [ ] pass  [ ] fail

## #47 Leader: Politico specialty

**Needs:** a player-owned character `leader` at level 6 (tier 2) with Decisive Command, Cutthroat Tactics, Shrewd Command, Tactical Ploy, Well Dressed and Baleful (add them from the Handbook compendium), Deception 2, 4 focus, an outfit that counts as fashionable; a player-owned `ally`, a hostile `guard`, with tokens, in a started combat.
**Steps:**
1. **Shrewd Command.** The die `leader` gives is a d6. On `leader`'s own Deception, Insight or Leadership test card a button *Add your command die (d6, 1 focus)* appears (not on Athletics): it costs 1 focus and adds the roll to the d20 with a note, once per card.
2. **Cutthroat Tactics.** Give `ally` a die with Decisive Command. As `ally`, roll a test and raise the stakes (the roll dialog's option) so the card has a plot die: next to *Add command die* a second button *Raised the stakes instead of leader's die* appears. Press it with a complication showing on the plot die (a 1 or 2): a prompt for `leader` offers 1 focus (Apply: focus rises by 1, up to the maximum). With a blank or opportunity face nothing is offered. Either way the die is spent and the card remembers it. A card without a plot die shows no second button, and neither does an ally of a Leader without the talent.
3. **Tactical Ploy.** Target `guard` and use *Tactical Ploy* (a Deception test against Cognitive defense). On a hit a prompt offers to mark `guard`. Apply: a chat note says `guard` loses a reaction (spend it by hand), and `guard`'s next test with an Intellect, Willpower, Awareness or Presence skill is pre-set to disadvantage (note "Tactical Ploy"); that roll spends the marker, so a second test has none. A Strength or Speed test is not affected and does not spend it. A miss offers nothing. Undo clears the marker.
4. **Well Dressed.** Shared with the Envoy path (see #35): once per scene, the earliest Deception, Leadership or Persuasion test gets advantage while dressed for it.
5. **Modes.** Cutthroat Tactics, Shrewd Command and Tactical Ploy default to **Prompt**. **Off** on Shrewd Command removes the die step and the own-die button; **Off** on Cutthroat removes the second button. The always-on entry *Tactical Ploy: the marked enemy's disadvantage* can be switched off alone.

**Expect:** the plot die shown on the card decides whether Cutthroat Tactics offers the focus.
**Known limits:** raising the stakes happens in the roll dialog before the roll; the button only records that the ally did so instead of using the die, and it cannot check that the stakes were raised beyond a plot die being on the card. The lost reaction of Tactical Ploy is a note only. The advantage the Leader gains when the target resists (Tactical Ploy) is not an event the module sees; claim it by hand. Tactical Ploy is matched by its action id (`tactical-ploy`) and tests Cognitive defense through the module's talent list; the disadvantage marker lasts to the end of the scene if unused.
**Manual talents of this issue:** Baleful (shared, README), Grand Deception, Rumormonger, Set at Odds (README). Well Dressed was done with the Envoy path.
**Result:** [ ] pass  [ ] fail

## #49 Scholar key talent: Erudition

**Needs:** a player-owned character `scholar` with Erudition, Deep Study, Mind and Body and Emotional Intelligence (add them from the Handbook compendium, Erudition first). Erudition's picks start from the system's own dialog (the Erudition action on the sheet).
**Steps:**
1. **Pick limits.** Open the Erudition action's dialog (it shows the skills and expertises you may pick). With only Erudition: two cognitive skills and one expertise. Add *Deep Study*: reopen it, now four skills and two expertises. Add *Mind and Body*: one more skill, and physical skills (Athletics, Agility, ...) appear. Add *Emotional Intelligence*: one more skill, and spiritual skills appear. Surge skills never appear. Delete *Deep Study*: the counts drop by two skills and one expertise and picks beyond the new limit are cleared.
2. **Reload.** Reload the page: the limits are the same (nothing doubles). Console check: `game.actors.getName('scholar').getFlag('cosmere-rpg','talent.erudition.skills.count')` shows 2 plus the extras you hold, and `game.actors.getName('scholar').getFlag('sargas-cosmere-automations','erudition')` shows the extras the module applied.
3. **Long rest.** Use *Rest* (long) on `scholar`: a prompt card offers to reassign the Erudition picks. Apply opens the same dialog; Skip does nothing. A short rest posts no card.
4. **Switch off.** Set *Deep Study: Erudition gains an expertise and two skills* to **Off**: the limit drops again; back on, it returns.
5. **Deep Contemplation.** Add *Deep Contemplation* and use its action: the system opens the Erudition dialog and a prompt card appears. Change one skill in the dialog and confirm, then press Apply on the card: it passes. Use the action again and change three or more picks: Apply fails with a message that the talent allows 2.

**Expect:** the dialog is always the system's own; the module only widens its limits and checks the count.
**Known limits:** whether the character had library access during a long rest is the table's call (the card is just an offer). Deep Contemplation cannot cap the system's dialog, so it reports afterwards; put extra changes back by hand. The weapon expertise of Mind and Body and the Diagnosis expertise of Emotional Intelligence are build choices on the sheet.
**Result:** [ ] pass  [ ] fail

## #50 Scholar: Artifabrian specialty

**Needs:** a player-owned character `scholar` with Erudition and Overwhelm With Detail (add them from the Handbook compendium), Lore 4, Persuasion 1 (so the Lore modifier is clearly higher), at least 4 focus, and a target is not needed.
**Steps:**
1. **Offer.** Roll a Persuasion test (Presence) for `scholar`. A prompt card says the Lore modifier is better and offers to add the difference for 2 focus. Apply: focus drops by 2, the d20 total on the roll card rises by the difference (Lore modifier minus Persuasion modifier) and a note says so. The card is offered once; rolling it again does not duplicate.
2. **Not offered.** Roll Lore itself, a Strength or Speed skill, an attack, or a skill whose modifier already matches or beats Lore: no card. With fewer than 2 focus: no card. Someone else's roll card never raises a card for `scholar`.
3. **Skip.** Skip the card: nothing changes, and a reload does not raise it again.
4. **Modes.** **Auto** pays and adds the difference at once on every qualifying test (a short card says so); **Off** does nothing.

**Expect:** the final total equals what the Lore modifier would have given in place of the skill modifier; other bonuses on the roll stay.
**Known limits:** the swap is applied after the roll (a rider on the d20 total), not as a choice in the roll dialog, because the dialog cannot add a flat bonus on request. It does not change the plot die or Opportunity range, and the hit or miss already reported to other talents is not recomputed. The Handbook id `overwhelm-with-detail` is derived; the ID check tells if it differs.
**Manual talents of this issue:** Efficient Engineer, Experimental Tinkering, Fine Handiwork, Inventive Design, Overcharge, Prized Acquisition (README). Deep Study is part of #49.
**Result:** [ ] pass  [ ] fail

## #51 Scholar: Strategist specialty

**Needs:** a player-owned character `scholar` with Erudition (with Deduction among its picks), Composed, Contingency, Keen Insight, Know Your Moment, Mind and Body, Strategize and Turning Point (add them from the Handbook compendium), Deduction 3, 6 focus; a player-owned friendly `ally` (10 feet away), a hostile `guard` and a second friendly token `far` 40 feet away, all with tokens on a scene whose units are feet, in a started combat.
**Steps:**
1. **Contingency.** As `ally`, roll a test with the plot die (raise the stakes) until it shows a complication (a 1 or 2). On that card, in `scholar`'s client, a button *Remove the complication (2 focus)* appears; with `ally` 40 feet away, with fewer than 2 focus, or on a blank or opportunity face, it does not. Press it, confirm: focus drops by 2, the plot die becomes a blank face, the total on the card is lowered by the complication's size, and a note on the card says so. Your own cards show no button.
2. **Keen Insight.** Target `guard` and use *Gain Advantage*; on a hit a prompt offers a marker. Apply: `guard`'s next test, from any roll (try a skill roll), is pre-set to disadvantage (note "Keen Insight"), and that roll spends it. Skip the card to leave `guard` unaffected (that is the target resisting).
3. **Strategize.** Make that Gain Advantage with a skill that is one of the Erudition picks (Deduction): after a hit a second prompt offers to give the advantage to an ally. Apply: pick `ally`; `ally` now has advantage on their next test against `guard` (the roll is pre-set, note "Guiding Oration"), through the end of their next turn. A dialog then asks whether to spend 2 focus so `guard` cannot react against `ally`: yes charges the focus and posts a chat note. With a skill that is not an Erudition pick no prompt appears. Undo clears the marker and gives the focus back.
4. **Know Your Moment.** Start a new round: `scholar` gets an effect "Know Your Moment: defenses +2" (all three defenses +2 on the sheet) that disappears when `scholar`'s turn starts. Other characters get nothing. Ending the scene removes it too.
5. **Turning Point.** After a slow turn (use the activation button with the slow speed), target `guard` and use *Turning Point*: a prompt offers to pay 2 focus and use the once-per-scene use (the system's own cost is the two actions). The Deduction test roll dialog starts with advantage (note "Turning Point") only if `scholar`'s turn this round is slow. On a hit against Cognitive defense a second prompt offers a chat note about the extra action. A second use in the same scene shows no payment card.
6. **Composed.** Shared with the Envoy path (see #36): maximum focus rises by 2 (tier).
7. **Modes.** Contingency, Keen Insight, Strategize and Turning Point default to **Prompt** (Contingency asks for a confirmation); Know Your Moment to **Auto**. **Off**: nothing happens. The always-on entry *Keen Insight: the marked enemy's disadvantage* can be switched off alone.

**Expect:** each trigger fires once per card; focus is only charged for what was applied.
**Known limits:** Contingency removes complications on the plot die only (a natural low d20 cannot be edited). The "can influence" and reach conditions are read as allies on the scene and distance between tokens. Which target is the top-ranking enemy leader, being able to sense them, the extra action itself and the end of the target's reactions are the table's. Know Your Moment ignores the Handbook item's own switched-off effect (it is meant to be toggled by hand) and uses the timed one; an enabled effect on the item makes the module step aside. Turning Point is matched by its action id (`turning-point`) and tests Cognitive defense through the module's talent list.
**Manual talents of this issue:** none. Composed was done with the Envoy path; Mind and Body and Deep Contemplation were done with #49.
**Result:** [ ] pass  [ ] fail

## #52 Scholar: Surgeon specialty

**Needs:** a player-owned character `medic` with Erudition, Emotional Intelligence, Collected, Field Medicine, Swift Healer, Applied Medicine, Resuscitation and Anatomical Insight (add them from the Handbook compendium), Medicine 3, Lore 2, 5 focus; a player-owned `patient` with a recovery die and some health missing (and a second copy `downed` that is Unconscious), a hostile `guard` of the same size or smaller, all with tokens in a started combat. For the infusion check: a character with an item that heals (a Progression *Regrowth* action) and, in a second run, `sargas-cosmere-infusion` enabled.
**Steps:**
1. **Field Medicine.** Target `patient` and use *Field Medicine* (the system charges 1 focus). Roll Medicine. A prompt appears for the roll: on 15 or more it offers the recovery die plus 3 (Medicine) plus 5 (Swift Healer 3 and Applied Medicine 2 added), on less the die plus 5. Apply: a chat card shows `patient`'s recovery die roll and `patient`'s health rises by the total. With no target, the test is rolled with a disadvantage and heals `medic`.
2. **Resuscitation.** Target `downed` (Unconscious) and use *Field Medicine*: the consume dialog asks for 3 focus instead of 1, and the heal prompt uses DC 15 (add 5 for each injury item past the first on `downed`). On a success a second prompt offers to lift Unconscious: Apply removes it, Undo puts it back. A test below the DC offers no such prompt.
3. **Healing riders.** Use an item of `medic`'s that heals another character (any heal card with a Heal roll). Two cards (one per talent) add Lore ranks (2) and Medicine ranks (3) to the heal roll on the card: the total and formula change and notes say so, each only once per card. The Recover action, other characters' heals and damage cards get none. With `sargas-cosmere-infusion` enabled, a Regrowth heal gets neither rider; any other heal still does.
4. **Anatomical Insight.** Make an Unarmed Strike (or any attack with the Unarmed weapon) at `guard` and hit: a prompt offers Exhausted for 1 focus with a penalty of half Medicine ranks rounded up (2 at rank 3). Apply: focus drops by 1 and `guard` is Exhausted with that penalty. Undo reverses both. A weapon attack, a miss, a larger target or no focus offers nothing.
5. **Collected, Emotional Intelligence.** Shared with the Agent path and with #49: Cognitive and Spiritual defense are +2; Erudition gains a skill and spiritual skills.
6. **Modes.** Field Medicine, Resuscitation and Anatomical Insight default to **Prompt**; Applied Medicine and Swift Healer to **Auto** (a short card appears for each heal). **Off**: nothing happens.

**Expect:** the heal is the patient's recovery die plus the ranks the talents give, written through the relay so other features still see it.
**Known limits:** Field Medicine's test is judged against the DC on the card total only; the willingness of the patient, reach and the "died recently" case of Resuscitation are the table's. The healing riders look at heal cards made from an item of the character; Recover, the character's own healing from it, is not touched. "Swift Healer as a free action" is action economy and is not tracked. Applied Medicine and Swift Healer also add to Field Medicine on a failed test, because the heal itself still happens. The size check of Anatomical Insight uses the sheet's size and is skipped when either is unknown. A Regrowth heal is recognised by its id (`regrowth`) or the Progression power.
**Manual talents of this issue:** Ongoing Care (README). Collected and Emotional Intelligence were done with other issues.
**Result:** [ ] pass  [ ] fail

## #54 Warrior: Duelist specialty

**Needs:** a player-owned character `duelist` with Feinting Strike, Signature Weapon, Wit's End, Surefooted, Combat Training and Swift Strikes (add them from the Handbook compendium), Intimidation 3, a weapon expertise in two weapon types (say Longspear and Sword) and the matching weapons, 6 focus; a hostile `guard` with focus 4 and deflect 2 (a second `drained` with 0 focus is handy), tokens on a scene in a started combat.
**Steps:**
1. **Feinting Strike.** Target `guard` and use *Feinting Strike* (the system charges 2 focus). On a hit a prompt offers: `guard` loses 3 focus (the Intimidation ranks) and a chat note says it lost a reaction. Apply: `guard` is at 1 focus. Undo gives it back. With the graze switch on a missed card and the damage applied, the prompt offers 2 focus (half, rounded up) and no note. A miss raises nothing; one prompt per card and target. The attack is judged against Cognitive defense.
2. **Signature Weapon.** Add the talent to the sheet: a dialog asks which weapon type is the signature one (the list is the weapon expertises). Choose Longspear. Roll a Strike with the Longspear with the roll dialog open: the Opportunity range shows 19 or 20 (widened by 1) and the roll note names the talent; at tier 3 it is widened by 2. A Sword Strike is unchanged. Use the talent's own item again to change the type.
3. **Wit's End.** Target `guard` (has focus) and use *Wit's End*: a warning says the target still has focus. Target `drained` instead: no warning. On a hit a prompt offers the extra dice and the deflect mark (if the action's damage formula already holds the dice, the prompt only mentions deflect). Apply: the card shows a note, the graze half of the damage total is hidden, and pressing Apply Damage on a target with deflect 2 deals the full amount (deflect is not subtracted). An ordinary Strike card is not affected, and a second press on another card applies deflect as usual. Undo is not offered for the deflect mark; reload the card to see it persisted.
4. **Shared talents.** Surefooted: movement +10 feet on the sheet. Combat Training and Swift Strikes behave as in the Hunter issues (a free graze once per round; a second Strike button for 1 focus).
5. **Modes.** Feinting Strike and Wit's End default to **Prompt**; Signature Weapon to **Auto**. **Off**: nothing happens. The always-on entry *Wit's End: damage from the marked card skips deflect* can be switched off alone.

**Expect:** each prompt appears once per card; focus is only lost when Apply is pressed.
**Known limits:** the lost reaction is a chat note only. Skipping deflect works on the press of Apply Damage from a marked card (it remembers that press for a minute); if the damage dialog is cancelled, the next damage that character takes within that minute also skips deflect. The system has no per-card deflect switch, so the module gives back the amount deflect removed. Moving up to half the movement rate before Wit's End is not tracked. The Handbook ids of these talents are derived; the ID check tells if one differs.
**Manual talents of this issue:** none.
**Result:** [ ] pass  [ ] fail

## #55 Warrior: Shardbearer specialty

**Needs:** a player-owned character `shardbearer` with Meteoric Leap, Shattering Blow and Mighty (add them from the Handbook compendium), Strength 6, tier 2, 6 focus, an equipped armor item whose name contains "Shardplate" (any armor will do, just rename it); a hostile `guard` with Strength 4 and an equipped armor item that tracks charges (set its charges to 2 of 3, or use a half-plate with charges), a second `brute` with Strength 7, tokens in a started combat.
**Steps:**
1. **Meteoric Leap.** Target both `guard` and `brute` and use *Meteoric Leap*. In the roll dialog the roll note shows an advantage from the talent while the Shardplate-named armor is equipped; unequip it and the advantage is gone. On a hit a prompt offers to double the damage dice: Apply adds a second set of the same dice to the damage card (the formula and total change and a note says so; only once per card). A second prompt per hit target with a lower Strength score offers Prone: `guard` can be knocked Prone, `brute` cannot. Undo of the Prone prompt removes the status again.
2. **Shattering Blow.** Make a melee Strike with a two-handed weapon (or unarmed, or with one hand free) at `guard` and hit: a prompt offers 2 focus for extra force. Apply: focus drops by 2, `guard`'s armor charges drop by 1 and a note on the attack card gives the push distance (5 feet, plus 5 for each Strength point above 5, so 10 feet at Strength 6) and the impact damage for a large obstacle. Undo gives the focus and the charge back. With a one-handed weapon and a shield (no hand free), a ranged attack, a graze, or fewer than 2 focus no prompt appears. Against armor without charges the focus is still paid and the note says there was nothing to remove.
3. **Mighty** (shared): its extra damage is added to hits, as in the Agent issues.
4. **Modes.** Both default to **Prompt**; **Off**: nothing happens.

**Expect:** each prompt appears once per card (and per target); the focus is only paid when Apply is pressed.
**Known limits:** the leap and the push are not moved on the canvas, the note only gives the numbers. Shardplate is recognised by the armor's name. Charges are read from the armor's own `charges` resource; the armor must be equipped. The doubled dice add the same number of dice the card already rolled (a rider, so the card's tooltip shows them as part of the total). The Handbook ids of these talents are derived; the ID check tells if one differs.
**Manual talents of this issue:** Precise Parry, Shard Training (README). Mighty is the shared one.
**Result:** [ ] pass  [ ] fail

## #56 Warrior: Soldier specialty (and #53 Brace marker)

**Needs:** a player-owned character `soldier` with Defensive Position, Formation Drills, Devastating Blow, Wary, Combat Training, Hardy and Swift Strikes (add them from the Handbook compendium), Discipline 2, tier 2, 6 focus; a player-owned friendly `ally` 10 feet from `soldier` (without those talents), a second friendly `far` 40 feet away, and a hostile `guard`; tokens on a scene whose units are feet, in a started combat.
**Steps:**
1. **Brace marker (#53).** Use the *Brace* action with `soldier`. Console check: `game.modules.get('sargas-cosmere-automations').api.brace.is(game.actors.getName('soldier'))` is `true` and the actor's `markers.brace` flag has an expiry of type `turnStart`. Press the combat tracker's turn button for `soldier`: the marker is gone (`false`). Used on the character's own turn, it lasts until the next round's turn start. Outside a combat it lasts to the end of the scene.
2. **Defensive Position.** While `soldier` is Bracing, make an attack from `guard` at `soldier`: the roll dialog shows two disadvantages from the talent (the roll note names Defensive Position). Not Bracing: nothing. Tests that are not attacks are unchanged.
3. **Formation Drills.** Use *Brace* with `ally`, then attack `ally` from `guard`: two disadvantages named for Formation Drills. Do it with `far`: none (too far). End `ally`'s Brace (next turn start): none again. With `soldier` also Bracing, the ally's attackers get only the one entry each, not extra.
4. **Devastating Blow.** Use *Devastating Blow* on `guard` and hit. If the action's damage formula already holds the extra dice (the Handbook item does), nothing is offered; for a formula without them, an Auto card adds the tier's extra dice (2d8, 3d8 at tier 3, 4d8, 5d8) once, with a note on the damage card.
5. **Wary.** With focus 1 or more, give `soldier` Surprised (from the condition dialog or Startling Blow): the status is removed right away and a chat note says why. With 0 focus it stays. For the focus loss: make `soldier` the target of a Calm Appeal drain or any module focus loss (for example a Feinting Strike from `guard`'s side with 4 Intimidation ranks): the loss is cut by 2 Discipline ranks but never below 1.
6. **Shared talents.** Hardy (+1 maximum health per level), Combat Training (a free graze once per round) and Swift Strikes (a second Strike for 1 focus) are verified as in the earlier issues.
7. **Modes.** Defensive Position, Formation Drills, Devastating Blow and Wary default to **Auto**. **Off**: Defensive Position or Formation Drills stop the disadvantages; Wary stops both effects. The always-on entries *Brace: remember it until your next turn* and *Formation Drills: the Bracing ally's attackers have disadvantages* can be switched off alone.

**Expect:** the Brace marker is the only thing the Brace action adds; the base disadvantage of Brace itself is not applied by the module (the system's action has no effect), so for characters without Defensive Position it stays a table call. For Defensive Position the module gives the two disadvantages the talent describes.
**Known limits:** the module does not end the Brace when the character attacks or moves, nor check for cover or the shield option. Whether the attack comes from the covered side is the table's call. Wary lifts Surprised after it arrived (the card of the source may still show it for a moment) and only reduces focus lost through this module's own features, not the system's resist rolls. Formation Drills measures between tokens (ally within 10 feet of the talent's owner); allies are judged by token disposition.
**Manual talents of this issue:** Cautious Advance (README). Combat Training, Hardy and Swift Strikes are the shared ones.
**Result:** [ ] pass  [ ] fail

## #58 Radiant core: shared bond talents (and the #57 building blocks)

**Needs:** a player-owned character `radiant`, tier 2, Investiture max 4 (set it on the sheet), with Invested, Deepened Bond, Take Squire and Wound Regeneration (add them from the Handbook compendium), the Regenerate action, two surge powers (for example Gravitation and Adhesion), and goal items for the Speak the First, Second and Third Ideal set to complete (level 3); a second character `sprout` and a token for each on a scene whose units are feet; an injury item on `radiant` (a flesh wound with 1 remaining, and a permanent injury).
**Steps:**
1. **Invested.** The sheet shows a managed effect on `radiant` and the Investiture maximum is 2 higher (tier 2). Raise the tier to 3: it becomes 3 higher. If the Handbook item already carries a max Investiture effect, no module effect appears.
2. **Deepened Bond.** Console: `game.modules.get('sargas-cosmere-automations').api.surges.sprenRange(game.actors.getName('radiant'))` is `100`; for `sprout` it is `30`. Set Deepened Bond to **Off** in the automation settings: `radiant` reads `30`. `api.surges.withinSpren(radiant, sprout)` is true only when the tokens are within that range.
3. **Take Squire.** Target `sprout` and use the *Take Squire* talent: a prompt appears. Apply: a dialog lists `radiant`'s surges to share (tick one), then a note confirms. Console: `api.squire.link(sprout)` shows `radiant`'s uuid and the surge; `api.squire.of(radiant)` lists `sprout`. Undo clears it. With three squires already linked, a fourth shows a warning and asks which squire to dismiss (cancelling leaves everything as it was). Without a target: an error note on the card.
4. **Wound Regeneration.** Use *Regenerate* with 4 Investiture: a prompt offers to heal an injury. Apply: pick the flesh wound, 2 Investiture are spent and the injury item disappears. The permanent injury costs 3 (not offered with 2 left). No prompt when there are no injuries or not enough Investiture. Death injuries are never offered.
5. **Infusion bridge.** Without sargas-cosmere-infusion: a wand button (*Infusions*) is in the sheet header; ticking Gravitation then `api.infusion.isInfused(actor, 'grv')` is `true`. With that module active the button is gone and the answer follows its infusions (self, targets and the effects it puts on targets).
6. **Injury helper.** `api.injuries.list(actor, { kind: 'temporary' })`, then `api.injuries.shorten(item, 1)` lowers the remaining duration and removes the injury at 0 (a player can do this for their own character; the GM for any).
7. **Modes.** Invested and Deepened Bond default to **Auto**, Take Squire and Wound Regeneration to **Prompt**. **Off**: nothing happens.

**Expect:** the prompts appear once per use; Investiture is only spent when Apply is pressed.
**Known limits:** a squire gets no Investiture, actions or surge skills from the link (the sheet is edited by hand); the link only records the Radiant and the surges. The spoken Ideal is read from the Ideal goal items by id (pattern `speak-the-<ordinal>-ideal[-<order>]`); if none matches the squire limit falls back to 3. The Handbook ids are derived; the ID check tells if one differs.
**Manual talents of this issue:** the spren-task discount of Deepened Bond (README).
**Result:** [ ] pass  [ ] fail

## #59 Radiant core: swearing the Ideals

**Needs:** a player-owned character `radiant` with a First Ideal talent and a Second Ideal talent of one order (add them from the Handbook compendium; the order does not matter), the *Enhance* action, the goal items *Speak the First Ideal* and *Speak the Second Ideal* (from the same compendium), Investiture 3 of 5, a token on a scene.
**Steps:**
1. **First Ideal.** Advance the *Speak the First Ideal* goal to its last level (3). A prompt appears for the owner: Apply makes `radiant` Empowered (the status icon shows; advantage on tests). End the scene (the scene-control button) and the status goes. Undo of the prompt removes it at once. The Investiture refill each turn and any extra maximum Investiture come from the existing Empowered feature and the Handbook item; the module adds nothing for them.
2. **Second Ideal.** Complete *Speak the Second Ideal*: the same prompt, titled for the Second Ideal. A goal that is not an Ideal (add a goal called anything else) raises nothing. Completing an Ideal whose talent the character lacks raises nothing.
3. **Free Enhance.** With the Second Ideal goal complete and 3 Investiture, use *Enhance*: the consume dialog shows 0 Investiture to spend and a note says the Second Ideal lowered it. At 0 Investiture the dialog shows the usual cost. Before the goal is complete the cost is the usual one. If the Handbook action already costs nothing, nothing changes.
4. **Modes.** The four Ideal entries default to **Prompt**; *Second Ideal: Enhance costs no Investiture* to **Auto**. **Off**: nothing happens.

**Expect:** each prompt appears once per goal completion, on the GM client, and goes to the owner.
**Known limits:** the goal items are matched by the pattern `speak-the-<first..fourth>-ideal` with an optional `-<order>` suffix (real ids end in the order, e.g. `-windrunner`). Paying to maintain Enhance at the end of each turn is not tracked here (sargas-cosmere-infusion asks for it, and treats it as free after the Second Ideal). Only the Enhance cost in the consume dialog is lowered, not a use that skips the dialog.
**Manual talents of this issue:** none.
**Result:** [ ] pass  [ ] fail

## #61 Dustbringer: Searing Dust Storm and the Ideals

**Needs:** a player-owned Dustbringer `dust`, tier 2, Investiture 5 of 6, Discipline 3 ranks, with First to Fourth Ideal (Dustbringer) and Searing Dust Storm (Handbook compendium) and the goals *Speak the First Ideal* to *Fourth*; a hostile NPC `foe` and a friendly NPC `buddy`, all with tokens on a feet scene, in a started combat. Also a character `ally` who can attack `foe`.
**Steps:**
1. **Ideals (verify, from #59).** Complete *Speak the First Ideal* (Dustbringer): a prompt offers Empowered until the scene ends. Same for the Second to Fourth. Enhance is free after the Second Ideal while Investiture remains.
2. **Raise the cloud.** Use the *Searing Dust Storm* talent: a prompt appears. Apply, answer 2: Investiture drops to 3 and `dust` gets a duration mark (the flag `markers.dust-storm` on the actor shows an expiry two rounds ahead). Undo gives the Investiture back and clears the mark. Answering nothing spends nothing. At 0 Investiture an error note appears on the card.
3. **Enemy takes damage.** With the cloud up, have `ally` hit `foe`: a prompt titled for `foe` asks whether it stands in the cloud; Apply adds 3 (Discipline ranks) to the damage card (a rider note appears). A second hit on `foe` in the same round raises no prompt; next round it does again. Hits on `buddy` (an ally of `dust`) and graze results raise nothing. Undo of the prompt gives the round's use back.
4. **Cloud over.** Two rounds later (or at scene end) the mark is gone and no prompt appears.
5. **Modes.** Searing Dust Storm and *Searing Dust Storm: extra damage to enemies in the cloud* default to **Prompt**. **Off**: nothing happens.

**Expect:** the prompts appear once per card; Investiture is only spent when Apply is pressed.
**Known limits:** sargas-cosmere-infusion does not track this cloud, so the module keeps its own mark. Where the cloud lies is not measured: the prompt asks the table, and any Dustbringer's cloud counts against anyone who is not their ally. Only hits are offered the bonus (a rider is never added to a graze). The first damage of the round is counted per target, not per cloud. The module matches the talent by its id; the Handbook ID check confirms it.
**Manual talents of this issue:** Third Ideal and Fourth Ideal (README).
**Result:** [ ] pass  [ ] fail

## #62 Dustbringer: Abrasion talents

**Needs:** a player-owned `skater` with the Abrasion power (3 ranks is fine, the die is 1d8) and the Slick Combatant and Slippery Target talents (Handbook compendium), a melee weapon, tokens for `skater` and a hostile `foe` in a started combat. Without sargas-cosmere-infusion: tick Abrasion in the wand button of `skater`'s sheet header; with it, infuse `skater` with Abrasion through that module.
**Steps:**
1. **Slick Combatant.** Hit `foe` with the melee weapon: a prompt offers one extra die (d4 at 1 rank, d6 at 2, d8 at 3, d10 at 4, d12 at 5). Apply: the damage card total rises and a rider note appears. Hit again the same round: no prompt. The next round it comes back. Undo gives the use back. A ranged attack, a miss, or a skater who is not infused with Abrasion raises nothing.
2. **Slippery Target.** Have `foe` make a *Reactive Strike* against `skater`: the roll dialog lists *Slippery Target* with a disadvantage. A normal Strike shows nothing. Untick the Abrasion infusion: no disadvantage.
3. **No grazes.** Apply a card against `skater` with the graze switch on: a warning appears and a note is added to the card saying the character cannot be grazed. Nothing else is changed; the table applies no damage for a graze.
4. **Modes.** Slick Combatant defaults to **Prompt**, Slippery Target to **Auto**. **Off**: nothing happens.

**Expect:** the Abrasion base action and every infusion talent need nothing from this module.
**Known limits:** the module cannot know whether the attack came in the middle of a Move, so the prompt asks. The Prone risk from a complication stays with the GM. The graze rule is only flagged, not enforced. The Reactive Strike is recognised by the action id `reactive_strike`.
**Manual talents of this issue:** Reverse Abrasion; Distant Surgebinding, Frictionless Motion, Graceful Skating, Smooth Operator and Stormlight Reclamation belong to sargas-cosmere-infusion (README).
**Result:** [ ] pass  [ ] fail

## #63 Dustbringer: Division talents

**Needs:** a player-owned `burner` with the Division power (Division skill 2 or more), Bodily Decay, Devastating Division, Eroding Escape and Igniting Division (Handbook compendium), Investiture 5, a hostile `foe` and a friendly `buddy`, tokens in a started combat. The Handbook Division action does the rolling.
**Steps:**
1. **Division attack.** Use *Division* on `foe` with `foe` targeted. The hit is measured against the target's **Spiritual** defense (the card's hit and miss marks and the module's prompts agree).
2. **Bodily Decay.** On a hit a prompt offers an injury roll on `foe`. Apply: the system's injury roll appears in chat for `foe`. A miss raises nothing. The talent's cost is paid by hand.
3. **Devastating Division.** On a hit (Auto) the damage card gets one more die of the same size as the Division die (3d4 becomes 3d4 + 1d4) with a rider note. A card whose formula already has more dice than the base is left alone. A graze gets nothing.
4. **Igniting Division.** On a hit or graze a prompt offers to set `foe` alight. Apply, answer 2: Investiture drops by 2, `foe` gets an Afflicted instance named with the Division modifier and energy damage, lasting 2 rounds; at the end of `foe`'s turn the Afflicted prompt rolls it. Undo removes it and gives the Investiture back. Answering nothing changes nothing.
5. **Eroding Escape.** Give `buddy` the Restrained and Immobilized conditions, target `buddy`, use the *Eroding Escape* talent: Apply opens a list of the two effects; pick one: Investiture drops by 1 and that condition is gone. Target nothing: it acts on `burner`. With nothing to end, or no Investiture, an error note appears.
6. **Modes.** Bodily Decay and Igniting Division, Eroding Escape default to **Prompt**; Devastating Division to **Auto**. **Off**: nothing happens.

**Expect:** each prompt appears once per hit and target.
**Known limits:** the module does not check that Division was the attack made, apart from the action id (`division` or `division-attack`) and the surge power (`dvs`) for the talents. The burning area, its spread, the Division test the talent may need and the opposed test to put the fire out stay at the table (sargas-cosmere-infusion has no tracking for them either). Eroding Escape only lists Restrained and Immobilized effects; effects that add a disadvantage to physical tests are ended by hand, and an effect whose source remains returns by the GM's call.
**Manual talents of this issue:** Gout of Flame, Inescapable Spark, Spark Sending, Unleashed Entropy (README).
**Result:** [ ] pass  [ ] fail

## #65 Edgedancer: Edgedancer's Grace

**Needs:** a player-owned `dancer` with the Edgedancer's Grace talent (Handbook compendium), the *Dodge* action (basic actions), Investiture 2 of 5, focus 3, a token on a scene.
**Steps:**
1. **Free Dodge.** Use *Dodge*: the consume dialog shows 0 focus to spend and a note says Edgedancer's Grace lowered it. Confirm: focus stays at 3.
2. **No Investiture.** Set Investiture to 0 and open *Dodge* again: the usual 1 focus is shown, no note.
3. **Other actions.** *Avoid Danger* and *Enhance* show their usual costs. A character without the talent pays focus for Dodge as usual.
4. **Mode.** Defaults to **Auto**. **Off**: Dodge costs 1 focus again.

**Expect:** only the consume dialog is changed.
**Known limits:** the Handbook gives the free Dodge to the extra reaction only; the system does not count reactions, so every Dodge while there is Investiture is free and the table keeps to the one extra reaction per turn. Avoid Danger costs no focus in the Handbook action, so the talent changes nothing there. A use that skips the dialog consumes nothing in this system version.
**Manual talents of this issue:** Third Ideal and Fourth Ideal (README, as for every order). The four Ideals and the shared bond talents come from #58 and #59.
**Result:** [ ] pass  [ ] fail

## #66 Progression surge talents

**Needs:** a player-owned `grower` with the Progression power (Progression skill 3 ranks gives a d8), the talents From the Brink, Injury Regrowth, Reliable Progression and Swift Regeneration (Handbook compendium), the *Regenerate* action, Investiture 6, tier 2; a friendly `patient` with a temporary injury and a permanent injury (injury items) and a token each, in a started combat.
**Steps:**
1. **Injury Regrowth.** Target `patient`, use the *Injury Regrowth* talent: a prompt; Apply opens a list of the two injuries with their cost (2 for temporary, 3 for permanent; death is never listed). Pick one: Investiture drops by that cost and the injury item is gone. With nothing targeted it acts on `grower`. With too little Investiture an injury is not offered; with none payable an error note appears.
2. **From the Brink.** Give `patient` the dead status (token HUD skull) and target them, use *From the Brink*: Apply spends 3 Investiture, removes the dead status, adds Unconscious and sets health to 0. Undo puts the status and health back and returns the Investiture. With no target, or under 3 Investiture, an error note appears and nothing is paid.
3. **Reliable Progression.** Use a Progression action that rolls dice (for example Explosive Growth, from the compendium) several times: no die on the damage card shows less than 3 (the ranks); a die that rolled higher is untouched, and the card total matches the dice. Without the talent low dice stay low.
4. **Swift Regeneration, heal.** Use *Regenerate* (formula 1d6 + tier): the roll is now a d8 plus the Progression modifier when that heals more on average (it also shows the ranks floor if Reliable Progression is on). With Progression 1 rank, or when the Handbook action's formula is not the plain `1d6 + tier`, the roll is the Handbook's own.
5. **Swift Regeneration, injuries.** With Investiture 1 or more, roll an injury for `grower` (resource bar): the injury roll formula ends with the Progression modifier. At 0 Investiture it does not.
6. **Modes.** From the Brink and Injury Regrowth default to **Prompt**; Reliable Progression and Swift Regeneration to **Auto**. **Off**: nothing happens.

**Expect:** the Progression base action and the infusion talents need nothing from this module.
**Known limits:** the module cannot tell whether a die comes from the Progression ranks except by the item (power Progression, or the ids explosive-growth, overgrowth and swift-regeneration) and its own Regenerate roll; the Handbook text lets the player choose to change a die, the module always does since it never hurts. The healing that Regrowth gives to others and the injury bonus for infused allies are sargas-cosmere-infusion's. Whether the revived character died in the last minute and is willing, is the table's call. Investiture the Handbook action already took in its consume dialog is counted against the talent's price, so it is not paid twice. The Death injury item is left as it is.
**Manual talents of this issue:** Explosive Growth, Font of Life, Overgrowth (README); Extended Regrowth belongs to sargas-cosmere-infusion.
**Result:** [ ] pass  [ ] fail

## #68 Elsecaller: Elsecaller's Perspicacity

**Needs:** a player-owned `scribe` with the Elsecaller's Perspicacity talent and the Transformation and Transportation powers (Handbook compendium), Investiture 2 of 5, a token on a scene.
**Steps:**
1. **Deduction.** Roll a *Deduction* test from the sheet: the roll dialog starts with advantage and a note says Elsecaller's Perspicacity applied. Set Investiture to 0 and roll again: no advantage, no note.
2. **Reaction items.** Use a Handbook action that costs a reaction (for example *Dodge* or *Reactive Strike*): its test starts with advantage while there is Investiture.
3. **Peering.** Roll a *Transformation* or *Transportation* test from the sheet: the dialog shows an unchecked switch "Peering between realms". Tick it: advantage is added and the note appears; untick: it goes again. A roll made without the dialog (fast-forward) never gets this one.
4. **Other tests.** An *Athletics* test shows none of this. A character without the talent sees nothing.
5. **Mode.** Defaults to **Auto**. **Off**: no advantage anywhere.

**Expect:** the advantage never stacks: a Deduction test made as a reaction has one advantage.
**Known limits:** the module cannot tell a test that peers between realms from an ordinary Soulcast or Transportation test, so the player switches it on; the "tests to gather information" part is left to the same switch. The reaction buttons of this module (Soulcast Defense, Realmic Evasion) roll their test as a reaction, so they get the advantage too.
**Manual talents of this issue:** Third Ideal and Fourth Ideal (README). The four Ideals and the shared bond talents come from #58 and #59.
**Result:** [ ] pass  [ ] fail

## #69 Elsecaller: Transformation surge talents

**Needs:** a player-owned `caster` with the Transformation power and the talents Bloodcasting, Expansive Transmuter, Living Soulcasting, Soulcast Defense and Soulcast Parry (Handbook compendium), Investiture 4 of 6; a friendly `patient` with a temporary injury (injury item, 12 days left) and a permanent one; a hostile `foe` with a ranged and a melee attack; tokens in a started combat. The Handbook Transformation action does the rolling.
**Steps:**
1. **Bloodcasting.** Target `patient`, use the *Bloodcasting* talent: a prompt; Apply opens a list of the temporary injuries with their days left (the permanent one is not listed). Pick one: its remaining days drop by 5 (an injury with 5 or fewer left is removed). Without a target it acts on `caster`. The poison ending and the Investiture are not handled.
2. **Expansive Transmuter.** Use the Transformation action (Soulcasting): the consume dialog shows the Investiture cost 2 lower with a note, never under 1. Other actions and the talents (Living Soulcasting, Bloodcasting) show their normal costs.
3. **Living Soulcasting.** Use *Living Soulcasting* on `foe` (Spiritual defense: the card's hit marks agree). Apply the damage so `foe` reaches 0 health: a prompt (sent to `caster`) offers the Dead status. Apply: `foe` shows Dead; Undo clears it. Damage that leaves `foe` standing, or a miss, offers nothing.
4. **Soulcast Defense.** `foe` makes a ranged attack against `caster` that hits: the attack card shows a **Soulcast Defense** button (also for each ally within 5 ft who was hit). Press it: 1 Investiture is paid, a Transformation test is rolled and compared with the attack total. A pass: a note says the attack misses; a failure: a note says it grazes. If damage was already applied from the card, a dialog offers to give it back (the system's own undo icon on that card goes away).
5. **Soulcast Parry.** The same button appears on a melee weapon attack from `foe` only for a character with Soulcast Parry. A melee attack that is not a weapon or unarmed attack, or a ranged attack for a character without Soulcast Defense, shows no button.
6. **Modes.** Bloodcasting, Living Soulcasting, Soulcast Defense and Soulcast Parry default to **Prompt**; Expansive Transmuter to **Auto**. **Off**: nothing happens.

**Expect:** each button works once per card and defender; with no Investiture no button appears.
**Known limits:** whether a Bloodcasting test passed, or that Living Soulcasting's target is a living organism, is the table's call. The module cannot tell living from non-living material, so Expansive Transmuter lowers every Soulcasting use; it finds the surge action by the ids transformation, soulcasting or soulcast, or by power Transformation on an action item, so check the note shows. The reaction cannot stop damage applied after the result: for a graze the table applies the graze damage from the card, for a miss none. Bloodcasting's own cost and the poison ending are paid and applied by hand.
**Manual talents of this issue:** Distant Surgebinding, Flamecasting, Persistent Transformation (README); Transformation itself is the Handbook action.
**Result:** [ ] pass  [ ] fail

## #70 Elsecaller: Transportation surge talents

**Needs:** a player-owned `walker` with the Transportation power and the talents Realmic Evasion, Realmic Step, Realmwalker and Shared Transportation (Handbook compendium), Investiture 5 of 6, a token on a scene with a grid; a hostile `foe` with attacks, in a started combat. The Handbook Transportation action does the rolling.
**Steps:**
1. **Realmic Evasion.** `foe` attacks `walker` and hits: the attack card shows a **Realmic Evasion** button for `walker` only (not for allies). Press it: 1 Investiture is paid, a Transportation test is rolled and compared with the attack total; a pass shows a note that the attack misses, a failure that it grazes. Damage already applied from the card can be given back through a dialog. No Investiture: no button.
2. **Realmic Step.** Use the *Realmic Step* talent (the test is the Handbook action's): a prompt; Apply asks whether the character is over a large body of water (1 Investiture instead of 2), then waits for a click on the canvas. A free space within the spren bond range (30 feet, 100 with Deepened Bond) moves the token there and pays; too far or occupied shows a warning and keeps waiting; Esc or a right click cancels with nothing paid. Undo moves the token back and returns the Investiture.
3. **Shared Transportation.** With the talent, Realmic Step also asks how many extra passengers (1 Investiture each; 0 adds nothing). Using the *Shared Transportation* talent itself raises a prompt that asks the same number and pays; Undo gives it back. Passengers are not moved by the module.
4. **Realmwalker.** Use a Transportation talent (for example Realmic Step): its roll card carries a note "Realmwalker: succeeds without a roll". The roll itself is untouched. Other talents and plain skill tests show no note.
5. **Modes.** Realmic Evasion, Realmic Step and Shared Transportation default to **Prompt**; Realmwalker to **Auto**. **Off**: nothing happens.

**Expect:** Investiture is never charged twice for the same use; when the Handbook action already took part of it in its consume dialog, only the rest is charged.
**Known limits:** the module does not check that the destination is a space the character can sense, nor Reactive Strikes; it only checks range and another token standing on the spot. A multi-square token moves by its centre. The Handbook test of Realmic Step and the Elsecalling and Elsegate talents stay with the table.
**Manual talents of this issue:** Cognitive Farsight, Cognitive Vision, Elsecalling, Elsegate (README); Transportation itself is the Handbook action.
**Result:** [ ] pass  [ ] fail

## #72 Lightweaver: bond talents

**Needs:** a player-owned `weaver` with the Lightweaver Ideals (First to Fourth, goal items from the Handbook compendium) and the Illumination power.
**Steps:**
1. **Ideals.** Complete the Second Ideal goal: a prompt offers Empowered; *Enhance* then costs no Investiture while the Second Ideal is sworn. This is the shared Ideal code of #58 and #59, so only check that the Lightweaver ids are recognised (the goal id ends in `-lightweaver`).
2. **Shared bond talents.** Invested, Deepened Bond, Take Squire and Wound Regeneration behave as checked in #59.
3. **Physical Illusion** has no code here: sargas-cosmere-infusion tracks its health.

**Expect:** nothing new beyond the shared Radiant code.
**Manual talents of this issue:** Third Ideal and Fourth Ideal (README). Physical Illusion belongs to sargas-cosmere-infusion.
**Result:** [ ] pass  [ ] fail

## #73 Lightweaver: Illumination surge talents

**Needs:** a player-owned `weaver` with the Illumination power (3 ranks) and the talents Disorienting Flash, Distracting Illusion, Painful Truth and Spiritual Illumination (Handbook compendium), Investiture 6; a friendly `ally` and a hostile `foe` with attacks, tokens in a started combat. The Handbook actions take the Investiture and roll the tests.
**Steps:**
1. **Disorienting Flash.** Target `foe` and use the talent with a total that reaches its Cognitive defense (the card's hit marks agree): a prompt offers Disoriented on `foe`; Apply adds Disoriented that ends after `foe`'s next turn. Undo removes it. A miss, or a second target that was hit, behaves per target (one prompt each).
2. **Distracting Illusion.** Target `ally` and use the talent: Apply marks `ally`. Have `foe` attack `ally`: the roll dialog lists *Distracting Illusion* with a disadvantage; a graze applied from the card shows a warning and a note on the card. When an attack against `ally` misses, the mark is gone (the next attack shows no disadvantage). With no target the mark goes on `weaver`. Undo clears it. The mark also ends when the scene ends.
3. **Painful Truth.** Target `foe` and use the talent with a total that reaches its Spiritual defense: a prompt offers Slowed (the summary shows 3 focus, the Illumination ranks). Apply adds Slowed through `foe`'s next turn and a note on the card about the choice that turn opens with. Undo removes Slowed.
4. **Spiritual Illumination.** Target `ally` and use the talent: Apply adds Determined and Focused on `ally` through their next turn. With no target an error note appears.
5. **Modes.** Distracting Illusion defaults to **Auto**; the other three to **Prompt**. The marked character's own effect is a separate feature, *Distracting Illusion: the marked character's attackers...*, also **Auto**. **Off**: nothing happens.

**Expect:** the Investiture is only what the Handbook action's dialog takes; the module charges nothing extra.
**Known limits:** the module does not check that the ally is within spren bond range or the area of the flash; the forced focus-or-flee choice of Painful Truth is only a note, played at the table. The Illumination action itself is the Handbook's.
**Manual talents of this issue:** none here; Endless Illusions, Lingering Lightweavings, Multiplicative Lightweaving and Stormlight Reclamation (infusion features, README).
**Result:** [ ] pass  [ ] fail

## #75 Skybreaker: bond talents

**Needs:** a player-owned `sky` with the Skybreaker Ideals (First to Fourth, goal items from the Handbook compendium) and the Gravitation power.
**Steps:**
1. **Ideals.** Complete the Second Ideal goal: a prompt offers Empowered; *Enhance* then costs no Investiture while the Second Ideal is sworn. This is the shared Ideal code of #58 and #59, so only check that the Skybreaker ids are recognised (the goal id ends in `-skybreaker`).
2. **Shared bond talents.** Invested, Deepened Bond, Take Squire and Wound Regeneration behave as checked in #59.

**Expect:** nothing new beyond the shared Radiant code.
**Manual talents of this issue:** Third Ideal, Fourth Ideal and Soaring Destruction (README).
**Result:** [ ] pass  [ ] fail

## #76 Skybreaker: Gravitation surge talents

**Needs:** a player-owned `sky` with the Gravitation power (2 ranks) and the talents Gravitational Slam and Lashing Shot (Handbook compendium), Investiture 6; a hostile `foe` with a token near `sky`'s token in a scene.
**Steps:**
1. **Gravitational Slam.** Target `foe` and use the talent: a prompt appears. Apply asks how many feet `foe` was moved, rolls impact damage (25 feet rolls 2d4, at any rank), asks whether `foe` succeeded on Avoid Danger, then applies the damage (half, rounded down, when yes). Undo gives the health back. With no target, or under 10 feet, an error note appears and nothing is applied.
2. **Lashing Shot, cost.** Target `foe` and use the talent: a question asks the distance (prefilled with the measured one). The consume dialog then shows the Investiture cost as distance divided by the gravitation rate (25 feet, 40 with Flying Ace), rounded up, never under 1. Whether the question or the dialog comes first, the dialog ends up with the new cost. Closing the question leaves the dialog as the Handbook made it.
3. **Lashing Shot, no entry.** If the Handbook item shows no Investiture entry in its dialog, the module takes the cost itself after the use (a warning shows when `sky` cannot pay). Check the Investiture total is charged once either way.
4. **Modes.** Both default to **Prompt**. **Off**: nothing happens.

**Expect:** Investiture is never charged twice for the same use.
**Known limits:** the module does not check that the target was moved into a solid surface or the Avoid Danger test itself; the Lashing Shot attack roll and its damage are the Handbook's. Flying Ace is found by the talent item being on the sheet, whatever its mode in sargas-cosmere-infusion.
**Manual talents of this issue:** Stable Flight (README). Aerial Squadron, Flying Ace, Group Flight, Master of the Skies and Multiple Lashings are infusion features.
**Result:** [ ] pass  [ ] fail

## #78 Stoneward: bond talents and Cohesive Teamwork

**Needs:** a player-owned `stone` with the Stoneward Ideals (First to Fourth, goal items from the Handbook compendium), the talent Cohesive Teamwork, Investiture 3; an allied `buddy` and a hostile `foe`, all with tokens in a scene.
**Steps:**
1. **Ideals.** Complete the Second Ideal goal: a prompt offers Empowered; *Enhance* then costs no Investiture. This is the shared Ideal code of #58 and #59, so only check that the Stoneward ids are recognised (the goal id ends in `-stoneward`).
2. **Offer.** Target `foe` and use the basic *Gain Advantage* action with `stone`, passing and failing: both times a prompt offers Cohesive Teamwork. Set `stone`'s Investiture to 0: no prompt.
3. **Apply.** Apply the prompt: a question lists the allies on the scene; pick `buddy`. `buddy`'s next test with `foe` targeted shows an advantage line "Cohesive Teamwork", and the first test they make against `foe` (any result) uses it up. Undo before that removes it again. Closing the question still applies the Prone part below.
4. **Prone.** With the prompt applied, give `stone` Prone before the end of their next turn: the GM client asks whether `stone` is standing on stone; Yes lifts Prone with a chat note, No leaves it. After the end of `stone`'s next turn, Prone is left alone.
5. **Mode.** Default **Prompt**. **Off**: nothing happens.

**Expect:** the advantage is one-shot, and for one ally only.
**Known limits:** the module does not check whether the ally is near `foe` or whether `stone` stands on stone (the question asks), and it does not stop the Stoneward from being moved against their will (the prompt says so).
**Manual talents of this issue:** Third Ideal and Fourth Ideal (README). Invested, Deepened Bond, Take Squire and Wound Regeneration are the shared bond talents checked in #59.
**Result:** [ ] pass  [ ] fail

## #79 Cohesion surge talents

**Needs:** a player-owned `stone` with the Cohesion power and the Sinkhole talent (Handbook compendium), Investiture 3; hostile `foe` with a token in a scene.
**Steps:**
1. **Defense.** Target `foe` and use Sinkhole: the card's hit or miss is read against `foe`'s Cognitive defense.
2. **Offer.** On a success a prompt offers Immobilized for `foe`; applying it adds the condition (no timer) and undo removes it. On a miss nothing is offered; with several targets there is one prompt per target hit.
3. **Mode.** Default **Prompt**. **Off**: nothing happens.

**Expect:** the Investiture is taken by the Handbook action's own consume dialog, once.
**Known limits:** freeing the target is played at the table (remove Immobilized by hand); the area and the surge size are not checked.
**Manual talents of this issue:** Flowing Earth, Memories of Stone, Stone Spear, True Stoneshaping and Unbound Cohesion (README); Through the Stone and Tunneling are infusion features.
**Result:** [ ] pass  [ ] fail

## #80 Tension surge talents

**Needs:** a player-owned `stone` with the Tension power and the Tension Parry talent, Investiture 3; a second player-owned `buddy` within 5 feet of `stone`; a hostile `foe` that attacks them (melee or ranged weapon attack, so the card has targets and damage). Use sargas-cosmere-infusion too if you want the real Hardened Defense effect.
**Steps:**
1. **Button.** Have `foe` attack `stone` and hit: the attack card gets a *Tension Parry* button for `stone`'s player. Have `foe` hit `buddy` (within 5 feet of `stone`) instead: `stone`'s player gets a button for `buddy`. A card where every target was missed, or a reacting character with no Investiture, shows none.
2. **Press, still hits.** Press it when the attack total is at least 2 over the target's Physical defense: 1 Investiture is paid and a note says the attack still reaches the raised defense. Nothing else changes.
3. **Press, now misses.** Press it when the total is 0 or 1 over the defense: the card shows the attack as a miss for that target (note and announcement), and damage already applied after the card is offered back.
4. **Other defenses.** Use an attack against Cognitive or Spiritual defense (for example Disorienting Flash from a Lightweaver): no button.
5. **Mode.** Default **Prompt**. **Off**: no button.

**Expect:** no roll is made; the button works once per target per card.
**Known limits:** only a hit that is still unresolved at card time is offered (a graze chosen later on the damage card is not); the Hardened Defense effect itself, and the rule that Physical defense benefits from one Tension surge at a time, are the infusion module's.
**Manual talents of this issue:** Cloth Mastery and Surface Tension (README); Clothsmith, Extended Tension, Fine Control, Rigged Weaponry and Stormlight Reclamation are infusion features.
**Result:** [ ] pass  [ ] fail

## #82 Truthwatcher: bond talents and Spiritual Healing

**Needs:** a player-owned `seer` with the Truthwatcher Ideals (First to Fourth, goal items from the Handbook compendium), the talent Spiritual Healing, a healing action (for example the Progression Regrowth heal or *Recover*), Investiture 5; an allied `buddy` with a token, some focus missing.
**Steps:**
1. **Ideals.** Complete the Second Ideal goal: a prompt offers Empowered; *Enhance* then costs no Investiture. This is the shared Ideal code of #58 and #59, so only check that the Truthwatcher ids are recognised (the goal id ends in `-truthwatcher`).
2. **Offer.** Target `buddy` and use a healing action with `seer`: when the heal card appears, a prompt offers Spiritual Healing. With `seer`'s Investiture under 2, or for a card made by another character's item or a non-heal card, no prompt.
3. **Apply.** Apply the prompt: 2 Investiture is paid (less what the action itself already took), `buddy` gains half the card's heal total (rounded up) as focus, never past their maximum, and a note appears on the card. Do not press Apply on the card's health. Undo gives back the focus and the Investiture and removes the note.
4. **No target.** Use *Recover* with no target: the focus goes to `seer`.
5. **Mode.** Default **Prompt**. **Off**: no prompt.

**Expect:** Investiture is never charged twice for the same use; applying health from the card too is up to the table.
**Known limits:** the module cannot stop the card's own health button, and it does not check that the target is willing. A healing rider added after the prompt (Applied Medicine) counts, because the total is read when you press Apply.
**Manual talents of this issue:** Third Ideal and Fourth Ideal (README). Invested, Deepened Bond, Take Squire and Wound Regeneration are the shared bond talents checked in #59.
**Result:** [ ] pass  [ ] fail

## #83 Truthwatcher: Enlightened talents and the d20 pool

**Needs:** a player-owned `seer` (tier 2) with the talents Glimpse the Future, Alter Fortune and Vision Void (Handbook compendium), Investiture 5, with a token; an allied `buddy` and a hostile `foe` with tokens near each other in a scene (`foe` within 30 feet of `seer`, then further); a second client or user for `buddy` if possible.
**Steps:**
1. **Alter Fortune, refill.** Long rest `seer`: a whispered roll shows 3 d20s (1 + tier) and the numbers are stored (`flags.sargas-cosmere-automations.d20Pools.alter-fortune`). A second long rest rolls new ones; a short rest does nothing.
2. **Replace d20.** Have `buddy` and then `foe` roll a test (skill or attack): the card gets a *Replace d20 (Alter Fortune, seer)* button for `seer`'s player (or the GM with `seer` controlled), whose tooltip lists the numbers left. `seer`'s own test cards get none. Pressing it asks which number (skipped with one number), puts it on the d20 that counts (the kept die with advantage), recomputes the total, adds a note, and removes the number. The button is gone on that card afterwards.
3. **Outcome re-read.** Do it on an attack card against a target: if the new total flips hit and miss, the card's result and the module's outcome announcement follow the new total (features that already acted on the old result are not undone).
4. **Vision Void.** Give `seer` Vision Void and have `foe` own the talent Alter Fortune with a pool: `foe`'s button no longer shows on `seer`'s cards or on `buddy`'s while `buddy` is inside `seer`'s spren bond range (30 feet, 100 with Deepened Bond). Move `buddy` out of range: the button returns. `foe`'s own allies are unaffected.
5. **Glimpse the Future.** On `seer`'s own d20 test card a prompt offers the talent when `seer` has Investiture. Apply with Investiture 5: with a plot die on the card it asks how many dice (1 or 2) and which, takes that many Investiture, rerolls them, and the card shows the new d20 and plot die with a note. Undo puts the old faces back and refunds the Investiture. A second prompt in the same round (in a started combat) is refused with a message; outside combat there is no limit.
6. **Modes.** Alter Fortune and Glimpse the Future default to **Prompt**; Vision Void to **Auto**. **Off** hides the buttons and prompts (and Vision Void then protects nobody).

**Expect:** Investiture is charged once, per die; a pool number is spent once; a card takes one Alter Fortune replacement per Truthwatcher.
**Known limits:** whether `seer` senses the roller, and that the replacement is made as a reaction, is the table's call. Glimpse only rerolls the d20 and the plot die of the test card, not damage dice. Rerolling or replacing after an attack's hit has already triggered other features does not undo them. Dice So Nice animation for Glimpse needs that module.
**Manual talents of this issue:** Future Sight and Search the Past (README); the second paragraph of Vision Void (enemies never seeing visions of an event) is played at the table.
**Result:** [ ] pass  [ ] fail

## #85 Willshaper: bond talents and Spiritual Cohesion

**Needs:** a player-owned `leader` with the Willshaper Ideals (First to Fourth, goal items from the Handbook compendium; complete the Second Ideal), the talent Spiritual Cohesion; two allied characters `buddy` and `pal` with tokens in a scene, and a hostile `foe`.
**Steps:**
1. **Ideals.** Complete the Second Ideal goal: a prompt offers Empowered; *Enhance* then costs no Investiture. This is the shared Ideal code of #58 and #59, so only check that the Willshaper ids are recognised (the goal id ends in `-willshaper`).
2. **Rally.** Use the Spiritual Cohesion action with `leader`: a prompt offers it. Apply: a question lists the allies on the scene; with the Second Ideal you can tick two. Each ticked ally becomes Determined until the scene ends. A second use in the same scene is refused with a message. Undo removes the condition again and gives the use back.
3. **Bonus.** Make `buddy` fail a test and press *Add Opportunity (Determined)* on the card: a prompt (for `leader`) offers Cognitive and Spiritual defense +2 for `buddy`. Apply: `buddy`'s sheet shows both defenses 2 higher and an effect named Spiritual Cohesion. Undo removes it. An ally who was not rallied gets no prompt.
4. **Scene end.** End the scene: the effect and any unused Determined are gone.
5. **Mode.** Default **Prompt**. **Auto** applies both parts at once (the ally question still opens); **Off** does nothing.

**Expect:** Spiritual Cohesion costs only what the Handbook action itself charges; nothing extra is taken.
**Known limits:** the prompt on the bonus goes to whoever owns `leader`, and only appears while `leader` has a token on the scene; whether the allies can be influenced is the table's call; the question lists every ally on the scene, not only those in range.
**Manual talents of this issue:** Third Ideal and Fourth Ideal (README). Invested, Deepened Bond, Take Squire and Wound Regeneration are the shared bond talents checked in #59.
**Result:** [ ] pass  [ ] fail

## #87 Windrunner: bond talents

**Needs:** a player-owned `radiant` with the Windrunner Ideals (First to Fourth, goal items from the Handbook compendium: ids end in `-windrunner`) and the talents First and Second Ideal (Windrunner), Invested, Deepened Bond, Take Squire and Wound Regeneration.
**Steps:**
1. **Ideals.** Complete the *Speak the Second Ideal* goal: a prompt offers Empowered, and *Enhance* then costs no Investiture. Nothing Windrunner-specific is coded; this only checks that the shared Ideal code reads the `-windrunner` ids.
2. **Shared bond talents.** Repeat the checks of #58 for Invested, Deepened Bond, Take Squire and Wound Regeneration.

**Expect:** the same behavior as the other orders.
**Known limits:** Reverse Lashing and the Third and Fourth Ideal rewards are manual (README).
**Manual talents of this issue:** Reverse Lashing, Third Ideal, Fourth Ideal (README).
**Result:** [ ] pass  [ ] fail

## #88 Adhesion surge talents

**Needs:** sargas-cosmere-infusion active; a player-owned `binder` with Adhesion ranks and the talents Extended Adhesion and Living Adhesion; a hostile `foe` and an ally `buddy` with tokens, and a token for `binder`.
**Steps:**
1. **Living Adhesion.** Use Adhesion on `foe` with the infusion module so that it gets its Restrained effect (the Restrained status shows). Target `foe` with `buddy` and make an attack: the roll dialog lists *Living Adhesion* and the roll is made with advantage.
2. **Not stuck.** End the infusion (the effect disappears): the same attack has no Living Adhesion line. An attack against a character with only an ordinary Restrained status gets no Living Adhesion line either.
3. **Skills tests.** A plain skill test against `foe` is not affected (attacks only).
4. **Mode.** Default **Auto**. **Off**: no advantage from the module.

**Expect:** the module adds only the advantage; Restrained and the physical-test disadvantage come from the infusion module and the system.
**Known limits:** without sargas-cosmere-infusion nothing carries the Living Adhesion effect, so nothing happens.
**Manual talents of this issue:** Superior Bond (README). The other talents are infusion features of the other module.
**Result:** [ ] pass  [ ] fail

## #90 Singer forms

**Needs:** a player-owned `singer` with the talents Change Form, Forms of Finesse, Forms of Resolve, Forms of Wisdom, Forms of Destruction, Forms of Expansion and Forms of Mystery (and the form actions they grant, from the Handbook compendium), focus 4, Investiture 3, a token; a hostile `foe` with a token. Change forms by using the form's action (the system stores the active one in `flags.cosmere-rpg.mode.singer-form`).
**Steps:**
1. **Artform.** In Artform roll a Crafting test: the roll shows advantage with *Forms of Finesse* in its note. Roll a Persuasion test: the dialog has a switch *Artform: this is an entertaining test*, off by default; switching it on gives advantage. In Nimbleform the dialog has neither.
2. **Workform.** Give `singer` Exhausted [2] and roll a test: the penalty is -2 in other forms and gone in Workform (the status stays on the sheet). Leave the form: the penalty is back.
3. **Relayform, Slowed.** Give `singer` Slowed (or Prone): in Relayform the movement rates are normal and the module's *Slowed* effect is gone; out of the form the halved rates return. Changing form updates it within a moment.
4. **Relayform, focus.** In Relayform open an Agility, Stealth or Thievery roll: the dialog has *Relayform: spend 1 focus for advantage*, off by default. Switch it on and roll: advantage, then a prompt asks to pay 1 focus (Apply takes it, Undo gives it back; mode Auto pays at once). With 0 focus the switch is not offered. Other skills and attacks never show it.
5. **Mediationform.** Use *Aid*: the consume dialog shows focus 0 with a note. In another form it costs 1.
6. **Stormform.** Use *Unleash Lightning* on `foe` and hit: a prompt offers Disoriented until the end of `foe`'s next turn (Undo removes it). A miss, another attack, or another form gives no prompt.
7. **Nightform.** Change into Nightform with no d20s stored: two d20s are rolled in a whispered message and stored (`flags.sargas-cosmere-automations.d20Pools.nightform`). A test card of `foe` or an ally then shows *Replace d20 (Nightform, singer)*; pressing it works as for Alter Fortune (#83). The button is not shown on the singer's own cards, and not in another form. A long rest while in Nightform rolls a new pair.
8. **Decayform.** In Decayform target `foe` and use *Decaying Touch*: a prompt asks to pay (1 focus or 1 Investiture; a choice when both are possible). Apply: the payment is taken and `foe` carries a block. `foe`'s next Recover (or focus given by a talent such as Galvanize, or Rallying Shout) restores nothing and a chat line says so; the block is then gone, and it also ends with the scene. Undo lifts it and refunds.
9. **Modes.** Forms of Finesse, Resolve and Wisdom default to **Auto**; Forms of Destruction, Expansion and Mystery to **Prompt**. **Off** switches the matching part off (Workform then pays the Exhausted penalty again).

**Expect:** the module only adds what the form's own effects do not: attribute, focus and deflect bonuses come from the Handbook items and are not doubled.
**Known limits:** Unleash Lightning's damage dice and its 1 focus or 1 Investiture cost are whatever the Handbook action carries (the larger dice at higher Discipline ranks are not added by the module); the action ids `unleash-lightning` and `decaying-touch` are guesses until the Handbook ID check (Automation settings) confirms them. Decaying Touch is paid by the module's prompt, so check the Handbook action does not also charge it. Whether the touched character is within reach is not measured. The block is only seen by Recover, focus given by talents and Rallying Shout; a healing card applied by hand is not stopped. Nightform's pool rolls again each time the form is taken with no numbers left (the Handbook says each session) and after a long rest in the form. Whether the singer senses the roller and the reaction itself are the table's call.
**Manual talents of this issue:** Change Form, Warform, Scholarform, Direform, Envoyform, Sporadic Premonitions (README).
**Result:** [ ] pass  [ ] fail

## #91 Singer: Ambitious Mind

**Needs:** a player-owned `singer` with the talent Ambitious Mind (Handbook compendium).
**Steps:**
1. **Defense.** Open the sheet: Cognitive defense is 2 higher and an effect named *Ambitious Mind* is on the character (none if the Handbook item already carries the bonus itself, in which case the defense still rises by 2 only once).
2. **Remove.** Delete the talent: the effect goes and the defense returns.
3. **Mode.** Default **Auto**. **Off**: no effect.

**Expect:** Cognitive defense +2, once.
**Known limits:** the Discipline test after a Complication with a Voidspren bonded is made by hand.
**Manual talents of this issue:** the Voidspren test (README).
**Result:** [ ] pass  [ ] fail
