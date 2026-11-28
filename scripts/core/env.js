// @ts-check
/** Small wrappers around Foundry state, so the rest of the code reads clearly. Needs Foundry globals. */

/**
 * Whether a module is installed and enabled.
 * @param {string} moduleId
 */
export function isModuleActive(moduleId) {
  return !!game.modules.get(moduleId)?.active;
}

/** Title of a module for messages, falling back to its id. @param {string} moduleId */
export function moduleTitle(moduleId) {
  return game.modules.get(moduleId)?.title ?? moduleId;
}

/** True on the one client that should run GM-side work (the active GM). */
export function isActiveGM() {
  return game.user === game.users.activeGM;
}

/**
 * Localises a key, or returns `fallback` when the key does not exist.
 * @param {string} key
 * @param {string} fallback
 */
export function localizeOr(key, fallback) {
  return game.i18n.has(key) ? game.i18n.localize(key) : fallback;
}
