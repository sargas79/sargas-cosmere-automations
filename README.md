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
- Hunters get two small sheet buttons: a crosshair (*Quarry*) to pick or end the quarry from the targeted token, and a paw
  (*Companion*, with Animal Bond) to link the animal companion that Animal Bond, Protective Bond, Feral Connection and Hunter's
  Edge work on.
- Leaders give allies a command die (Decisive Command): the ally's next test card shows an *Add command die* button, and the Leader
  talents that grow the die add a button for the Leader's own die on their cards.
- Radiants get a small wand button (*Infusions*) in the sheet header while sargas-cosmere-infusion is not active: tick the surges a
  character is infused with, so features that ask "is this character infused with Gravitation?" have an answer. With that module active
  its own records answer instead and the button is hidden.
- Items are matched by `system.id`, item type, `system.power` and `system.modality`, never by name.

## Manual talents

Some talents have no effect the module can apply: they are build choices, story hooks, extra actions (the system does not
track action economy) or costs paid by hand. They get no code and no settings entry; the character sheet and the table
handle them.

**Agent**

- Baleful (Investigator): a social cost on resisting the character's influence, decided at the table.
- Quick Analysis (Investigator): grants a restricted extra action, and action economy is not tracked.
- Cover Story (Spy): a false identity and a cultural expertise, both character-building choices.
- High Society Contacts (Spy, Diplomat): the expertise is a build choice and the paid bonus depends on the scene.
- Mercurial Facade (Spy): a narrative disguise, with a consequence the GM decides.
- Plausible Excuse (Spy): a narrative reaction when discovered.
- Subtle Takedown (Spy): an Insight attack against Cognitive defense whose on-hit effects are resolved at the table.
- Fast Talker (Thief): grants a restricted extra action, and action economy is not tracked.
- Risky Behavior (Thief): raising the stakes is already in the roll dialog; the focus cost is paid by hand.
- Shadow Step (Thief): hiding after Disengage is resolved by the GM.
- Trickster's Hand (Thief): grants a restricted extra action, and action economy is not tracked.
- Underworld Contacts (Thief): a situational social bonus.

**Envoy**

- Foresight (Mentor): grants an extra reaction, and action economy is not tracked.
- Withering Retort (Diplomat): it has to be used before an attack is rolled against the character, which the module cannot catch reliably. Use Steadfast Challenge as a reaction by hand and raise deflect for that attack yourself.

**Hunter**

- Exploit Weakness (Archer): a cheaper Gain Advantage against the quarry, and action economy is not tracked.
- Unrelenting Salvo (Archer): lifts a limit on how often a ranged weapon may Strike, which the module does not track.
- Killing Edge (Assassin): expertises and expert traits are character-building; check on the sheet that the weapon shows the traits.
- Sidestep (Assassin): an extra reaction that may only be used to Dodge, and action economy is not tracked.
- Deadly Trap (Tracker): placing and triggering traps is run by the GM at the table.
- Experienced Trapper (Tracker): foraging and tool-making upgrades, and the trap upgrades that follow Deadly Trap.

**Leader**

- Imposing Posture (Champion): resisting influence is not an event the module can see, so the Disoriented rider is applied by hand.
- Through the Fray (Officer): grants an ally an extra action, and action economy is not tracked.
- Well Supplied (Officer): requisitioning supplies is narrative, and the expertise is a build choice.
- Grand Deception (Politico): a narrative ruse the GM judges for plausibility.
- Rumormonger (Politico): a situational social bonus, and the expertise is a build choice.
- Set at Odds (Politico): hostility between targets is a narrative result.
- Baleful (Politico): shared with the Agent path, see above.

**Scholar**

- Efficient Engineer (Artifabrian): crafting is not part of the combat rolls the module watches.
- Experimental Tinkering (Artifabrian): a crafting talent, resolved at the table.
- Fine Handiwork (Artifabrian): a crafting talent, resolved at the table.
- Inventive Design (Artifabrian): a crafting talent, resolved at the table.
- Overcharge (Artifabrian): fabrial attacks are not modelled.
- Prized Acquisition (Artifabrian): a gemstone and a crafting expertise, both story and build choices.
- Ongoing Care (Surgeon): treatment during a rest, resolved at the table.

**Warrior**

- Cautious Advance (Soldier): a move that grants an action only for Brace or Gain Advantage; neither is tracked.
- Precise Parry (Shardbearer): a reaction with its own test before the hit lands, which the module cannot catch in time.
- Shard Training (Shardbearer): a build choice (expertises, Shardplate charges) plus extra grazes on a Shardblade Strike, resolved at the table.

**Radiant**

- Deepened Bond (all orders): the 100-foot range is automated; the one-focus discount on giving the spren a task is paid by hand.
- Third Ideal and Fourth Ideal (Dustbringer): the Shardblade and Shardplate rewards are handled at the table.
- Reverse Abrasion (Abrasion): friction rules for terrain and objects, applied by the GM.
- Distant Surgebinding, Frictionless Motion, Graceful Skating, Smooth Operator and Stormlight Reclamation (Abrasion): infusion features; sargas-cosmere-infusion handles them.
- Gout of Flame (Division): check the action's area and cost on the Handbook item.
- Inescapable Spark and Spark Sending (Division): range and targeting rules, kept in mind at the table.
- Unleashed Entropy (Division): an action saving and a difficulty note, handled by hand.
- Third Ideal and Fourth Ideal (Edgedancer): the Shardblade and Shardplate rewards are handled at the table.
- Third Ideal and Fourth Ideal (Elsecaller): the Shardblade and Shardplate rewards are handled at the table.
- Explosive Growth (Progression): check the Handbook action in v13.
- Font of Life (Progression): an action saving, handled by hand.
- Overgrowth (Progression): narrative plant growth, handled by the GM.
- Extended Regrowth (Progression): an infusion feature; sargas-cosmere-infusion handles it.
- Distant Surgebinding (Transformation): a range rule for the surge's actions, kept in mind at the table.
- Flamecasting (Transformation): an extra Soulcasting category the GM runs, with its own area attack.
- Persistent Transformation (Transformation): a Soulcasting difficulty cap and retry cost, handled at the table.
- Cognitive Farsight and Cognitive Vision (Transportation): narrative senses in the Cognitive Realm.
- Elsecalling and Elsegate (Transportation): realm travel, run by the GM.
- Third Ideal and Fourth Ideal (Lightweaver): the Shardblade and Shardplate rewards are handled at the table.
- Physical Illusion, Endless Illusions, Lingering Lightweavings, Multiplicative Lightweaving and Stormlight Reclamation (Illumination): infusion features; sargas-cosmere-infusion handles them.
- Third Ideal and Fourth Ideal (Skybreaker): the Shardblade and Shardplate rewards are handled at the table.
- Soaring Destruction (Skybreaker): the extra action after a Basic Lashing is played at the table.
- Aerial Squadron, Flying Ace, Group Flight, Master of the Skies and Multiple Lashings (Gravitation): infusion features; sargas-cosmere-infusion handles them (the melee attack Flying Ace pays focus for is made by hand).
- Stable Flight (Gravitation): the system adds no flying penalty to ranged attacks, so there is nothing to lift.
- Third Ideal and Fourth Ideal (Stoneward): the Shardblade and Shardplate rewards are handled at the table.
- Flowing Earth, Memories of Stone, Stone Spear, True Stoneshaping and Unbound Cohesion (Cohesion): movement and narrative shaping played at the table; the Handbook action already rolls the Stone Spear attack.
- Through the Stone and Tunneling (Cohesion): infusion features; sargas-cosmere-infusion handles them.
- Cloth Mastery and Surface Tension (Tension): narrative shaping played at the table.
- Clothsmith, Extended Tension, Fine Control, Rigged Weaponry and Stormlight Reclamation (Tension): infusion features; sargas-cosmere-infusion handles them (the extra die on a weapon made with Tension is added by hand).
- Third Ideal and Fourth Ideal (Windrunner): the Shardblade and Shardplate rewards are handled at the table.
- Reverse Lashing (Windrunner): the attraction effect is narrative; sargas-cosmere-infusion tracks the infusion if one is made.
- Adhesive Trap, Binding Shot, Binding Strike, Distant Surgebinding, Extended Adhesion and Stormlight Reclamation (Adhesion): infusion features; sargas-cosmere-infusion handles them.
- Superior Bond (Adhesion): the automatic win on the opposed test is applied at the table.
- Third Ideal and Fourth Ideal (Truthwatcher): the Shardblade and Shardplate rewards are handled at the table.
- Future Sight (Truthwatcher): the visions are the GM's to give; nothing to automate.
- Search the Past (Truthwatcher): a narrative vision after a Lore test, played at the table.
- Third Ideal and Fourth Ideal (Willshaper): the Shardblade and Shardplate rewards are handled at the table.

**Singer**

- Change Form (key talent): the Handbook already runs forms as actions whose effects the system switches; nothing to add. Dullform and Mateform have no rules to automate.
- Warform (Forms of Resolve): the jump distances are played at the table.
- Scholarform (Forms of Wisdom): the temporary expertise and skill rank are chosen and tracked by hand.
- Direform (Forms of Destruction): trading a Reactive Strike for a Grapple is the player's call.
- Envoyform (Forms of Expansion): the languages and the advantage on reading intentions are applied at the table.
- Sporadic Premonitions (Nightform): glimpses are the GM's to give. The prerolled d20 pool itself is automated.
- Ambitious Mind: the Discipline test after a Complication while a Voidspren is bonded is made by hand.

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
