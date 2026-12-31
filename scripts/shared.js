/**
 * Shared setup for the Unexpanded Expanded Module, which combines three earlier modules:
 * ueop-willpower, ueop-spirit-surges and ueop-devilforged.
 *
 * Characters, items, effects and compendium entries keep their data under those three names
 * (flags.ueop-willpower.* and so on), so nothing saved with the old modules has to be converted.
 */

export const ID = "unexpanded-expanded-module";
export const LEGACY = ["ueop-willpower", "ueop-spirit-surges", "ueop-devilforged"];

/** Add functions to game.modules.get("unexpanded-expanded-module").api */
export function addApi(functions) {
  const module = game.modules.get(ID);
  module.api = Object.assign(module.api ?? {}, functions);
}

/**
 * Extend actor roll data. libWrapper allows one wrapper per module on a method, so every part
 * of this module adds its function here and they all run from a single wrapper.
 */
const rollDataExtenders = [];
export function extendRollData(fn) {
  rollDataExtenders.push(fn);
  if (rollDataExtenders.length > 1) return;
  const extend = (actor, data, options) => rollDataExtenders.reduce((d, f) => f(actor, d, options), data);
  if (globalThis.libWrapper) {
    libWrapper.register(ID, "CONFIG.Actor.documentClass.prototype.getRollData", function (wrapped, ...args) {
      return extend(this, wrapped(...args), args[0]);
    }, "WRAPPER");
  } else {
    const proto = CONFIG.Actor.documentClass.prototype;
    const original = proto.getRollData;
    proto.getRollData = function (...args) { return extend(this, original.apply(this, args), args[0]); };
  }
}

Hooks.once("init", () => {
  // Foundry only lets getFlag/setFlag use the names of active modules: allow the three old names too.
  const db = CONFIG.DatabaseBackend;
  const original = db.getFlagScopes;
  db.getFlagScopes = function (...args) {
    return [...new Set([...original.apply(this, args), ...LEGACY])];
  };

  // Links to the old compendiums (class advancement, journals, chat) open the ones in this module.
  const redirects = CONFIG.compendium?.uuidRedirects;
  if (redirects) {
    redirects["Compendium.ueop-spirit-surges.spirit-surges"] = `Compendium.${ID}.spirit-surges`;
    redirects["Compendium.ueop-devilforged.devilforged"] = `Compendium.${ID}.devilforged`;
  }

  game.settings.register(ID, "settingsImported", { scope: "world", config: false, type: Boolean, default: false });
});

/** World settings chosen in the old modules, copied once. */
const OLD_SETTINGS = {
  "ueop-willpower": ["mode", "fruitTypes"],
  "ueop-spirit-surges": ["kingForAll", "playersTake", "autoUpgrade"],
  "ueop-devilforged": ["showTab"]
};

/** Resolves once the old settings are in place. Startup code that changes characters waits for it. */
let settingsDone;
export const settingsReady = new Promise(resolve => { settingsDone = resolve; });

Hooks.once("ready", async () => {
  try { await importSettings(); } finally { settingsDone(); }
});

async function importSettings() {
  if (!game.user.isGM) return;
  const active = LEGACY.filter(id => game.modules.get(id)?.active);
  if (active.length) {
    ui.notifications.error(`Turn off ${active.join(", ")}: the Unexpanded Expanded Module already includes ${active.length === 1 ? "it" : "them"}, and running both applies everything twice.`, { permanent: true });
  }
  if (game.settings.get(ID, "settingsImported")) return;
  try {
    const stored = [...(game.settings.storage.get("world") ?? [])];
    for (const [old, keys] of Object.entries(OLD_SETTINGS)) for (const key of keys) {
      const doc = stored.find(s => s.key === `${old}.${key}`);
      if (!doc) continue;
      let value = doc.value;
      // Stored as JSON text; some Foundry versions hand it over already read.
      if (typeof value === "string") { try { value = JSON.parse(value); } catch { /* plain text */ } }
      await game.settings.set(ID, key, value);
    }
    await game.settings.set(ID, "settingsImported", true);
  } catch (err) {
    console.error(`${ID} | could not copy the old modules' settings`, err);
  }
}
