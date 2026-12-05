// @ts-check
/**
 * Ideals: which Ideal a Radiant has spoken, read from the Ideal goal items (an Ideal is spoken when its goal is complete).
 *
 *   spokenIdeal(actor)           // 0 to 4
 *   hasSpoken(actor, 2)          // the Second Ideal or later
 *   ideals.isIdealGoal(goal)     // which Ideal a goal item is (0 when none)
 */
import { idealLevel, idealOfGoal } from '../rules/radiant.js';

/** The highest Ideal a character has spoken (0 to 4), from their completed goals. @param {any} actor */
export const spokenIdeal = (actor) => idealLevel(Array.from(actor?.items ?? []));

/** Has the character spoken this Ideal (or a later one)? @param {any} actor @param {number} level */
export const hasSpoken = (actor, level) => spokenIdeal(actor) >= level;

/** Which Ideal a goal item is (1 to 4), or 0 when it is none of them. @param {any} goal */
export const idealOfGoalItem = (goal) => idealOfGoal(goal);
