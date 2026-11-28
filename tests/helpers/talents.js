/** Stand-ins for the Foundry side, shared by the talent feature tests. */
const MOD = 'sargas-cosmere-automations';

/**
 * A fake actor that stores flags and remembers writes made through the relay.
 * @param {{ uuid?: string, name?: string, talents?: string[], flags?: object, system?: object, tokens?: any[] }} [options]
 */
export function fakeActor({ uuid = 'Actor.kal', name = 'Kal', talents = [], flags = {}, system = {}, tokens = [] } = {}) {
  const actor = {
    uuid,
    name,
    documentName: 'Actor',
    isOwner: true,
    system: { level: 6, tier: 2, resources: { foc: { value: 5 }, hea: { value: 10 } }, ...system },
    items: talents.map((id) => ({ type: 'talent', name: id, system: { id }, effects: [] })),
    effects: [],
    statuses: new Set(),
    flags,
    updates: [],
    canUserModify: () => true,
    getActiveTokens: () => tokens,
    getFlag: (scope, key) => (scope === MOD ? key.split('.').reduce((o, k) => o?.[k], actor.flags) : undefined),
    async setFlag(scope, key, value) {
      const parts = key.split('.');
      const last = parts.pop();
      parts.reduce((o, k) => (o[k] ??= {}), actor.flags)[last] = value;
    },
    async update(changes) {
      actor.updates.push(changes);
      for (const [path, value] of Object.entries(changes)) {
        const parts = path.split('.');
        const last = parts.pop();
        parts.reduce((o, k) => o[k], actor)[last] = value;
      }
    },
  };
  return actor;
}

/**
 * Installs the globals the talent code reads. `combatActors` are the actors of a started combat (rounds and turns are only
 * counted for actors in one).
 * @param {{ actors?: any[], combat?: boolean, modes?: Record<string, string>, users?: any[] }} [options]
 */
export function installGame({ actors = [], combat = true, modes = {}, users = [] } = {}) {
  const notes = [];
  globalThis.game = {
    user: { id: 'u1', isGM: true, character: null, targets: new Set() },
    users: { activeGM: null, [Symbol.iterator]: () => users[Symbol.iterator]() },
    modules: { get: () => null },
    settings: { get: () => modes },
    i18n: { localize: (k) => k, format: (k, d) => `${k} ${JSON.stringify(d)}`, has: () => false },
    combats: {
      *[Symbol.iterator]() {
        if (combat) yield { started: true, combatants: actors.map((actor) => ({ actor })) };
      },
    },
  };
  globalThis.ui = { notifications: { warn: (m) => notes.push(['warn', m]), info: (m) => notes.push(['info', m]), error: (m) => notes.push(['error', m]) } };
  const byUuid = new Map(actors.map((a) => [a.uuid, a]));
  globalThis.fromUuid = async (uuid) => byUuid.get(uuid) ?? null;
  globalThis.fromUuidSync = (uuid) => byUuid.get(uuid) ?? null;
  return { notes };
}

export function uninstallGame() {
  for (const key of ['game', 'ui', 'fromUuid', 'fromUuidSync', 'Hooks', 'foundry', 'CONFIG']) delete globalThis[key];
}
