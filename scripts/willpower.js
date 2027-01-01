/**
 * UEOP Willpower, Haki & Devil Fruit DCs
 *
 * Rules (UE One Piece - Sword Garden Handbook, Chapter 5):
 *   Willpower           = character level (default rule), max 20
 *                         or, with the Spirit Surge variant, entered by hand (starts at 0)
 *                         Willpower itself can't be boosted.
 *   Haki save DC        = 10 + half Willpower (rounded up) + Spirit Surge bonus
 *   Devil Fruit save DC = 10 + half Willpower (rounded up) + Spirit Surge bonus
 *   Devil Fruit attack  = 2 + half Willpower (rounded up) + Spirit Surge bonus
 *   Willpower save      = d20 + half Willpower (rounded up) + proficiency bonus if proficient
 *                         + Spirit Surge bonus
 *
 * Devil Fruit tab (character sheet):
 *   Type, rarity and charges. Charges by rarity: Uncommon 5, Rare 9, Very Rare 13, Legendary 17,
 *   refilled on a long rest. Zoans: Ancient Zoan (Very Rare) 9 and Mythical Zoan (Legendary) 13.
 *   Paramecia and Logia of any rarity, and Ancient/Mythical Zoans, can add extra charges on the tab.
 *   Devil Recharge (any type, needs the "Devil Recharge" feat on the sheet): each Hit Die spent either
 *   heals or restores 1 charge (the player chooses).
 *   Items on the tab are flagged flags.ueop-willpower.devilFruit; their
 *   save DCs and attacks use the Devil Fruit DC / attack instead of spellcasting, and using one
 *   spends its charge cost (default: spell level for spells, 0 for features).
 *
 * Activities can also spend charges through their own Consumption settings: type "Devil Fruit Charges".
 *
 * Roll data (usable in any formula):
 *   @willpower, @wpsave, @haki.dc, @haki.save, @haki.half, @haki.quarter, @df.dc, @df.attack,
 *   @df.charges, @df.chargesMax
 */

import { ID, addApi, extendRollData } from "./shared.js";

const MOD = "ueop-willpower";   // where characters and items keep this data
const MAX = 20;
const TAB = "ueop-devilfruit";

/** Devil Fruit rarities and the charges each one grants. */
const RARITIES = {
  uncommon: { label: "Uncommon", charges: 5, extra: true },
  rare: { label: "Rare", charges: 9, extra: true },
  veryRare: { label: "Very Rare", charges: 13, extra: true },
  legendary: { label: "Legendary", charges: 17, extra: true }
};
/**
 * Zoans: Very Rare is an Ancient Zoan and Legendary a Mythical Zoan. Both get one tier less
 * charges than other fruits of that rarity, and can be given extra charges on the tab.
 */
const ZOAN_RARITIES = {
  uncommon: { label: "Uncommon", charges: 5 },
  rare: { label: "Rare", charges: 9 },
  veryRare: { label: "Ancient Zoan (Very Rare)", charges: 9, extra: true },
  legendary: { label: "Mythical Zoan (Legendary)", charges: 13, extra: true }
};
const isZoan = type => /zoan/i.test(type ?? "");
const raritiesFor = type => (isZoan(type) ? ZOAN_RARITIES : RARITIES);
const DEFAULT_TYPES = "Paramecia, Zoan, Logia";
const NOT_FEATURES = ["class", "subclass", "background", "race", "species", "facility"];

/* ------------------------------------------------------------------ */
/*  Calculation                                                       */
/* ------------------------------------------------------------------ */

/** An NPC's level typed on its Devil Fruit tab (1–20), or null to go by CR. */
function npcLevelOverride(actor) {
  const v = actor.getFlag?.(MOD, "npcLevel");
  if (v === null || v === undefined || v === "" || !Number.isFinite(Number(v))) return null;
  return Math.min(Math.max(Math.round(Number(v)), 1), MAX);
}

function actorLevel(actor) {
  if (actor.type === "character") return Number(actor.system.details?.level) || 0;
  if (actor.type === "npc") {
    const set = npcLevelOverride(actor);
    return set ?? Math.max(1, Math.floor(Number(actor.system.details?.cr) || 0));
  }
  return 0;
}

/** Compute every Willpower-derived value for an actor. */
export function willpowerData(actor) {
  const mode = game.settings.get(ID, "mode");
  const num = k => Number(actor.getFlag(MOD, k)) || 0;
  const base = mode === "surge" ? num("base") : actorLevel(actor);
  const willpower = Math.min(Math.max(base, 0), MAX);
  const half = Math.ceil(willpower / 2);
  const quarter = Math.ceil(willpower / 4);
  const bonus = { hakiDC: num("hakiDcBonus"), dfDC: num("dfDcBonus"), dfAttack: num("dfAttackBonus"), save: num("saveBonus") };
  const saveProf = num("saveProf") ? 1 : 0;
  const prof = Number(actor.system.attributes?.prof) || 0;
  return {
    mode, base, willpower, half, quarter, bonus, saveProf, prof,
    save: half + saveProf * prof + bonus.save,
    hakiDC: 10 + half + bonus.hakiDC,
    dfDC: 10 + half + bonus.dfDC,
    dfAttack: 2 + half + bonus.dfAttack
  };
}

/** The character's Devil Fruit: name, type, rarity and charges. */
export function fruitData(actor) {
  const f = actor.getFlag(MOD, "fruit") ?? {};
  const table = raritiesFor(f.type);
  const rarity = table[f.rarity] ? f.rarity : "";
  const info = rarity ? table[rarity] : null;
  const canExtra = !!info?.extra;
  const extra = canExtra ? Math.max(Number(f.extraCharges) || 0, 0) : 0;
  const bonus = Number(actor.getFlag(MOD, "dfChargesBonus")) || 0;
  const base = info?.charges ?? 0;
  // NPCs can have a custom charge maximum typed on the tab.
  const npcMax = actor.type === "npc" && f.maxOverride !== null && f.maxOverride !== undefined && f.maxOverride !== ""
    && Number.isFinite(Number(f.maxOverride)) ? Math.max(Math.round(Number(f.maxOverride)), 0) : null;
  const max = npcMax ?? (rarity ? Math.max(base + extra + bonus, 0) : 0);
  const stored = f.charges ?? null;
  const value = stored === null || stored === "" || !Number.isFinite(Number(stored))
    ? max : Math.min(Math.max(Number(stored), 0), max);
  // Devil Recharge: characters with any fruit type and the feat on their sheet (NPCs don't get it).
  const devilRecharge = actor.type === "character" && !!(f.type ?? "").trim()
    && actor.items.some(i => i.type === "feat" && i.name.trim().toLowerCase() === "devil recharge");
  return { name: f.name ?? "", type: f.type ?? "", rarity, rarityLabel: info?.label ?? "",
    devilRecharge, zoan: isZoan(f.type), base, canExtra, extra, bonus, max, value, npcMax };
}

/** Actor types that get a Devil Fruit tab. */
const FRUIT_ACTORS = ["character", "npc"];
const isFruitItem = item => !!item?.getFlag?.(MOD, "devilFruit");

/* ---- Features tab: Devil Fruit features get their own "Devil Fruit" section (Tidy 5e custom section) ---- */
const DF_SECTION = "Devil Fruit";
const TIDY_SECTION = "flags.tidy5e-sheet.section";

/** The section change an item needs, or null. Spells stay in the spellbook's level sections. */
function fruitSectionChange(item, devilFruit) {
  if (!item || item.type === "spell") return null;
  const current = foundry.utils.getProperty(item, TIDY_SECTION) ?? null;
  if (devilFruit && !current) return DF_SECTION;              // never overrides a section you picked yourself
  if (!devilFruit && current === DF_SECTION) return "";       // back to Tidy's normal grouping
  return null;
}

// New items: created on the tab, dropped on it, or copied with the flag already set.
Hooks.on("preCreateItem", (item, data) => {
  if (!item.parent || !foundry.utils.getProperty(data, `flags.${MOD}.devilFruit`)) return;
  const section = fruitSectionChange(item, true);
  if (section) item.updateSource({ [TIDY_SECTION]: section });
});

// Linking or unlinking an item that's already on the sheet.
Hooks.on("preUpdateItem", (item, changes) => {
  const flag = foundry.utils.getProperty(changes, `flags.${MOD}.devilFruit`);
  if (flag === undefined || !item.parent) return;
  const section = fruitSectionChange(item, !!flag);
  if (section !== null) foundry.utils.setProperty(changes, TIDY_SECTION, section);
});

// Devil Fruit features made before this change: move them once (GM only, so it runs a single time).
Hooks.once("ready", async () => {
  if (!game.user.isGM) return;
  const actors = [...game.actors, ...game.scenes.contents.flatMap(sc => sc.tokens.filter(t => !t.actorLink && t.actor).map(t => t.actor))];
  for (const actor of actors) {
    const updates = actor.items.filter(i => isFruitItem(i) && fruitSectionChange(i, true))
      .map(i => ({ _id: i.id, [TIDY_SECTION]: DF_SECTION }));
    if (updates.length) await actor.updateEmbeddedDocuments("Item", updates).catch(err => console.error(`${MOD} | could not sort ${actor.name}'s Devil Fruit features`, err));
  }
});

/** Charges a Devil Fruit item costs to use. Default: spell level for spells, 0 for anything else. */
function fruitCost(item) {
  const set = item.getFlag(MOD, "dfCost");
  if (set !== undefined && set !== null && set !== "") return Math.max(Number(set) || 0, 0);
  return item.type === "spell" ? Number(item.system.level) || 0 : 0;
}

function fruitTypes() {
  let raw = DEFAULT_TYPES;
  try { raw = game.settings.get(ID, "fruitTypes") || DEFAULT_TYPES; } catch { /* not registered yet */ }
  return raw.split(",").map(s => s.trim()).filter(Boolean);
}

/* ------------------------------------------------------------------ */
/*  Settings + roll data                                              */
/* ------------------------------------------------------------------ */

/* ---- "Devil Fruit" spellcasting method: no spell slots, no preparation ---- */
const DF_METHOD = "devilfruit";
/** The casting mode for Devil Fruit spells; falls back to Innate if the method couldn't be registered. */
function dfMethod() {
  const C = globalThis.CONFIG?.DND5E;
  return (C?.spellcasting && DF_METHOD in C.spellcasting) || (C?.spellPreparationModes && DF_METHOD in C.spellPreparationModes)
    ? DF_METHOD : "innate";
}
Hooks.once("init", () => {
  const C = CONFIG.DND5E;
  // dnd5e 5.x+: spellcasting methods (turned into models during i18nInit, after this).
  if (C?.spellcasting && !(DF_METHOD in C.spellcasting)) C.spellcasting[DF_METHOD] = { label: "Devil Fruit", order: -25 };
  // dnd5e 4.x: spell preparation modes.
  if (C?.spellPreparationModes && !(DF_METHOD in C.spellPreparationModes)) {
    C.spellPreparationModes[DF_METHOD] = { label: "Devil Fruit", upcast: false, cantrips: false, order: -25 };
  }
});

/* ---- "Devil Fruit" skill: d20 + Devil Fruit attack modifier (2 + ½ Willpower + Spirit Surge bonus) ----
 * It sits in the normal skills list. dnd5e would add an ability modifier and proficiency to a skill, so
 * after the actor's data is prepared its numbers are replaced with the Fruit attack modifier, and rolling
 * it uses the module's own roll (like the Willpower save). Proficiency toggles on it have no effect. */
const DF_SKILL = "dfr";
Hooks.once("init", () => {
  const skills = CONFIG.DND5E?.skills;
  if (!skills || DF_SKILL in skills) return;
  skills[DF_SKILL] = { label: "Devil Fruit", ability: "wis", fullKey: "devilFruit", icon: "icons/consumables/fruit/pomegranate-red.webp" };
});

/** Put the Fruit attack modifier into an actor's prepared Devil Fruit skill. */
function prepareFruitSkill(actor) {
  const skill = actor.system?.skills?.[DF_SKILL];
  if (!skill || !FRUIT_ACTORS.includes(actor.type)) return;
  let w;
  try { w = willpowerData(actor); } catch { return; }
  const total = Number(w.dfAttack) || 0;
  skill.mod = total;
  skill.bonus = 0;
  skill.total = total;
  skill.passive = (CONFIG.DND5E.skillPassive?.base ?? 10) + total;
}

/** Roll a Devil Fruit check. */
async function rollDevilFruitCheck(actor, config = {}, dialog = {}, message = {}) {
  const w = willpowerData(actor);
  const D20 = CONFIG.Dice?.D20Roll;
  const flavor = "Devil Fruit Check";
  if (typeof D20?.build !== "function") {
    const roll = await new Roll(`1d20 + ${w.dfAttack}`).evaluate();
    return roll.toMessage({ flavor, speaker: ChatMessage.getSpeaker({ actor }) });
  }
  const parts = ["@fruitAttack"];
  const data = { fruitAttack: w.dfAttack };
  const event = config.event?.target ? config.event : undefined;
  const rollConfig = {
    advantage: config.advantage, disadvantage: config.disadvantage, event,
    subject: actor, skill: DF_SKILL, hookNames: ["skill", "abilityCheck", "d20Test"],
    halflingLucky: actor.getFlag("dnd5e", "halflingLucky"),
    rolls: [{ parts, data, options: {} }]
  };
  const dialogConfig = foundry.utils.mergeObject({ options: { window: { title: flavor, subtitle: actor.name } } }, dialog ?? {});
  const messageConfig = foundry.utils.mergeObject({
    create: true,
    data: {
      flavor, speaker: ChatMessage.getSpeaker({ actor }),
      flags: { dnd5e: { messageType: "roll", roll: { skillId: DF_SKILL, type: "skill" } } }
    }
  }, message ?? {});
  return D20.build(rollConfig, dialogConfig, messageConfig);
}

Hooks.once("setup", () => {
  const proto = CONFIG.Actor.documentClass.prototype;
  const prepare = function (wrapped, ...args) { const r = wrapped(...args); prepareFruitSkill(this); return r; };
  const roll = function (wrapped, config = {}, ...rest) {
    const skillId = typeof config === "string" ? config : config?.skill;
    if (skillId === DF_SKILL) return rollDevilFruitCheck(this, typeof config === "string" ? rest[0] ?? {} : config, rest[0], rest[1]);
    return wrapped(config, ...rest);
  };
  if (globalThis.libWrapper) {
    libWrapper.register(ID, "CONFIG.Actor.documentClass.prototype.prepareDerivedData", prepare, "WRAPPER");
    libWrapper.register(ID, "CONFIG.Actor.documentClass.prototype.rollSkill", roll, "MIXED");
  } else {
    const p0 = proto.prepareDerivedData, r0 = proto.rollSkill;
    proto.prepareDerivedData = function (...a) { return prepare.call(this, (...b) => p0.apply(this, b), ...a); };
    proto.rollSkill = function (...a) { return roll.call(this, (...b) => r0.apply(this, b), ...a); };
  }
});

/* ---- "Devil Fruit Charges" activity consumption type ---- */
const DF_CONSUME = "devilFruitCharges";
const CHARGES_PATH = `flags.${MOD}.fruit.charges`;
/** True if this activity spends Devil Fruit charges through its own Consumption settings. */
const activitySpendsCharges = activity => [...(activity?.consumption?.targets ?? [])].some(t => t?.type === DF_CONSUME);

Hooks.once("init", () => {
  const types = CONFIG.DND5E?.activityConsumptionTypes;
  if (!types || DF_CONSUME in types) return;
  types[DF_CONSUME] = {
    label: "Devil Fruit Charges",
    /** @this {ConsumptionTargetData} */
    async consume(config, updates) {
      const cost = (await this.resolveCost({ config, delta: { keyPath: CHARGES_PATH }, rolls: updates.rolls })).total;
      const f = fruitData(this.actor);
      // Another charge entry on the same activity may already have spent some: dnd5e stores the
      // pending update under the flat "flags.ueop-willpower.fruit.charges" key.
      const pending = updates.actor?.[CHARGES_PATH] ?? foundry.utils.getProperty(updates.actor ?? {}, CHARGES_PATH);
      const current = Number.isFinite(pending) ? pending : f.value;
      if (cost > current) {
        const Err = globalThis.dnd5e?.dataModels?.activity?.ConsumptionError ?? Error;
        throw new Err(`${this.item?.name ?? "This"} needs ${cost} Devil Fruit charge${cost === 1 ? "" : "s"}; ${this.actor?.name} has ${current}.`);
      }
      updates.actor ??= {};
      updates.actor[CHARGES_PATH] = Math.max(current - cost, 0);
    },
    /** @this {ConsumptionTargetData} */
    consumptionLabels(config) {
      const hint = typeof this._resolveHintCost === "function" ? this._resolveHintCost(config) : null;
      const cost = hint?.cost ?? this.value ?? "?";
      const simplified = Number(hint?.simplifiedCost ?? this.value) || 0;
      const current = fruitData(this.actor).value;
      return {
        label: "Spend Devil Fruit Charges",
        hint: `Spend ${cost} of ${current} Devil Fruit charge${current === 1 ? "" : "s"}.`,
        warn: simplified > current
      };
    }
  };
});

// Spells this module switched to Innate before the Devil Fruit method existed: move them over.
Hooks.once("ready", async () => {
  if (!game.user?.isGM || dfMethod() !== DF_METHOD) return;
  for (const actor of game.actors ?? []) {
    const updates = actor.items.filter(i => i.type === "spell" && isFruitItem(i)
        && i.getFlag(MOD, "dfPrevMode") !== undefined
        && foundry.utils.getProperty(i, spellModePath(i.system)) === "innate")
      .map(i => ({ _id: i.id, [spellModePath(i.system)]: DF_METHOD }));
    if (updates.length) {
      try { await actor.updateEmbeddedDocuments("Item", updates); }
      catch (err) { console.warn(`${MOD} | couldn't move ${actor.name}'s Devil Fruit spells to the Devil Fruit method`, err); }
    }
  }
});

Hooks.once("init", () => {
  game.settings.register(ID, "mode", {
    name: "Willpower rule",
    hint: "By level: Willpower equals character level (the book's default). Spirit Surge variant: Willpower starts at 0 and is entered on each sheet as Spirit Surges are gained, up to 20.",
    scope: "world",
    config: true,
    type: String,
    choices: { level: "By character level (default)", surge: "Spirit Surge variant (entered by hand)" },
    default: "level",
    onChange: () => Object.values(ui.windows ?? {}).forEach(w => w.document?.documentName === "Actor" && w.render(false))
  });
  game.settings.register(ID, "fruitTypes", {
    name: "Devil Fruit types",
    hint: "The choices in the Type dropdown on the Devil Fruit tab, separated by commas.",
    scope: "world",
    config: true,
    type: String,
    default: DEFAULT_TYPES
  });
  game.settings.register(ID, "hideFruitItems", {
    name: "Hide Devil Fruit items from the Features and Spells tabs",
    hint: "Items on the Devil Fruit tab only show there, not in the regular Features and Spells tabs as well (default dnd5e sheet).",
    scope: "client",
    config: true,
    type: Boolean,
    default: true
  });
});

Hooks.once("setup", () => {
  /** Add Willpower values to the roll data dnd5e (or another module) already built. */
  function addWillpower(actor, data, options) {
    if (!data || typeof data !== "object") return data;
    // dnd5e's save/check/skill rolls write into rollData.roll; make sure it always exists.
    if (options?.roll && (data.roll === undefined || data.roll === null)) data.roll = {};
    try {
      if (["character", "npc"].includes(actor.type)) {
        const w = willpowerData(actor);
        data.willpower = w.willpower;
        data.wpsave = w.save;
        data.haki = { willpower: w.willpower, dc: w.hakiDC, save: w.save, half: w.half, quarter: w.quarter };
        const f = fruitData(actor);
        data.df = { willpower: w.willpower, dc: w.dfDC, attack: w.dfAttack, half: w.half, quarter: w.quarter,
          charges: f.value, chargesMax: f.max };
        if (f.zoan) {
          const z = zoanScaling(actor, f.rarity);
          data.df.beast = { hp: z.hp, cr: z.cr, prof: z.beastProf, dice: z.dice, damage: z.damage || "0", damageSmall: z.damageSmall || "0" };
        }
      }
    } catch (err) {
      console.error(`${MOD} | could not add Willpower roll data`, err);
    }
    return data;
  }

  extendRollData(addWillpower);
  addApi({ willpowerData, fruitData, zoanData, enterBeastForm, revertBeastForm, enterHybridForm, endHybridForm, shiftPointForm, rollWillpowerSave, toggleSaveProficiency, showKeys });
});

/* ------------------------------------------------------------------ */
/*  Willpower saving throw                                            */
/* ------------------------------------------------------------------ */

const fmt = n => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);

async function toggleSaveProficiency(actor) {
  const w = willpowerData(actor);
  await actor.update({ [`flags.${MOD}.saveProf`]: w.saveProf ? 0 : 1 });
}

/**
 * Roll a Willpower save through dnd5e's own roll window (same dialog, chat card and
 * Shift/Alt/Ctrl shortcuts as the other saves). Falls back to a simple roll on very old dnd5e.
 */
async function rollWillpowerSave(actor, event) {
  const w = willpowerData(actor);
  const D20 = CONFIG.Dice?.D20Roll;
  if (typeof D20?.build === "function") {
    const parts = ["@halfWillpower"];
    const data = { halfWillpower: w.half };
    if (w.saveProf && w.prof) { parts.push("@prof"); data.prof = w.prof; }
    if (w.bonus.save) { parts.push("@spiritSurge"); data.spiritSurge = w.bonus.save; }
    const rollConfig = {
      // dnd5e reads event.target, so only pass a real DOM event (macros may pass none or a bare object).
      event: event?.target ? event : undefined,
      subject: actor,
      hookNames: [],
      halflingLucky: actor.getFlag("dnd5e", "halflingLucky"),
      rolls: [{ parts, data, options: {} }]
    };
    const dialogConfig = { options: { window: { title: "Willpower Saving Throw", subtitle: actor.name } } };
    const messageConfig = {
      create: true,
      data: { flavor: "Willpower Saving Throw", speaker: ChatMessage.getSpeaker({ actor }) }
    };
    return D20.build(rollConfig, dialogConfig, messageConfig);
  }
  return legacyWillpowerSave(actor, event, w);
}

/** Fallback for dnd5e versions without D20Roll.build. */
async function legacyWillpowerSave(actor, event, w) {
  let mode = event?.shiftKey ? "normal" : event?.altKey ? "adv" : (event?.ctrlKey || event?.metaKey) ? "dis" : null;
  if (!mode) {
    const DV2 = foundry.applications?.api?.DialogV2;
    const content = `<p>Willpower Saving Throw: <strong>${fmt(w.save)}</strong></p>`;
    if (DV2) {
      mode = await DV2.wait({
        window: { title: `Willpower Save: ${actor.name}` }, content, rejectClose: false,
        buttons: [
          { action: "adv", label: "Advantage" },
          { action: "normal", label: "Normal", default: true },
          { action: "dis", label: "Disadvantage" }
        ]
      });
    } else {
      mode = await new Promise(res => new Dialog({
        title: `Willpower Save: ${actor.name}`, content,
        buttons: { adv: { label: "Advantage", callback: () => res("adv") },
          normal: { label: "Normal", callback: () => res("normal") },
          dis: { label: "Disadvantage", callback: () => res("dis") } },
        default: "normal", close: () => res(null)
      }).render(true));
    }
    if (!mode) return;
  }
  const die = mode === "adv" ? "2d20kh" : mode === "dis" ? "2d20kl" : "1d20";
  const parts = [die, `${w.half}[half Willpower]`];
  if (w.saveProf && w.prof) parts.push(`${w.prof}[proficiency]`);
  if (w.bonus.save) parts.push(`${w.bonus.save}[Spirit Surges]`);
  const roll = await new Roll(parts.join(" + ")).evaluate();
  const label = mode === "adv" ? " (Advantage)" : mode === "dis" ? " (Disadvantage)" : "";
  return roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: `Willpower Saving Throw${label}`
  }, { rollMode: game.settings.get("core", "rollMode") });
}

function wireSaveRow(row, actor, editable) {
  row.querySelector(".ueop-save-roll")?.addEventListener("click", ev => {
    ev.preventDefault(); ev.stopPropagation(); rollWillpowerSave(actor, ev);
  });
  const prof = row.querySelector(".ueop-save-prof");
  if (prof && editable) prof.addEventListener("click", ev => {
    ev.preventDefault(); ev.stopPropagation(); toggleSaveProficiency(actor);
  });
}

/** Default dnd5e sheet: add Willpower to the Saving Throws box on the Details tab. */
function injectSaveRow(root, actor, editable) {
  root.querySelectorAll(".ueop-save-row").forEach(n => n.remove());
  const list = root.querySelector("filigree-box.saves ul, .saves ul");
  if (!list) return;
  const w = willpowerData(actor);
  const li = document.createElement("li");
  li.className = "ueop-save-row";
  li.dataset.ability = "wil";
  li.innerHTML = `
    <button type="button" class="unbutton ueop-save-prof ${w.saveProf ? "proficient" : ""}" ${editable ? "" : "disabled"}
            data-tooltip="${w.saveProf ? "Proficient" : "Not proficient"}" aria-label="Willpower save proficiency">
      <i class="${w.saveProf ? "fa-solid" : "fa-regular"} fa-circle"></i>
    </button>
    <a class="name saving-throw full rollable ueop-save-roll" data-tooltip="Roll Willpower save">Willpower</a>
    <a class="name saving-throw abbr rollable ueop-save-roll" data-tooltip="Roll Willpower save">WIL</a>
    <div class="bonus">${fmt(w.save)}</div>`;
  list.append(li);
  wireSaveRow(li, actor, editable);
}

/* ------------------------------------------------------------------ */
/*  Attribute key reference                                           */
/* ------------------------------------------------------------------ */

function keyRows(actor) {
  const w = willpowerData(actor);
  const sign = n => (n >= 0 ? `+${n}` : `${n}`);
  return {
    formula: [
      ["@willpower", w.willpower, "Willpower"],
      ["@haki.half", w.half, "Half Willpower, rounded up"],
      ["@haki.quarter", w.quarter, "Quarter Willpower, rounded up"],
      ["@haki.dc", w.hakiDC, "Haki save DC"],
      ["@df.dc", w.dfDC, "Devil Fruit save DC"],
      ["@df.attack", sign(w.dfAttack), "Devil Fruit attack modifier"],
      ["@wpsave", sign(w.save), "Willpower saving throw modifier"],
      ["@df.charges", fruitData(actor).value, "Devil Fruit charges left"],
      ["@df.chargesMax", fruitData(actor).max, "Devil Fruit charges maximum"]
    ],
    effects: [
      [`flags.${MOD}.hakiDcBonus`, w.bonus.hakiDC, "Haki save DC bonus", "Add"],
      [`flags.${MOD}.dfDcBonus`, w.bonus.dfDC, "Devil Fruit save DC bonus", "Add"],
      [`flags.${MOD}.dfAttackBonus`, w.bonus.dfAttack, "Devil Fruit attack bonus", "Add"],
      [`flags.${MOD}.saveBonus`, w.bonus.save, "Willpower save bonus", "Add"],
      [`flags.${MOD}.saveProf`, w.saveProf, "Willpower save proficiency (1 = proficient)", "Override"],
      [`flags.${MOD}.dfChargesBonus`, Number(actor.getFlag(MOD, "dfChargesBonus")) || 0, "Devil Fruit max charges bonus", "Add"],
      [`flags.${MOD}.hybridOptionsBonus`, Number(actor.getFlag(MOD, "hybridOptionsBonus")) || 0, "Extra Hybrid Form Options (Spirit Surges)", "Add"],
      ...(w.mode === "surge" ? [[`flags.${MOD}.base`, w.base, "Willpower (Spirit Surge variant)", "Add"]] : [])
    ]
  };
}

async function showKeys(actor) {
  const { formula, effects } = keyRows(actor);
  const row = (key, value, label, mode) => `<tr>
      <td><a class="ueop-copy" data-copy="${key}" data-tooltip="Click to copy"><code>${key}</code></a></td>
      <td class="ueop-num">${value}</td><td>${label}${mode ? ` <span class="ueop-mode">(${mode})</span>` : ""}</td></tr>`;
  const content = `<div class="ueop-keys">
    <p class="hint">Click a key to copy it.</p>
    <h4>Formula keys</h4>
    <p class="hint">Use in any roll formula, save DC or attack bonus, e.g. a Devil Fruit attack with bonus <code>@df.attack</code> and "Flat attack" on.</p>
    <table><thead><tr><th>Key</th><th>Now</th><th>Meaning</th></tr></thead>
      <tbody>${formula.map(r => row(...r)).join("")}</tbody></table>
    <h4>Active Effect attribute keys</h4>
    <p class="hint">Put these on a Spirit Surge item's effect to apply its bonus automatically.</p>
    <table><thead><tr><th>Attribute key</th><th>Now</th><th>Meaning (change mode)</th></tr></thead>
      <tbody>${effects.map(r => row(...r)).join("")}</tbody></table>
  </div>`;
  const onRender = el => el?.querySelectorAll(".ueop-copy").forEach(a => a.addEventListener("click", async ev => {
    ev.preventDefault();
    const key = a.dataset.copy;
    try { await navigator.clipboard.writeText(key); ui.notifications.info(`Copied ${key}`); }
    catch { ui.notifications.warn(`Couldn't copy automatically: ${key}`); }
  }));
  const DV2 = foundry.applications?.api?.DialogV2;
  const title = `Willpower keys: ${actor.name}`;
  if (DV2) {
    const dlg = new DV2({
      window: { title, resizable: true }, position: { width: 560 }, content,
      buttons: [{ action: "close", label: "Close", default: true }]
    });
    await dlg.render({ force: true });
    onRender(dlg.element);
  } else {
    new Dialog({ title, content, buttons: { close: { label: "Close" } },
      render: html => onRender(html[0] ?? html) }, { width: 560, resizable: true }).render(true);
  }
}

const keysButton = (cls = "") =>
  `<a class="ueop-wp-keys ${cls}" data-tooltip="Willpower keys" aria-label="Willpower keys"><i class="fas fa-key"></i></a>`;
function wireKeys(el, actor) {
  el.querySelectorAll(".ueop-wp-keys").forEach(b => b.addEventListener("click", ev => {
    ev.preventDefault(); ev.stopPropagation(); showKeys(actor);
  }));
}

/* ------------------------------------------------------------------ */
/*  Sheet panel                                                       */
/* ------------------------------------------------------------------ */

function lozenge(value, label, tooltip, extra = "") {
  return `<div class="lozenge" data-tooltip="${tooltip}">
      <div class="value">${value}</div>
      <div class="label roboto-condensed-upper">${label}</div>${extra}
    </div>`;
}

/** NPC-only part of the Willpower card: level (blank = CR) and the Willpower save. */
function npcExtrasHTML(actor, editable) {
  const w = willpowerData(actor);
  const cr = Math.max(1, Math.floor(Number(actor.system.details?.cr) || 0));
  const set = npcLevelOverride(actor);
  return `
    <div class="ueop-npc-extras">
      <label class="ueop-npc-level" data-tooltip="Leave blank to use the NPC's CR (${cr}). Sets Willpower and Zoan scaling.">
        <span>Level</span>
        <input type="number" data-npc-level value="${set ?? ""}" placeholder="${cr}" min="1" max="${MAX}" step="1" ${editable ? "" : "disabled"}>
      </label>
      <span class="ueop-npc-save">
        <a class="ueop-save-prof ${w.saveProf ? "proficient" : ""}" data-tooltip="${w.saveProf ? "Proficient" : "Not proficient"} (click to toggle)">
          <i class="${w.saveProf ? "fa-solid" : "fa-regular"} fa-circle"></i></a>
        <a class="ueop-save-roll" data-tooltip="Roll a Willpower save">Willpower Save ${fmt(w.save)}</a>
      </span>
    </div>`;
}

function wireNpcExtras(el, actor, editable) {
  el.querySelectorAll("[data-npc-level]").forEach(input => input.addEventListener("change", async ev => {
    ev.stopPropagation();
    if (!editable) return;
    const blank = input.value.trim() === "";
    await actor.update({ [`flags.${MOD}.npcLevel`]: blank ? null : Math.min(Math.max(Math.round(Number(input.value) || 1), 1), MAX) });
  }));
  el.querySelectorAll(".ueop-npc-save").forEach(row => wireSaveRow(row, actor, editable));
}

function buildPanel(actor, editable) {
  const w = willpowerData(actor);
  const wpTip = w.mode === "surge" ? `Spirit Surge variant: entered on the sheet, max ${MAX}`
    : `Equals ${actor.type === "npc" ? "the NPC's level" : "character level"}, max ${MAX}`;
  const plus = n => (n ? ` ${n > 0 ? "+" : "−"} ${Math.abs(n)} from Spirit Surges` : "");
  const gear = editable
    ? `<a class="ueop-wp-config" data-tooltip="Spirit Surge bonuses" aria-label="Spirit Surge bonuses"><i class="fas fa-cog"></i></a>`
    : "";
  const el = document.createElement("div");
  el.className = "ueop-willpower";
  el.innerHTML = `
    <div class="lozenges ueop-lozenges">
      ${lozenge(w.willpower, "Willpower", wpTip)}
      ${lozenge(w.hakiDC, "Haki DC", `10 + half Willpower (${w.half})${plus(w.bonus.hakiDC)}`)}
      ${lozenge(w.dfDC, "Fruit DC", `Devil Fruit save DC: 10 + half Willpower (${w.half})${plus(w.bonus.dfDC)}`)}
      ${lozenge((w.dfAttack >= 0 ? "+" : "") + w.dfAttack, "Fruit Atk", `Devil Fruit attack: 2 + half Willpower (${w.half})${plus(w.bonus.dfAttack)}`)}
    </div>
    <div class="ueop-scaling roboto-condensed-upper">
      <span data-tooltip="Half Willpower, rounded up">½ WP ${w.half}</span>
      <span data-tooltip="Quarter Willpower, rounded up">¼ WP ${w.quarter}</span>
      ${keysButton()}
      ${gear}
    </div>${actor.type === "npc" ? npcExtrasHTML(actor, editable) : ""}`;
  wireKeys(el, actor);
  if (actor.type === "npc") wireNpcExtras(el, actor, editable);
  el.querySelector(".ueop-wp-config")?.addEventListener("click", ev => {
    ev.preventDefault();
    ev.stopPropagation();
    openConfig(actor);
  });
  return el;
}

/** The bonus window. Its fields hold the actor's own stored values: active effects are added on top of those again after saving. */
async function openConfig(actor) {
  const w = willpowerData(actor);
  const stored = k => Number(actor._source.flags?.[MOD]?.[k]) || 0;
  const effectNote = (name, total) => {
    const diff = total - stored(name);
    return diff ? `<p class="hint">${fmt(diff)} from active effects (added automatically)</p>` : "";
  };
  const baseField = w.mode === "surge"
    ? `<div class="form-group"><label>Willpower (Spirit Surge variant)</label>
         <input type="number" name="base" value="${stored("base")}" min="0" max="${MAX}" step="1">${effectNote("base", w.base)}</div>`
    : `<p>Willpower is ${actor.type === "npc" ? "the NPC's level, set on the Devil Fruit tab" : "your character level"} (${w.willpower}) and can't be boosted.</p>`;
  const field = (name, label, total) => `<div class="form-group"><label>${label}</label>
      <input type="number" name="${name}" value="${stored(name)}" step="1">${effectNote(name, total)}</div>`;
  const content = `${baseField}
    <p><strong>Spirit Surge bonuses</strong></p>
    ${field("hakiDcBonus", "Haki save DC bonus", w.bonus.hakiDC)}
    ${field("dfDcBonus", "Devil Fruit save DC bonus", w.bonus.dfDC)}
    ${field("dfAttackBonus", "Devil Fruit attack bonus", w.bonus.dfAttack)}
    ${field("saveBonus", "Willpower save bonus", w.bonus.save)}`;
  const val = (form, n) => Number(form.querySelector(`[name=${n}]`)?.value) || 0;
  const read = form => ({
    hakiDcBonus: val(form, "hakiDcBonus"), dfDcBonus: val(form, "dfDcBonus"), dfAttackBonus: val(form, "dfAttackBonus"), saveBonus: val(form, "saveBonus"),
    base: form.querySelector("[name=base]") ? val(form, "base") : null
  });
  const DV2 = foundry.applications?.api?.DialogV2;
  let result;
  if (DV2) {
    result = await DV2.prompt({
      window: { title: `Willpower: ${actor.name}` }, content, rejectClose: false,
      ok: { label: "Save", callback: (event, button) => read(button.form) }
    });
  } else {
    result = await new Promise(res => new Dialog({
      title: `Willpower: ${actor.name}`, content,
      buttons: { ok: { label: "Save", callback: html => res(read(html[0] ?? html)) } },
      close: () => res(null)
    }).render(true));
  }
  if (!result) return;
  const update = {
    [`flags.${MOD}.hakiDcBonus`]: result.hakiDcBonus,
    [`flags.${MOD}.dfDcBonus`]: result.dfDcBonus,
    [`flags.${MOD}.dfAttackBonus`]: result.dfAttackBonus,
    [`flags.${MOD}.saveBonus`]: result.saveBonus,
    [`flags.${MOD}.-=bonus`]: null
  };
  if (result.base !== null) update[`flags.${MOD}.base`] = Math.min(Math.max(result.base, 0), MAX);
  await actor.update(update);
}

function injectPanel(app, html) {
  const actor = app.document ?? app.actor;
  if (!actor || actor.type !== "character") return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  if (!root) return;
  root.querySelectorAll(".ueop-willpower").forEach(n => n.remove());
  const editable = app.isEditable ?? app.options?.editable ?? actor.isOwner;
  const panel = buildPanel(actor, editable);
  const anchor = root.querySelector(".sidebar .card .stats .lozenges:not(.ueop-lozenges)");
  if (anchor) anchor.after(panel);
  else (root.querySelector(".sidebar .card .stats") ?? root.querySelector(".window-content"))?.prepend(panel);
  injectSaveRow(root, actor, editable);
  try { injectFruitTab(app, root, actor, editable); }
  catch (err) { console.error(`${MOD} | could not add the Devil Fruit tab`, err); }
}

/* ------------------------------------------------------------------ */
/*  Devil Fruit tab                                                   */
/* ------------------------------------------------------------------ */

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Per-sheet UI state (open sub-tab, whether our tab is the active one, expanded rows). */
const dfState = new WeakMap();
function stateFor(app) {
  let s = dfState.get(app);
  if (!s) dfState.set(app, s = { sub: "features", active: false, open: new Set(), collapsed: new Set() });
  return s;
}

function fruitItems(actor) {
  return actor.items.filter(isFruitItem)
    .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.name.localeCompare(b.name));
}

/** Where a spell's casting mode lives: dnd5e 5.x uses system.method, 4.x system.preparation.mode. */
const spellModePath = system => (system && "method" in system ? "system.method" : "system.preparation.mode");

/** Short "DEX 15" / "+7" summary of an item's save and attack activities. */
function activitySummary(item) {
  const out = [];
  for (const a of item.system.activities ?? []) {
    if (a.type === "save" && a.save?.dc?.value) {
      const abil = [...(a.save.ability ?? [])].map(k => k.toUpperCase()).join("/");
      out.push(`${abil ? abil + " " : "DC "}${a.save.dc.value}`);
    } else if (a.type === "attack" && a.labels?.toHit) {
      out.push(a.labels.toHit);
    }
  }
  return [...new Set(out)].join(", ");
}

/**
 * Where an item's limited uses live: on the item itself, or (dnd5e 4+) on its activities.
 * Returns { value, max, activity?, tooltip } or null.
 */
function itemUses(item) {
  const own = item.system.uses;
  if (Number(own?.max) > 0) return { value: Number(own.value) || 0, max: Number(own.max) };
  const acts = (item.system.activities?.contents ?? []).filter(a => Number(a.uses?.max) > 0);
  if (!acts.length) return null;
  const first = acts[0];
  const tooltip = acts.length > 1
    ? acts.map(a => `${a.name}: ${Number(a.uses.value) || 0}/${Number(a.uses.max)}`).join("<br>")
    : `${first.name} uses`;
  return { value: Number(first.uses.value) || 0, max: Number(first.uses.max), activity: first, tooltip };
}

function fruitRow(item, editable, open) {
  const cost = fruitCost(item);
  const u = itemUses(item);
  const uses = u ? `<span ${u.tooltip ? `data-tooltip="${esc(u.tooltip)}"` : ""}>${u.value}/${u.max}</span>` : "";
  const dis = editable ? "" : "disabled";
  return `
  <li class="ueop-df-item" data-item-id="${item.id}" draggable="true">
    <div class="ueop-df-row">
      <img class="ueop-df-img" src="${esc(item.img)}" alt="" data-df-action="use" data-tooltip="Use">
      <a class="ueop-df-iname" data-df-action="use">${esc(item.name)}</a>
      <span class="ueop-col"><input type="number" class="ueop-df-cost" value="${cost}" min="0" step="1" ${dis}
             data-tooltip="Charges spent when used" aria-label="Charge cost"></span>
      <span class="ueop-col">${uses}</span>
      <span class="ueop-col ueop-wide">${esc(activitySummary(item))}</span>
      <span class="ueop-ctrl">
        <a data-df-action="expand" data-tooltip="Description"><i class="fa-solid fa-chevron-${open ? "up" : "down"}"></i></a>
        <a data-df-action="edit" data-tooltip="Edit"><i class="fa-solid fa-pen-to-square"></i></a>
        ${editable ? `<a data-df-action="unlink" data-tooltip="Take off the Devil Fruit tab (keeps the item)"><i class="fa-solid fa-link-slash"></i></a>
        <a data-df-action="delete" data-tooltip="Delete"><i class="fa-solid fa-trash"></i></a>` : ""}
      </span>
    </div>
    <div class="ueop-df-desc" ${open ? "" : "hidden"}></div>
  </li>`;
}

function fruitGroup(title, items, editable, open, createType) {
  const add = editable && createType
    ? `<a data-df-action="create" data-type="${createType}" data-tooltip="Create"><i class="fa-solid fa-plus"></i></a>` : "";
  return `
  <div class="ueop-df-group">
    <div class="ueop-df-group-header">
      <span class="ueop-df-gname">${esc(title)}</span>
      <span class="ueop-col">Cost</span><span class="ueop-col">Uses</span><span class="ueop-col ueop-wide">DC / Atk</span>
      <span class="ueop-ctrl">${add}</span>
    </div>
    <ol class="ueop-df-list">${items.map(i => fruitRow(i, editable, open.has(i.id))).join("")}</ol>
  </div>`;
}

function fruitTabHTML(actor, editable, state, { tidy = false } = {}) {
  const w = willpowerData(actor);
  const f = fruitData(actor);
  const dis = editable ? "" : "disabled";
  const types = fruitTypes();
  if (f.type && !types.includes(f.type)) types.push(f.type);
  const typeOpts = [`<option value="">Choose…</option>`,
    ...types.map(t => `<option value="${esc(t)}" ${t === f.type ? "selected" : ""}>${esc(t)}</option>`)].join("");
  const rarityOpts = [`<option value="">Choose…</option>`,
    ...Object.entries(raritiesFor(f.type)).map(([k, r]) =>
      `<option value="${k}" ${k === f.rarity ? "selected" : ""}>${r.label} (${r.charges} charges)</option>`)].join("");
  const extraField = f.canExtra ? `
        <label class="ueop-df-extra"><span>Extra charges</span>
          <input type="number" data-field="extraCharges" value="${f.extra}" min="0" step="1" ${dis}
                 data-tooltip="Added to the ${f.base} charges this fruit gets"></label>` : "";
  // NPCs can override the charge maximum (blank = the rarity's charges).
  const rarityMax = f.rarity ? f.base + f.extra + f.bonus : 0;
  const npcMaxField = actor.type === "npc" ? `
        <label class="ueop-df-extra" data-tooltip="Leave blank to use the rarity's charges (${rarityMax})"><span>Max charges</span>
          <input type="number" data-npc="maxOverride" value="${f.npcMax ?? ""}" placeholder="${rarityMax}" min="0" step="1" ${dis}></label>` : "";
  const chargeTip = [`${f.rarityLabel || "No rarity"}: ${f.base}`, f.extra ? `+ ${f.extra} extra` : "",
    f.bonus ? `${f.bonus > 0 ? "+" : "−"} ${Math.abs(f.bonus)} from effects` : ""].filter(Boolean).join(" ") + ". Refills on a long rest.";

  const items = fruitItems(actor);
  const feats = items.filter(i => i.type !== "spell");
  const spells = items.filter(i => i.type === "spell");
  const sub = state.sub === "spells" ? "spells" : "features";
  const atk = (w.dfAttack >= 0 ? "+" : "") + w.dfAttack;
  const lists = tidy ? tidyLists(feats, spells, editable, state) : defaultLists(feats, spells, editable, state);

  return `
  <div class="ueop-df-root ${tidy ? "ueop-df-tidy" : ""}">
    <div class="ueop-df-header">
      <input type="text" class="ueop-df-name" data-field="name" value="${esc(f.name)}" placeholder="Devil Fruit name" ${dis}>
      <div class="ueop-df-fields">
        <label><span>Type</span><select data-field="type" ${dis}>${typeOpts}</select></label>
        <label><span>Rarity</span><select data-field="rarity" ${dis}>${rarityOpts}</select></label>${extraField}${npcMaxField}
      </div>
      <div class="ueop-df-stats">
        <div class="ueop-df-stat ueop-df-charges" data-tooltip="${esc(chargeTip)}">
          <span class="ueop-df-value"><input type="number" data-field="charges" value="${f.value}" min="0" max="${f.max}" step="1" ${dis || (f.max ? "" : "disabled")}>
            <span class="ueop-df-sep">/</span><span class="ueop-df-max">${f.max}</span></span>
          <span class="ueop-df-label">Charges</span>
        </div>
        <div class="ueop-df-stat" data-tooltip="Devil Fruit save DC: 10 + half Willpower (${w.half})${w.bonus.dfDC ? ` + ${w.bonus.dfDC}` : ""}">
          <span class="ueop-df-value">${w.dfDC}</span><span class="ueop-df-label">Fruit DC</span>
        </div>
        <div class="ueop-df-stat" data-tooltip="Devil Fruit attack: 2 + half Willpower (${w.half})${w.bonus.dfAttack ? ` + ${w.bonus.dfAttack}` : ""}">
          <span class="ueop-df-value">${atk}</span><span class="ueop-df-label">Fruit Atk</span>
        </div>
      </div>
    </div>
    ${zoanSectionHTML(actor, editable)}
    <nav class="ueop-df-subtabs">
      <a data-sub="features" class="${sub === "features" ? "active" : ""}">Features <span class="ueop-count">${feats.length}</span></a>
      <a data-sub="spells" class="${sub === "spells" ? "active" : ""}">Spells <span class="ueop-count">${spells.length}</span></a>
    </nav>
    <div class="ueop-df-panel" data-sub="features" ${sub === "features" ? "" : "hidden"}>${lists.features}</div>
    <div class="ueop-df-panel" data-sub="spells" ${sub === "spells" ? "" : "hidden"}>${lists.spells}</div>
    <p class="ueop-df-hint">Drag features or spells here to add them to the Devil Fruit. Spells here use the Fruit DC and Fruit Atk and spend charges instead of spell slots.</p>
  </div>`;
}

/** Never let a drawing error remove the tab: show the error inside it instead. */
function safeFruitTabHTML(actor, editable, state, options) {
  try {
    return fruitTabHTML(actor, editable, state, options);
  } catch (err) {
    console.error(`${MOD} | could not draw the Devil Fruit tab`, err);
    return `<div class="ueop-df-root ${options?.tidy ? "ueop-df-tidy" : ""}"><div class="ueop-df-error">
      <strong>The Devil Fruit tab couldn't be drawn.</strong>
      <p>${esc(err?.message ?? err)}</p><p class="ueop-df-hint">Details are in the browser console (F12).</p></div></div>`;
  }
}

const spellLevelName = l => (CONFIG.DND5E?.spellLevels?.[l] ? game.i18n.localize(CONFIG.DND5E.spellLevels[l]) : (l ? `Level ${l}` : "Cantrip"));
const spellLevels = spells => [...new Set(spells.map(s => Number(s.system.level) || 0))].sort((a, b) => a - b);
const ofLevel = (spells, l) => spells.filter(s => (Number(s.system.level) || 0) === l);

/** Plain lists for the default dnd5e sheet. */
function defaultLists(feats, spells, editable, state) {
  const levels = spellLevels(spells);
  return {
    features: fruitGroup("Features", feats, editable, state.open, "feat"),
    spells: levels.length
      ? levels.map((l, i) => fruitGroup(spellLevelName(l), ofLevel(spells, l), editable, state.open, i === 0 ? "spell" : null)).join("")
      : fruitGroup("Spells", [], editable, state.open, "spell")
  };
}

/* ---- Tidy 5e: the same table markup as Tidy's own Spellbook and Features tabs ---- */

const DASH = `<span class="color-text-disabled">—</span>`;
const ACTIVATION_ABBR = { action: "A", bonus: "BA", reaction: "R", minute: "min", hour: "hr", day: "day", special: "S", legendary: "L", mythic: "M", lair: "Lair", crew: "Crew" };

function tidyTime(item) {
  const act = [...(item.system.activities ?? [])].find(a => a.activation?.type)?.activation ?? item.system.activation;
  if (!act?.type || act.type === "none") return DASH;
  const label = CONFIG.DND5E?.activityActivationTypes?.[act.type]?.label ?? act.type;
  const abbr = ACTIVATION_ABBR[act.type];
  const value = act.value && (act.value > 1 || ["minute", "hour", "day"].includes(act.type)) ? `${act.value} ` : "";
  return `<span class="overflow-wrap-anywhere" data-tooltip="${esc(game.i18n.localize(label))}">${value}${esc(abbr ?? game.i18n.localize(label))}</span>`;
}

function tidyRange(item) {
  const r = item.system.range ?? {};
  const units = r.units && CONFIG.DND5E?.movementUnits?.[r.units] ? r.units : "";
  const v = r.value || r.reach;
  if (v && units) return `<span class="range font-label-medium">${v}${r.long ? `&sol; ${r.long}` : ""} <span class="units font-default-medium color-text-lighter">${esc(units)}</span></span>`;
  if (item.labels?.range) return `<span class="condensed">${esc(item.labels.range)}</span>`;
  return DASH;
}

function tidyRoll(item) {
  for (const a of item.system.activities ?? []) {
    if (a.type === "attack" && a.labels?.toHit) {
      const m = String(a.labels.toHit).match(/^([+−-]?)\s*(\d+)$/);
      if (m) return `<span class="modifier"><span class="sign font-default-medium color-text-lightest">${m[1] || "+"}</span><span class="value font-label-medium">${m[2]}</span></span>`;
      return `<span class="font-label-medium">${esc(a.labels.toHit)}</span>`;
    }
  }
  for (const a of item.system.activities ?? []) {
    if (a.type === "save" && a.save?.dc?.value) {
      const abil = [...(a.save.ability ?? [])].join("/");
      return `<div class="stacked"><span class="ability uppercase color-text-gold-emphasis font-label-medium">${esc(abil)}</span><span class="value font-label-medium">${a.save.dc.value}</span></div>`;
    }
  }
  return DASH;
}

function tidyComponents(item) {
  const all = item.labels?.components?.all ?? [];
  if (!all.length) return DASH;
  return `<ul class="unlist spell-components">${all.map(c =>
    `<li class="spell-component ${c.tag ? "spell-component-special" : ""}">${esc(c.abbr)}</li>`).join("")}</ul>`;
}

function tidySchool(item) {
  const school = CONFIG.DND5E?.spellSchools?.[item.system.school];
  if (!school?.icon) return DASH;
  return `<span class="spell-school-icon" data-tooltip="${esc(school.label)}"><dnd5e-icon src="${esc(school.icon)}"></dnd5e-icon></span>`;
}

function tidyUses(item, editable) {
  const u = itemUses(item);
  if (!u) return DASH;
  return `<input type="text" inputmode="numeric" value="${u.value}" class="uninput uses-value font-label-medium color-text-default ueop-df-uses"
            ${u.activity ? `data-activity-id="${u.activity.id}"` : ""} ${u.tooltip ? `data-tooltip="${esc(u.tooltip)}"` : ""} ${editable ? "" : "disabled"}>
    <span class="separator">/</span><span class="uses-max font-default-medium color-text-default">${u.max}</span>`;
}

function tidyCost(item, editable) {
  return `<input type="text" inputmode="numeric" value="${fruitCost(item)}" class="uninput uses-value font-label-medium color-text-default ueop-df-cost"
            data-tooltip="Devil Fruit charges spent when used" ${editable ? "" : "disabled"}>`;
}

// Widths and priorities follow Tidy's own Spellbook/Features columns (higher priority stays visible
// longer as the sheet narrows); Cost is ours and is kept first.
const SPELL_COLUMNS = [
  { label: "Cost", width: 3.5, prio: 800, cls: "inline-uses", cell: tidyCost },
  { label: "Uses", width: 4, prio: 400, cls: "inline-uses", cell: tidyUses },
  { label: "Components", width: 5.625, prio: 200, cell: tidyComponents },
  { label: `<i class="fa-solid fa-cauldron" data-tooltip="DND5E.SpellSchool"></i>`, width: 2.5, prio: 100, cell: tidySchool },
  { label: "Time", width: 4, prio: 500, cell: tidyTime },
  { label: "Target", width: 5, prio: 300, cell: i => (i.labels?.target ? `<span class="condensed">${esc(i.labels.target)}</span>` : DASH) },
  { label: "Range", width: 5, prio: 600, cell: tidyRange },
  { label: "Roll", width: 3.125, prio: 700, cell: tidyRoll }
];
const FEATURE_COLUMNS = [
  { label: "Cost", width: 3.5, prio: 800, cls: "inline-uses", cell: tidyCost },
  { label: "Uses", width: 4, prio: 500, cls: "inline-uses", cell: tidyUses },
  { label: "Time", width: 4, prio: 400, cell: tidyTime },
  { label: "Recovery", width: 6.25, prio: 200, cell: i => (i.labels?.recovery ? esc(i.labels.recovery) : DASH) },
  { label: "Roll", width: 3.125, prio: 300, cell: tidyRoll },
  { label: "Source", width: 6.25, prio: 100, cell: i => (i.system.requirements ? esc(i.system.requirements) : DASH) }
];
const PRIMARY_MIN_REMS = 12.5;   // Tidy's minimum width for the name column

/** Hide the lowest-priority columns that don't fit, the way Tidy's own tables do. */
function fitTidyColumns(root) {
  const remPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  for (const table of root.querySelectorAll("section.tidy-table[data-ueop-section]")) {
    const width = table.getBoundingClientRect().width;
    if (!width) continue;   // hidden panel: fitted when it's shown
    const header = table.querySelector(":scope > .tidy-table-header-row");
    const cols = [...header.querySelectorAll("[data-ueop-col]")].map(c => ({ i: c.dataset.ueopCol, w: Number(c.dataset.width), p: Number(c.dataset.prio) }));
    const actions = header.querySelector(".header-cell-actions")?.getBoundingClientRect().width ?? 0;
    let avail = (width - actions) / remPx;
    const hide = new Set();
    for (const c of [...cols].sort((a, b) => b.p - a.p)) { avail -= c.w; if (avail < PRIMARY_MIN_REMS) hide.add(c.i); }
    for (const el of table.querySelectorAll("[data-ueop-col]")) el.classList.toggle("ueop-col-hidden", hide.has(el.dataset.ueopCol));
  }
}
const ACTIONS_WIDTH = 4.5;

function tidyRow(item, columns, editable, open, subtitle) {
  const cells = columns.map((c, n) => `
        <div class="tidy-table-cell ${c.cls ?? ""}" data-ueop-col="${n}" style="--tidy-table-column-width: ${c.width}rem">${c.cell(item, editable)}</div>`).join("");
  return `
    <div class="tidy-table-row-container" data-item-id="${item.id}">
      <div class="tidy-table-row tidy-table-row-v2 ${open ? "expanded" : ""}" data-tidy-table-row data-context-menu="items"
           data-tidy-item-type="${item.type}" draggable="true">
        <div class="highlight"></div>
        <a class="tidy-table-row-use-button ${editable ? "" : "disabled"}" data-df-action="use">
          <img class="item-image" alt="${esc(item.name)}" src="${esc(item.img)}">
          <span class="roll-prompt"><i class="fa-solid fa-dice-d20"></i></span>
        </a>
        <div class="tidy-table-cell primary item-label text-cell">
          <a class="item-name ueop-df-toggle" role="button" tabindex="0">
            <span class="cell-text">
              <span class="cell-name">${esc(item.name)}</span>
              ${subtitle ? `<span class="cell-context">${esc(subtitle)}</span>` : ""}
            </span>
            <span class="row-detail-expand-indicator ${open ? "expanded" : "collapsed"}"><i class="fa-solid fa-angle-right expand-indicator"></i></span>
          </a>
        </div>${cells}
        <div class="tidy-table-cell tidy-table-actions" style="--tidy-table-column-width: ${ACTIONS_WIDTH}rem">
          ${editable ? `<a class="tidy-table-button" data-df-action="unlink" data-tooltip="Take off the Devil Fruit tab (keeps the item)"><i class="fa-solid fa-link-slash fa-fw"></i></a>` : ""}
          <a class="tidy-table-button" data-df-action="edit" data-tooltip="DND5E.ItemEdit"><i class="fas fa-edit fa-fw"></i></a>
          <a class="tidy-table-button" data-df-action="menu" data-tooltip="More"><i class="fa-solid fa-ellipsis-vertical fa-fw"></i></a>
        </div>
      </div>
      <div class="expandable ${open ? "expanded" : ""}">
        <div class="expandable-child-animation-wrapper">
          <div class="editor-rendered-content ueop-df-desc"></div>
        </div>
      </div>
    </div>`;
}

function tidyTable(key, title, items, columns, editable, state, createType, subtitle) {
  const expanded = !state.collapsed.has(key);
  const headerCells = columns.map((c, n) => `
      <div class="tidy-table-header-cell" data-ueop-col="${n}" data-width="${c.width}" data-prio="${c.prio}" style="--tidy-table-column-width: ${c.width}rem">${c.label}</div>`).join("");
  const add = editable && createType
    ? `<a class="tidy-table-button" data-df-action="create" data-type="${createType}" data-tooltip="Create"><i class="fas fa-plus"></i></a>` : "";
  return `
  <section class="tidy-table" data-tidy-section-key="${key}" data-ueop-section="${key}">
    <header class="tidy-table-header-row theme-dark toggleable ueop-df-section-toggle">
      <div class="tidy-table-header-cell primary header-label-cell">
        <div class="button expand-button ${expanded ? "expanded" : "collapsed"}"><i class="fa-solid fa-chevron-right"></i></div>
        <h3>${esc(title)}</h3>
        <span class="table-header-count">${items.length}</span>
      </div>${headerCells}
      <div class="tidy-table-header-cell header-cell-actions" style="--tidy-table-column-width: ${ACTIONS_WIDTH}rem">${add}</div>
    </header>
    <div class="expandable ${expanded ? "expanded" : ""}">
      <div class="expandable-child-animation-wrapper">
        <div class="item-table-body">${items.map(i => tidyRow(i, columns, editable, state.open.has(i.id), subtitle(i))).join("")}</div>
      </div>
    </div>
  </section>`;
}

function tidyLists(feats, spells, editable, state) {
  const fruitName = "Devil Fruit";
  const spellSub = i => [fruitName, i.labels?.components?.vsm].filter(Boolean).join(" • ");
  const levels = spellLevels(spells);
  const spellTables = (levels.length ? levels : [null]).map((l, i) => tidyTable(
    l === null ? "ueop-df-spells" : `ueop-df-spells-${l}`,
    l === null ? "Spells" : spellLevelName(l),
    l === null ? [] : ofLevel(spells, l),
    SPELL_COLUMNS, editable, state, i === 0 ? "spell" : null, spellSub)).join("");
  return {
    features: `<div class="tidy-table-container">${tidyTable("ueop-df-features", "Devil Fruit Features", feats, FEATURE_COLUMNS, editable, state, "feat", () => "")}</div>`,
    spells: `<div class="tidy-table-container">${spellTables}</div>`
  };
}

/** Put an item on the Devil Fruit tab. Spells become innate so they never ask for a spell slot. */
async function linkItem(item) {
  const update = { [`flags.${MOD}.devilFruit`]: true };
  if (item.type === "spell") {
    const path = spellModePath(item.system);
    const cur = foundry.utils.getProperty(item, path);
    if (cur !== dfMethod()) {
      // Remember the original mode the first time only, so moving between our modes keeps the real original.
      if (cur !== "innate" || item.getFlag(MOD, "dfPrevMode") === undefined) update[`flags.${MOD}.dfPrevMode`] = cur ?? null;
      update[path] = dfMethod();
    }
  }
  return item.update(update);
}

/** Use an item the way its sheet would (activities on dnd5e 4+, roll on older versions). */
function useFruitItem(item, event) {
  if (!item.isOwner) return ui.notifications.warn(`You don't own ${item.name}.`);
  if (typeof item.use === "function") return item.use({ event, legacy: false });
  return item.roll?.();
}

/**
 * The row's "more" menu. Prefer the sheet's own right-click menu for the row (Tidy's, with all its
 * options); if the sheet doesn't offer one, show a built-in menu next to the button.
 */
function openItemMenu(btn, item, editable) {
  document.querySelectorAll("#ueop-df-menu").forEach(n => n.remove());
  const row = btn.closest("[data-context-menu]");
  const r = btn.getBoundingClientRect();
  const before = document.querySelector("#context-menu");
  if (row) {
    row.dispatchEvent(new PointerEvent("contextmenu", { bubbles: true, cancelable: true, button: 2,
      clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
  }
  setTimeout(() => {
    const menu = document.querySelector("#context-menu");
    if (menu && menu !== before) return;   // the sheet's own menu opened
    builtInItemMenu(r, item, editable);
  }, 50);
}

function builtInItemMenu(rect, item, editable) {
  const actor = item.actor;
  const entries = [
    { icon: "fa-dice-d20", label: "Use", run: ev => useFruitItem(item, ev) },
    { icon: "fa-pen-to-square", label: editable ? "Edit" : "View", run: () => item.sheet.render(true) },
    { icon: "fa-comment-alt", label: "Display in Chat", run: () => (item.displayCard?.() ?? item.toMessage?.()) },
    ...(editable ? [
      { icon: "fa-copy", label: "Duplicate", run: () => item.clone({ name: `${item.name} (Copy)` }, { save: true }) },
      { icon: "fa-link-slash", label: "Remove from Devil Fruit tab", run: () => unlinkItem(item) },
      { icon: "fa-trash", label: "Delete", run: () => item.deleteDialog() }
    ] : [])
  ];
  const menu = document.createElement("nav");
  menu.id = "ueop-df-menu";
  menu.className = "ueop-df-menu";
  menu.innerHTML = `<ol>${entries.map((e, i) => `<li data-i="${i}"><i class="fa-solid ${e.icon} fa-fw"></i> ${esc(e.label)}</li>`).join("")}</ol>`;
  document.body.append(menu);
  const mb = menu.getBoundingClientRect();
  const left = Math.max(4, Math.min(rect.right - mb.width, innerWidth - mb.width - 4));
  const top = rect.bottom + mb.height + 4 > innerHeight ? Math.max(4, rect.top - mb.height - 4) : rect.bottom + 4;
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  const close = () => { menu.remove(); document.removeEventListener("pointerdown", outside, true); };
  const outside = ev => { if (!menu.contains(ev.target)) close(); };
  setTimeout(() => document.addEventListener("pointerdown", outside, true), 0);
  menu.addEventListener("click", ev => {
    const li = ev.target.closest("li[data-i]");
    if (!li) return;
    ev.preventDefault(); ev.stopPropagation();
    close();
    if (actor && !actor.items.get(item.id)) return;
    entries[Number(li.dataset.i)].run(ev);
  });
}

async function unlinkItem(item) {
  const update = { [`flags.${MOD}.devilFruit`]: false };
  const prev = item.getFlag(MOD, "dfPrevMode");
  if (item.type === "spell" && prev) update[spellModePath(item.system)] = prev;
  return item.update(update);
}

async function dropOnFruit(event, actor) {
  const TE = foundry.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
  const data = TE.getDragEventData(event);
  if (data?.type === "Actor" && fruitData(actor).zoan) {
    const beast = await fromUuid(data.uuid);
    if (beast?.type !== "npc") return ui.notifications.warn("Drop an NPC stat block for the beast.");
    return actor.update({ [`flags.${MOD}.zoan.beast`]: beast.uuid });
  }
  if (data?.type !== "Item") return;
  const item = await Item.implementation.fromDropData(data);
  if (!item) return;
  if (NOT_FEATURES.includes(item.type)) return ui.notifications.warn(`${item.name} can't go on the Devil Fruit tab.`);
  if (item.parent === actor) return linkItem(item);
  const obj = item.toObject();
  foundry.utils.setProperty(obj, `flags.${MOD}.devilFruit`, true);
  if (obj.type === "spell") {
    const path = spellModePath(obj.system);
    foundry.utils.setProperty(obj, `flags.${MOD}.dfPrevMode`, foundry.utils.getProperty(obj, path) ?? null);
    foundry.utils.setProperty(obj, path, dfMethod());
  }
  return actor.createEmbeddedDocuments("Item", [obj]);
}

async function createFruitItem(actor, type) {
  const name = type === "spell" ? "New Devil Fruit Spell" : "New Devil Fruit Feature";
  const [item] = await actor.createEmbeddedDocuments("Item", [{ name, type, flags: { [MOD]: { devilFruit: true } } }]);
  if (!item) return;
  if (type === "spell") await linkItem(item);
  item.sheet.render(true);
}

async function toggleDescription(li, item, state) {
  const desc = li.querySelector(".ueop-df-desc");
  const open = desc.hidden;
  desc.hidden = !open;
  li.querySelector('[data-df-action="expand"] i').className = `fa-solid fa-chevron-${open ? "up" : "down"}`;
  if (open) state.open.add(item.id); else state.open.delete(item.id);
  if (open && !desc.dataset.loaded) await fillDescription(desc, item);
}

async function fillDescription(desc, item) {
  const TE = foundry.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
  desc.innerHTML = await TE.enrichHTML(item.system.description?.value ?? "", {
    rollData: item.getRollData(), relativeTo: item, secrets: item.isOwner
  }) || `<p class="ueop-df-hint">No description.</p>`;
  desc.dataset.loaded = "1";
}

/** Hook up the tab's inputs, sub-tabs, item rows and drag & drop. */
function wireFruitTab(el, actor, editable, state) {
  wireZoanSection(el, actor, editable);
  // Header fields. stopPropagation keeps the sheet from also submitting its form.
  el.querySelectorAll("[data-field]").forEach(input => input.addEventListener("change", async ev => {
    ev.stopPropagation();
    if (!editable) return;
    const field = input.dataset.field;
    const update = {};
    if (field === "charges") {
      const max = fruitData(actor).max;
      update[`flags.${MOD}.fruit.charges`] = Math.min(Math.max(Math.round(Number(input.value) || 0), 0), max);
    } else if (field === "extraCharges") {
      const before = fruitData(actor);
      const extra = Math.max(Math.round(Number(input.value) || 0), 0);
      update[`flags.${MOD}.fruit.extraCharges`] = extra;
      // Extra charges are added to the current count as well as the maximum.
      update[`flags.${MOD}.fruit.charges`] = Math.max(before.value + extra - before.extra, 0);
    } else {
      update[`flags.${MOD}.fruit.${field}`] = input.value;
      // A new rarity starts with a full set of charges.
      if (field === "rarity") update[`flags.${MOD}.fruit.charges`] = null;
    }
    await actor.update(update);
  }));

  // NPC charge maximum (blank = the rarity's charges). A new maximum starts full.
  el.querySelectorAll('[data-npc="maxOverride"]').forEach(input => input.addEventListener("change", async ev => {
    ev.stopPropagation();
    if (!editable) return;
    const blank = input.value.trim() === "";
    await actor.update({ [`flags.${MOD}.fruit.maxOverride`]: blank ? null : Math.max(Math.round(Number(input.value) || 0), 0),
      [`flags.${MOD}.fruit.charges`]: null });
  }));

  el.querySelectorAll(".ueop-df-subtabs [data-sub]").forEach(a => a.addEventListener("click", ev => {
    ev.preventDefault(); ev.stopPropagation();
    state.sub = a.dataset.sub;
    el.querySelectorAll(".ueop-df-subtabs [data-sub]").forEach(x => x.classList.toggle("active", x === a));
    el.querySelectorAll(".ueop-df-panel").forEach(p => { p.hidden = p.dataset.sub !== state.sub; });
    fitTidyColumns(el);
  }));

  // Tidy-style tables drop low-priority columns as the sheet gets narrower.
  const tidyRoot = el.querySelector(".ueop-df-tidy");
  if (tidyRoot && typeof ResizeObserver === "function") {
    let timer = null;
    const fit = () => { clearTimeout(timer); timer = setTimeout(() => fitTidyColumns(tidyRoot), 50); };
    new ResizeObserver(fit).observe(tidyRoot);
    fitTidyColumns(tidyRoot);
  }

  el.querySelectorAll("[data-df-action]").forEach(btn => btn.addEventListener("click", async ev => {
    ev.preventDefault(); ev.stopPropagation();
    const action = btn.dataset.dfAction;
    if (action === "create") return createFruitItem(actor, btn.dataset.type);
    const li = btn.closest("[data-item-id]");
    const item = actor.items.get(li?.dataset.itemId);
    if (!item) return;
    if (action === "use") return useFruitItem(item, ev);
    if (action === "menu") return openItemMenu(btn, item, editable);
    if (action === "expand") return toggleDescription(li, item, state);
    if (action === "edit") return item.sheet.render(true);
    if (action === "unlink") return unlinkItem(item);
    if (action === "delete") return item.deleteDialog();
  }));

  el.querySelectorAll(".ueop-df-cost").forEach(input => input.addEventListener("change", async ev => {
    ev.stopPropagation();
    const item = actor.items.get(input.closest("[data-item-id]")?.dataset.itemId);
    if (item && editable) await item.setFlag(MOD, "dfCost", Math.max(Math.round(Number(input.value) || 0), 0));
  }));

  // Re-open descriptions that were open before the sheet redrew.
  el.querySelectorAll(".ueop-df-item .ueop-df-desc:not([hidden]), .expandable.expanded > * > .ueop-df-desc").forEach(desc => {
    const item = actor.items.get(desc.closest("[data-item-id]")?.dataset.itemId);
    if (item) fillDescription(desc, item);
  });

  // Tidy-style tables: collapse a section, expand a row's description, edit uses.
  el.querySelectorAll(".ueop-df-section-toggle").forEach(header => header.addEventListener("click", ev => {
    if (ev.target.closest("a, button, input")) return;
    ev.preventDefault(); ev.stopPropagation();
    const section = header.closest("[data-ueop-section]");
    const body = section.querySelector(":scope > .expandable");
    const open = !body.classList.contains("expanded");
    body.classList.toggle("expanded", open);
    header.querySelector(".expand-button")?.classList.toggle("expanded", open);
    header.querySelector(".expand-button")?.classList.toggle("collapsed", !open);
    if (open) state.collapsed.delete(section.dataset.ueopSection); else state.collapsed.add(section.dataset.ueopSection);
  }));

  el.querySelectorAll(".ueop-df-toggle").forEach(a => a.addEventListener("click", async ev => {
    ev.preventDefault(); ev.stopPropagation();
    const container = a.closest("[data-item-id]");
    const item = actor.items.get(container?.dataset.itemId);
    if (!item) return;
    const body = container.querySelector(":scope > .expandable");
    const open = !body.classList.contains("expanded");
    body.classList.toggle("expanded", open);
    container.querySelector(".tidy-table-row")?.classList.toggle("expanded", open);
    const ind = a.querySelector(".row-detail-expand-indicator");
    ind?.classList.toggle("expanded", open); ind?.classList.toggle("collapsed", !open);
    if (open) state.open.add(item.id); else state.open.delete(item.id);
    const desc = body.querySelector(".ueop-df-desc");
    if (open && desc && !desc.dataset.loaded) await fillDescription(desc, item);
  }));

  el.querySelectorAll(".ueop-df-uses").forEach(input => input.addEventListener("change", async ev => {
    ev.stopPropagation();
    const item = actor.items.get(input.closest("[data-item-id]")?.dataset.itemId);
    if (!item || !editable) return;
    const activity = input.dataset.activityId ? item.system.activities?.get(input.dataset.activityId) : null;
    const max = Number(activity ? activity.uses?.max : item.system.uses?.max) || 0;
    if (!max) return;
    const value = Math.min(Math.max(Math.round(Number(input.value) || 0), 0), max);
    if (activity) await activity.update({ "uses.spent": max - value });
    else await item.update({ "system.uses.spent": max - value });
  }));
  el.querySelectorAll(".ueop-df-uses, .ueop-df-cost").forEach(input => input.addEventListener("focus", () => input.select()));

  el.querySelectorAll('.ueop-df-item, [data-item-id] > [draggable="true"]').forEach(li => li.addEventListener("dragstart", ev => {
    const item = actor.items.get(li.closest("[data-item-id]")?.dataset.itemId);
    if (!item) return;
    ev.stopPropagation();
    ev.dataTransfer.setData("text/plain", JSON.stringify(item.toDragData()));
  }));

  const root = el.querySelector(".ueop-df-root") ?? el;
  root.addEventListener("dragover", ev => { ev.preventDefault(); root.classList.add("ueop-df-dragover"); });
  root.addEventListener("dragleave", ev => { if (!root.contains(ev.relatedTarget)) root.classList.remove("ueop-df-dragover"); });
  root.addEventListener("drop", ev => {
    root.classList.remove("ueop-df-dragover");
    if (!editable) return;
    ev.preventDefault(); ev.stopPropagation();   // handled here instead of by the sheet
    dropOnFruit(ev, actor).catch(err => console.error(`${MOD} | drop failed`, err));
  });
}

/** Default dnd5e sheet: add a Devil Fruit icon to the tab strip and its page to the tab body. */
function injectFruitTab(app, root, actor, editable) {
  const nav = root.querySelector('nav.tabs[data-group="primary"]') ?? root.querySelector("nav.tabs");
  const body = root.querySelector(".tab-body");
  if (!nav || !body) return;
  nav.querySelectorAll(`[data-tab="${TAB}"]`).forEach(n => n.remove());
  body.querySelectorAll(`.tab[data-tab="${TAB}"]`).forEach(n => n.remove());
  const proto = nav.querySelector('[data-tab="spells"]') ?? nav.querySelector("[data-tab]");
  if (!proto) return;
  const group = proto.dataset.group || nav.dataset.group || "primary";
  const state = stateFor(app);

  // Copy an existing tab button so it picks up the same look and click handling.
  const btn = proto.cloneNode(false);
  btn.classList.remove("active");
  btn.removeAttribute("aria-selected");
  btn.dataset.tab = TAB;
  btn.dataset.group = group;
  btn.dataset.tooltip = "Devil Fruit";
  btn.setAttribute("aria-label", "Devil Fruit");
  btn.innerHTML = `<i class="fa-solid fa-apple-whole"></i>`;
  proto.after(btn);

  const section = document.createElement("section");
  section.className = "tab ueop-df-tab";
  section.dataset.tab = TAB;
  section.dataset.group = group;
  section.innerHTML = safeFruitTabHTML(actor, editable, state);
  body.append(section);
  wireFruitTab(section, actor, editable, state);

  // Remember whether our tab is open: the sheet resets to its first tab on redraw otherwise.
  if (!nav.dataset.ueopDf) {
    nav.dataset.ueopDf = "1";
    nav.addEventListener("click", ev => {
      const t = ev.target.closest("[data-tab]");
      if (t) stateFor(app).active = t.dataset.tab === TAB;
    });
  }
  if (state.active) activateFruitTab(app, root, group);

  hideFruitItems(root, actor);
}

function activateFruitTab(app, root, group) {
  try {
    if (app._tabs?.[0]?.activate) return app._tabs[0].activate(TAB);           // ApplicationV1
    if (typeof app.changeTab === "function" && app.tabGroups) {                 // ApplicationV2
      return app.changeTab(TAB, group, { force: true, updatePosition: false });
    }
  } catch { /* fall through to a manual switch */ }
  root.querySelectorAll(`[data-group="${group}"][data-tab]`).forEach(n => n.classList.toggle("active", n.dataset.tab === TAB));
}

/** Keep Devil Fruit items out of the regular Features and Spells tabs. */
function hideFruitItems(root, actor) {
  let hide = true;
  try { hide = game.settings.get(ID, "hideFruitItems"); } catch { /* default */ }
  const tabs = root.querySelectorAll('.tab[data-tab="features"], .tab[data-tab="spells"]');
  const ids = new Set(fruitItems(actor).map(i => i.id));
  tabs.forEach(tab => {
    tab.querySelectorAll("[data-item-id]").forEach(n => n.classList.toggle("ueop-df-hidden", hide && ids.has(n.dataset.itemId)));
    tab.querySelectorAll(".items-section").forEach(sec => {
      const rows = sec.querySelectorAll("[data-item-id]");
      const allHidden = rows.length > 0 && [...rows].every(r => r.classList.contains("ueop-df-hidden"));
      sec.classList.toggle("ueop-df-hidden", allHidden);
    });
  });
}

/* ------------------------------------------------------------------ */
/*  Zoan forms (Creation chapter: Zoan Rules)                         */
/*    Beast Form  - dnd5e Transform into the linked beast, with HP,   */
/*                  CR and damage dice scaled by level and rarity     */
/*    Hybrid Form - STR/DEX/CON boosts + chosen Hybrid Form Options   */
/*    Human Form  - one-time boost to the beast's highest ability     */
/*    Point Forms - alternate stat blocks Hybrid Form can shift into   */
/* ------------------------------------------------------------------ */

/** Beast Form HP and damage scaling by rarity. */
const ZOAN_SCALING = {
  uncommon: { hp: 6, die: 8, small: 4 },
  rare: { hp: 6, die: 8, small: 4 },
  veryRare: { hp: 7, die: 10, small: 6 },
  legendary: { hp: 8, die: 12, small: 6 }
};
/** Beast Form CR and attack dice scaling, index = player level - 1. */
const BEAST_CR = [0.125, 0.5, 1, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 20, 25];
const BEAST_PROF = [2, 2, 2, 2, 2, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 6, 6, 6, 8];
const BEAST_DICE = [1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4];
/** Hybrid Form Options by level. */
const hybridOptionCount = level => (level >= 20 ? 6 : level >= 15 ? 5 : level >= 10 ? 4 : level >= 5 ? 3 : 2);
const PHYSICAL = ["str", "dex", "con"];
const crLabel = cr => (cr === 0.125 ? "1/8" : cr === 0.25 ? "1/4" : cr === 0.5 ? "1/2" : String(cr));
const abilityLabel = k => game.i18n.localize(CONFIG.DND5E?.abilities?.[k]?.label ?? k.toUpperCase());
const effectFor = (actor, form) => actor.effects?.find(e => e.getFlag?.(MOD, "zoanForm") === form);
/**
 * True for a Beast Form actor, and for a character whose token is currently showing its Beast Form
 * (so Hybrid Form or a second Beast Form can't be started from the character's own sheet).
 */
const inBeastForm = actor => {
  if (actor.getFlag?.("dnd5e", "isPolymorphed")) return !!effectFor(actor, "beast");
  for (const scene of game.scenes ?? []) {
    for (const t of scene.tokens) {
      const a = t.actor;
      if (a && a !== actor && a.getFlag("dnd5e", "originalActor") === actor.id && a.getFlag("dnd5e", "isPolymorphed") && effectFor(a, "beast")) return true;
    }
  }
  return false;
};
/** Active Effect change, written for both the old (mode) and new (type) effect formats. */
const change = (key, mode, value) => ({ key, value: String(value), mode,
  type: { 2: "add", 4: "upgrade", 5: "override" }[mode] });

/** A custom uses-per-day number, or the fallback when none was entered. */
const usesMax = (value, fallback) =>
  (value === null || value === undefined || value === "" || !Number.isFinite(Number(value))) ? fallback : Math.max(Math.round(Number(value)), 0);

/** "uses / max" inputs for a Zoan form. Leave max blank to use the proficiency bonus. */
const usesInputs = (form, z, dis) => `
  <span class="ueop-zoan-uses" data-tooltip="Uses left / uses per day. Leave the second box blank to use your proficiency bonus (${z.prof}).">
    <input type="number" data-zoan-uses="${form}" value="${z[`${form}Uses`]}" min="0" step="1" ${dis}>
    <span>/</span>
    <input type="number" data-zoan-max="${form}Max" value="${z[`${form}MaxCustom`] ?? ""}" placeholder="${z.prof}" min="0" step="1" ${dis}>
    uses</span>`;

/** Beast Form numbers for the actor's level and the fruit's rarity. Roll data uses this, so it must not look through tokens. */
function zoanScaling(actor, rarity) {
  const level = Math.min(Math.max(actorLevel(actor) || 1, 1), 20);
  const scale = ZOAN_SCALING[rarity] ?? null;
  const dice = BEAST_DICE[level - 1];
  return {
    level, scale, dice,
    hp: scale ? scale.hp * level : 0,
    cr: BEAST_CR[level - 1], beastProf: BEAST_PROF[level - 1],
    damage: scale ? `${dice}d${scale.die}` : "", damageSmall: scale ? `${dice}d${scale.small}` : ""
  };
}

/** Everything the tab shows for a Zoan: scaling numbers, linked beast, uses. */
function zoanData(actor) {
  const f = fruitData(actor);
  const z = actor.getFlag(MOD, "zoan") ?? {};
  const scaling = zoanScaling(actor, f.rarity);
  const { level } = scaling;
  const prof = Number(actor.system.attributes?.prof) || 2;
  return {
    zoan: f.zoan, rarity: f.rarity, ...scaling, prof,
    beastUuid: z.beast ?? null,
    beastHours: Math.ceil(level / 2), hybridMinutes: level,
    // Uses per day default to the proficiency bonus; a number typed on the tab overrides it.
    beastMax: usesMax(z.beastMax, prof), hybridMax: usesMax(z.hybridMax, prof),
    beastMaxCustom: usesMax(z.beastMax, null), hybridMaxCustom: usesMax(z.hybridMax, null),
    beastUses: Math.max(usesMax(z.beastMax, prof) - (Number(z.beastSpent) || 0), 0),
    hybridUses: Math.max(usesMax(z.hybridMax, prof) - (Number(z.hybridSpent) || 0), 0),
    // Spirit Surges can grant more Hybrid Form Options: entered on the tab, or added by an effect.
    extraOptions: Math.max(Number(z.extraOptions) || 0, 0),
    optionsBonus: Number(actor.getFlag(MOD, "hybridOptionsBonus")) || 0,
    baseOptions: hybridOptionCount(level),
    options: Math.max(hybridOptionCount(level) + Math.max(Number(z.extraOptions) || 0, 0) + (Number(actor.getFlag(MOD, "hybridOptionsBonus")) || 0), 0),
    human: z.human ?? null,
    beastToken: z.beastToken !== false,
    beastImg: z.beastImg ?? "", hybridImg: z.hybridImg ?? "",
    inBeast: inBeastForm(actor),
    inHybrid: !!effectFor(actor, "hybrid"),
    activePoint: effectFor(actor, "hybrid")?.getFlag?.(MOD, "point") ?? null,
    points: pointForms(actor)
  };
}

async function linkedBeast(actor) {
  const uuid = actor.getFlag(MOD, "zoan")?.beast;
  if (!uuid) return null;
  try { return await fromUuid(uuid); } catch { return null; }
}
/**
 * A linked stat block for drawing the sheet, which can't wait. fromUuidSync only gives a bare index
 * entry (no stats) for compendium actors, so those are loaded in the background and the sheet redraws.
 */
const docCache = new Map();
const docLoading = new Set();
function syncDoc(uuid, actor) {
  if (!uuid) return null;
  if (docCache.has(uuid)) return docCache.get(uuid);
  let doc = null;
  try { doc = fromUuidSync(uuid); } catch { /* not available synchronously */ }
  if (doc?.system && typeof doc.toObject === "function") return doc;
  if (!docLoading.has(uuid) && typeof fromUuid === "function") {
    docLoading.add(uuid);
    Promise.resolve(fromUuid(uuid)).then(d => {
      if (d?.system) { docCache.set(uuid, d); actor?.sheet?.render?.(false); }
    }).catch(() => null).finally(() => docLoading.delete(uuid));
  }
  return null;
}
const isLoading = uuid => !!uuid && docLoading.has(uuid);
function linkedBeastSync(actor) {
  return syncDoc(actor.getFlag(MOD, "zoan")?.beast, actor);
}

/** Scale one item's damage dice: one damage type uses the big die, several use the small die. */
function scaleItemDamage(item, z) {
  if (!z.scale) return;
  // Custom formulas (common on SRD monsters, e.g. "1d10 + @mod + 1"): rescale every dice term.
  const scaleFormula = (part, die) => {
    if (!part?.custom?.enabled || typeof part.custom.formula !== "string") return;
    part.custom.formula = part.custom.formula.replace(/\b\d*d\d+\b/gi, `${z.dice}d${die}`);
  };
  const scalePart = (p, die) => {
    if (p?.custom?.enabled) scaleFormula(p, die);
    else if (p?.denomination) { p.number = z.dice; p.denomination = die; }
  };
  // One damage type in an attack uses the big die; several types use the small die for each.
  const base = item.system?.damage?.base;
  const baseHasDamage = !!(base?.denomination || base?.custom?.enabled);
  let baseMulti = false;
  for (const a of Object.values(item.system?.activities ?? {})) {
    const parts = a.damage?.parts ?? [];
    const usesBase = !!a.damage?.includeBase && baseHasDamage;
    const types = parts.length + (usesBase ? 1 : 0);
    const die = types > 1 ? z.scale.small : z.scale.die;
    for (const p of parts) scalePart(p, die);
    if (usesBase && types > 1) baseMulti = true;
  }
  if (baseHasDamage) scalePart(base, baseMulti ? z.scale.small : z.scale.die);
}

/**
 * Copy of the beast scaled to the character: Beast Form HP, damage dice, and its items flagged so
 * their save DCs use the Devil Fruit DC. CR is set so the beast's proficiency bonus matches the table.
 */
function scaledBeastData(beast, z) {
  const data = beast.toObject();
  delete data._id;
  foundry.utils.setProperty(data, "system.attributes.hp.max", z.hp);
  foundry.utils.setProperty(data, "system.attributes.hp.value", z.hp);
  foundry.utils.setProperty(data, "system.details.cr", Math.max(4 * z.beastProf - 7, 1));
  for (const item of data.items ?? []) {
    foundry.utils.setProperty(item, `flags.${MOD}.zoanBeast`, true);
    scaleItemDamage(item, z);
  }
  return data;
}

function transformSettings() {
  const keep = ["mental", "class", "feats", "items", "bio", "languages", "gearProf"];
  const merge = ["saves", "skills"];
  const TS = globalThis.dnd5e?.dataModels?.settings?.TransformationSetting;
  if (TS) return new TS({ keep, merge, effects: ["all"], transformTokens: true });
  // dnd5e 4.0 – 4.3
  return { keepMental: true, keepClass: true, keepFeats: true, keepItems: true, keepBio: true,
    mergeSaves: true, mergeSkills: true, keepAE: true, transformTokens: true };
}

async function enterBeastForm(actor) {
  const z = zoanData(actor);
  if (z.inBeast) return ui.notifications.info(`${actor.name} is already in Beast Form.`);
  if (!z.scale) return ui.notifications.warn("Choose the Zoan's rarity first.");
  const beast = await linkedBeast(actor);
  if (!beast) return ui.notifications.warn("Drag the beast's stat block (an NPC actor) onto the Zoan section first.");
  if (z.beastUses <= 0) return ui.notifications.warn(`${actor.name} has no Beast Form uses left.`);
  if (z.inHybrid) await endHybridForm(actor);

  const data = scaledBeastData(beast, z);
  // Beasts set to "Randomize Wildcard Images" (common for SRD beasts): pick the image from the real
  // stat block now. dnd5e would otherwise ask the unsaved copy for its images, which never finishes.
  if (data.prototypeToken?.randomImg) {
    let images = [];
    try { images = await withTimeout(beast.getTokenImages(), 10000, "Loading the beast's token images"); } catch { /* fall back */ }
    if (images?.length) foundry.utils.setProperty(data, "prototypeToken.texture.src", images[Math.floor(Math.random() * images.length)]);
    data.prototypeToken.randomImg = false;
  }
  data.effects = [...(data.effects ?? []), {
    name: "Zoan Beast Form",
    img: beast.img || "icons/svg/paw.svg",
    flags: { [MOD]: { zoanForm: "beast" } },
    duration: { seconds: z.beastHours * 3600, startTime: game.time?.worldTime },
    description: `<p>Beast Form for up to ${z.beastHours} hour${z.beastHours === 1 ? "" : "s"}. Revert early as a bonus action; revert automatically when unconscious, incapacitated by seastone or standing water, or at 0 hit points.</p>`,
    changes: []
  }];
  // Carry over passive effects from items Beast Form drops (spells, species), so every effect on the
  // character keeps working. Effects on the character itself, feats, classes and gear already carry over.
  data.effects.push(...carriedItemEffects(actor));

  // "Use beast token" off: keep the character's own token art and size while transformed.
  if (actor.getFlag(MOD, "zoan")?.beastToken === false) {
    const own = actor.getActiveTokens?.()[0]?.document ?? actor.prototypeToken;
    data.prototypeToken ??= {};
    data.prototypeToken.texture ??= {};
    for (const k of ["width", "height", "alpha", "lockRotation"]) if (own?.[k] !== undefined) data.prototypeToken[k] = own[k];
    for (const k of ["src", "scaleX", "scaleY", "offsetX", "offsetY", "tint"]) if (own?.texture?.[k] !== undefined) data.prototypeToken.texture[k] = own.texture[k];
    const ring = own?.ring?.toObject?.() ?? own?.ring;
    if (ring) data.prototypeToken.ring = foundry.utils.deepClone(ring);
    data.prototypeToken.randomImg = false;
  }
  else if (actor.getFlag(MOD, "zoan")?.beastImg) {
    foundry.utils.setProperty(data, "prototypeToken.texture.src", actor.getFlag(MOD, "zoan").beastImg);
    foundry.utils.setProperty(data, "prototypeToken.randomImg", false);
  }
  data.prototypeToken ??= {};
  data.prototypeToken.randomImg = false;

  // Spend the use on the original before it is copied into the transformed actor; refund it if the
  // transformation fails or never finishes, so a broken transform doesn't eat uses silently.
  const spentBefore = Number(actor.getFlag(MOD, "zoan")?.beastSpent) || 0;
  // render: false — dnd5e closes the open sheet while transforming; redrawing it at that same moment
  // made Tidy 5e try to save a form that was already gone (a harmless but noisy console error).
  await actor.update({ [`flags.${MOD}.zoan.beastSpent`]: spentBefore + 1 }, { render: false });
  try {
    const source = new Actor.implementation(data);
    const result = await withTimeout(actor.transformInto(source, transformSettings(), { renderSheet: true }), 30000, "Transform");
    // Token changes (lights etc.) from the beast's effects, now copied onto the transformed actor.
    try { for (const doc of beastFormTokens(actor)) await syncTokenEffects(doc); }
    catch (err) { console.error(`${MOD} | could not apply the beast's token effects`, err); }
    return result;
  } catch (err) {
    await Promise.resolve(actor.update({ [`flags.${MOD}.zoan.beastSpent`]: spentBefore })).catch(() => null);
    throw err;
  }
}

/* ---- Beast effects that change the token (Active Token Effects "ATL." keys) ----
 * dnd5e copies the beast's effects onto the transformed actor, but token settings such as light
 * aren't actor data, so they're applied to the token here. The original values go into dnd5e's own
 * "previousTokenData" flag, which dnd5e puts back when the character reverts. */
const ATL_PREFIX = "ATL.";

/** ATL changes from an actor's active effects (its own and its items'), in priority order. */
function tokenEffectChanges(actor) {
  const effects = typeof actor.allApplicableEffects === "function" ? [...actor.allApplicableEffects()] : [...(actor.effects ?? [])];
  const changes = [];
  for (const effect of effects) {
    if (effect.disabled || effect.isSuppressed) continue;
    for (const c of effect.changes ?? []) {
      if (!c?.key?.startsWith(ATL_PREFIX)) continue;
      const path = c.key.slice(ATL_PREFIX.length);
      if (!path || path.startsWith("preset")) continue;
      changes.push({ path, mode: Number(c.mode ?? CONST.ACTIVE_EFFECT_MODES.OVERRIDE), value: c.value,
        priority: Number(c.priority ?? (Number(c.mode) * 10)) });
    }
  }
  return changes.sort((a, b) => a.priority - b.priority);
}

/** "10" -> 10, '{"type":"pulse"}' -> object, "true" -> true, anything else stays text. */
function atlValue(raw) {
  if (typeof raw !== "string") return raw;
  const v = raw.trim().replace(/^"(.*)"$/, "$1");
  if (v === "") return v;
  if (v === "true" || v === "false") return v === "true";
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  if (/^[\[{]/.test(v)) { try { return JSON.parse(v); } catch { /* keep text */ } }
  return v;
}

function applyAtlMode(current, change) {
  const M = CONST.ACTIVE_EFFECT_MODES;
  const value = atlValue(change.value);
  const num = Number(current);
  if (typeof value === "number" && Number.isFinite(num)) {
    if (change.mode === M.ADD) return num + value;
    if (change.mode === M.MULTIPLY) return num * value;
    if (change.mode === M.UPGRADE) return Math.max(num, value);
    if (change.mode === M.DOWNGRADE) return Math.min(num, value);
  }
  if (value && typeof value === "object" && current && typeof current === "object" && !Array.isArray(value)) {
    return foundry.utils.mergeObject(foundry.utils.deepClone(current), value, { inplace: false });
  }
  return value;
}

/** The scene tokens now showing this character in Beast Form. */
function beastFormTokens(actor) {
  const out = [];
  for (const scene of game.scenes ?? []) {
    for (const doc of scene.tokens) {
      const a = doc.actor;
      if (a?.getFlag("dnd5e", "originalActor") === actor.id && effectFor(a, "beast")) out.push(doc);
    }
  }
  return out;
}

/**
 * Bring a Beast Form token in line with its actor's current effects. Every token setting an effect
 * has changed starts from the value saved before the transformation, so turning an effect off,
 * editing or deleting it puts the token back. The saved values sit in dnd5e's previousTokenData,
 * which dnd5e restores on revert.
 */
async function syncTokenEffects(doc) {
  const actor = doc?.actor;
  if (!actor || !effectFor(actor, "beast")) return;
  const changes = tokenEffectChanges(actor);
  const touched = doc.getFlag(MOD, "atlPaths") ?? [];
  if (!changes.length && !touched.length) return;
  const src = doc.toObject();
  const saved = foundry.utils.deepClone(doc.getFlag("dnd5e", "previousTokenData") ?? {});
  const paths = [...new Set([...touched, ...changes.map(c => c.path)])];
  const update = { _id: doc.id };
  let changed = false;
  for (const path of paths) {
    if (!foundry.utils.hasProperty(saved, path)) foundry.utils.setProperty(saved, path, foundry.utils.deepClone(foundry.utils.getProperty(src, path) ?? null));
    let value = foundry.utils.deepClone(foundry.utils.getProperty(saved, path));
    for (const c of changes) if (c.path === path) value = applyAtlMode(value, c);
    if (!foundry.utils.objectsEqual({ v: value }, { v: foundry.utils.getProperty(src, path) ?? null })) changed = true;
    update[path] = value;
  }
  const newTouched = [...new Set(changes.map(c => c.path))];
  if (!changed && foundry.utils.objectsEqual({ p: touched }, { p: newTouched })) return;
  update["flags.dnd5e.previousTokenData"] = saved;
  update[`flags.${MOD}.atlPaths`] = newTouched;
  await doc.parent.updateEmbeddedDocuments("Token", [update]);
}

/** Tokens showing an actor (a token's own copy, or every token of a linked actor). */
function tokenDocsFor(actor) {
  if (actor.isToken) return actor.token ? [actor.token] : [];
  const out = [];
  for (const scene of game.scenes ?? []) for (const doc of scene.tokens) if (doc.actorLink && doc.actorId === actor.id) out.push(doc);
  return out;
}

/** An effect on a Beast Form actor (or one of its items) changed: update that actor's tokens. */
function onBeastEffectChange(effect, userId) {
  if (userId !== game.user.id) return;   // only the user who made the change updates the token
  const actor = effect?.parent instanceof Actor ? effect.parent : effect?.parent?.actor;
  if (!actor || !actor.getFlag?.("dnd5e", "isPolymorphed") || !effectFor(actor, "beast")) return;
  for (const doc of tokenDocsFor(actor)) {
    syncTokenEffects(doc).catch(err => console.error(`${MOD} | could not update the token's effects`, err));
  }
}

/**
 * An effect changed on a beast stat block that a Zoan is linked to: make the same change to the
 * copy on any character currently in that Beast Form, so the open form (and its token) follows.
 */
async function mirrorLinkedBeastEffect(effect, action, changed) {
  const beast = effect?.parent;
  if (!(beast instanceof Actor) || beast.getFlag?.("dnd5e", "isPolymorphed")) return;
  const zoans = game.actors.filter(a => a.getFlag(MOD, "zoan")?.beast === beast.uuid);
  for (const zoan of zoans) {
    for (const doc of beastFormTokens(zoan)) {
      const form = doc.actor;
      if (!form?.isOwner) continue;
      const copy = form.effects.get(effect.id) ?? form.effects.find(e => e.name === effect.name && !e.getFlag(MOD, "zoanForm"));
      if (action === "create" && !copy) await form.createEmbeddedDocuments("ActiveEffect", [effect.toObject()], { keepId: true });
      else if (action === "update" && copy) {
        const diff = foundry.utils.deepClone(changed ?? {});
        delete diff._id;
        await copy.update(diff);
      } else if (action === "delete" && copy) await copy.delete();
    }
  }
}

Hooks.on("createActiveEffect", (effect, options, userId) => {
  onBeastEffectChange(effect, userId);
  if (userId === game.user.id) mirrorLinkedBeastEffect(effect, "create").catch(err => console.error(`${MOD} | could not copy the beast's effect`, err));
});
Hooks.on("updateActiveEffect", (effect, changed, options, userId) => {
  onBeastEffectChange(effect, userId);
  if (userId === game.user.id) mirrorLinkedBeastEffect(effect, "update", changed).catch(err => console.error(`${MOD} | could not copy the beast's effect`, err));
});
Hooks.on("deleteActiveEffect", (effect, options, userId) => {
  onBeastEffectChange(effect, userId);
  if (userId === game.user.id) mirrorLinkedBeastEffect(effect, "delete").catch(err => console.error(`${MOD} | could not copy the beast's effect`, err));
});

/** Item types the Beast Form transformation leaves behind (see transformSettings). */
const DROPPED_ITEM_TYPES = ["spell", "race"];
/**
 * Copies of the passive (transfer) effects on items Beast Form leaves behind. Each copy keeps its
 * name, changes, duration and on/off state and still points back to the original item.
 */
function carriedItemEffects(actor) {
  const out = [];
  for (const item of actor.items) {
    if (!DROPPED_ITEM_TYPES.includes(item.type)) continue;
    for (const effect of item.effects) {
      if (!effect.transfer || effect.type === "enchantment") continue;
      const copy = effect.toObject();
      delete copy._id;
      copy.transfer = false;
      copy.origin = item.uuid;
      foundry.utils.setProperty(copy, `flags.${MOD}.carriedFrom`, item.name);
      out.push(copy);
    }
  }
  return out;
}

/** Reject if a promise hasn't settled in time, instead of waiting forever. */
function withTimeout(promise, ms, what) {
  let timer;
  return Promise.race([
    Promise.resolve(promise).finally(() => clearTimeout(timer)),
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${what} didn't finish after ${ms / 1000} seconds`)), ms); })
  ]);
}

async function revertBeastForm(actor) {
  if (!actor.getFlag("dnd5e", "isPolymorphed")) return;
  return actor.revertOriginalForm();
}

// Keep Devil Fruit charges spent in Beast Form when changing back.
Hooks.on("dnd5e.revertOriginalForm", actor => {
  if (!effectFor(actor, "beast")) return;
  const original = game.actors?.get(actor.getFlag("dnd5e", "originalActor"));
  if (!original || original === actor || !original.isOwner) return;
  const charges = actor.getFlag(MOD, "fruit")?.charges;
  if (charges !== undefined) original.update({ [`flags.${MOD}.fruit.charges`]: charges });
});

// Revert automatically at 0 hit points.
Hooks.on("updateActor", (actor, changes, options, userId) => {
  if (userId !== game.user?.id) return;
  const hp = foundry.utils.getProperty(changes, "system.attributes.hp.value");
  if (hp === undefined || hp > 0 || !actor.getFlag("dnd5e", "isPolymorphed") || !inBeastForm(actor)) return;
  ui.notifications.info(`${actor.name} drops to 0 hit points and reverts from Beast Form.`);
  revertBeastForm(actor);
});

/** Hybrid Form: pick options, then apply one effect plus copies of the chosen beast features/actions. */
async function enterHybridForm(actor) {
  const z = zoanData(actor);
  if (z.inBeast) return ui.notifications.warn("You can't be in Beast Form and Hybrid Form at the same time.");
  if (z.inHybrid) return ui.notifications.info(`${actor.name} is already in Hybrid Form.`);
  if (!z.scale) return ui.notifications.warn("Choose the Zoan's rarity first.");
  const beast = await linkedBeast(actor);
  if (!beast) return ui.notifications.warn("Drag the beast's stat block (an NPC actor) onto the Zoan section first.");
  if (z.hybridUses <= 0) return ui.notifications.warn(`${actor.name} has no Hybrid Form uses left.`);

  const choice = await hybridDialog(actor, beast, z);
  if (!choice) return;
  await actor.update({ [`flags.${MOD}.zoan.hybridSpent`]: (Number(actor.getFlag(MOD, "zoan")?.hybridSpent) || 0) + 1 });
  await applyHybridForm(actor, beast, z, choice);
}

const isMultiattack = i => /multi-?attack/i.test(i.name);
function isBeastAction(item) {
  if (item.type === "weapon") return true;
  return [...(item.system.activities ?? [])].some(a => ["action", "bonus", "reaction"].includes(a.activation?.type));
}

function movementOf(actor) {
  const m = actor.system.attributes?.movement ?? {};
  const out = {};
  for (const k of Object.keys(CONFIG.DND5E?.movementTypes ?? { walk: 1, burrow: 1, climb: 1, fly: 1, swim: 1 })) {
    if (k === "jump") continue;   // a jump distance, not a speed
    const v = Number(m.speeds?.[k] ?? m[k]) || 0;
    if (v) out[k] = v;
  }
  return out;
}
function sensesOf(actor) {
  const s = actor.system.attributes?.senses ?? {};
  const out = {};
  for (const k of ["darkvision", "blindsight", "tremorsense", "truesight"]) {
    const v = Number(s.ranges?.[k] ?? s[k]) || 0;
    if (v) out[k] = v;
  }
  return out;
}
const setOf = v => [...(v?.value ?? [])];

/**
 * Pick Hybrid Form Options from a stat block. For a Point Form, `point` names it: the ability
 * changes include penalties, and `defaults` pre-fills the picks already made.
 */
async function hybridDialog(actor, beast, z, { point = null, defaults = null } = {}) {
  const items = beast.items.filter(i => ["feat", "weapon"].includes(i.type) && !isMultiattack(i));
  const actions = items.filter(isBeastAction);
  const features = items.filter(i => !isBeastAction(i));
  const sizes = Object.keys(CONFIG.DND5E?.actorSizes ?? {});
  const [a, b] = [sizes.indexOf(actor.system.traits?.size), sizes.indexOf(beast.system.traits?.size)].sort((x, y) => x - y);
  const sizeChoices = a >= 0 && b >= 0 ? sizes.slice(a, b + 1) : [actor.system.traits?.size].filter(Boolean);
  const speeds = Object.entries(movementOf(beast)).map(([k, v]) => `${k} ${v}`).join(", ") || "none";
  const senses = Object.entries(sensesOf(beast)).map(([k, v]) => `${k} ${v}`).join(", ") || "none";
  const t = beast.system.traits ?? {};
  const defenses = [["Immune", setOf(t.di)], ["Resist", setOf(t.dr)], ["Vulnerable", setOf(t.dv)]]
    .filter(([, v]) => v.length).map(([l, v]) => `${l}: ${v.join(", ")}`).join("; ") || "none";
  const sign = n => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);
  const boosts = PHYSICAL.map(k => {
    const mod = Number(beast.system.abilities?.[k]?.mod) || 0;
    return `${abilityLabel(k)} ${sign(point ? mod : Math.max(mod, 0))}`;
  }).join(", ");
  const d = defaults ?? {};
  const pickedNames = new Set(d.itemNames ?? []);
  const check = (name, label, hint, value = "", checked = false) => `
    <label class="ueop-hy-opt"><input type="checkbox" name="${name}" value="${esc(value)}" ${checked ? "checked" : ""}>
      <span><strong>${esc(label)}</strong>${hint ? `<br><span class="hint">${esc(hint)}</span>` : ""}</span></label>`;
  const itemBox = i => check("item", i.name, "", i.id, pickedNames.has(i.name));
  const size = d.size && sizeChoices.includes(d.size) ? d.size : actor.system.traits?.size;
  const content = `<div class="ueop-hybrid">
    ${point ? `<p><strong>Point Form: ${esc(beast.name)}</strong>. Pick from this stat block. Your choices are saved for the next shift.</p>` : ""}
    <p>Choose <strong>${z.options}</strong> Hybrid Form Options (level ${z.level}). Lasts ${z.hybridMinutes} minute${z.hybridMinutes === 1 ? "" : "s"}.</p>
    <p class="hint">Always gained: ${esc(boosts)} (${point ? "this Point Form's modifiers, penalties included" : "from the beast's modifiers"}, up to 30).</p>
    <div class="form-group"><label>Size</label><select name="size">${sizeChoices.map(s =>
      `<option value="${s}" ${s === size ? "selected" : ""}>${esc(game.i18n.localize(CONFIG.DND5E.actorSizes[s]?.label ?? s))}</option>`).join("")}</select></div>
    <h4>Options <span class="ueop-hy-count">0 / ${z.options}</span></h4>
    ${check("speed", "Speed and Senses", `Speeds: ${speeds}. Senses: ${senses}.`, "", !!d.speed)}
    ${check("defenses", "Defenses and Vulnerabilities", `${defenses}. Not condition immunities.`, "", !!d.defenses)}
    ${features.length ? `<h4>Feature</h4>${features.map(itemBox).join("")}` : ""}
    ${actions.length ? `<h4>Action</h4><p class="hint">Uses your own ability modifiers; counts as an unarmed attack you're proficient with.</p>${actions.map(itemBox).join("")}` : ""}
    <h4>Ability boosts</h4>
    <p class="hint">Only if you've run out of options on the stat block: +2 per remaining option.</p>
    <div class="ueop-hy-boosts">${PHYSICAL.map(k => `<label>${abilityLabel(k)} <input type="number" name="boost-${k}" value="${Number(d.boost?.[k]) || 0}" min="0" step="1"></label>`).join("")}</div>
  </div>`;

  const read = form => {
    const items = [...form.querySelectorAll('input[name="item"]:checked')].map(i => i.value);
    const boost = Object.fromEntries(PHYSICAL.map(k => [k, Math.max(Number(form.querySelector(`[name="boost-${k}"]`)?.value) || 0, 0)]));
    return {
      size: form.querySelector('[name="size"]')?.value,
      speed: !!form.querySelector('[name="speed"]')?.checked,
      defenses: !!form.querySelector('[name="defenses"]')?.checked,
      items, boost
    };
  };
  const used = c => Number(c.speed) + Number(c.defenses) + c.items.length + Object.values(c.boost).reduce((s, n) => s + n, 0);
  const onRender = root => {
    const form = root?.querySelector?.("form") ?? root;
    if (!form || form.dataset.ueopWired) return;
    form.dataset.ueopWired = "1";
    const update = () => {
      const n = used(read(form));
      const el = form.querySelector(".ueop-hy-count");
      if (el) { el.textContent = `${n} / ${z.options}`; el.classList.toggle("over", n > z.options); }
    };
    form.addEventListener("change", update);
    form.addEventListener("input", update);
    update();
  };
  const DV2 = foundry.applications?.api?.DialogV2;
  const title = point ? `Point Form: ${beast.name}` : `Hybrid Form: ${actor.name}`;
  const okLabel = point ? "Shift" : "Enter Hybrid Form";
  // foundry.applications.instances is a Map in v13 and a plain object before that.
  const openDialog = () => {
    const inst = foundry.applications?.instances;
    const all = inst instanceof Map ? [...inst.values()] : Object.values(inst ?? {});
    return all.find(w => w.title === title || w.options?.window?.title === title)?.element;
  };
  let result;
  for (;;) {
    if (DV2) {
      const dlg = DV2.prompt({
        window: { title }, position: { width: 460 }, content, rejectClose: false,
        render: (event, dialog) => onRender((dialog ?? event?.target)?.element),
        ok: { label: okLabel, callback: (ev, button) => read(button.form) }
      });
      setTimeout(() => onRender(openDialog()), 100);
      result = await dlg;
    } else {
      result = await new Promise(res => new Dialog({ title, content: `<form>${content}</form>`,
        buttons: { ok: { label: okLabel, callback: html => res(read((html[0] ?? html).querySelector("form") ?? html[0])) } },
        render: html => onRender((html[0] ?? html)), close: () => res(null) }, { width: 460 }).render(true));
    }
    if (!result) return null;
    if (used(result) <= z.options) return result;
    ui.notifications.warn(`That's ${used(result)} options; ${actor.name} has ${z.options}.`);
  }
}

/** Effect changes for Hybrid Form built from a stat block (the beast, or a Point Form). */
function hybridChanges(actor, source, choice, { point = false } = {}) {
  const changes = [];
  const sys = actor.system;

  // STR/DEX/CON: the stat block's modifier (+2 per leftover option), can exceed 20 but not 30.
  // Base Hybrid Form only uses positive modifiers; a Point Form's penalties apply too (minimum score 1).
  for (const k of PHYSICAL) {
    const current = Number(sys.abilities?.[k]?.value) || 0;
    const mod = Number(source.system.abilities?.[k]?.mod) || 0;
    const boost = (point ? mod : Math.max(mod, 0)) + 2 * (choice.boost?.[k] || 0);
    const add = Math.max(Math.min(boost, 30 - current), 1 - current);
    if (add !== 0) changes.push(change(`system.abilities.${k}.value`, 2, add));
    if (add > 0 && sys.abilities?.[k] && "max" in sys.abilities[k]) changes.push(change(`system.abilities.${k}.max`, 4, 30));
  }

  if (choice.size && choice.size !== sys.traits?.size) changes.push(change("system.traits.size", 5, choice.size));

  if (choice.speed) {
    const useSpeeds = "speeds" in (actor._source?.system?.attributes?.movement ?? {});
    const mine = movementOf(actor);
    for (const [k, v] of Object.entries(movementOf(source))) {
      if (v > (mine[k] ?? 0)) changes.push(change(`system.attributes.movement.${useSpeeds ? "speeds." : ""}${k}`, 5, v));
    }
    const useRanges = "ranges" in (actor._source?.system?.attributes?.senses ?? {});
    const myS = sensesOf(actor);
    for (const [k, v] of Object.entries(sensesOf(source))) {
      if (v > (myS[k] ?? 0)) changes.push(change(`system.attributes.senses.${useRanges ? "ranges." : ""}${k}`, 5, v));
    }
  }

  if (choice.defenses) {
    const t = source.system.traits ?? {};
    for (const key of ["di", "dr", "dv"]) for (const type of setOf(t[key])) changes.push(change(`system.traits.${key}.value`, 2, type));
  }
  return changes;
}

/** Copies of the chosen features/actions from a stat block, scaled and flagged as Hybrid items. */
function hybridItemCopies(source, z, choice, effectId) {
  const scaled = scaledBeastData(source, z).items ?? [];
  return (choice.itemNames ?? []).map(name => scaled.find(i => i.name === name)).filter(Boolean).map(src => {
    const i = foundry.utils.deepClone(src);
    delete i._id;
    foundry.utils.setProperty(i, `flags.${MOD}.hybridItem`, effectId ?? true);
    if (i.type === "weapon") {
      foundry.utils.setProperty(i, "system.proficient", 1);
      foundry.utils.setProperty(i, "system.type.value", "natural");
      foundry.utils.setProperty(i, "system.equipped", true);
    }
    // "Using your own ability modifiers": drop the stat block's fixed ability and to-hit.
    for (const a of Object.values(i.system?.activities ?? {})) {
      if (a.attack) { a.attack.ability = ""; a.attack.flat = false; a.attack.bonus = ""; }
    }
    i.name = `${i.name} (Hybrid)`;
    return i;
  });
}

/** Token art swaps happen instantly; Foundry's transition animation can leave the old art showing. */
const TOKEN_SWAP = { animate: false };

/** Swap the art of every placed token, remembering the original so ending Hybrid Form restores it. */
function tokenArtUpdates(actor, img, size, tokenSwap) {
  const gridSize = CONFIG.DND5E?.actorSizes?.[size]?.token;
  const out = [];
  for (const t of actor.getActiveTokens?.() ?? []) {
    const doc = t.document;
    // Compare with the saved values: the displayed ones can lag behind while Foundry animates a change.
    const saved = doc._source ?? doc;
    const upd = { _id: doc.id };
    if (img && img !== saved.texture?.src) upd["texture.src"] = img;
    if (size && size !== actor.system.traits?.size && Number(gridSize) >= 1 && gridSize !== saved.width) { upd.width = gridSize; upd.height = gridSize; }
    if (Object.keys(upd).length === 1) continue;
    // A list, not an object keyed "scene.token": Foundry would expand the dot into nested keys.
    if (!tokenSwap.some(r => r.scene === doc.parent?.id && r.token === doc.id)) {
      tokenSwap.push({ scene: doc.parent?.id, token: doc.id, src: saved.texture?.src, width: saved.width, height: saved.height });
    }
    out.push([doc.parent, upd]);
  }
  return out;
}

async function applyHybridForm(actor, beast, z, choice) {
  // Remember the chosen features/actions by name so a Point Form's copies can be matched.
  choice = { ...choice, itemNames: choice.itemNames ?? (choice.items ?? []).map(id => beast.items.find(i => i.id === id)?.name).filter(Boolean) };
  const changes = hybridChanges(actor, beast, choice);
  const tokenSwap = [];
  const tokenUpdates = tokenArtUpdates(actor, actor.getFlag(MOD, "zoan")?.hybridImg, choice.size, tokenSwap);

  const [effect] = await actor.createEmbeddedDocuments("ActiveEffect", [{
    name: "Zoan Hybrid Form",
    img: beast.img || "icons/svg/paw.svg",
    flags: { [MOD]: { zoanForm: "hybrid", tokenSwap, choice: { ...choice, items: undefined }, point: null } },
    duration: { seconds: z.hybridMinutes * 60, startTime: game.time?.worldTime },
    description: `<p>Hybrid Form for up to ${z.hybridMinutes} minute${z.hybridMinutes === 1 ? "" : "s"}. End it as a bonus action; it ends if you're incapacitated or fall unconscious.</p>`,
    changes
  }]);

  for (const [scene, upd] of tokenUpdates) await scene?.updateEmbeddedDocuments("Token", [upd], TOKEN_SWAP);
  const copies = hybridItemCopies(beast, z, choice, effect?.id);
  if (copies.length) await actor.createEmbeddedDocuments("Item", copies);
}

/** A stat block's token art (one of its wildcard images if it randomizes them). */
async function statBlockTokenImage(doc) {
  const proto = doc?.prototypeToken;
  if (!proto) return "";
  if (proto.randomImg && typeof doc.getTokenImages === "function") {
    try {
      const images = await withTimeout(doc.getTokenImages(), 10000, "Loading token images");
      if (images?.length) return images[Math.floor(Math.random() * images.length)];
    } catch { /* fall back to the plain path */ }
  }
  const src = proto.texture?.src ?? "";
  return src.includes("*") ? "" : src;
}

/* ---- Point Forms (Devil Fruit Advancement, up to three) ---- */

const POINT_SLOTS = 3;
function pointForms(actor) {
  const raw = actor.getFlag(MOD, "zoan")?.points ?? {};
  return Array.from({ length: POINT_SLOTS }, (_, i) => ({ index: i, beast: raw[i]?.beast ?? null, img: raw[i]?.img ?? "",
    choice: raw[i]?.choice && typeof raw[i].choice === "object" ? raw[i].choice : null }));
}

/**
 * Shift into a Point Form (index) or back to the base Hybrid Form (null), as a bonus action.
 * Hybrid Form is rebuilt from the Point Form's stat block with the same option choices.
 */
async function shiftPointForm(actor, index, { reask = false } = {}) {
  const effect = effectFor(actor, "hybrid");
  if (!effect) return ui.notifications.warn("Point Forms can only be used while in Hybrid Form.");
  const z = zoanData(actor);
  const slot = index === null ? null : pointForms(actor)[index];
  const source = slot ? await fromUuid(slot.beast).catch(() => null) : await linkedBeast(actor);
  if (!source) return ui.notifications.warn(slot ? "That Point Form has no stat block linked." : "The beast's stat block can't be found.");
  const baseChoice = effect.getFlag(MOD, "choice") ?? {};
  let choice = baseChoice;
  if (slot) {
    // A Point Form has its own stat block, so it has its own picks: ask the first time, then reuse.
    choice = slot.choice ?? null;
    if (!choice || reask) {
      const picked = await hybridDialog(actor, source, z, { point: true, defaults: choice ?? baseChoice });
      if (!picked) return;
      choice = { ...picked, itemNames: (picked.items ?? []).map(id => source.items.find(i => i.id === id)?.name).filter(Boolean) };
      delete choice.items;
      await actor.update({ [`flags.${MOD}.zoan.points.${index}.choice`]: choice });
    }
  }

  // Switch the current form off so the new boosts are worked out from the character's own scores.
  await effect.update({ disabled: true });
  const old = actor.items.filter(i => i.getFlag(MOD, "hybridItem")).map(i => i.id);
  if (old.length) await actor.deleteEmbeddedDocuments("Item", old);

  const tokenSwap = savedTokenArt(effect);
  // Token art: a Point Form uses its custom slot image, else its stat block's token art. The base
  // Hybrid Form uses the Hybrid image, else the token's own art.
  const img = slot
    ? (slot.img || await statBlockTokenImage(source) || actor.getFlag(MOD, "zoan")?.hybridImg || tokenSwap[0]?.src || "")
    : (actor.getFlag(MOD, "zoan")?.hybridImg || tokenSwap[0]?.src || "");
  const tokenUpdates = tokenArtUpdates(actor, img, choice.size, tokenSwap);
  await effect.update({
    disabled: false,
    name: slot ? `Zoan Hybrid Form: ${source.name}` : "Zoan Hybrid Form",
    img: source.img || effect.img,
    changes: hybridChanges(actor, source, choice, { point: !!slot }),
    [`flags.${MOD}.point`]: index,
    [`flags.${MOD}.tokenSwap`]: tokenSwap
  });
  for (const [scene, upd] of tokenUpdates) await scene?.updateEmbeddedDocuments("Token", [upd], TOKEN_SWAP);
  const copies = hybridItemCopies(source, z, choice, effect.id);
  if (copies.length) await actor.createEmbeddedDocuments("Item", copies);
}

async function endHybridForm(actor) {
  const effect = effectFor(actor, "hybrid");
  if (effect) await effect.delete();   // the deleteActiveEffect hook removes the hybrid items
}

Hooks.on("deleteActiveEffect", (effect, options, userId) => {
  if (userId !== game.user?.id || effect.getFlag?.(MOD, "zoanForm") !== "hybrid") return;
  const actor = effect.parent;
  const ids = actor?.items?.filter(i => i.getFlag(MOD, "hybridItem")).map(i => i.id) ?? [];
  if (ids.length) actor.deleteEmbeddedDocuments("Item", ids);
  restoreTokenArt(effect);
});

/** The token art saved when Hybrid Form started, as a list (older versions saved a nested object). */
function savedTokenArt(effect) {
  const raw = effect.getFlag(MOD, "tokenSwap");
  if (Array.isArray(raw)) return foundry.utils.deepClone(raw);
  const out = [];
  for (const [scene, tokens] of Object.entries(raw ?? {})) {
    for (const [token, prev] of Object.entries(tokens ?? {})) {
      if (prev && typeof prev === "object") out.push({ scene, token, ...prev });
    }
  }
  return out;
}

/** Put every token back to the art and size it had before Hybrid Form. */
async function restoreTokenArt(effect) {
  const byScene = new Map();
  for (const r of savedTokenArt(effect)) {
    const scene = game.scenes?.get(r.scene);
    if (!scene?.tokens?.get(r.token)) continue;
    const upd = { _id: r.token };
    if (r.src) upd["texture.src"] = r.src;
    if (r.width) { upd.width = r.width; upd.height = r.height ?? r.width; }
    if (!byScene.has(scene)) byScene.set(scene, []);
    byScene.get(scene).push(upd);
  }
  for (const [scene, updates] of byScene) await scene.updateEmbeddedDocuments("Token", updates, TOKEN_SWAP);
}

/** Human Form: raise the score matching the beast's highest ability by half its modifier (max 20). */
async function applyHumanForm(actor) {
  const z = zoanData(actor);
  if (z.human) return undoHumanForm(actor);
  const beast = await linkedBeast(actor);
  if (!beast) return ui.notifications.warn("Drag the beast's stat block onto the Zoan section first.");
  const keys = Object.keys(CONFIG.DND5E?.abilities ?? {}).filter(k => beast.system.abilities?.[k]);
  const top = Math.max(...keys.map(k => Number(beast.system.abilities[k].value) || 0));
  const tied = keys.filter(k => (Number(beast.system.abilities[k].value) || 0) === top);
  let key = tied[0];
  if (tied.length > 1) {
    const DV2 = foundry.applications?.api?.DialogV2;
    const buttons = tied.map(k => ({ action: k, label: abilityLabel(k) }));
    key = DV2 ? await DV2.wait({ window: { title: "Human Form" }, rejectClose: false,
      content: `<p>The beast's highest scores are tied. Which one does ${esc(actor.name)} increase?</p>`, buttons })
      : tied[0];
    if (!key) return;
  }
  const mod = Number(beast.system.abilities[key].mod) || 0;
  const current = Number(actor.system.abilities?.[key]?._source?.value ?? actor._source?.system?.abilities?.[key]?.value
    ?? actor.system.abilities?.[key]?.value) || 0;
  const amount = Math.max(Math.min(Math.ceil(mod / 2), 20 - current), 0);
  if (!amount) return ui.notifications.info(`${abilityLabel(key)} is already 20 or the beast's modifier gives no increase.`);
  await actor.update({
    [`system.abilities.${key}.value`]: current + amount,
    [`flags.${MOD}.zoan.human`]: { ability: key, amount }
  });
  ui.notifications.info(`Human Form: ${abilityLabel(key)} +${amount} (${current} → ${current + amount}).`);
}

async function undoHumanForm(actor) {
  const h = actor.getFlag(MOD, "zoan")?.human;
  if (!h) return;
  const current = Number(actor._source?.system?.abilities?.[h.ability]?.value) || 0;
  await actor.update({
    [`system.abilities.${h.ability}.value`]: Math.max(current - h.amount, 1),
    [`flags.${MOD}.zoan.human`]: null
  });
}

function tokenSlot(field, src, tip, editable, dim = false) {
  return `<a class="ueop-zoan-slot ${src ? "" : "empty"} ${dim ? "dim" : ""}" data-zoan-img="${field}" data-tooltip="${esc(tip)}" ${editable ? "" : 'aria-disabled="true"'}>
    ${src ? `<img src="${esc(src)}" alt="">` : `<i class="fa-solid fa-image"></i>`}</a>`;
}

/** The Zoan section of the Devil Fruit tab. */
function zoanSectionHTML(actor, editable) {
  const z = zoanData(actor);
  if (!z.zoan) return "";
  const beast = linkedBeastSync(actor);
  const dis = editable ? "" : "disabled";
  const stat = (value, label, tip) => `
      <div class="ueop-df-stat" data-tooltip="${esc(tip)}"><span class="ueop-df-value">${value}</span><span class="ueop-df-label">${label}</span></div>`;
  const beastCard = beast
    ? `<div class="ueop-zoan-beast">
         <img src="${esc(beast.img)}" alt="">
         <div class="ueop-zoan-beast-name"><a data-zoan-action="open">${esc(beast.name)}</a>
           <span class="hint">Stat block CR ${crLabel(Number(beast.system?.details?.cr) || 0)}</span></div>
         ${editable ? `<a data-zoan-action="unlinkBeast" data-tooltip="Unlink beast"><i class="fa-solid fa-link-slash"></i></a>` : ""}
       </div>`
    : `<div class="ueop-zoan-beast ueop-zoan-empty">${isLoading(z.beastUuid) ? "Loading the beast's stat block…"
        : `${z.beastUuid ? "Linked beast not found. " : ""}Drag the beast's NPC stat block here.`}</div>`;
  const noScale = !z.scale ? `<p class="hint">Choose a rarity to see Beast Form scaling.</p>` : "";
  const humanTip = z.human ? `${abilityLabel(z.human.ability)} +${z.human.amount}. Click to undo.` : "Increase the score matching the beast's highest ability by half its modifier (max 20).";
  return `
  <div class="ueop-zoan">
    <div class="ueop-zoan-top">
      ${beastCard}
      ${z.scale ? `<div class="ueop-df-stats">
        ${stat(z.hp, "Beast HP", `${z.scale.hp} × level ${z.level}`)}
        ${stat(crLabel(z.cr), "Shape CR", `Beast Shape CR at level ${z.level}`)}
        ${stat(`+${z.beastProf}`, "Beast Prof", "Beast Form proficiency bonus")}
        ${stat(z.damage, "Attack Dice", `${z.damage} per attack; ${z.damageSmall} per damage type when an attack has several`)}
      </div>` : ""}
    </div>${noScale}
    <div class="ueop-zoan-forms">
      <div class="ueop-zoan-form ${z.inBeast ? "active" : ""}">
        <div class="ueop-zoan-form-title">Beast Form ${usesInputs("beast", z, dis)}<span class="hint">${z.beastHours} hr</span></div>
        <div class="ueop-zoan-token-row">
          ${tokenSlot("beastImg", z.beastImg || (z.beastToken ? beast?.prototypeToken?.texture?.src : "") || "",
            z.beastImg ? "Beast Form token image. Click to change, right-click to clear." : "Click to pick a Beast Form token image (default: the beast's own token).", editable, !z.beastToken)}
          <label class="ueop-zoan-token" data-tooltip="On: the token becomes the Beast Form image (or the beast's token). Off: keep your own token.">
            <input type="checkbox" data-zoan-field="beastToken" ${z.beastToken ? "checked" : ""} ${dis}> Use beast token</label>
        </div>
        ${z.inBeast
          ? `<button type="button" data-zoan-action="revert" ${dis}><i class="fa-solid fa-person"></i> Revert to normal form</button>`
          : `<button type="button" data-zoan-action="beast" ${dis || (beast && z.scale && z.beastUses && !z.inHybrid ? "" : "disabled")}><i class="fa-solid fa-paw"></i> Transform</button>`}
      </div>
      <div class="ueop-zoan-form ${z.inHybrid ? "active" : ""}">
        <div class="ueop-zoan-form-title">Hybrid Form ${usesInputs("hybrid", z, dis)}<span class="hint">${z.hybridMinutes} min · ${z.options} options</span></div>
        <label class="ueop-zoan-extra" data-tooltip="${esc(`${z.baseOptions} at level ${z.level}${z.extraOptions ? ` + ${z.extraOptions} extra` : ""}${z.optionsBonus ? ` ${z.optionsBonus > 0 ? "+" : "−"} ${Math.abs(z.optionsBonus)} from effects` : ""}`)}">
          Extra options <input type="number" data-zoan-number="extraOptions" value="${z.extraOptions}" min="0" step="1" ${dis}></label>
        <div class="ueop-zoan-token-row">
          ${tokenSlot("hybridImg", z.hybridImg || "", z.hybridImg ? "Hybrid Form token image. Click to change, right-click to clear." : "Click to pick a Hybrid Form token image (optional).", editable)}
          <span class="hint">${z.hybridImg ? "Token art swaps while in Hybrid Form" : "No Hybrid token image"}</span>
        </div>
        ${z.inHybrid
          ? `<button type="button" data-zoan-action="endHybrid" ${dis}><i class="fa-solid fa-xmark"></i> End Hybrid Form</button>`
          : `<button type="button" data-zoan-action="hybrid" ${dis || (beast && z.scale && z.hybridUses && !z.inBeast ? "" : "disabled")}><i class="fa-solid fa-dna"></i> Enter Hybrid Form</button>`}
      </div>
      <div class="ueop-zoan-form ${z.human ? "active" : ""}">
        <div class="ueop-zoan-form-title">Human Form <span class="hint">${z.human ? `${abilityLabel(z.human.ability)} +${z.human.amount}` : "permanent"}</span></div>
        <button type="button" data-zoan-action="human" data-tooltip="${esc(humanTip)}" ${dis || (beast || z.human ? "" : "disabled")}>
          <i class="fa-solid fa-${z.human ? "rotate-left" : "arrow-up"}"></i> ${z.human ? "Undo bonus" : "Apply bonus"}</button>
      </div>
    </div>
    ${pointFormsHTML(actor, z, editable)}
  </div>`;
}

function pointFormsHTML(actor, z, editable) {
  const dis = editable ? "" : "disabled";
  const linked = z.points.filter(p => p.beast);
  // Show every linked Point Form plus one empty slot to drop the next one into.
  const shown = z.points.filter((p, i) => p.beast || i === linked.length);
  const card = p => {
    if (!p.beast) return `
      <div class="ueop-point ueop-point-empty" data-point-slot="${p.index}">
        Drag a Point Form stat block here (a copy of the beast with its own scores).
      </div>`;
    const src = syncDoc(p.beast, actor);
    const active = z.inHybrid && z.activePoint === p.index;
    const button = active
      ? `<button type="button" data-point-action="base" ${dis}><i class="fa-solid fa-rotate-left"></i> Back to Hybrid</button>`
      : `<button type="button" data-point-action="shift" ${dis || (z.inHybrid && src ? "" : "disabled")}
           data-tooltip="${z.inHybrid ? "Shift as a bonus action" : "Enter Hybrid Form first"}"><i class="fa-solid fa-shuffle"></i> Shift</button>`;
    const abil = src ? PHYSICAL.map(k => `${k.toUpperCase()} ${src.system?.abilities?.[k]?.value ?? "?"}`).join(" · ")
      : isLoading(p.beast) ? "Loading stat block…" : "Stat block not found";
    const c = p.choice;
    const picks = c ? [c.speed && "Speed & Senses", c.defenses && "Defenses", ...(c.itemNames ?? []),
      ...PHYSICAL.filter(k => c.boost?.[k]).map(k => `${k.toUpperCase()} +${2 * c.boost[k]}`)].filter(Boolean).join(", ") || "no options"
      : "Options picked on first shift";
    return `
      <div class="ueop-point ${active ? "active" : ""}" data-point-slot="${p.index}">
        ${tokenSlot(`points.${p.index}.img`, p.img || (src?.prototypeToken?.texture?.src?.includes("*") ? src?.img : src?.prototypeToken?.texture?.src) || "",
          p.img ? "Custom Point Form token image. Click to change, right-click to go back to the stat block's token."
            : "Uses this stat block's token art. Click to pick a different image.", editable)}
        <div class="ueop-point-info">
          <a data-point-action="open" class="ueop-point-name">${esc(src?.name ?? "Missing stat block")}</a>
          <span class="hint">${esc(abil)}</span>
          <span class="hint">${esc(picks)}</span>
        </div>
        ${button}
        ${editable && p.choice ? `<a data-point-action="repick" data-tooltip="Change this Point Form's options${active ? " (re-applies now)" : ""}"><i class="fa-solid fa-sliders"></i></a>` : ""}
        ${editable ? `<a data-point-action="unlink" data-tooltip="Remove this Point Form"><i class="fa-solid fa-link-slash"></i></a>` : ""}
      </div>`;
  };
  return `
    <div class="ueop-points">
      <div class="ueop-zoan-form-title">Point Forms <span class="hint">${linked.length}/${POINT_SLOTS} · shift while in Hybrid Form</span></div>
      ${shown.map(card).join("")}
    </div>`;
}

function wireZoanSection(el, actor, editable) {
  const section = el.querySelector(".ueop-zoan");
  if (!section) return;
  section.querySelectorAll("[data-zoan-action]").forEach(btn => btn.addEventListener("click", async ev => {
    ev.preventDefault(); ev.stopPropagation();
    const action = btn.dataset.zoanAction;
    if (action === "open") return (await linkedBeast(actor))?.sheet.render(true);
    if (!editable) return;
    try {
      if (action === "unlinkBeast") return await actor.update({ [`flags.${MOD}.zoan.beast`]: null });
      if (action === "beast") return await enterBeastForm(actor);
      if (action === "revert") return await revertBeastForm(actor);
      if (action === "hybrid") return await enterHybridForm(actor);
      if (action === "endHybrid") return await endHybridForm(actor);
      if (action === "human") return await applyHumanForm(actor);
    } catch (err) {
      console.error(`${MOD} | Zoan ${action} failed`, err);
      ui.notifications.error(`Zoan ${action} failed: ${err.message}`);
    }
  }));
  section.querySelectorAll("[data-zoan-field]").forEach(input => input.addEventListener("change", async ev => {
    ev.stopPropagation();
    if (editable) await actor.update({ [`flags.${MOD}.zoan.${input.dataset.zoanField}`]: input.checked });
  }));
  section.querySelectorAll("[data-zoan-number]").forEach(input => input.addEventListener("change", async ev => {
    ev.stopPropagation();
    if (editable) await actor.update({ [`flags.${MOD}.zoan.${input.dataset.zoanNumber}`]: Math.max(Math.round(Number(input.value) || 0), 0) });
  }));
  // Uses left: stored as uses spent, so the count refills correctly on a long rest.
  section.querySelectorAll("[data-zoan-uses]").forEach(input => input.addEventListener("change", async ev => {
    ev.stopPropagation();
    if (!editable) return;
    const form = input.dataset.zoanUses;
    const max = zoanData(actor)[`${form}Max`];
    const left = Math.min(Math.max(Math.round(Number(input.value) || 0), 0), max);
    await actor.update({ [`flags.${MOD}.zoan.${form}Spent`]: max - left });
  }));
  // Uses per day: blank goes back to the proficiency bonus.
  section.querySelectorAll("[data-zoan-max]").forEach(input => input.addEventListener("change", async ev => {
    ev.stopPropagation();
    if (!editable) return;
    const key = input.dataset.zoanMax;
    const value = input.value.trim() === "" ? null : Math.max(Math.round(Number(input.value) || 0), 0);
    await actor.update({ [`flags.${MOD}.zoan.${key}`]: value });
  }));
  section.querySelectorAll("[data-zoan-img]").forEach(slot => {
    const field = slot.dataset.zoanImg;
    slot.addEventListener("click", ev => {
      ev.preventDefault(); ev.stopPropagation();
      if (!editable) return;
      const FP = foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
      new FP({ type: "image", current: foundry.utils.getProperty(actor.getFlag(MOD, "zoan") ?? {}, field) || "",
        callback: path => actor.update({ [`flags.${MOD}.zoan.${field}`]: path }) }).render(true);
    });
    slot.addEventListener("contextmenu", ev => {
      ev.preventDefault(); ev.stopPropagation();
      if (editable) actor.update({ [`flags.${MOD}.zoan.${field}`]: "" });
    });
  });
  section.querySelectorAll("[data-point-slot]").forEach(card => {
    const index = Number(card.dataset.pointSlot);
    card.querySelectorAll("[data-point-action]").forEach(btn => btn.addEventListener("click", async ev => {
      ev.preventDefault(); ev.stopPropagation();
      const action = btn.dataset.pointAction;
      const slot = pointForms(actor)[index];
      if (action === "open") return (await fromUuid(slot.beast).catch(() => null))?.sheet.render(true);
      if (!editable) return;
      try {
        if (action === "shift") return await shiftPointForm(actor, index);
        if (action === "base") return await shiftPointForm(actor, null);
        if (action === "repick") {
          if (zoanData(actor).inHybrid && zoanData(actor).activePoint === index) return await shiftPointForm(actor, index, { reask: true });
          return await actor.update({ [`flags.${MOD}.zoan.points.${index}.choice`]: null });
        }
        if (action === "unlink") {
          if (zoanData(actor).activePoint === index) await shiftPointForm(actor, null);
          return await actor.update({ [`flags.${MOD}.zoan.points.${index}`]: { beast: null, img: "", choice: null } });
        }
      } catch (err) {
        console.error(`${MOD} | Point Form ${action} failed`, err);
        ui.notifications.error(`Point Form ${action} failed: ${err.message}`);
      }
    }));
    card.addEventListener("drop", async ev => {
      const TE = foundry.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
      const data = TE.getDragEventData(ev);
      if (data?.type !== "Actor") return;
      ev.preventDefault(); ev.stopPropagation();
      section.closest(".ueop-df-root")?.classList.remove("ueop-df-dragover");
      if (!editable) return;
      const npc = await fromUuid(data.uuid);
      if (npc?.type !== "npc") return ui.notifications.warn("Drop an NPC stat block for the Point Form.");
      await actor.update({ [`flags.${MOD}.zoan.points.${index}.beast`]: npc.uuid, [`flags.${MOD}.zoan.points.${index}.choice`]: null });
    });
  });
  // Dropping an NPC here links it as the beast. Items still fall through to the tab's drop handler.
  section.addEventListener("drop", async ev => {
    const TE = foundry.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
    const data = TE.getDragEventData(ev);
    if (data?.type !== "Actor") return;
    ev.preventDefault(); ev.stopPropagation();
    section.closest(".ueop-df-root")?.classList.remove("ueop-df-dragover");
    if (!editable) return;
    const beast = await fromUuid(data.uuid);
    if (!beast || beast.type !== "npc") return ui.notifications.warn("Drop an NPC stat block for the beast.");
    await actor.update({ [`flags.${MOD}.zoan.beast`]: beast.uuid });
  });
}

/* ------------------------------------------------------------------ */
/*  Devil Fruit charges: spend on use, refill on a long rest          */
/* ------------------------------------------------------------------ */

Hooks.on("dnd5e.preUseActivity", (activity, usageConfig) => {
  const item = activity?.item;
  const actor = activity?.actor;
  if (!isFruitItem(item) || !FRUIT_ACTORS.includes(actor?.type)) return;
  if (item.type === "spell" && usageConfig) {
    usageConfig.consume ??= {};
    if (typeof usageConfig.consume === "object") usageConfig.consume.spellSlot = false;
  }
  // An activity that spends charges through its own Consumption settings doesn't also pay the item Cost.
  const cost = activitySpendsCharges(activity) ? 0 : fruitCost(item);
  const f = fruitData(actor);
  if (cost > f.value) {
    ui.notifications.warn(`${item.name} needs ${cost} Devil Fruit charge${cost === 1 ? "" : "s"}; ${actor.name} has ${f.value}.`);
    return false;
  }
});

/**
 * Spend charges one use at a time per character. dnd5e doesn't wait for this hook, so two quick uses
 * could otherwise both start from the same count and one spend would be lost.
 */
const spendChains = new Map();
function spendCharges(actor, cost) {
  const key = actor.uuid ?? actor.id;
  const run = () => actor.update({ [`flags.${MOD}.fruit.charges`]: Math.max(fruitData(actor).value - cost, 0) });
  const next = (spendChains.get(key) ?? Promise.resolve()).then(run, run);
  spendChains.set(key, next.catch(() => null));
  return next;
}

Hooks.on("dnd5e.postUseActivity", activity => {
  const item = activity?.item;
  const actor = activity?.actor;
  if (!isFruitItem(item) || !FRUIT_ACTORS.includes(actor?.type) || activitySpendsCharges(activity)) return;
  const cost = fruitCost(item);
  if (cost) return spendCharges(actor, cost);
});

/* ---- Devil Recharge: a spent Hit Die heals OR restores 1 Devil Fruit charge, never both ---- */

/** Hit Dice an actor still has, by class (characters) or as one pool (NPCs). */
function availableHitDice(actor, denomination) {
  if (actor.type !== "character") {
    const hd = actor.system.attributes?.hd;
    return { total: Number(hd?.value) || 0, pools: [{ doc: actor, path: "system.attributes.hd.spent", spent: Number(hd?.spent) || 0, value: Number(hd?.value) || 0, die: hd?.denomination ? `d${hd.denomination}` : "" }] };
  }
  const classes = [...(actor.system.attributes?.hd?.classes ?? [])].filter(c => c.system.hd.value);
  // The die that was clicked goes first.
  classes.sort((a, b) => (b.system.hd.denomination === denomination) - (a.system.hd.denomination === denomination));
  const pools = classes.map(c => ({ doc: c, path: "system.hd.spent", spent: c.system.hd.spent, value: c.system.hd.value, die: c.system.hd.denomination }));
  return { total: pools.reduce((t, p) => t + p.value, 0), pools };
}

/** Actors who chose "heal, don't ask again" during the current rest. */
const healThisRest = new Map();
const HEAL_MEMORY_MS = 2 * 60 * 60 * 1000;
Hooks.on("dnd5e.restCompleted", actor => healThisRest.delete(actor?.uuid));

/** A 1..max slider with its number beside it (Foundry's range picker when available). */
function countSlider(max) {
  if (max <= 1) return `<input type="hidden" name="count" value="1"><span>1</span>`;
  if (globalThis.customElements?.get("range-picker")) {
    return `<range-picker name="count" value="${max}" min="1" max="${max}" step="1"></range-picker>`;
  }
  return `<div class="ueop-slider"><input type="range" name="count" value="${max}" min="1" max="${max}" step="1"
      oninput="this.nextElementSibling.textContent = this.value"><span class="ueop-slider-value">${max}</span></div>`;
}

/**
 * Ask what to do with the Hit Die being spent. Resolves { action: "heal" | "charge", count, noAsk }
 * or null when the window is closed.
 */
async function askHitDieUse(actor, f, dice) {
  const missing = f.max - f.value;
  const most = Math.max(Math.min(missing, dice.total), 1);
  const content = `
    <div class="form-group"><label>Hit Dice to spend for charges</label>
      ${countSlider(most)}</div>
    <div class="form-group"><label><input type="checkbox" name="noAsk"> If healing, don't ask again for the rest of this rest</label></div>`;
  const read = (form, action) => ({
    action,
    count: Math.min(Math.max(Math.round(Number(form?.querySelector?.("[name=count]")?.value ?? form?.elements?.count?.value) || 1), 1), most),
    noAsk: !!form?.elements?.noAsk?.checked
  });
  const DV2 = foundry.applications?.api?.DialogV2;
  if (DV2) {
    return DV2.wait({
      window: { title: "Devil Recharge" }, content, rejectClose: false,
      buttons: [
        { action: "charge", label: "Regain charges", icon: "fa-solid fa-apple-whole", default: true, callback: (ev, button) => read(button.form, "charge") },
        { action: "heal", label: "Heal (roll this die)", icon: "fa-solid fa-heart", callback: (ev, button) => read(button.form, "heal") }
      ]
    }).then(r => (r && typeof r === "object" ? r : null));
  }
  return new Promise(res => new Dialog({
    title: "Devil Recharge", content,
    buttons: {
      charge: { label: "Regain charges", callback: html => res(read((html[0] ?? html).querySelector("form") ?? { elements: (html[0] ?? html).querySelectorAll("input") }, "charge")) },
      heal: { label: "Heal (roll this die)", callback: html => res(read((html[0] ?? html).querySelector("form") ?? { elements: (html[0] ?? html).querySelectorAll("input") }, "heal")) }
    },
    default: "charge", close: () => res(null)
  }).render(true));
}

/** Spend several Hit Dice at once without rolling, 1 charge each. */
async function spendHitDiceForCharges(actor, count, dice) {
  const f = fruitData(actor);
  let left = Math.min(count, f.max - f.value, dice.total);
  if (left <= 0) return [];
  const spentDice = [];
  for (const pool of dice.pools) {
    if (left <= 0) break;
    const n = Math.min(pool.value, left);
    if (!n) continue;
    await pool.doc.update({ [pool.path]: pool.spent + n });
    spentDice.push(`${n}${pool.die}`);
    left -= n;
  }
  const used = count - left;
  const total = Math.min(f.value + used, f.max);
  await actor.update({ [`flags.${MOD}.fruit.charges`]: total });
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p><strong>Devil Recharge.</strong> ${esc(actor.name)} spends ${spentDice.join(" + ")} Hit ${used === 1 ? "Die" : "Dice"} to regain ${used} Devil Fruit charge${used === 1 ? "" : "s"} (${total}/${f.max}) instead of healing.</p>`
  });
  return [];
}

Hooks.once("setup", () => {
  async function devilRechargeHitDie(wrapped, config = {}, dialog = {}, message = {}) {
    if (this.type !== "character") return wrapped(config, dialog, message);   // NPCs have no Devil Recharge
    const f = fruitData(this);
    if (!f.devilRecharge || !f.max) return wrapped(config, dialog, message);
    // Nothing to regain: say so, then heal as normal.
    if (f.value >= f.max) {
      ui.notifications.info(`Devil Recharge: ${this.name}'s Devil Fruit charges are full (${f.value}/${f.max}), so this Hit Die heals.`);
      return wrapped(config, dialog, message);
    }
    // Chose "heal, don't ask again" earlier in this rest.
    const healed = healThisRest.get(this.uuid);
    if (healed && Date.now() - healed < HEAL_MEMORY_MS) return wrapped(config, dialog, message);
    const dice = availableHitDice(this, config?.denomination);
    if (!dice.total) return wrapped(config, dialog, message);   // dnd5e shows its own "no Hit Dice" warning
    const choice = await askHitDieUse(this, f, dice);
    if (!choice) return null;   // window closed: nothing spent
    if (choice.action === "charge") return spendHitDiceForCharges(this, choice.count, dice);
    if (choice.noAsk) healThisRest.set(this.uuid, Date.now());
    return wrapped(config, dialog, message);
  }
  const proto = CONFIG.Actor.documentClass.prototype;
  if (typeof proto.rollHitDie !== "function") return;
  if (globalThis.libWrapper) {
    libWrapper.register(ID, "CONFIG.Actor.documentClass.prototype.rollHitDie", devilRechargeHitDie, "MIXED");
  } else {
    const original = proto.rollHitDie;
    proto.rollHitDie = function (...args) { return devilRechargeHitDie.call(this, (...a) => original.apply(this, a), ...args); };
  }
});

Hooks.on("dnd5e.preRestCompleted", (actor, result, config) => {
  const long = result?.longRest || result?.type === "long" || config?.type === "long";
  if (!long || !FRUIT_ACTORS.includes(actor?.type)) return;
  const update = {};
  if (fruitData(actor).rarity) update[`flags.${MOD}.fruit.charges`] = null;   // null = full
  // Beast Form and Hybrid Form uses come back at dawn; a long rest is the closest the sheet has.
  if (actor.getFlag(MOD, "zoan")) {
    update[`flags.${MOD}.zoan.beastSpent`] = 0;
    update[`flags.${MOD}.zoan.hybridSpent`] = 0;
  }
  if (!Object.keys(update).length) return;
  if (result?.updateData) Object.assign(result.updateData, update);
  else actor.update(update);
});

// dnd5e 5.1+ (ApplicationV2 sheet) and dnd5e 4.x / 5.0 (2024-style sheet)
Hooks.on("renderCharacterActorSheet", injectPanel);
Hooks.on("renderActorSheet5eCharacter2", injectPanel);

/** NPC sheets: a Willpower card in the sidebar and the Devil Fruit tab. */
function injectNpcTab(app, html) {
  const actor = app.document ?? app.actor;
  if (!actor || actor.type !== "npc") return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  if (!root) return;
  const editable = app.isEditable ?? app.options?.editable ?? actor.isOwner;
  try {
    root.querySelectorAll(".ueop-willpower").forEach(n => n.remove());
    const panel = buildPanel(actor, editable);
    panel.classList.add("ueop-npc-panel");
    root.querySelector(".sheet-body .sidebar")?.prepend(panel);
  } catch (err) { console.error(`${MOD} | could not add Willpower to an NPC`, err); }
  try { injectFruitTab(app, root, actor, editable); }
  catch (err) { console.error(`${MOD} | could not add the Devil Fruit tab to an NPC`, err); }
}
Hooks.on("renderNPCActorSheet", injectNpcTab);
Hooks.on("renderActorSheet5eNPC2", injectNpcTab);

/* ------------------------------------------------------------------ */
/*  Tidy 5e Sheets support                                            */
/*  Adds a Willpower card above Saving Throws on the Character tab.   */
/* ------------------------------------------------------------------ */

function tidyCard(actor, editable) {
  const w = willpowerData(actor);
  const plus = n => (n ? ` ${n > 0 ? "+" : "−"} ${Math.abs(n)} from Spirit Surges` : "");
  const cell = (label, value, tip) => `
    <div class="ueop-tidy-cell" data-tooltip="${tip}">
      <span class="ueop-tidy-value font-data-medium color-text-default">${value}</span>
      <span class="ueop-tidy-label font-label-medium color-text-gold">${label}</span>
    </div>`;
  const gear = editable
    ? `<button type="button" class="button button-borderless button-icon-only ueop-wp-config" data-tooltip="Spirit Surge bonuses"><i class="fa-solid fa-cog"></i></button>`
    : "";
  return `
  <div class="card ueop-tidy-card">
    <div class="card-header flexrow">
      <i class="fa-solid fa-fire-flame-curved color-icon-diminished"></i>
      <h3 class="font-label-medium">Willpower</h3>
      <span class="ueop-tidy-scaling font-label-medium color-text-lightest">
        <span data-tooltip="Half Willpower, rounded up">½ WP ${w.half}</span>
        <span data-tooltip="Quarter Willpower, rounded up">¼ WP ${w.quarter}</span>
      </span>
      <button type="button" class="button button-borderless button-icon-only ueop-wp-keys" data-tooltip="Willpower keys"><i class="fa-solid fa-key"></i></button>
      ${gear}
    </div>
    <div class="ueop-tidy-grid">
      ${cell("Willpower", w.willpower, w.mode === "surge" ? "Spirit Surge variant, max 20" : `Equals ${actor.type === "npc" ? "the NPC's level" : "character level"}, max 20`)}
      ${cell("Haki DC", w.hakiDC, `10 + half Willpower (${w.half})${plus(w.bonus.hakiDC)}`)}
      ${cell("Fruit DC", w.dfDC, `Devil Fruit save DC: 10 + half Willpower (${w.half})${plus(w.bonus.dfDC)}`)}
      ${cell("Fruit Atk", (w.dfAttack >= 0 ? "+" : "") + w.dfAttack, `Devil Fruit attack: 2 + half Willpower (${w.half})${plus(w.bonus.dfAttack)}`)}
    </div>${actor.type === "npc" ? npcExtrasHTML(actor, editable) : ""}
  </div>`;
}

function tidySaveRow(actor, editable) {
  const w = willpowerData(actor);
  return `<li class="ueop-save-row" style="order: 13">
    <button type="button" class="button button-borderless button-icon-only proficiency ueop-save-prof"
            data-proficiency="${w.saveProf}" ${editable ? "" : "disabled"}
            data-tooltip="${w.saveProf ? "Proficient" : "Not proficient"}" aria-label="Willpower save proficiency">
      <i class="${w.saveProf ? "fa-solid" : "fa-regular"} fa-circle"></i>
    </button>
    <button type="button" class="button button-borderless use-ability-roll-button ueop-save-roll">Willpower</button>
    <span class="modifier">
      <span class="font-label-medium color-text-lightest">${w.save >= 0 ? "+" : "−"}</span>
      <span class="font-data-medium">${Math.abs(w.save)}</span>
    </span>
  </li>`;
}

Hooks.once("tidy5e-sheet.ready", api => {
  try {
    api.registerCharacterContent(new api.models.HtmlContent({
      html: data => (data?.actor ? tidySaveRow(data.actor, data.unlocked ?? data.editable ?? data.actor.isOwner) : ""),
      injectParams: { selector: ".saving-throws.card .saving-throws-ability-column", position: "beforeend" },
      renderScheme: "handlebars",
      enabled: data => data?.actor?.type === "character",
      onRender: params => {
        const actor = params.app?.document ?? params.data?.actor;
        const rows = params.element.querySelectorAll(".ueop-save-row");
        rows.forEach((r, i) => { if (i < rows.length - 1) r.remove(); });
        const row = params.element.querySelector(".ueop-save-row");
        if (row) wireSaveRow(row, actor, params.data?.unlocked ?? params.data?.editable ?? actor.isOwner);
      }
    }));
  } catch (err) {
    console.error(`${MOD} | could not add the Willpower save to Tidy 5e sheets`, err);
  }
  try {
    api.registerCharacterContent(new api.models.HtmlContent({
      html: data => {
        const actor = data?.actor;
        if (!actor) return "";
        return tidyCard(actor, data.editable ?? actor.isOwner);
      },
      injectParams: { selector: ".saving-throws.card", position: "beforebegin" },
      renderScheme: "handlebars",   // Tidy removes and redraws this content on every render
      enabled: data => data?.actor?.type === "character",
      onRender: params => {
        const actor = params.app?.document ?? params.data?.actor;
        // safety net: never leave more than one card on the sheet
        const cards = params.element.querySelectorAll(".ueop-tidy-card");
        cards.forEach((c, i) => { if (i < cards.length - 1) c.remove(); });
        const card = params.element.querySelector(".ueop-tidy-card");
        if (card) wireKeys(card, actor);
        params.element.querySelectorAll(".ueop-tidy-card .ueop-wp-config").forEach(btn =>
          btn.addEventListener("click", ev => { ev.preventDefault(); ev.stopPropagation(); openConfig(actor); }));
      }
    }));
  } catch (err) {
    console.error(`${MOD} | could not add the Willpower card to Tidy 5e sheets`, err);
  }
  try {
    if (typeof api.registerNpcContent === "function") api.registerNpcContent(new api.models.HtmlContent({
      html: data => (data?.actor ? tidyCard(data.actor, data.editable ?? data.actor.isOwner) : ""),
      // Top of the sidebar, above Speed / Languages / Skills.
      injectParams: { selector: ".sidebar > :first-child", position: "beforebegin" },
      renderScheme: "handlebars",
      enabled: data => data?.actor?.type === "npc",
      onRender: params => {
        const actor = params.app?.document ?? params.data?.actor;
        const cards = params.element.querySelectorAll(".ueop-tidy-card");
        cards.forEach((c, i) => { if (i < cards.length - 1) c.remove(); });
        const card = params.element.querySelector(".ueop-tidy-card");
        if (!card || !actor) return;
        const editable = params.data?.editable ?? actor.isOwner;
        wireKeys(card, actor);
        wireNpcExtras(card, actor, editable);
        card.querySelectorAll(".ueop-wp-config").forEach(btn =>
          btn.addEventListener("click", ev => { ev.preventDefault(); ev.stopPropagation(); openConfig(actor); }));
      }
    }));
  } catch (err) {
    console.error(`${MOD} | could not add the Willpower card to Tidy 5e NPC sheets`, err);
  }
  const fruitTab = type => new api.models.HtmlTab({
    title: "Devil Fruit",
    tabId: TAB,
    iconClass: "fa-solid fa-apple-whole",
    renderScheme: "handlebars",
    enabled: data => data?.actor?.type === type,
    html: data => {
      const actor = data?.actor;
      if (!actor) return "";
      return safeFruitTabHTML(actor, data.editable ?? actor.isOwner, stateFor(actor), { tidy: true });
    },
    onRender: params => {
      const actor = params.app?.document ?? params.data?.actor;
      if (!actor) return;
      const el = params.tabContentsElement
        ?? params.element?.querySelector(`[data-tab-contents-for="${TAB}"]`)
        ?? params.element?.querySelector(".ueop-df-root")?.parentElement;
      if (!el) return;
      const roots = el.querySelectorAll(".ueop-df-root");
      roots.forEach((r, i) => { if (i < roots.length - 1) r.remove(); });
      // Tidy UI state is kept per actor so the html and onRender calls share it.
      // Tidy's "basic" theme draws plain table headers.
      if (params.element?.closest?.(".theme-basic") || params.element?.classList?.contains("theme-basic")) {
        el.querySelectorAll(".tidy-table-header-row.theme-dark").forEach(h => h.classList.remove("theme-dark"));
      }
      wireFruitTab(el, actor, params.data?.editable ?? actor.isOwner, stateFor(actor));
    }
  });
  try {
    api.registerCharacterTab(fruitTab("character"));
  } catch (err) {
    console.error(`${MOD} | could not add the Devil Fruit tab to Tidy 5e sheets`, err);
  }
  try {
    if (typeof api.registerNpcTab === "function") api.registerNpcTab(fruitTab("npc"));
  } catch (err) {
    console.error(`${MOD} | could not add the Devil Fruit tab to Tidy 5e NPC sheets`, err);
  }
});

/* ------------------------------------------------------------------ */
/*  Devil Fruit / Haki as activity "spellcasting" options             */
/*    Save & Check activities: DC calculation = Devil Fruit or Haki   */
/*    Attack activities: Ability = Devil Fruit (2 + half Willpower)   */
/* ------------------------------------------------------------------ */

const OPT_DF = "ueop-devilfruit";
const OPT_HAKI = "ueop-haki";
const GROUP = "UE One Piece";

/** Wrap a method with libWrapper when available, otherwise patch the prototype. */
/**
 * Patch a dnd5e method in place. These activity methods are only patched by this module, so a direct
 * patch is used rather than libWrapper: libWrapper decides which package is registering by reading
 * the call stack, and in testing it refused one of these registrations (blaming dnd5e), which
 * silently disabled the Devil Fruit attack bonus. Patching is idempotent and always takes effect.
 */
const PATCHED = Symbol.for(`${MOD}.patched`);
function wrapMethod(path, fn) {
  try {
    const parts = path.split(".");
    const method = parts.pop();
    const owner = parts.reduce((o, k) => o?.[k], globalThis);
    if (!owner || typeof owner[method] !== "function") throw new Error("not found");
    if (owner[method][PATCHED]) return true;
    const original = owner[method];
    const patched = function (...args) { return fn.call(this, original.bind(this), ...args); };
    patched[PATCHED] = true;
    owner[method] = patched;
    return true;
  } catch (err) {
    console.warn(`${MOD} | could not patch ${path}`, err);
    return false;
  }
}

/** Insert our options right after the "spellcasting" entry (or at the end). */
function addOptions(list, options) {
  if (!Array.isArray(list)) return;
  const at = list.findIndex(o => o?.value === "spellcasting");
  list.splice(at >= 0 ? at + 1 : list.length, 0, ...options);
}

/**
 * Items on the Devil Fruit tab use the Devil Fruit DC wherever they'd otherwise use the
 * spellcasting DC. A custom formula or a specific ability is left alone.
 */
function dcFor(activity, calc) {
  const actor = activity?.actor;
  if (!actor || !["character", "npc"].includes(actor.type)) return null;
  const w = willpowerData(actor);
  // Beast Form / Hybrid Form abilities always use the Devil Fruit DC.
  if (activity.item?.getFlag?.(MOD, "zoanBeast")) return w.dfDC;
  if (isFruitItem(activity.item) && ["spellcasting", "initial"].includes(calc)) return w.dfDC;
  if (calc === OPT_DF) return w.dfDC;
  if (calc === OPT_HAKI) return w.hakiDC;
  return null;
}

function simplify(formula, rollData) {
  if (!formula) return 0;
  try { return dnd5e.utils.simplifyBonus(formula, rollData); } catch { return Number(formula) || 0; }
}

Hooks.once("ready", () => {
  const types = CONFIG.DND5E?.activityTypes;
  if (!types) return;
  const dcOptions = [
    { value: OPT_DF, label: "Devil Fruit (10 + ½ WP)", group: GROUP },
    { value: OPT_HAKI, label: "Haki (10 + ½ WP)", group: GROUP }
  ];

  // ---- dropdown options on the activity sheets
  for (const type of ["save", "check"]) {
    if (!types[type]?.documentClass?.metadata?.sheetClass) continue;
    wrapMethod(`CONFIG.DND5E.activityTypes.${type}.documentClass.metadata.sheetClass.prototype._prepareEffectContext`,
      async function (wrapped, ...args) {
        const context = await wrapped(...args);
        addOptions(context?.calculationOptions, dcOptions);
        return context;
      });
  }
  if (types.attack?.documentClass?.metadata?.sheetClass) {
    wrapMethod("CONFIG.DND5E.activityTypes.attack.documentClass.metadata.sheetClass.prototype._prepareEffectContext",
      async function (wrapped, ...args) {
        const context = await wrapped(...args);
        addOptions(context?.abilityOptions, [{ value: OPT_DF, label: "Devil Fruit (2 + ½ WP)", group: GROUP }]);
        return context;
      });
  }

  // ---- save DC
  if (types.save) wrapMethod("CONFIG.DND5E.activityTypes.save.documentClass.prototype.prepareFinalData",
    function (wrapped, rollData, ...rest) {
      const result = wrapped(rollData, ...rest);
      const dc = dcFor(this, this.save?.dc?.calculation);
      if (dc !== null) {
        rollData ??= this.getRollData({ deterministic: true });
        this.save.dc.value = dc + simplify(this.save.dc.bonus, rollData);
        this.labels.save = game.i18n.format("DND5E.SaveDC", { dc: this.save.dc.value, ability: "" }).trim();
      }
      return result;
    });

  // ---- check DC
  if (types.check) wrapMethod("CONFIG.DND5E.activityTypes.check.documentClass.prototype.prepareFinalData",
    function (wrapped, rollData, ...rest) {
      const result = wrapped(rollData, ...rest);
      const dc = dcFor(this, this.check?.dc?.calculation);
      if (dc !== null) this.check.dc.value = dc;
      return result;
    });

  // ---- attack bonus: 2 + half Willpower (+ Spirit Surge bonus) + the activity's own bonus
  if (types.attack) wrapMethod("CONFIG.DND5E.activityTypes.attack.documentClass.prototype.getAttackData",
    function (wrapped, config = {}, ...rest) {
      const ability = this.attack?.ability ?? "";
      const useDF = ability === OPT_DF || (isFruitItem(this.item) && ["", "spellcasting"].includes(ability));
      if (!useDF || this.attack.flat || !this.actor) return wrapped(config, ...rest);
      const rollData = this.getRollData({ roll: { ability: config.ability, attackMode: config.attackMode } });
      const w = willpowerData(this.actor);
      const { parts, data } = CONFIG.Dice.BasicRoll.constructParts({
        devilFruit: w.dfAttack,
        bonus: this.attack.bonus,
        situational: config.situational
      }, rollData);
      this.actor.addConditionRollReduction?.(parts, data);
      return { parts, data };
    });

  // Re-prepare owned items so existing activities pick up the new values right away.
  for (const actor of game.actors ?? []) {
    try { actor.reset?.(); } catch { /* ignore */ }
  }
  // Unlinked tokens have their own copy of the actor, on every scene. Linked ones use the sidebar actor.
  for (const scene of game.scenes ?? []) {
    for (const doc of scene.tokens) {
      try { if (!doc.actorLink) doc.actor?.reset?.(); } catch { /* ignore */ }
    }
  }
});
