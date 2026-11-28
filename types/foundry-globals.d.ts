/**
 * Editor hints only. Foundry and the cosmere-rpg system provide these globals at runtime;
 * they are loosely typed on purpose because no Foundry typings are installed in this repo.
 */
/* eslint-disable no-var */
declare var game: any;
declare var ui: any;
declare var canvas: any;
declare var CONFIG: any;
declare var CONST: any;
declare var Hooks: any;
declare var foundry: any;
declare var ChatMessage: any;
declare var Roll: any;
declare var Actor: any;
declare var Item: any;
declare var ActiveEffect: any;
declare var User: any;
declare var Combat: any;
declare var Combatant: any;
declare var Handlebars: any;
declare var FormDataExtended: any;
declare var cosmereRPG: any;
declare function fromUuid(uuid: string, options?: any): Promise<any>;
declare function fromUuidSync(uuid: string, options?: any): any;
