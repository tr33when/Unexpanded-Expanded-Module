/**
 * UEOP Spirit Surges
 *
 * Every Spirit Surge advancement from Chapter 4 (Standard, Color of Armament, Color of Observation,
 * Color of the Supreme King and Devil Fruit) as dnd5e features in the "Spirit Surges (UEOP)" compendium,
 * wired to the Willpower, Haki and Devil Fruit rules in willpower.js:
 *
 *   - Haki surges roll their saves against the Haki DC and their damage scales with @willpower,
 *     @haki.half and @haki.quarter; Devil Fruit advancements use the Devil Fruit DC and sit on the
 *     Devil Fruit tab.
 *   - A Spirit Surge button on the Willpower card opens a picker that filters by the event's rarity,
 *     checks prerequisites (level, Qualities of a King, earlier surges, Devil Fruit type and rarity,
 *     class, spellcasting) and adds the surge to the sheet.
 *   - Taking a surge removes the feature it replaces and adds Hybrid Form Options through Active Effects.
 *   - Evolutions are only text: the player changes the fruit's rarity by hand on the Devil Fruit tab.
 *   - Devil Recharge works while its feat is on the sheet (see fruitData in willpower.js).
 *   - Amateur (Common) surges upgrade automatically at character level 5.
 *   - Effects marked "Willpower 10+" / "Willpower 16+" switch on when Willpower reaches that score.
 */

import { ID, addApi, settingsReady } from "./shared.js";

const MOD = "ueop-spirit-surges";   // where characters and items keep this data
const HAKI = "ueop-willpower";   // where willpower.js keeps its data on characters
const PACK = `${ID}.spirit-surges`;

const RARITIES = ["common", "uncommon", "rare", "veryRare", "legendary"];
const RARITY_LABEL = { common: "Common", uncommon: "Uncommon", rare: "Rare", veryRare: "Very Rare", legendary: "Legendary",
  variable: "Variable", fruit: "Fruit rarity" };
const CATEGORIES = {
  standard: { label: "Standard", icon: "fa-solid fa-dumbbell" },
  armament: { label: "Armament", icon: "fa-solid fa-hand-fist" },
  observation: { label: "Observation", icon: "fa-solid fa-eye" },
  king: { label: "Supreme King", icon: "fa-solid fa-crown" },
  devilFruit: { label: "Devil Fruit", icon: "fa-solid fa-apple-whole" }
};
const CATEGORY_LONG = { standard: "Standard Advancement", armament: "Armament Haki", observation: "Observation Haki",
  king: "Supreme King Haki", devilFruit: "Devil Fruit Advancement" };
const ABILITIES = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };

const norm = s => String(s ?? "").replace(/[’‘]/g, "'").trim().toLowerCase();
const esc = s => foundry.utils.escapeHTML?.(String(s ?? "")) ?? String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const sf = item => item?.flags?.[MOD] ?? {};
const isSurgeItem = item => !!item?.flags?.[MOD]?.category;
const hakiApi = () => game.modules.get(ID)?.api ?? null;

/* ------------------------------------------------------------------ */
/*  Setup                                                             */
/* ------------------------------------------------------------------ */

Hooks.once("init", () => {
  // A "Spirit Surge" feature type, so surges get their own label and filters on dnd5e sheets.
  const ft = CONFIG.DND5E?.featureTypes;
  if (ft && !ft.spiritSurge) {
    ft.spiritSurge = {
      label: "Spirit Surge",
      subtypes: Object.fromEntries(Object.entries(CATEGORY_LONG))
    };
  }

  game.settings.register(ID, "kingForAll", {
    name: "Everyone has Qualities of a King",
    hint: "The DM option from Chapter 4: every character can take Color of the Supreme King surges without rolling.",
    scope: "world", config: true, type: Boolean, default: false
  });
  game.settings.register(ID, "playersTake", {
    name: "Players can take Spirit Surges",
    hint: "Players can open the Spirit Surge picker on their own characters. Off: only the GM can add surges.",
    scope: "world", config: true, type: Boolean, default: true
  });
  game.settings.register(ID, "autoUpgrade", {
    name: "Upgrade Amateur surges at level 5",
    hint: "When a character reaches level 5, its Common (Amateur) Haki surges are swapped for the Tier 1 feature they upgrade to.",
    scope: "world", config: true, type: Boolean, default: true
  });
  game.settings.register(ID, "lastRarity", { scope: "client", config: false, type: String, default: "uncommon" });
});

/* ------------------------------------------------------------------ */
/*  Data                                                              */
/* ------------------------------------------------------------------ */

let INDEX = null;
async function surgeIndex() {
  if (INDEX) return INDEX;
  const pack = game.packs.get(PACK);
  if (!pack) return [];
  const idx = await pack.getIndex({ fields: [`flags.${MOD}`, "system.requirements", "system.type", "img", "folder"] });
  INDEX = idx.contents.map(e => ({ ...sf(e), _id: e._id, uuid: e.uuid ?? `Compendium.${PACK}.Item.${e._id}`, name: e.name,
    img: e.img, requirements: e.system?.requirements ?? "" })).filter(e => e.category);
  return INDEX;
}

function actorLevel(actor) {
  if (actor.type === "character") return Number(actor.system.details?.level) || 0;
  return Math.max(1, Math.floor(Number(actor.system.details?.cr) || 0));
}

function willpower(actor) {
  try { return hakiApi()?.willpowerData(actor)?.willpower ?? actorLevel(actor); } catch { return actorLevel(actor); }
}

function fruit(actor) {
  try { return hakiApi()?.fruitData(actor) ?? null; } catch { return null; }
}

/** Surges the actor owns, by normalized name → count. */
function owned(actor) {
  const map = new Map();
  for (const i of actor.items) if (isSurgeItem(i) && sf(i).surge !== false) map.set(norm(i.name), (map.get(norm(i.name)) ?? 0) + 1);
  return map;
}

/** Names the actor has had: owned now, or replaced/upgraded away (recorded in its history). */
function hadNames(actor) {
  const set = new Set(owned(actor).keys());
  for (const h of actor.getFlag(MOD, "history") ?? []) set.add(norm(h.name));
  for (const r of actor.getFlag(MOD, "replaced") ?? []) set.add(norm(r));
  return set;
}

function hasKing(actor) {
  if (game.settings.get(ID, "kingForAll")) return true;
  if (actor.getFlag(MOD, "king")) return true;
  return actor.items.some(i => sf(i).rule === "king");
}

function isSpellcaster(actor) {
  if (Object.values(actor.classes ?? {}).some(c => (c.system?.spellcasting?.progression ?? "none") !== "none")) return true;
  return Object.keys(actor.system?.spells ?? {}).some(k => Number(actor.system.spells[k]?.max) > 0);
}

const FRUIT_TYPE_LABEL = { paramecia: "Paramecia", logia: "Logia", zoan: "Zoan" };

/** Check one requirement. Returns { ok: true|false|null, label } (null = DM to judge). */
function checkReq(actor, r) {
  switch (r.kind) {
    case "level": {
      if (actor.type !== "character") return { ok: true, label: `Level ${r.min}–${r.max}` };
      const lv = actorLevel(actor);
      return { ok: lv >= r.min && lv <= r.max, label: `Level ${r.min}–${r.max}` };
    }
    case "king": return { ok: hasKing(actor), label: "Qualities of a King" };
    case "surge": return { ok: hadNames(actor).has(norm(r.name)), label: r.name };
    case "class": return { ok: !!actor.classes?.[r.identifier], label: `${r.label} class` };
    case "spellcaster": return { ok: isSpellcaster(actor), label: "Spellcaster" };
    case "ability": {
      const v = Number(actor.system.abilities?.[r.ability]?.value) || 0;
      return { ok: v >= r.min, label: `${ABILITIES[r.ability]} ${r.min}+` };
    }
    case "fruit": {
      const f = fruit(actor);
      const types = r.types.map(t => FRUIT_TYPE_LABEL[t]).join(" or ");
      const rar = r.rarities ? r.rarities.map(x => RARITY_LABEL[x]).join("/") + " " : "";
      const label = `${rar}${types}${r.notName ? ` (not ${r.notName})` : ""}`;
      if (!f?.type) return { ok: false, label: `${label} Devil Fruit` };
      const t = norm(f.type);
      let ok = r.types.some(x => t.includes(x));
      if (ok && r.rarities) ok = r.rarities.includes(f.rarity);
      if (ok && r.notName) ok = !norm(f.name).includes(norm(r.notName));
      return { ok, label };
    }
    default: return { ok: null, label: r.text ?? "DM's call" };
  }
}

/** Full eligibility for a surge entry. */
function eligibility(actor, entry) {
  const reasons = [];
  let ok = true, dm = false;
  for (const group of entry.prerequisites ?? []) {
    const results = group.map(r => checkReq(actor, r));
    if (results.some(x => x.ok === true)) continue;
    if (results.some(x => x.ok === null)) { dm = true; reasons.push({ ok: null, label: results.map(x => x.label).join(" or ") }); continue; }
    ok = false;
    reasons.push({ ok: false, label: results.map(x => x.label).join(" or ") });
  }
  const count = owned(actor).get(norm(entry.name)) ?? 0;
  const times = entry.times ?? 1;
  if (times && count >= times) { ok = false; reasons.push({ ok: false, label: times === 1 ? "Already taken" : `Taken ${count}/${times} times` }); }
  if (entry.exclusive && owned(actor).has(norm(entry.exclusive))) { ok = false; reasons.push({ ok: false, label: `Has ${entry.exclusive}` }); }
  // Taking a feature that a surge you already have has replaced (e.g. Supreme Terror after Dread Sovereign's Roar).
  const replacedBy = actor.items.find(i => isSurgeItem(i) && (sf(i).replaces ?? []).some(n => norm(n) === norm(entry.name)));
  if (replacedBy) { ok = false; reasons.push({ ok: false, label: `Replaced by ${replacedBy.name}` }); }
  return { ok, dm, reasons, count };
}

/** Is this entry offered by a Spirit Surge Event of the given rarity? */
function matchesRarity(actor, entry, rarity) {
  if (rarity === "any") return true;
  if (entry.rarity === "variable") return rarity !== "common";
  if (entry.rarity === "fruit") return fruit(actor)?.rarity === rarity;
  return entry.rarity === rarity;
}

/* ------------------------------------------------------------------ */
/*  Taking a surge                                                    */
/* ------------------------------------------------------------------ */

async function choose(title, label, options, hint = "") {
  const DV2 = foundry.applications.api.DialogV2;
  const content = `${hint ? `<p>${hint}</p>` : ""}<div class="form-group"><label>${label}</label>
    <select name="choice">${options.map(o => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join("")}</select></div>`;
  return DV2.prompt({
    window: { title }, content, rejectClose: false,
    ok: { label: "Choose", callback: (ev, button) => button.form.elements.choice.value }
  });
}

const STRENGTHEN_MAX = 20;

/**
 * An ability score without temporary forms, buffs or equipment: the saved score plus the numeric
 * increases from the character's feats, which include earlier surges.
 */
function permanentScore(actor, ability) {
  const key = `system.abilities.${ability}.value`;
  let score = Number(actor._source?.system?.abilities?.[ability]?.value) || 0;
  for (const item of actor.items) {
    if (item.type !== "feat") continue;
    for (const effect of item.effects) {
      if (effect.disabled || !effect.transfer || effect.type === "enchantment") continue;
      for (const c of effect.changes) {
        if (c.key === key && Number(c.mode) === 2 && Number.isFinite(Number(c.value))) score += Number(c.value);
      }
    }
  }
  return score;
}

/** Ask for the choices some surges need, and turn them into an Active Effect on the new item. */
async function surgeChoices(actor, entry, data) {
  const name = norm(entry.name);
  const eff = (label, changes) => ({ name: `${entry.name}: ${label}`, img: data.img, transfer: true, disabled: false, changes });
  const abilityOpts = Object.entries(ABILITIES).map(([value, label]) => ({ value, label }));
  if (name === "strengthen self") {
    const mode = hakiApi() ? game.settings.get(ID, "mode") : "level";
    const gains = {};
    const opts = [];
    for (const { value, label } of abilityOpts) {
      const score = permanentScore(actor, value);
      const gain = Math.min(2, STRENGTHEN_MAX - score);
      if (gain <= 0) continue;
      gains[value] = gain;
      opts.push({ value, label: `${label} (${score} → ${score + gain}, max ${STRENGTHEN_MAX})` });
    }
    if (mode === "surge") opts.push({ value: "willpower", label: "Willpower (+2, max 20)" });
    if (!opts.length) {
      ui.notifications.warn("Every ability score is already 20 or higher, so Strengthen Self can't raise any of them.");
      return false;
    }
    const pick = await choose(entry.name, "Increase", opts,
      mode === "surge" ? "" : "Willpower follows character level in this world, so it can't be raised by a surge.");
    if (!pick) return false;
    data.effects.push(pick === "willpower"
      ? eff("Willpower +2", [{ key: `flags.${HAKI}.base`, mode: 2, value: "2" }])
      : eff(`${ABILITIES[pick]} +${gains[pick]}`, [{ key: `system.abilities.${pick}.value`, mode: 2, value: String(gains[pick]) }]));
    foundry.utils.setProperty(data, `flags.${MOD}.choice`, pick);
  } else if (name === "brutal training") {
    const pick = await choose(entry.name, "Ability", abilityOpts.filter(o => ["str", "dex", "con"].includes(o.value)));
    if (!pick) return false;
    data.effects.push(eff(`${ABILITIES[pick]} +2, max 26`, [
      { key: `system.abilities.${pick}.max`, mode: 4, value: "26" },
      { key: `system.abilities.${pick}.value`, mode: 2, value: "2" }]));
    foundry.utils.setProperty(data, `flags.${MOD}.choice`, pick);
  } else if (name === "career advancement") {
    const skills = CONFIG.DND5E.skills;
    const pick = await choose(entry.name, "Skill", Object.entries(skills).map(([k, v]) => {
      const p = Number(actor.system.skills?.[k]?.value) || 0;
      return { value: k, label: `${v.label}${p >= 2 ? " (already expert)" : p >= 1 ? " → expertise" : ""}` };
    }));
    if (!pick) return false;
    const now = Number(actor.system.skills?.[pick]?.value) || 0;
    const level = now >= 1 ? 2 : 1;
    data.effects.push(eff(`${skills[pick].label} ${level === 2 ? "expertise" : "proficiency"}`,
      [{ key: `system.skills.${pick}.value`, mode: 4, value: String(level) }]));
    foundry.utils.setProperty(data, `flags.${MOD}.choice`, pick);
  }
  return true;
}

async function takeSurge(actor, entry, eventRarity) {
  const doc = await fromUuid(entry.uuid);
  if (!doc) return ui.notifications.error(`Couldn't find ${entry.name} in the compendium.`);
  const data = doc.toObject();
  delete data._id;
  data.effects ??= [];
  foundry.utils.setProperty(data, "_stats.compendiumSource", doc.uuid);
  const taken = entry.rarity === "variable" || entry.rarity === "fruit"
    ? (eventRarity !== "any" ? eventRarity : (entry.rarity === "fruit" ? fruit(actor)?.rarity : "uncommon"))
    : entry.rarity;
  foundry.utils.setProperty(data, `flags.${MOD}.takenRarity`, taken);
  if (entry.rarity === "variable" && taken) {
    data.system.description.value = `<p><strong>Taken at ${RARITY_LABEL[taken]}.</strong></p>` + data.system.description.value;
  }
  if (!(await surgeChoices(actor, entry, data))) return null;
  const [created] = await actor.createEmbeddedDocuments("Item", [data], { [MOD]: { picker: true } });
  return created;
}

/** After a surge lands on a sheet (picker or drag & drop): replacements, history, chat. */
async function afterCreate(item, options) {
  const actor = item.parent;
  const f = sf(item);
  if (!actor || !f.category) return;
  const notes = [];

  if (f.rule === "king") {
    await actor.setFlag(MOD, "king", true);
    return;
  }

  // Replaced features leave the sheet but still count as prerequisites.
  const gone = actor.items.filter(i => i.id !== item.id && isSurgeItem(i) && (f.replaces ?? []).some(n => norm(n) === norm(i.name)));
  if (gone.length) {
    await actor.deleteEmbeddedDocuments("Item", gone.map(i => i.id), { [MOD]: { replaced: true } });
    const replaced = new Set(actor.getFlag(MOD, "replaced") ?? []);
    gone.forEach(i => replaced.add(i.name));
    await actor.setFlag(MOD, "replaced", [...replaced]);
    notes.push(`Replaces ${gone.map(i => i.name).join(", ")}.`);
  }

  if (!options?.[MOD]?.upgrade) {
    const history = [...(actor.getFlag(MOD, "history") ?? [])];
    history.push({ name: item.name, category: f.category, rarity: f.takenRarity ?? f.rarity, itemId: item.id,
      level: actorLevel(actor), time: Date.now() });
    await actor.setFlag(MOD, "history", history);
  }

  const rar = f.takenRarity ?? f.rarity;
  // Dragged onto a sheet: no chat card, just a note on screen if something else changed.
  if (!options?.[MOD]?.picker && !options?.[MOD]?.upgrade) {
    if (notes.length) ui.notifications.info(`${item.name}: ${notes.join(" ")}`);
    await syncThresholds(actor);
    return;
  }
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<div class="ueop-surge-chat">
      <h3><i class="fa-solid fa-burst"></i> Spirit Surge</h3>
      <p><strong>${esc(actor.name)}</strong> ${options?.[MOD]?.upgrade ? "upgraded to" : "gained"} <strong>@UUID[${item.uuid}]{${esc(item.name)}}</strong>
      <span class="ueop-surge-tag">${RARITY_LABEL[rar] ?? ""} ${CATEGORY_LONG[f.category]}</span></p>
      ${notes.map(x => `<p>${esc(x)}</p>`).join("")}</div>`
  });
  await syncThresholds(actor);
}

Hooks.on("createItem", (item, options, userId) => {
  if (userId !== game.user.id || !isSurgeItem(item) || !item.parent) return;
  afterCreate(item, options).catch(err => console.error(`${MOD} | after taking ${item.name}`, err));
});

Hooks.on("deleteItem", async (item, options, userId) => {
  if (userId !== game.user.id || !isSurgeItem(item) || !item.parent || options?.[MOD]) return;
  const actor = item.parent;
  if (sf(item).rule === "king") return actor.unsetFlag(MOD, "king");
  const history = [...(actor.getFlag(MOD, "history") ?? [])];
  const at = history.findLastIndex(h => h.itemId === item.id || norm(h.name) === norm(item.name));
  if (at >= 0) { history.splice(at, 1); await actor.setFlag(MOD, "history", history); }
  INDEX && pickerFor(actor)?.render();
});

/* ------------------------------------------------------------------ */
/*  Self-buffs: using a surge applies its effects to the user         */
/* ------------------------------------------------------------------ */

/**
 * Every effect on a surge activity (Soul Shield, Soul Armor, Weapon Hardening, Dark Armor, ...) is a buff
 * on yourself, so apply it as soon as the activity is used instead of waiting for a click on the chat card.
 * Using it again refreshes the effect rather than stacking a second copy.
 */
async function applySelfEffects(activity) {
  const item = activity?.item;
  const actor = activity?.actor;
  if (!actor || !isSurgeItem(item)) return;
  const effects = (activity.effects ?? []).map(e => e.effect ?? item.effects.get(e._id)).filter(Boolean);
  if (!effects.length) return;
  const combat = game.combat;
  const applied = [];
  for (const effect of effects) {
    const old = actor.effects.filter(e => e.origin === effect.uuid || (e.getFlag?.(MOD, "source") === effect.uuid));
    if (old.length) await actor.deleteEmbeddedDocuments("ActiveEffect", old.map(e => e.id));
    const data = effect.toObject();
    delete data._id;
    data.origin = effect.uuid;
    data.transfer = false;
    data.disabled = false;
    data.duration = { ...(data.duration ?? {}), startTime: game.time.worldTime,
      combat: combat?.id ?? null, startRound: combat?.round ?? null, startTurn: combat?.turn ?? null };
    foundry.utils.setProperty(data, `flags.${MOD}.source`, effect.uuid);
    await actor.createEmbeddedDocuments("ActiveEffect", [data]);
    applied.push(effect.name);
  }
  if (applied.length) ui.notifications.info(`${applied.join(", ")} applied to ${actor.name}.`);
}

Hooks.on("dnd5e.postUseActivity", (activity, usageConfig, results) => {
  // Only the user who used the activity applies the effect.
  if (activity?.actor && !activity.actor.isOwner) return;
  applySelfEffects(activity).catch(err => console.error(`${MOD} | could not apply ${activity?.item?.name}`, err));
});

/* ------------------------------------------------------------------ */
/*  Willpower thresholds and Amateur upgrades                         */
/* ------------------------------------------------------------------ */

function responsible(actor) {
  const gm = game.users.activeGM;
  if (gm) return gm.isSelf;
  const owners = game.users.filter(u => u.active && actor.testUserPermission(u, "OWNER")).sort((a, b) => a.id.localeCompare(b.id));
  return owners[0]?.isSelf ?? false;
}

/** Effects flagged minWillpower switch on once Willpower reaches that score. */
async function syncThresholds(actor) {
  if (!actor?.isOwner) return;
  const wp = willpower(actor);
  for (const item of actor.items) {
    if (!isSurgeItem(item)) continue;
    const updates = item.effects.filter(e => e.flags?.[MOD]?.minWillpower)
      .map(e => ({ _id: e.id, disabled: wp < e.flags[MOD].minWillpower }))
      .filter(u => item.effects.get(u._id).disabled !== u.disabled);
    if (updates.length) await item.updateEmbeddedDocuments("ActiveEffect", updates);
  }
}

const UPGRADING = new Set();
async function upgradeAmateurs(actor) {
  if (actor.type !== "character" || !game.settings.get(ID, "autoUpgrade")) return;
  const level = actorLevel(actor);
  const due = actor.items.filter(i => isSurgeItem(i) && sf(i).upgradeTo && level >= (sf(i).upgradeLevel ?? 5));
  if (!due.length || UPGRADING.has(actor.id)) return;
  UPGRADING.add(actor.id);
  try {
    const index = await surgeIndex();
    for (const old of due) {
      const target = index.find(e => norm(e.name) === norm(sf(old).upgradeTo));
      if (!target) continue;
      if (!owned(actor).has(norm(target.name))) {
        const doc = await fromUuid(target.uuid);
        const data = doc.toObject();
        delete data._id;
        foundry.utils.setProperty(data, "_stats.compendiumSource", doc.uuid);
        foundry.utils.setProperty(data, `flags.${MOD}.upgradedFrom`, old.name);
        await actor.createEmbeddedDocuments("Item", [data], { [MOD]: { upgrade: true } });
      }
      const replaced = new Set(actor.getFlag(MOD, "replaced") ?? []);
      replaced.add(old.name);
      await actor.setFlag(MOD, "replaced", [...replaced]);
      const history = (actor.getFlag(MOD, "history") ?? []).map(h => norm(h.name) === norm(old.name) ? { ...h, upgradedTo: target.name } : h);
      await actor.setFlag(MOD, "history", history);
      await actor.deleteEmbeddedDocuments("Item", [old.id], { [MOD]: { upgraded: true } });
    }
  } finally { UPGRADING.delete(actor.id); }
}

function refresh(actor) {
  if (!actor || !["character", "npc"].includes(actor.type) || !responsible(actor)) return;
  syncThresholds(actor).catch(err => console.error(`${MOD} | thresholds`, err));
  upgradeAmateurs(actor).catch(err => console.error(`${MOD} | upgrades`, err));
}
const refreshSoon = foundry.utils.debounce(actor => refresh(actor), 250);

Hooks.on("updateActor", actor => refreshSoon(actor));
Hooks.on("updateItem", item => { if (item.parent instanceof Actor && ["class", "subclass"].includes(item.type)) refreshSoon(item.parent); });
Hooks.on("createItem", item => { if (item.parent instanceof Actor && item.type === "class") refreshSoon(item.parent); });
Hooks.once("ready", async () => {
  if (!game.user.isGM) return;
  await settingsReady;
  for (const a of game.actors) if (a.items.some(isSurgeItem)) refresh(a);
});

/* ------------------------------------------------------------------ */
/*  Spirit Surge picker                                               */
/* ------------------------------------------------------------------ */

const pickerFor = actor => foundry.applications.instances.get(`ueop-surge-picker-${actor.id}`);

class SpiritSurgePicker extends foundry.applications.api.ApplicationV2 {
  constructor(actor, options = {}) {
    super({ id: `ueop-surge-picker-${actor.id}`, ...options });
    this.actor = actor;
    this.category = options.category ?? "standard";
    const last = game.settings.get(ID, "lastRarity");
    this.rarity = RARITIES.includes(last) || last === "any" ? last : "uncommon";
    this.showAll = false;
    this.search = "";
  }

  static DEFAULT_OPTIONS = {
    classes: ["ueop-surge-picker"],
    window: { title: "Spirit Surge", icon: "fa-solid fa-burst", resizable: true },
    position: { width: 660, height: 720 },
    actions: {
      category: SpiritSurgePicker.#onCategory,
      take: SpiritSurgePicker.#onTake,
      open: SpiritSurgePicker.#onOpen,
      rollKing: SpiritSurgePicker.#onRollKing,
      toggleKing: SpiritSurgePicker.#onToggleKing
    }
  };

  get title() { return `Spirit Surge: ${this.actor.name}`; }

  async _prepareContext() {
    const actor = this.actor;
    const index = await surgeIndex();
    const wd = (() => { try { return hakiApi()?.willpowerData(actor); } catch { return null; } })();
    const fr = fruit(actor);
    const rows = index.filter(e => e.surge !== false && e.category === this.category && matchesRarity(actor, e, this.rarity))
      .filter(e => !this.search || norm(e.name).includes(norm(this.search)))
      .map(e => ({ ...e, el: eligibility(actor, e) }))
      .filter(e => this.showAll || e.el.ok)
      .sort((a, b) => (RARITIES.indexOf(a.rarity) - RARITIES.indexOf(b.rarity)) || a.name.localeCompare(b.name));
    const counts = Object.fromEntries(Object.keys(CATEGORIES).map(c => [c,
      index.filter(e => e.surge !== false && e.category === c && matchesRarity(actor, e, this.rarity) && eligibility(actor, e).ok).length]));
    return { actor, wd, fr, rows, counts, king: hasKing(actor), history: actor.getFlag(MOD, "history") ?? [] };
  }

  async _renderHTML(ctx) {
    const { actor, wd, fr, rows, counts, king, history } = ctx;
    const canEdit = game.user.isGM || (actor.isOwner && game.settings.get(ID, "playersTake"));
    const tabs = Object.entries(CATEGORIES).map(([k, c]) => `
      <button type="button" data-action="category" data-category="${k}" class="${k === this.category ? "active" : ""}">
        <i class="${c.icon}"></i> ${c.label} <span class="ueop-count">${counts[k]}</span></button>`).join("");
    const rarityOpts = [...RARITIES, "any"].map(r => `<option value="${r}" ${r === this.rarity ? "selected" : ""}>${r === "any" ? "Any rarity" : RARITY_LABEL[r]}</option>`).join("");
    const reqs = el => el.reasons.length
      ? el.reasons.map(r => `<span class="ueop-req ${r.ok === false ? "bad" : "dm"}">${r.ok === false ? '<i class="fa-solid fa-xmark"></i>' : '<i class="fa-solid fa-scale-balanced"></i>'} ${esc(r.label)}</span>`).join("")
      : `<span class="ueop-req good"><i class="fa-solid fa-check"></i> Available</span>`;
    const tier = t => t === null || t === undefined ? "" : (t === 0 ? "Amateur" : `Tier ${t}`);
    const rowHtml = e => `
      <li class="ueop-surge-row ${e.el.ok ? "" : "locked"}">
        <img src="${e.img}" alt="">
        <div class="ueop-surge-main">
          <a class="ueop-surge-name" data-action="open" data-uuid="${e.uuid}">${esc(e.name)}</a>
          <div class="ueop-surge-meta">
            <span class="ueop-rarity r-${e.rarity}">${RARITY_LABEL[e.rarity]}</span>
            ${tier(e.tier) ? `<span>${tier(e.tier)}</span>` : ""}
            ${e.times !== 1 ? `<span>${e.times ? `Up to ${e.times}×` : "Repeatable"}${e.el.count ? ` (have ${e.el.count})` : ""}</span>` : ""}
            ${e.replaces?.length ? `<span>Replaces ${esc(e.replaces.join(", "))}</span>` : ""}
            ${e.upgradeTo ? `<span>Becomes ${esc(e.upgradeTo)} at level ${e.upgradeLevel}</span>` : ""}
          </div>
          <div class="ueop-surge-reqs">${reqs(e.el)}</div>
        </div>
        ${canEdit ? `<button type="button" data-action="take" data-uuid="${e.uuid}" ${e.el.ok ? "" : "disabled"}>
          <i class="fa-solid fa-plus"></i> Take</button>` : ""}
      </li>`;
    const kingRow = this.category === "king" ? `
      <div class="ueop-king ${king ? "yes" : "no"}">
        <i class="fa-solid fa-crown"></i>
        <span>${king ? "Has Qualities of a King" : "No Qualities of a King yet: roll a d20, a 20 awakens it. Reroll with advantage at each Ability Score Improvement."}</span>
        ${!king && actor.isOwner ? `<button type="button" data-action="rollKing"><i class="fa-solid fa-dice-d20"></i> Roll</button>` : ""}
        ${game.user.isGM && !game.settings.get(ID, "kingForAll") ? `<button type="button" data-action="toggleKing">${king ? "Remove" : "Grant"}</button>` : ""}
      </div>` : "";
    const fruitRow = this.category === "devilFruit" ? `
      <div class="ueop-king"><i class="fa-solid fa-apple-whole"></i>
        <span>${fr?.type ? `${esc(fr.name || "Devil Fruit")}: ${esc(fr.type)}, ${esc(fr.rarityLabel || "no rarity set")}. Evolutions appear when the event's rarity matches the fruit's.`
          : "No Devil Fruit set on the Devil Fruit tab."}</span></div>` : "";
    const hist = history.length ? `<details class="ueop-history"><summary>${history.length} Spirit Surge${history.length === 1 ? "" : "s"} taken</summary><ol>
      ${history.map(h => `<li>${esc(h.name)} <span>${RARITY_LABEL[h.rarity] ?? ""} ${CATEGORY_LONG[h.category] ?? ""}${h.level ? `, level ${h.level}` : ""}${h.upgradedTo ? ` → ${esc(h.upgradedTo)}` : ""}</span></li>`).join("")}</ol></details>` : "";

    const div = document.createElement("div");
    div.className = "ueop-surge-body";
    div.innerHTML = `
      <header class="ueop-surge-head">
        ${wd ? `<span><strong>Willpower</strong> ${wd.willpower}</span><span><strong>Haki DC</strong> ${wd.hakiDC}</span><span><strong>Fruit DC</strong> ${wd.dfDC}</span>` : ""}
        <label>Event rarity <select name="rarity">${rarityOpts}</select></label>
      </header>
      <nav class="ueop-surge-tabs">${tabs}</nav>
      <div class="ueop-surge-filter">
        <input type="search" name="search" placeholder="Search" value="${esc(this.search)}">
        <label><input type="checkbox" name="showAll" ${this.showAll ? "checked" : ""}> Show unavailable</label>
      </div>
      ${kingRow}${fruitRow}
      <ul class="ueop-surge-list">${rows.length ? rows.map(rowHtml).join("") : `<li class="ueop-empty">Nothing available at this rarity.${this.showAll ? "" : " Tick “Show unavailable” to see what's locked."}</li>`}</ul>
      ${hist}`;
    return div;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
    result.querySelector("[name=rarity]")?.addEventListener("change", ev => {
      this.rarity = ev.target.value;
      game.settings.set(ID, "lastRarity", this.rarity);
      this.render();
    });
    result.querySelector("[name=showAll]")?.addEventListener("change", ev => { this.showAll = ev.target.checked; this.render(); });
    const search = result.querySelector("[name=search]");
    search?.addEventListener("input", foundry.utils.debounce(ev => {
      this.search = ev.target.value;
      this.render().then(() => {
        const s = this.element.querySelector("[name=search]");
        s?.focus(); s?.setSelectionRange(s.value.length, s.value.length);
      });
    }, 250));
  }

  static #onCategory(ev, target) { this.category = target.dataset.category; this.render(); }
  static async #onOpen(ev, target) { (await fromUuid(target.dataset.uuid))?.sheet.render(true); }
  static async #onTake(ev, target) {
    const entry = (await surgeIndex()).find(e => e.uuid === target.dataset.uuid);
    if (!entry) return;
    const el = eligibility(this.actor, entry);
    if (!el.ok) return ui.notifications.warn(`${this.actor.name} can't take ${entry.name}.`);
    target.disabled = true;
    const item = await takeSurge(this.actor, entry, this.rarity);
    if (item) ui.notifications.info(`${this.actor.name} gained ${item.name}.`);
    setTimeout(() => this.render(), 300);
  }
  static async #onRollKing() {
    const actor = this.actor;
    const roll = await new Roll("1d20").evaluate();
    await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: "Qualities of a King (a 20 awakens it)" });
    if (roll.total === 20) await actor.setFlag(MOD, "king", true);
    this.render();
  }
  static async #onToggleKing() {
    if (hasKing(this.actor)) {
      await this.actor.setFlag(MOD, "king", false);
      const items = this.actor.items.filter(i => sf(i).rule === "king").map(i => i.id);
      if (items.length) await this.actor.deleteEmbeddedDocuments("Item", items);
    } else await this.actor.setFlag(MOD, "king", true);
    this.render();
  }
}

function openPicker(actor, options = {}) {
  if (!actor) return;
  if (!game.user.isGM && !actor.isOwner) return;
  const open = pickerFor(actor);
  if (open) { if (options.category) open.category = options.category; return open.render({ force: true }); }
  return new SpiritSurgePicker(actor, options).render({ force: true });
}

// Keep an open picker current when the actor changes.
Hooks.on("updateActor", actor => pickerFor(actor)?.rendered && pickerFor(actor).render());
for (const h of ["createItem", "deleteItem"]) Hooks.on(h, item => item.parent && pickerFor(item.parent)?.rendered && pickerFor(item.parent).render());

/* ------------------------------------------------------------------ */
/*  Spirit Surge button on the Willpower card (ueop-willpower)        */
/* ------------------------------------------------------------------ */

function surgeCount(actor) {
  return (actor.getFlag(MOD, "history") ?? []).length;
}

function injectButton(root, actor) {
  if (!root || !actor || !["character", "npc"].includes(actor.type)) return;
  const canOpen = game.user.isGM || actor.isOwner;
  if (!canOpen) return;
  const n = surgeCount(actor);
  const tip = `Spirit Surges${n ? ` (${n} taken)` : ""}`;
  // Tidy 5e card
  root.querySelectorAll(".ueop-tidy-card .card-header").forEach(header => {
    if (header.querySelector(".ueop-surge-open")) return;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "button button-borderless button-icon-only ueop-surge-open";
    b.dataset.tooltip = tip;
    b.setAttribute("aria-label", "Spirit Surges");
    b.innerHTML = `<i class="fa-solid fa-burst"></i>${n ? `<span class="ueop-surge-badge">${n}</span>` : ""}`;
    const keys = header.querySelector(".ueop-wp-keys");
    keys ? keys.before(b) : header.append(b);
  });
  // Default dnd5e sheet panel
  root.querySelectorAll(".ueop-willpower .ueop-scaling").forEach(row => {
    if (row.querySelector(".ueop-surge-open")) return;
    const a = document.createElement("a");
    a.className = "ueop-surge-open";
    a.dataset.tooltip = tip;
    a.setAttribute("aria-label", "Spirit Surges");
    a.innerHTML = `<i class="fas fa-burst"></i>${n ? `<span class="ueop-surge-badge">${n}</span>` : ""}`;
    const keys = row.querySelector(".ueop-wp-keys");
    keys ? keys.before(a) : row.append(a);
  });
  root.querySelectorAll(".ueop-surge-open:not([data-wired])").forEach(b => {
    b.dataset.wired = "1";
    b.addEventListener("click", ev => { ev.preventDefault(); ev.stopPropagation(); openPicker(actor); });
  });
}

const OBSERVED = new WeakSet();
function onSheetRender(app, html) {
  const actor = app.document ?? app.actor;
  if (!(actor instanceof Actor)) return;
  const root = app.element instanceof HTMLElement ? app.element : (html?.[0] ?? html);
  if (!(root instanceof HTMLElement)) return;
  injectButton(root, actor);
  requestAnimationFrame(() => injectButton(root, actor));
  // Tidy and ueop-willpower redraw the card on their own schedule; re-add the button whenever it's redrawn.
  if (!OBSERVED.has(root)) {
    OBSERVED.add(root);
    const obs = new MutationObserver(foundry.utils.debounce(() => {
      if (!root.isConnected) return obs.disconnect();
      injectButton(root, app.document ?? app.actor);
    }, 50));
    obs.observe(root, { childList: true, subtree: true });
  }
}
Hooks.on("renderActorSheetV2", onSheetRender);
Hooks.on("renderActorSheet", onSheetRender);

/* ------------------------------------------------------------------ */
/*  API                                                               */
/* ------------------------------------------------------------------ */

Hooks.once("setup", () => {
  addApi({
    open: openPicker,
    index: surgeIndex,
    eligibility: async (actor, name) => { const e = (await surgeIndex()).find(x => norm(x.name) === norm(name)); return e ? eligibility(actor, e) : null; },
    take: async (actor, name, rarity) => { const e = (await surgeIndex()).find(x => norm(x.name) === norm(name)); return e ? takeSurge(actor, e, rarity ?? e.rarity) : null; },
    hasKing, syncThresholds, upgradeAmateurs
  });
});
