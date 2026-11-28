# Sargas Cosmere Automations — Plan (draft for approval)

Foundry VTT **v13** module for the **Cosmere RPG** system (`cosmere-rpg` 3.1.x, The Metalworks) that automates
Stormlight rules: conditions, stances, the Recover action, and then talents and surges path by path.

> Status: **plan only, nothing implemented.** Implementation starts after you approve this plan.
> Unofficial fan module, not affiliated with The Metalworks, Brotherwise Games or Dragonsteel.
> The system repo is a read-only reference: no issues, PRs or contact with it.

## Decisions so far

| Topic | Decision |
|---|---|
| Scope, in order | Conditions, Stances, Recover, then Talents & Surges |
| Talent order | Path by path, in book order |
| Content source | Official premium module `cosmere-rpg-stormlight-handbook`. Items are matched by `system.id` (plus `system.power` for surge talents and `system.modality` for stances), never by name |
| Autonomy | **Prompt, then apply** by default. Each feature can be set to *Auto*, *Prompt* or *Off* |
| Stack | Plain JavaScript ES modules, no build step |
| sargas-cosmere-infusion | **Complement it.** This module never redoes what it does, and recommends installing it |
| Setting | Stormlight only. The structure allows Mistborn later, but nothing is planned for it |

---

## 1. What I learned

### 1.1 The system (cosmere-rpg 3.1.2, Foundry 13.346–13.351)

Already handled by the system (we build on it, not replace it):

- Attack cards show hit/miss per target against Physical, Cognitive and Spiritual defense.
- Damage cards have Apply / graze / crit buttons. `actor.applyDamage` handles deflect, Pierce and immunities.
- Fast/slow turns, with bosses getting both. "Turn start" = the combatant's `flags.cosmere-rpg.activated` flips to true.
- Stances: a talent with `system.modality: 'stance'`. The active stance is in the actor flag `mode.stance`,
  set with `actor.setMode`. Hooks `cosmere-rpg.modeActivateItem` / `modeDeactivateItem` fire on change.
- An **item event system** (rules stored on items, run on events like `use`, `add-to-actor`, `equip`).
  Other modules can register new event types and handlers through `cosmereRPG.api`.

Gaps we fill:

- **Conditions have no mechanics.** The 20+ statuses are only icons.
- **Stances have no effects.** Vigilant Stance on your character has no effects and no rules attached.
- **Recover** rolls the recovery die and applies it all to health. The rule lets you split it between health and focus.
- **Per-scene uses never reset.** Nothing in the system recharges `per_scene` uses, so Recover stays spent.
- Talents from the Handbook only carry character-building rules (grant items/expertises). None of them act in play.

Extension points we will use:

| Need | Hook / API |
|---|---|
| Change a roll before it happens (advantage, penalty, opportunity range) | `cosmere-rpg.pre<Context>RollConfiguration(config, source)`: `config.advantageMode`, `config.parts`, `config.opportunity` are editable |
| Rolls made with fast-forward (skip dialog) | `cosmere-rpg.pre<Context>Roll(roll, source, config)`: the configuration hook does **not** fire, see risk R1 |
| Item used (stance entered, Recover, reactions) | `cosmere-rpg.preUseItem` / `useItem` |
| Damage taken (Unconscious at 0, reactions on hit) | `cosmere-rpg.preApplyDamage` / `applyDamage` |
| Rest (Exhausted −1 after long rest) | `cosmere-rpg.rest(actor, type)` |
| Round and turn timing | `cosmere-rpg.combatRoundStart` / `combatRoundEnd`, `updateCombatant` (activated flag) |
| Writes on documents the user doesn't own | Foundry v13 queries: `CONFIG.queries` + `User#query` to the active GM (no socketlib) |

### 1.2 Rules (Stormlight Handbook)

Used only as a reference. The module encodes mechanics (numbers, timing) in its own words and ships **no rules text**,
in code, language files or GitHub issues (the repo is public).

- Condition durations count by **phase** (fast PC, fast NPC, slow PC, slow NPC): an effect lasts until the start of
  the same phase next round. "Until the end of your next turn" ends with that turn, fast or slow.
- Stances: enter by using the talent, end by choice, by entering another stance, or at the end of the scene.
  By default stances only work in combat.
- Recover: 2 actions, once per scene, roll the recovery die and recover health and/or focus.

### 1.3 Your earlier module, sargas-cosmere-infusion

Already covers, so **out of scope here**: surge infusions and drain, Regenerate, Enhance upkeep, Tunneling and
Gravitational Support upkeep, the infusion effects of Abrasion, Adhesion, Gravitation, Progression and Tension,
Empowered refilling Investiture, spheres. When that module is active, this one skips those features. When it isn't,
they're simply missing; we don't duplicate them.

It also confirmed how the Handbook module stores data: surge `power` items with `system.id` = skill key
(`abr adh chs dvs grv ill prg tsn trs trp`), talents with `system.id` slugs and `system.power`, max Investiture from
an active effect on the First Ideal.

---

## 2. Architecture (plain JS, no build)

```
sargas-cosmere-automations/
  module.json             esmodules: scripts/main.js; requires system cosmere-rpg >= 3.1.0
                          recommends cosmere-rpg-stormlight-handbook, sargas-cosmere-infusion
  scripts/
    main.js               init / setup / ready wiring
    constants.js          MODULE_ID, flag keys, feature modes
    settings.js           settings + "Automation settings" menu (feature × Auto/Prompt/Off)
    core/
      registry.js         loads feature descriptors, binds each hook once, dispatches to matching features
      match.js            find items on an actor by type / system.id / power / modality
      prompt.js           "Prompt, then apply" chat card: Apply / Skip, then "Applied by X", Undo when possible
      relay.js            GM relay through v13 queries for writes on unowned actors/tokens
      effects.js          create / update / remove managed ActiveEffects (flagged with feature id and origin)
      timing.js           turn start/end, phase tracking, duration expiry, scene end (combat deleted)
      roll-mods.js        collects roll modifiers from all features; applies them in both roll hooks
      compat.js           checks system version, Handbook module, infusion module
    rules/                pure functions, no Foundry globals (unit tested)
      duration.js  exhausted.js  recover-split.js  stance-rules.js ...
    features/
      conditions/<status>.js
      stances/framework.js  stances/<stance-id>.js
      recover/recover.js
      talents/<path>/<talent-id>.js
      surges/<surge>.js
  templates/  styles/module.css  lang/en.json
  tests/      node --test, for scripts/rules/*
  TESTING.md  manual checklist in Foundry, one section per feature
  .github/workflows/release.yml   on tag v*: set version + download URL in module.json, zip, attach to release
```

**Feature descriptor.** Every automation is one small file of the same shape, so features are easy to add, review and turn off:

```js
export default {
  id: 'stance.vigilant-stance',
  group: 'stances',                       // groups in the settings menu
  match: { type: 'talent', id: 'vigilant-stance' },
  defaultMode: 'prompt',                  // auto | prompt | off
  skipIf: ['sargas-cosmere-infusion'],    // optional: modules that already do this
  effects: [/* managed ActiveEffect changes while active */],
  rollMods: (ctx) => [/* { advantage | disadvantage | bonus | opportunity } */],
  hooks: { preUseItem(item, options, ctx) { /* ... */ } },
};
```

**Who confirms.** The prompt goes to the owning player who is online, else the GM. A setting sends every prompt to the GM instead.

**Tooling without a build.** `// @ts-check` + JSDoc in files for editor hints, ESLint and `node --test` in CI.
`package.json` holds dev tools only; Foundry loads the files as they are. For local development, link the repo folder
into `Data/modules/sargas-cosmere-automations`.

**Release.** Manifest URL:
`https://github.com/sargas79/sargas-cosmere-automations/releases/latest/download/module.json`.

---

## 3. Milestones

Each milestone ends with a tagged release you can install.

### M0 — Foundation

Scaffold, settings menu, registry, item matcher, prompt card, GM relay, managed effects, timing, roll modifiers,
compat checks, CI (lint + tests), release workflow, TESTING.md skeleton.
Includes a **spike** to settle risks R1–R3 before features are built on top.

### M1 — Conditions

| Condition | Automation | Default |
|---|---|---|
| Afflicted [damage] | Stackable. Each instance stores formula and type. At the end of the affected character's turn: roll and apply damage | Prompt |
| Determined | On a failed test, the roll card gets "Add Opportunity (Determined)"; using it removes the condition | Prompt |
| Disoriented | Disadvantage on Perception tests; reactions flagged as unavailable (warning when used) | Auto |
| Empowered | Advantage on all tests; removed at scene end. Investiture refill only when the infusion module is off | Auto |
| Enhanced [+N attribute] | Stackable, one per attribute. Bonus to that attribute's tests and Speed movement; must not raise defenses or max resources (R2) | Auto |
| Exhausted [−N] | Cumulative penalty on all tests; −1 after each long rest, removed at 0 | Auto |
| Focused | Focus costs −1 (min 0) when using items | Auto |
| Immobilized | Movement 0; token drag blocked (with GM override) | Auto |
| Prone | Applies Slowed; melee attacks against the character gain advantage; "Stand up" button, then −5 ft movement until next turn start | Auto |
| Restrained | Movement 0; disadvantage on all tests, with an "escape test" toggle in the roll dialog | Auto |
| Slowed | Movement halved | Auto |
| Stunned | Turn-start notice: 2 fewer actions, no reaction; reactions flagged as unavailable | Auto |
| Surprised | No reactions, can't switch to a fast turn (blocked in the tracker), 1 fewer action; removed after the next turn | Auto |
| Unconscious | Applied at 0 health together with Prone; forced slow turn; PCs get "Regain consciousness" at end of turn; NPCs wake when healed to 1+ | Prompt |
| Durations | Apply a condition for N rounds from the token HUD or API; it expires at the start of the same phase next round | — |

Statuses that aren't conditions (Blind, Burrowing, Flying, Hidden, Invisible…) and Depleted/Diminished stay icon-only in M1.

### M2 — Stances and Recover

**Stance framework.** On stance activation, apply that stance's managed effects and roll modifiers; remove them when
the stance ends. End the stance at scene end. Block stances out of combat unless the character has Practiced Kata
(then entering mid-conversation costs 1 focus). With Practiced Kata, offer Vigilant Stance at combat start unless Surprised.

| Stance | Automation |
|---|---|
| Vigilant | Dodge and Reactive Strike cost 1 less focus; notes that other stances can be entered for less |
| Flamestance | Advantage on Intimidation; reminder for the single-enemy bonus |
| Ironstance | Advantage on Insight; when grazed or missed, prompt a Reactive Strike against the attacker |
| Vinestance | Physical and Cognitive defense +1; after being hit or grazed in melee, prompt the Athletics response |
| Stonestance | Deflect +1; reminder for the extra cost to attack allies |
| Windstance | Advantage on Agility; reminder for the multi-enemy bonus |
| Bloodstance | Opportunity range +2 on attacks and physical tests; all defenses −2 |

Stances from other paths are added in their path milestone using the same framework.

**Recover.** After the recovery roll, a split dialog (health / focus, defaulting to health first) replaces the all-to-health heal.
Per-scene uses (Recover and any other `per_scene` item) reset at scene end, with a setting to turn that off.

### M3 → M8 — Heroic path talents, book order

M3 Agent · M4 Envoy · M5 Hunter · M6 Leader · M7 Scholar · M8 Warrior (talents not done in M2).

Each path milestone starts with a **triage issue** (Opus): read the path in the Handbook and its items in the
premium compendium, check what the premium module already automates, and sort every talent into:

| Kind | Example handling |
|---|---|
| Passive | Managed effect (e.g. Hardy: +1 max health per level) |
| Roll modifier | Advantage, bonus, opportunity range in `roll-mods` |
| Reaction / trigger | Prompt card when the trigger happens (hit, graze, miss, damage taken, turn start) |
| Action rider | Extra damage, focus loss, push, condition on hit, added to the action's chat card |
| Resource | Focus / Investiture / uses changes |
| Narrative | Not automated; listed in the README as manual |

The triage produces the task issues for that milestone. Haiku creates them; Sonnet implements them.

### M9 — Radiant core

Shared bond talents (Invested, Deepened Bond, Take Squire, Wound Regeneration) and swearing an Ideal (offer Empowered).

### M10 → M18 — Radiant orders, book order

M10 Dustbringer · M11 Edgedancer · M12 Elsecaller · M13 Lightweaver · M14 Skybreaker · M15 Stoneward ·
M16 Truthwatcher · M17 Willshaper · M18 Windrunner.

Each has a triage issue, one issue for the order's bond talents (Ideals and its unique talent), and one issue per
surge **the first time that surge appears in book order**: Abrasion and Division (Dustbringer), Progression (Edgedancer),
Transformation and Transportation (Elsecaller), Illumination (Lightweaver), Gravitation (Skybreaker), Cohesion and
Tension (Stoneward), Adhesion (Windrunner). Truthwatcher also gets the Enlightened talents. Surge issues cover only
what the infusion module doesn't track.

### M19 — Singer ancestry

Change Form and the singer forms (likely on the stance framework), and Ambitious Mind.

### Issue layout

Milestones group the work (no epic issues). Specs are generated into `docs/issue-specs.json` (91 issues) and
previewed in `docs/issue-specs.md`. Talent issues list names and printed page numbers only; the mechanics spec is
added by Opus as a comment during triage. A talent shared by several specialties (Hardy, Mighty, Composed…) is
implemented the first time it appears and only verified later.

---

## 4. Workflow

| Step | Who | Output |
|---|---|---|
| Plan, triage, issue specs | **Opus** | This plan; one triage per milestone with issue titles, bodies and acceptance criteria |
| Create GitHub issues | **Haiku** | Labels (`m0`…, `feature`, `condition`, `stance`, `talent`, `triage`), milestones, one epic per milestone with task issues as sub-issues, copied from Opus' specs |
| Implement | **Sonnet** | One branch and PR per issue (`feat/<issue>-<slug>`, "Closes #n"), with unit tests and TESTING.md steps |
| Validate | **Opus** | Reviews each PR against the issue's acceptance criteria, the plan and the no-rules-text rule |
| Merge | **Opus** | Merges each milestone PR after review and green CI (one PR per milestone, one commit per issue) |
| Test in Foundry | **You** | Runs TESTING.md and the Handbook ID check in v13 once every milestone is in |

Issues and PRs are written in our own words, with Handbook page numbers instead of quotes.

---

## 5. Risks to settle in the M0 spike

| # | Risk | Plan |
|---|---|---|
| R1 | Fast-forward rolls skip `preRollConfiguration`, so modifiers would be lost | Apply the same modifiers in `preRoll` by editing the roll's options/terms; verify both paths |
| R2 | Attribute `bonus` may feed derived defenses, which Enhanced must not change | Check derived data; if needed, apply Enhanced to skill and movement values instead of the attribute |
| R3 | The premium module might already ship effects for some conditions or talents, and its ids can't be read during development | Ids are derived (slugged names, checked against the Luraneth export and sargas-cosmere-infusion) and kept in `scripts/data/handbook-ids.js`; the in-module *Handbook ID check* lists wrong ids and items that already carry effects, run once in v13 |
| R4 | System updates change hooks or data paths | Compatibility pinned to cosmere-rpg 3.1.x; `compat.js` warns on unknown versions |
| R5 | Overlap with the infusion module | Features list `skipIf: ['sargas-cosmere-infusion']`; checked in M1 for Empowered |
| R6 | Action economy isn't tracked by the system, so Stunned/Surprised can only inform, not enforce | Turn-start notices and reaction warnings now; a full action tracker could be a later milestone |

---

## 6. Open questions

1. ~~Merging~~: decided, Opus merges each milestone PR after its review passes and CI is green. The owner tests everything in v13 once all milestones are implemented.
2. ~~Issue batches~~: decided, all milestones' issues are created up front; triage adds the per-talent specs later.
3. **Action economy:** keep it out (notices only, as in R6), or add an action/reaction tracker milestone after M2?
