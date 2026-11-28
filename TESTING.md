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

**Expect:** exactly one line `sargas-cosmere-automations | ready (0.1.0)` and no red errors.
**Result:** [ ] pass  [ ] fail
