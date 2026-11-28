# Issue specs: 20 milestones, 91 issues

## M0 Foundation (10)
_Scaffold, core services, CI/release, roll-hook spike. Ends with an installable v0.1.0._

- Scaffold the module (plain JS ES modules)  `type:infra, agent:sonnet`
- CI and release workflow  `type:infra, agent:sonnet`
- Settings and the Automation settings menu  `type:infra, agent:sonnet`
- Feature registry and item matcher  `type:infra, agent:sonnet`
- Prompt card: Prompt, then apply  `type:infra, agent:sonnet`
- GM relay via Foundry v13 queries  `type:infra, agent:sonnet`
- Managed active effects helper  `type:infra, agent:sonnet`
- Turn, phase and scene timing  `type:infra, agent:sonnet`
- Roll modifier pipeline (spike R1)  `type:infra, spike, agent:sonnet`
- Compatibility checks and data spike (R2, R3)  `type:infra, spike, agent:sonnet`

## M1 Conditions (11)
_Mechanics for the Handbook conditions (pp. 293–295) and phase-based durations._

- Condition durations  `type:feature, area:conditions, agent:sonnet`
- Afflicted  `type:feature, area:conditions, agent:sonnet`
- Determined  `type:feature, area:conditions, agent:sonnet`
- Disoriented  `type:feature, area:conditions, agent:sonnet`
- Empowered  `type:feature, area:conditions, agent:sonnet, infusion-overlap`
- Enhanced  `type:feature, area:conditions, agent:sonnet`
- Exhausted  `type:feature, area:conditions, agent:sonnet`
- Focused  `type:feature, area:conditions, agent:sonnet`
- Movement conditions: Immobilized, Restrained, Slowed, Prone  `type:feature, area:conditions, agent:sonnet`
- Stunned and Surprised  `type:feature, area:conditions, agent:sonnet`
- Unconscious  `type:feature, area:conditions, agent:sonnet`

## M2 Stances and Recover (6)
_Stance framework, Warrior stances, Recover health/focus split, per-scene use reset._

- Stance framework  `type:feature, area:stances, agent:sonnet`
- Vigilant Stance and Practiced Kata  `type:feature, area:stances, agent:sonnet`
- Duelist stances: Flamestance, Ironstance, Vinestance  `type:feature, area:stances, agent:sonnet`
- Shardbearer stances: Stonestance, Windstance, Bloodstance  `type:feature, area:stances, agent:sonnet`
- Recover: split between health and focus  `type:feature, area:recover, agent:sonnet`
- Reset per-scene uses at scene end  `type:feature, area:recover, agent:sonnet`

## M3 Agent talents (5)
_Agent heroic path (Handbook pp. 73–81): key talent and three specialties._

- Triage: Agent talents  `triage, area:talents, agent:opus`
- Agent key talent: Opportunist  `type:feature, area:talents, agent:sonnet`
- Agent · Investigator talents  `type:feature, area:talents, agent:sonnet`
- Agent · Spy talents  `type:feature, area:talents, agent:sonnet`
- Agent · Thief talents  `type:feature, area:talents, agent:sonnet`

## M4 Envoy talents (5)
_Envoy heroic path (Handbook pp. 82–89): key talent and three specialties._

- Triage: Envoy talents  `triage, area:talents, agent:opus`
- Envoy key talent: Rousing Presence  `type:feature, area:talents, agent:sonnet`
- Envoy · Diplomat talents  `type:feature, area:talents, agent:sonnet`
- Envoy · Faithful talents  `type:feature, area:talents, agent:sonnet`
- Envoy · Mentor talents  `type:feature, area:talents, agent:sonnet`

## M5 Hunter talents (5)
_Hunter heroic path (Handbook pp. 90–97): key talent and three specialties._

- Triage: Hunter talents  `triage, area:talents, agent:opus`
- Hunter key talent: Seek Quarry  `type:feature, area:talents, agent:sonnet`
- Hunter · Archer talents  `type:feature, area:talents, agent:sonnet`
- Hunter · Assassin talents  `type:feature, area:talents, agent:sonnet`
- Hunter · Tracker talents  `type:feature, area:talents, agent:sonnet`

## M6 Leader talents (5)
_Leader heroic path (Handbook pp. 98–105): key talent and three specialties._

- Triage: Leader talents  `triage, area:talents, agent:opus`
- Leader key talent: Decisive Command  `type:feature, area:talents, agent:sonnet`
- Leader · Champion talents  `type:feature, area:talents, agent:sonnet`
- Leader · Officer talents  `type:feature, area:talents, agent:sonnet`
- Leader · Politico talents  `type:feature, area:talents, agent:sonnet`

## M7 Scholar talents (5)
_Scholar heroic path (Handbook pp. 106–113): key talent and three specialties._

- Triage: Scholar talents  `triage, area:talents, agent:opus`
- Scholar key talent: Erudition  `type:feature, area:talents, agent:sonnet`
- Scholar · Artifabrian talents  `type:feature, area:talents, agent:sonnet`
- Scholar · Strategist talents  `type:feature, area:talents, agent:sonnet`
- Scholar · Surgeon talents  `type:feature, area:talents, agent:sonnet, infusion-overlap`

## M8 Warrior talents (4)
_Warrior heroic path (Handbook pp. 114–121): key talent and three specialties._

- Triage: Warrior talents  `triage, area:talents, agent:opus`
- Warrior · Duelist talents (non-stance)  `type:feature, area:talents, agent:sonnet`
- Warrior · Shardbearer talents (non-stance)  `type:feature, area:talents, agent:sonnet`
- Warrior · Soldier talents  `type:feature, area:talents, agent:sonnet`

## M9 Radiant core (3)
_Mechanics shared by every Radiant order, before the per-order milestones._

- Triage: shared Radiant talents and actions  `triage, area:radiant, agent:opus`
- Shared bond talents: Invested, Deepened Bond, Take Squire, Wound Regeneration  `type:feature, area:radiant, agent:sonnet, infusion-overlap`
- Swearing an Ideal: Empowered and Investiture  `type:feature, area:radiant, agent:sonnet`

## M10 Dustbringer (4)
_Dustbringer order (Handbook pp. 131–138): Ashspren bond talents and the surges first covered here._

- Triage: Dustbringer  `triage, area:radiant, agent:opus`
- Dustbringer bond talents (Ashspren)  `type:feature, area:radiant, agent:sonnet, infusion-overlap`
- Abrasion surge and talents  `type:feature, area:surges, agent:sonnet, infusion-overlap`
- Division surge and talents  `type:feature, area:surges, agent:sonnet, infusion-overlap`

## M11 Edgedancer (3)
_Edgedancer order (Handbook pp. 139–146): Cultivationspren bond talents and the surges first covered here._

- Triage: Edgedancer  `triage, area:radiant, agent:opus`
- Edgedancer bond talents (Cultivationspren)  `type:feature, area:radiant, agent:sonnet`
- Progression surge and talents  `type:feature, area:surges, agent:sonnet, infusion-overlap`

## M12 Elsecaller (4)
_Elsecaller order (Handbook pp. 147–154): Inkspren bond talents and the surges first covered here._

- Triage: Elsecaller  `triage, area:radiant, agent:opus`
- Elsecaller bond talents (Inkspren)  `type:feature, area:radiant, agent:sonnet`
- Transformation surge and talents  `type:feature, area:surges, agent:sonnet, infusion-overlap`
- Transportation surge and talents  `type:feature, area:surges, agent:sonnet`

## M13 Lightweaver (3)
_Lightweaver order (Handbook pp. 155–163): Cryptic bond talents and the surges first covered here._

- Triage: Lightweaver  `triage, area:radiant, agent:opus`
- Lightweaver bond talents (Cryptic)  `type:feature, area:radiant, agent:sonnet, infusion-overlap`
- Illumination surge and talents  `type:feature, area:surges, agent:sonnet, infusion-overlap`

## M14 Skybreaker (3)
_Skybreaker order (Handbook pp. 164–171): Highspren bond talents and the surges first covered here._

- Triage: Skybreaker  `triage, area:radiant, agent:opus`
- Skybreaker bond talents (Highspren)  `type:feature, area:radiant, agent:sonnet`
- Gravitation surge and talents  `type:feature, area:surges, agent:sonnet, infusion-overlap`

## M15 Stoneward (4)
_Stoneward order (Handbook pp. 172–178): Peakspren bond talents and the surges first covered here._

- Triage: Stoneward  `triage, area:radiant, agent:opus`
- Stoneward bond talents (Peakspren)  `type:feature, area:radiant, agent:sonnet`
- Cohesion surge and talents  `type:feature, area:surges, agent:sonnet, infusion-overlap`
- Tension surge and talents  `type:feature, area:surges, agent:sonnet, infusion-overlap`

## M16 Truthwatcher (3)
_Truthwatcher order (Handbook pp. 179–189): Mistspren bond talents and the surges first covered here._

- Triage: Truthwatcher  `triage, area:radiant, agent:opus`
- Truthwatcher bond talents (Mistspren)  `type:feature, area:radiant, agent:sonnet`
- Enlightened talents  `type:feature, area:radiant, agent:sonnet`

## M17 Willshaper (2)
_Willshaper order (Handbook pp. 190–196): Lightspren bond talents and the surges first covered here._

- Triage: Willshaper  `triage, area:radiant, agent:opus`
- Willshaper bond talents (Lightspren)  `type:feature, area:radiant, agent:sonnet`

## M18 Windrunner (3)
_Windrunner order (Handbook pp. 197–204): Honorspren bond talents and the surges first covered here._

- Triage: Windrunner  `triage, area:radiant, agent:opus`
- Windrunner bond talents (Honorspren)  `type:feature, area:radiant, agent:sonnet`
- Adhesion surge and talents  `type:feature, area:surges, agent:sonnet, infusion-overlap`

## M19 Singer ancestry (3)
_Singer key talent, forms and ancestry talents (Handbook pp. 31–37)._

- Triage: Singer talents  `triage, area:ancestry, agent:opus`
- Change Form and singer forms  `type:feature, area:ancestry, agent:sonnet`
- Ambitious Mind  `type:feature, area:ancestry, agent:sonnet`

