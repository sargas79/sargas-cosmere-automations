// @ts-check
import { MODULE_ID } from '../constants.js';

const PREFIX = `${MODULE_ID} |`;

/** @param {...unknown} args */
export function log(...args) {
  console.log(PREFIX, ...args);
}

/** @param {...unknown} args */
export function warn(...args) {
  console.warn(PREFIX, ...args);
}

/** @param {...unknown} args */
export function error(...args) {
  console.error(PREFIX, ...args);
}
