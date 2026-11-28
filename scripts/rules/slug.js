// @ts-check
/**
 * The id rule for Handbook items: lowercase, apostrophes dropped, every other run of non-alphanumerics becomes one dash.
 * "Wit's End" -> `wits-end`, "First Ideal (Windrunner)" -> `first-ideal-windrunner`. Pure.
 * @param {string} name
 */
export function slugify(name) {
  return name
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
