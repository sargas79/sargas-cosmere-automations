# Sargas Cosmere Automations

A [Foundry VTT](https://foundryvtt.com) v13 module for the **Cosmere RPG** system (`cosmere-rpg` 3.1.x) that automates
Stormlight rules: conditions, stances, the Recover action, and then talents and surges, path by path.

> Unofficial fan module. It is not affiliated with or endorsed by The Metalworks, Brotherwise Games or Dragonsteel.
> It ships no rules text: automations are written in the module's own words and matched to items by their ids.

## Status

Early development. The foundation (settings, feature registry, prompt cards, GM relay, managed effects, timing and
roll modifiers) comes first; the automations themselves follow milestone by milestone. See [PLAN.md](PLAN.md).

## How it works

- Every automation is a small descriptor with a default mode: **Auto**, **Prompt** or **Off**.
  The GM changes the mode per feature in *Game Settings > Configure Settings > Sargas Cosmere Automations > Automation settings*.
- **Prompt** (the default for most features) posts a chat card with *Apply* and *Skip* buttons before anything changes.
- Items are matched by `system.id`, item type, `system.power` and `system.modality`, never by name.

## Requirements

- Foundry VTT v13 (13.346 or newer)
- The `cosmere-rpg` system, 3.1.0 or newer
- The official **Stormlight Handbook** module (`cosmere-rpg-stormlight-handbook`). It provides the talents and surges
  that the automations are matched against. Features that need it do nothing without it.
- Recommended: [sargas-cosmere-infusion](https://github.com/sargas79/sargas-cosmere-infusion), which tracks surge
  infusions and their upkeep. This module skips anything that module already does.

## Install

In Foundry, open *Add-on Modules > Install Module* and paste the manifest URL:

```
https://github.com/sargas79/sargas-cosmere-automations/releases/latest/download/module.json
```

## Development

No build step: Foundry loads the files in `scripts/` as they are.

```
npm install
npm run lint
npm test
```

To try changes in Foundry, link this folder into your user data as `Data/modules/sargas-cosmere-automations`
(a symlink or junction), then enable the module in a Cosmere RPG world. [TESTING.md](TESTING.md) lists manual checks.

Pure rule logic lives in `scripts/rules/` (no Foundry globals) and is unit tested in `tests/`.

## License

[MIT](LICENSE)
