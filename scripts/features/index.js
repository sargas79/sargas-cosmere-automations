// @ts-check
/**
 * Every shipped feature descriptor. Milestones add their files to `FEATURES`; `DEV_FEATURES` only register
 * when the developer setting is on.
 */
import { devSample } from './dev-sample.js';
import { afflicted } from './conditions/afflicted.js';
import { determined } from './conditions/determined.js';
import { disoriented } from './conditions/disoriented.js';
import { empowered } from './conditions/empowered.js';
import { enhanced } from './conditions/enhanced.js';
import { exhausted } from './conditions/exhausted.js';
import { focused } from './conditions/focused.js';
import { unconscious } from './conditions/unconscious.js';
import { stunned, surprised } from './conditions/stunned-surprised.js';
import { immobilized, prone, restrained, slowed } from './conditions/movement.js';
import { stanceFramework } from './stances/framework.js';
import { vigilantStance } from './stances/vigilant.js';
import { practicedKata } from './stances/practiced-kata.js';
import { flamestance, ironstance, vinestance } from './stances/duelist.js';
import { bloodstance, stonestance, windstance } from './stances/shardbearer.js';
import { recoverSplit } from './recover/recover.js';
import { resetUses } from './recover/reset-uses.js';
import { opportunist } from './talents/agent/opportunist.js';
import { hardy } from './talents/agent/hardy.js';
import { collected, mighty, sureOutcome } from './talents/agent/spy.js';
import { cheapShot, doubleDown, surefooted } from './talents/agent/thief.js';
import { closeTheCase, gatherEvidence, getEmTalking, sleuthsInstincts, watchfulEye } from './talents/agent/investigator.js';
import { rousingPresence } from './talents/envoy/rousing-presence.js';
import { guidedAdvantage, guidingOration, instillConfidence, lessonsInPatience, practicalDemonstration, rallyingShout, soundAdvice } from './talents/envoy/mentor.js';
import { appliedMotivation, composed, customaryGarb, devotedPresence, galvanize, inspiredZeal, sageCounsel, stalwartPresence } from './talents/envoy/faithful.js';
import { calmAppeal, peacefulSolution, practicedOratory, steadfastChallenge, wellDressed } from './talents/envoy/diplomat.js';
import { seekQuarry } from './talents/hunter/seek-quarry.js';
import { coldEyes, fatalThrust, shadowing, startlingBlow, swiftStrikes } from './talents/hunter/assassin.js';
import { animalBond, bondAlly, companionTrack, feralConnection, huntersEdge, packHunting, protectiveBond } from './talents/hunter/tracker.js';
import { backstep, combatTraining, sharpEye, steadyAim, taggingShot } from './talents/hunter/archer.js';
import { decisiveCommand } from './talents/leader/decisive-command.js';
import { cutthroatTactics, shrewdCommand, tacticalPloy, tacticalPloyDisadvantage } from './talents/leader/politico.js';
import { authority, confidentCommand, relentlessMarch, synchronizedAssault } from './talents/leader/officer.js';
import { combatCoordination, demonstrativeCommand, resilientHero, resoluteStand, valiantDisadvantage, valiantIntervention } from './talents/leader/champion.js';
import { contingency, keenInsight, keenInsightDisadvantage, knowYourMoment, strategize, turningPoint } from './talents/scholar/strategist.js';
import { anatomicalInsight, appliedMedicine, fieldMedicine, resuscitation, swiftHealer } from './talents/scholar/surgeon.js';
import { overwhelmWithDetail } from './talents/scholar/artifabrian.js';
import { deepContemplation, deepStudy, emotionalIntelligence, erudition, mindAndBody } from './talents/scholar/erudition.js';
import { brace } from './talents/warrior/brace.js';
import { feintingStrike, ignoreDeflect, signatureWeapon, witsEnd } from './talents/warrior/duelist.js';
import { meteoricLeap, shatteringBlow } from './talents/warrior/shardbearer.js';
import { defensivePosition, devastatingBlow, formationDrills, formationDrillsAlly, wary } from './talents/warrior/soldier.js';
import { firstIdeal, fourthIdeal, freeEnhance, secondIdeal, thirdIdeal } from './radiant/core/ideals.js';
import { deepenedBond, invested, takeSquire, woundRegeneration } from './radiant/core/bond.js';
import { dustStormTarget, searingDustStorm } from './radiant/dustbringer/searing-dust-storm.js';
import { fromTheBrink, injuryRegrowth, reliableProgression, swiftRegeneration } from './surges/progression/progression.js';
import { edgedancersGrace } from './radiant/edgedancer/edgedancers-grace.js';
import { bloodcasting, expansiveTransmuter, livingSoulcastKill, livingSoulcasting, soulcastDefense, soulcastParry } from './surges/transformation/transformation.js';
import { realmicEvasion, realmicStep, realmwalker, sharedTransportation } from './surges/transportation/transportation.js';
import { elsecallersPerspicacity } from './radiant/elsecaller/elsecallers-perspicacity.js';
import { slickCombatant, slipperyTarget } from './surges/abrasion/abrasion.js';
import { bodilyDecay, devastatingDivision, erodingEscape, ignitingDivision } from './surges/division/division.js';
import { gravitationalSlam, lashingShot } from './surges/gravitation/gravitation.js';
import { disorientingFlash, distractingIllusion, distractingIllusionTarget, painfulTruth, spiritualIllumination } from './surges/illumination/illumination.js';
import { cohesiveTeamwork, cohesiveTeamworkAlly } from './radiant/stoneward/cohesive-teamwork.js';
import { spiritualCohesion } from './radiant/willshaper/spiritual-cohesion.js';
import { spiritualHealing } from './radiant/truthwatcher/spiritual-healing.js';
import { alterFortune } from './radiant/truthwatcher/alter-fortune.js';
import { glimpseTheFuture } from './radiant/truthwatcher/glimpse-the-future.js';
import { visionVoid } from './radiant/truthwatcher/vision-void.js';
import { formsOfDestruction, formsOfExpansion, formsOfFinesse, formsOfMystery, formsOfResolve, formsOfWisdom } from './ancestry/singer/forms.js';
import { ambitiousMind } from './ancestry/singer/ambitious-mind.js';
import { livingAdhesionTarget } from './surges/adhesion/adhesion.js';
import { sinkhole } from './surges/cohesion/cohesion.js';
import { tensionParry } from './surges/tension/tension.js';

/** @type {import('../rules/feature-descriptor.js').FeatureDescriptor[]} */
export const FEATURES = [afflicted, determined, disoriented, empowered, enhanced, exhausted, focused, immobilized, restrained, slowed, prone, stunned, surprised, unconscious, stanceFramework, vigilantStance, practicedKata, flamestance, ironstance, vinestance, stonestance, windstance, bloodstance, recoverSplit, resetUses, opportunist, watchfulEye, getEmTalking, sleuthsInstincts, closeTheCase, gatherEvidence, hardy, collected, mighty, sureOutcome, cheapShot, doubleDown, surefooted, rousingPresence, steadfastChallenge, calmAppeal, peacefulSolution, practicedOratory, wellDressed, customaryGarb, composed, appliedMotivation, galvanize, devotedPresence, stalwartPresence, inspiredZeal, sageCounsel, instillConfidence, lessonsInPatience, rallyingShout, practicalDemonstration, soundAdvice, guidingOration, guidedAdvantage, seekQuarry, taggingShot, backstep, combatTraining, sharpEye, steadyAim, coldEyes, fatalThrust, shadowing, startlingBlow, swiftStrikes, animalBond, companionTrack, protectiveBond, bondAlly, feralConnection, huntersEdge, packHunting, decisiveCommand, combatCoordination, demonstrativeCommand, resilientHero, valiantIntervention, valiantDisadvantage, resoluteStand, authority, confidentCommand, relentlessMarch, synchronizedAssault, cutthroatTactics, shrewdCommand, tacticalPloy, tacticalPloyDisadvantage, erudition, deepStudy, mindAndBody, emotionalIntelligence, deepContemplation, overwhelmWithDetail, contingency, keenInsight, keenInsightDisadvantage, knowYourMoment, strategize, turningPoint, anatomicalInsight, appliedMedicine, swiftHealer, fieldMedicine, resuscitation, brace, feintingStrike, signatureWeapon, witsEnd, ignoreDeflect, meteoricLeap, shatteringBlow, defensivePosition, formationDrills, formationDrillsAlly, devastatingBlow, wary, invested, deepenedBond, takeSquire, woundRegeneration, firstIdeal, secondIdeal, thirdIdeal, fourthIdeal, freeEnhance, searingDustStorm, dustStormTarget, slickCombatant, slipperyTarget, bodilyDecay, devastatingDivision, erodingEscape, ignitingDivision, edgedancersGrace, fromTheBrink, injuryRegrowth, reliableProgression, swiftRegeneration, elsecallersPerspicacity, bloodcasting, expansiveTransmuter, livingSoulcasting, livingSoulcastKill, soulcastDefense, soulcastParry, realmicEvasion, realmicStep, realmwalker, sharedTransportation, disorientingFlash, distractingIllusion, distractingIllusionTarget, painfulTruth, spiritualIllumination, gravitationalSlam, lashingShot, cohesiveTeamwork, cohesiveTeamworkAlly, sinkhole, tensionParry, spiritualHealing, alterFortune, glimpseTheFuture, visionVoid, spiritualCohesion, livingAdhesionTarget, formsOfFinesse, formsOfResolve, formsOfWisdom, formsOfDestruction, formsOfExpansion, formsOfMystery, ambitiousMind];

/** @type {import('../rules/feature-descriptor.js').FeatureDescriptor[]} */
export const DEV_FEATURES = [devSample];
