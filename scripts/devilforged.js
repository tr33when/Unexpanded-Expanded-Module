/**
 * UEOP Devilforged
 *
 * Adds the Devilforged class (UE One Piece - Sword Garden Handbook) as a compendium, plus a
 * "Devilforged" tab on dnd5e character sheets (default sheet and Tidy 5e) that tracks:
 *   - Devilforged save DC (8 + prof + INT) and attack modifier (prof + INT)
 *   - Devil Fruit Infusion Charges (by character level and the active weapon's fruit type),
 *     refilled on a short or long rest, or by Devil's Bounty
 *   - Infused weapons/items: fruit, type, rarity, element, chosen fruit effects, the type's
 *     Infusion Properties, Arsenal Modifications, Range Configurations (Devil Gunner)
 *   - Active infused weapon (Devil Swap) and Field Calibration
 *   - Devilsmith style details (Klabautermann vessel, Bulwark, Gunner, Mechadevil systems, Twin Blade)
 *   - No Mi Trainer: No Mi Stars, Bloodline Beast HP, element, upgrades, summoned / red-star status
 *   - Lineage Imitation's copied feature, and every Devilforged feature with its uses
 *
 * Roll data: @dfg.dc, @dfg.attack, @dfg.level, @dfg.charges, @dfg.chargesMax
 * Activities can spend charges through Consumption: type "Devilforged Infusion Charges".
 */

import { ID, addApi, extendRollData } from "./shared.js";

const MOD = "ueop-devilforged";   // where characters and items keep this data
const TAB = "ueop-devilforged";
const CLASS_ID = "devilforged";
const CHARGES_PATH = `flags.${MOD}.charges`;
const CONSUME = "devilforgedCharges";

/* ------------------------------------------------------------------ */
/*  Rules data                                                        */
/* ------------------------------------------------------------------ */

const FRUIT_TYPES = {
  body: { label: "Body Enhancer Paramecia", family: "paramecia", effect: true, props: [
    ["Damage Boost", "Damage die one size larger (max d12)."],
    ["Enhanced Strikes", "+2 to attack and damage rolls."],
    ["Fruit Effect", "One non-Awakening feature from the fruit's stat sheet (DM's approval)."]] },
  env: { label: "Environment Altering Paramecia", family: "paramecia", effect: true, spells: 1, props: [
    ["Enhanced Strikes", "+1 to attack and damage rolls."],
    ["Fruit Effect", "One non-Awakening feature from the fruit's stat sheet (DM's approval)."],
    ["Fruit Spells", "Conduit for the fruit's spells; +1 to spell attack rolls."]] },
  substance: { label: "Substance Generator Paramecia", family: "paramecia", effect: true, spells: 1, props: [
    ["Enhanced Strikes", "+1 to attack and damage rolls."],
    ["Substance Generation", "One non-Awakening substance generation feature; the substance comes out of the weapon."],
    ["Fruit Spells", "Conduit for the fruit's spells; +1 to spell attack rolls."]] },
  specialP: { label: "Special Paramecia", family: "paramecia", effect: true, spells: 2, props: [
    ["Substance Generation", "One non-Awakening substance generation feature."],
    ["Fruit Effect", "One non-Awakening feature from the fruit's stat sheet (DM's approval)."],
    ["Fruit Spells", "Conduit for the fruit's spells; +2 to spell attack rolls."]] },
  zoan: { label: "Zoan", family: "zoan", props: [
    ["Damage Boost", "Damage die one size larger (max d12)."],
    ["Enhanced Strikes", "+2 to attack and damage rolls."],
    ["Bestial Morph", "+5 ft reach on an attack; once per round, use a beast form attack instead (Zoan scaling)."]] },
  gas: { label: "Gaseous Logia", family: "logia", element: true, spells: 2, props: [
    ["Elemental Damage", "+1d6 elemental damage on a hit."],
    ["Extend Reach", "+10 ft reach for an attack."],
    ["Fruit Spells", "Conduit for the fruit's spells; +2 to spell attack rolls."]] },
  liquid: { label: "Liquid Logia", family: "logia", element: true, effect: true, spells: 2, props: [
    ["Elemental Damage", "+1d6 elemental damage on a hit."],
    ["Fruit Effect", "One non-Awakening feature from the fruit's stat sheet (DM's approval)."],
    ["Fruit Spells", "Conduit for the fruit's spells; +2 to spell attack rolls."]] },
  solid: { label: "Solid Logia", family: "logia", element: true, spells: 2, props: [
    ["Elemental Damage", "+1d6 elemental damage on a hit."],
    ["Shattering Impact", "Once per turn on a hit: 1d6 elemental damage to chosen creatures within 5 ft of the target."],
    ["Fruit Spells", "Conduit for the fruit's spells; +2 to spell attack rolls."]] },
  specialL: { label: "Special Logia", family: "logia", element: true, effect: true, spells: 2, props: [
    ["Elemental Damage", "+1d6 elemental damage on a hit."],
    ["Fruit Effect", "One non-Awakening feature from the fruit's stat sheet (DM's approval)."],
    ["Fruit Spells", "Conduit for the fruit's spells; +2 to spell attack rolls."]] }
};
const FAMILY_LABEL = { paramecia: "Paramecia", zoan: "Zoan", logia: "Logia" };

const ZOAN_RARITY = {
  uncommon: { label: "Uncommon", rank: 0 },
  rare: { label: "Rare", rank: 1 },
  veryRare: { label: "Very Rare", rank: 2 },
  legendary: { label: "Legendary", rank: 3 },
  infernal: { label: "Infernal", rank: 4 }
};
const RARITY_BY_RANK = Object.keys(ZOAN_RARITY);
/** Highest Zoan rarity a Devilforged of this level can infuse (rank). */
const zoanLimit = level => (level >= 10 ? 4 : level >= 5 ? 2 : 1);

/** What can be infused. Subclass-only kinds appear once that Devilsmith is chosen. */
const KINDS = {
  weapon: { label: "Melee weapon", icon: "fa-sword" },
  ranged: { label: "Ranged weapon", icon: "fa-bow-arrow", subclass: "devil-gunner" },
  shield: { label: "Shield", icon: "fa-shield", subclass: "devil-bulwark", families: ["zoan", "logia"] },
  armor: { label: "Mechadevil Armor", icon: "fa-robot", subclass: "mechadevil", families: ["logia"], single: true },
  vessel: { label: "Zoan Vessel (ship)", icon: "fa-ship", subclass: "bestial-klabautermann", families: ["zoan"], single: true },
  star: { label: "No Mi Star", icon: "fa-star", subclass: "no-mi-trainer", families: ["zoan"] }
};

const SHIELD_PROPS = {
  zoan: [["Beast Shield", "Attack with the shield once per turn using a beast form attack (Zoan scaling)."],
    ["Enhanced Guard", "+2 to Beast Shield attack and damage rolls."],
    ["Bestial Counter", "Reaction when a creature misses you in melee: one Beast Shield attack against it."]],
  logia: [["Elemental Blast", "Action: ranged Devilforged attack, 60 ft. Damage scales 1d10 → 4d10."],
    ["Deflecting Barrier", "Reaction: +INT to AC against an attack on you or an ally using the shield's cover."],
    ["Fruit Spells", "Conduit for the fruit's spells; +2 to spell attack rolls."]]
};
const ARMOR_PROPS = [["Elemental Blast", "Action: ranged spell attack, 60 ft, scaling dice + INT."],
  ["Armor Conduit", "Conduit for the Logia fruit's spells; +2 to spell attack rolls."],
  ["Powered Frame", "Ignore heavy armor's Strength requirement and speed reduction."],
  ["Mechanics", "Fly 30 ft; resist nonmagical B/P/S; immune to poison and poisoned."]];
const VESSEL_PROPS = [["Bestial Hull", "Walking speed 25 ft while you're aboard."],
  ["Natural Attack", "Action while aboard: the vessel attacks a target within 10 ft (Zoan scaling)."],
  ["Weakness", "At 25 HP or less, touching seastone, or fully submerged, it loses its walking speed and attacks."]];

/* ---- No Mi Trainer: Bloodline Beasts ---- */
/** Beast's Element options. recharge: "lr" | "sr" | "" (no limited feature). hp: flat HP from the Stat Boost. */
const BEAST_ELEMENTS = {
  clay: { label: "Clay", boost: "+1 CON; +10 HP", resist: "Nonmagical slashing", feature: "Molded Form", text: "Reduces all incoming damage by 1d6.", hp: 10 },
  darkness: { label: "Darkness", boost: "+2 CON; +2 damage", vuln: "Bludgeoning, piercing, slashing", feature: "Shadow Grasp", text: "Action: a creature within 15 ft makes a STR save or is restrained until the end of its next turn.", recharge: "lr" },
  fire: { label: "Fire", boost: "+1 STR; +1 damage", resist: "Fire", feature: "Flame Burst", text: "Attacks ignite targets: 1d6 fire at the start of their turn until put out." },
  gas: { label: "Gas", boost: "+2 AC vs ranged attacks", resist: "Nonmagical B/P/S", feature: "Toxic Cloud", text: "Action: 15-ft radius, CON save or poisoned for 1d4 minutes.", recharge: "sr" },
  glass: { label: "Glass", boost: "+3 AC", vuln: "Nonmagical bludgeoning", feature: "Reflective Shards", text: "When hit in melee: 1d4 piercing to the attacker and disadvantage on its next attack." },
  ice: { label: "Ice", boost: "+1 STR; +2 AC vs melee", resist: "Cold", feature: "Frostbite Touch", text: "Attacks reduce speed by 10 ft until the end of the target's next turn." },
  light: { label: "Light", boost: "+1 DEX; +1 attack", resist: "Radiant", feature: "Blinding Flash", text: "Action: enemies within 20 ft make a DEX save or are blinded until the end of their next turn.", recharge: "sr" },
  lightning: { label: "Lightning", boost: "+1 DEX; +10 ft speed", resist: "Lightning", feature: "Static Charge", text: "Melee attacks deal +1d6 lightning." },
  magma: { label: "Magma", boost: "+1 STR; +1 attack and damage", resist: "Fire", feature: "Molten Armor", text: "1d6 fire to any enemy that hits it with a melee attack." },
  sand: { label: "Sand", boost: "+1 DEX; advantage on DEX saves", resist: "Fire", vuln: "Cold", feature: "Sandstorm Cloak", text: "Bonus action: half cover and disadvantage on ranged attacks against it for 1 minute." },
  smoke: { label: "Smoke", boost: "Advantage on Stealth", resist: "Nonmagical B/P/S", feature: "Smoke Screen", text: "Action: 10-ft radius heavily obscured cloud that follows it for 1 minute.", recharge: "sr" },
  snow: { label: "Snow", boost: "+1 CON; advantage on CON saves", resist: "Cold", feature: "Freezing Aura", text: "Enemies within 5 ft take 1d4 cold at the start of their turns." },
  soot: { label: "Soot", boost: "+1 CON; fly speed = walking speed", resist: "Fire", feature: "Cinder Blast", text: "Melee reach +10 ft and its damage becomes fire." },
  swamp: { label: "Swamp", boost: "+1 STR; 15 temp HP at the start of combat", resist: "Necrotic", feature: "Mire Grip", text: "Action: 30-ft radius difficult terrain for 1d4 minutes.", recharge: "sr" },
  tree: { label: "Tree", boost: "+2 CON; regains 2 HP each turn while active", vuln: "Fire", feature: "Root Snare", text: "Action: a creature within 10 ft makes a STR save or is grappled by vines." }
};
const ENHANCEMENTS = {
  melee: { label: "Melee Empowerment", text: "Melee attacks deal an additional die of damage." },
  reflexes: { label: "Heightened Reflexes", text: "+2 AC and DEX saving throws." },
  might: { label: "Unyielding Might", text: "Hits force a STR save (your Devilforged DC) or prone / pushed 10 ft." },
  shatter: { label: "Resistance Shatter", text: "Pick a damage type (not force): its abilities ignore resistance to it, except Haki." },
  fast: { label: "Fast Action", text: "Element features that cost an action cost a bonus action." },
  second: { label: "Second Chance", text: "At 0 HP it drops to 1 HP instead of turning red (short or long rest).", recharge: "sr" }
};
const BEAST_UPGRADES = {
  relentless: { label: "Relentless Assault", text: "An extra attack on its turn." },
  burst: { label: "Burst Attack", text: "Melee hits also deal its proficiency bonus to enemies within 5 ft of the target." },
  adaptive: { label: "Adaptive Defense", text: "Resistance to two damage types other than force." },
  senses: { label: "Steadfast Senses", text: "Immune to three conditions (DM's approval)." }
};
const MASTERIES = {
  frenzy: { label: "Frenzied Rampage", text: "Reaction, once per combat: advantage on attacks and crits on 19–20 for 1 minute, then stunned until the end of its next turn." },
  overdrive: { label: "Elemental Overdrive", text: "Immune to its element's resistance type, or lose its element's vulnerability." },
  guardian: { label: "Perfected Guardian", text: "Allies within 30 ft get +1 AC and saves while it's active; +20 HP.", hp: 20 },
  unholy: { label: "Unholy Infusion", text: "Infuse one additional Beast's Element." }
};
const STAR_STATUS = { stored: "In its star", summoned: "Summoned", red: "Red star (0 HP)" };

const ARSENAL_MODS = {
  accuracy: { label: "Accuracy", families: ["paramecia", "zoan"], text: "+1 to attack and damage rolls." },
  amplification: { label: "Amplification", families: ["logia"], text: "Add INT to one damage roll of a spell cast through the weapon." },
  barrier: { label: "Barrier", families: ["logia"], text: "Casting a spell through it grants INT + prof temporary HP until your next turn." },
  defense: { label: "Defense", families: ["paramecia"], text: "+2 AC until your next turn after a Paramecia Armament bonus action." },
  efficiency: { label: "Efficiency", families: ["logia"], text: "Once per turn, a spell through it costs 1 charge less (min 1)." },
  evolution: { label: "Evolution", families: ["zoan"], text: "The Zoan fruit counts as one rarity higher." },
  evolution2: { label: "Evolution²", families: ["zoan"], requires: "evolution", text: "The Zoan fruit counts as another rarity higher." },
  material: { label: "Material", families: ["zoan"], text: "Damage die one size larger (d12: +2 damage instead)." },
  range: { label: "Range", families: ["paramecia", "logia"], text: "+10 ft range, or +5 ft to an area, for its features and spells." },
  speed: { label: "Speed", families: ["paramecia"], text: "Move 10 ft without provoking after a Paramecia Armament bonus action." },
  stabilization: { label: "Stabilization", families: ["paramecia", "logia"], text: "+1 spell attack and spell DC for Devil Fruit spells through it." },
  strength: { label: "Strength", families: ["paramecia", "zoan"], text: "Once per turn on a hit, + prof damage." }
};

const CALIBRATIONS = {
  reinforce: { label: "Reinforce", text: "First damage each turn: gain temporary HP equal to your proficiency bonus." },
  aggression: { label: "Aggression", text: "Once per turn: + proficiency bonus damage." },
  control: { label: "Control", text: "+1 to attack rolls with the weapon." },
  conduction: { label: "Conduction", text: "Once per turn, one target takes −½ prof on its first save against your effect." }
};

/** Devil Gunner Range Configurations: [base, Improved (10th), Enhanced (14th, prof/long rest)]. */
const RANGE_CONFIGS = {
  sniper: { label: "Sniper", text: ["Normal and long range doubled.", "+2d6 damage once per turn.", "Enhanced: range doubled again, +6d6 damage."] },
  blast: { label: "Blast", text: ["On a hit, 15-ft cone from the target; DEX save, half on success.", "Cone or 15-ft sphere.", "Enhanced: 30-ft cone or sphere."] },
  leech: { label: "Leech", text: ["Range 15/30, no disadvantage in melee; heal prof + INT on damage.", "Heal 2 × prof + INT.", "Enhanced: heal 2 × prof + INT + ½ level."] },
  freezing: { label: "Freezing", text: ["Hit: −5 ft speed until your next turn (stacks).", "Two hits in a turn: restrained.", "Enhanced: hit restrains."] },
  seeker: { label: "Seeker", text: ["Skip the roll: auto-hit for half damage.", "Also ignores half and three-quarters cover.", "Enhanced: full damage."] }
};

const WEAPON_SYSTEMS = {
  "swarm-cannons": "Swarm Cannons", "energy-blast": "Energy Blast", "energy-lance": "Energy Lance",
  "railcannon": "Railcannon", "power-fist": "Power Fist"
};

const SUBCLASSES = {
  "bestial-klabautermann": "Bestial Klabautermann", "devil-blade": "Devil Blade", "devil-bulwark": "Devil Bulwark",
  "devil-gunner": "Devil Gunner", "mechadevil": "Mechadevil", "no-mi-trainer": "No Mi Trainer"
};

const byLevel = (table, level) => {
  let v = 0;
  for (const [l, x] of table) if (level >= l) v = x;
  return v;
};
const INFUSED = [[1, 1], [3, 2], [8, 3], [13, 4], [17, 5]];
const MOD_POINTS = [[6, 1], [11, 2], [14, 3]];
const PARAMECIA_CHARGES = [[3, 2], [5, 3], [8, 5], [12, 7], [16, 9]];
const LOGIA_CHARGES = [[3, 3], [5, 5], [8, 7], [12, 9], [16, 11]];
const LOGIA_SPELLS = [[3, [2, 1, 1]], [5, [2, 2, 2]], [7, [2, 3, 3]], [9, [2, 4, 4]], [11, [3, 5, 5]], [17, [4, 6, 5]]];
const MECH_SYSTEMS = [[6, 2], [10, 3], [14, 4]];
const BLAST_DICE = [[1, 1], [5, 2], [11, 3], [17, 4]];
const LEAP_AC = [[6, 1], [10, 2], [14, 3]];
const ordinal = n => `${n}${["th", "st", "nd", "rd"][(n % 100 > 10 && n % 100 < 14) ? 0 : Math.min(n % 10, 4) % 4] || "th"}`;

/* ------------------------------------------------------------------ */
/*  Calculation                                                       */
/* ------------------------------------------------------------------ */

const classItem = actor => actor?.items?.find(i => i.type === "class" && i.system.identifier === CLASS_ID) ?? null;
const subclassItem = actor => actor?.items?.find(i => i.type === "subclass" && i.system.classIdentifier === CLASS_ID) ?? null;

/** Fruit types sealed in a weapon entry, as type keys. */
function weaponTypes(w, twinAllowed) {
  const out = [];
  if (FRUIT_TYPES[w?.type]) out.push(w.type);
  if (twinAllowed && w?.kind === "weapon" && w?.twin && FRUIT_TYPES[w?.type2]) out.push(w.type2);
  return out;
}
const familiesOf = types => [...new Set(types.map(t => FRUIT_TYPES[t].family))];

/** Every Devilforged value for an actor. */
/**
 * Extra max HP for every Bloodline Beast, from the trainer's features: an Active Effect on the trainer
 * (or one of their items) with key flags.ueop-devilforged.beastHpBonus, mode Add, and a number or a
 * formula such as "@prof" or "2 * @abilities.int.mod".
 */
let bonusDepth = 0;   // getRollData adds Devilforged data, which asks for this bonus again: don't loop
function beastHpBonus(actor) {
  const raw = actor.getFlag?.(MOD, "beastHpBonus");
  if (raw === undefined || raw === null || raw === "") return 0;
  if (Number.isFinite(Number(raw))) return Math.round(Number(raw));
  if (bonusDepth) return 0;   // asked from inside the roll data being built for this formula
  bonusDepth++;
  try {
    const formula = Roll.replaceFormulaData(String(raw), actor.getRollData(), { missing: 0 });
    return Math.round(Number(Roll.safeEval(formula)) || 0);
  } catch { return 0; }
  finally { bonusDepth--; }
}

export function devilforgedData(actor) {
  const cls = classItem(actor);
  const sub = subclassItem(actor);
  const level = Number(cls?.system.levels) || 0;
  const charLevel = Number(actor.system.details?.level) || level;
  const prof = Number(actor.system.attributes?.prof) || 0;
  const int = Number(actor.system.abilities?.int?.mod) || 0;
  const subId = sub?.system.identifier ?? "";
  const flags = actor.flags?.[MOD] ?? {};
  const twin = subId === "devil-blade";

  const weapons = Object.entries(flags.weapons ?? {})
    .filter(([, w]) => w && typeof w === "object")
    .map(([id, w]) => {
      const types = weaponTypes(w, twin);
      const fams = familiesOf(types);
      const slots = twin && w.kind === "weapon" && w.twin ? 2 : 1;
      const mods = (w.mods ?? []).filter(k => ARSENAL_MODS[k]);
      const evo = (mods.includes("evolution") ? 1 : 0) + (mods.includes("evolution2") ? 1 : 0);
      const rank = ZOAN_RARITY[w.rarity]?.rank;
      const star = w.kind === "star";
      const elementHP = (BEAST_ELEMENTS[w.element]?.hp ?? 0) + (w.mastery === "unholy" ? BEAST_ELEMENTS[w.element2]?.hp ?? 0 : 0);
      const hpBonus = star ? beastHpBonus(actor) : 0;
      const hpTarget = star ? Math.max(2 * (Number(actor.system.abilities?.int?.mod) || 0) + 5 * level + elementHP + (MASTERIES[w.mastery]?.hp ?? 0) + hpBonus, 1) : 0;
      const beastHP = star && w.beastActor ? beastDocs(w).bloodline?.system?.attributes?.hp : null;
      const hpMax = beastHP ? Number(beastHP.max) || hpTarget : hpTarget;
      const hp = beastHP ? Math.max(Number(beastHP.value) || 0, 0)
        : star ? (w.hp === null || w.hp === undefined || w.hp === "" ? hpMax : Math.min(Math.max(Number(w.hp) || 0, 0), hpMax)) : 0;
      const status = star ? (STAR_STATUS[w.status] ? w.status : "stored") : "";
      return { id, ...w, types, families: fams, slots, mods: star ? [] : mods, evolution: star ? 0 : evo, star, hpTarget, hpBonus, hpMax, hp, status,
        effectiveRarity: rank === undefined ? "" : ZOAN_RARITY[RARITY_BY_RANK[Math.min(rank + evo, 4)]].label,
        sort: Number(w.sort) || 0 };
    })
    .sort((a, b) => a.sort - b.sort || (a.name ?? "").localeCompare(b.name ?? ""));

  const active = weapons.find(w => w.id === flags.active && !w.star) ?? null;
  const activeFamilies = active?.families ?? [];
  const pCharges = byLevel(PARAMECIA_CHARGES, charLevel);
  const lCharges = byLevel(LOGIA_CHARGES, charLevel);
  const chargesMax = Math.max(activeFamilies.includes("logia") ? lCharges : 0, activeFamilies.includes("paramecia") ? pCharges : 0)
    + (Number(flags.chargesBonus) || 0);
  const stored = flags.charges;
  const charges = stored === null || stored === undefined || stored === "" || !Number.isFinite(Number(stored))
    ? chargesMax : Math.min(Math.max(Number(stored), 0), chargesMax);
  const logia = byLevel(LOGIA_SPELLS, level) || [0, 0, 0];

  return {
    isDevilforged: !!cls, cls, sub, subId, subName: sub?.name ?? "", level, charLevel, prof, int,
    dc: 8 + prof + int, attack: prof + int,
    maxInfused: byLevel(INFUSED, level) + (subId === "no-mi-trainer" && level >= 3 ? 1 : 0),
    usedSlots: weapons.reduce((n, w) => n + w.slots, 0),
    summoned: weapons.filter(w => w.star && w.status === "summoned").length,
    summonLimit: level >= 10 ? 2 : 1,
    modPoints: byLevel(MOD_POINTS, level), zoanLimit: zoanLimit(level),
    weapons, active, chargesMax, charges, pCharges, lCharges,
    logia: { cantrips: logia[0], spells: logia[1], maxLevel: logia[2] },
    logiaDice: level >= 11 ? 2 : 1,
    blastDice: byLevel(BLAST_DICE, level),
    calibration: flags.calibration ?? {},
    systems: (flags.systems ?? []).filter(k => WEAPON_SYSTEMS[k]),
    systemCount: byLevel(MECH_SYSTEMS, level),
    leapAC: byLevel(LEAP_AC, level),
    copied: flags.copied ?? "",
    twin
  };
}

/* ------------------------------------------------------------------ */
/*  Settings, roll data, consumption type, rests                      */
/* ------------------------------------------------------------------ */

Hooks.once("init", () => {
  game.settings.register(ID, "showTab", {
    name: "Show the Devilforged tab",
    hint: "Only on characters with Devilforged levels (default), or on every character.",
    scope: "world", config: true, type: String, default: "class",
    choices: { class: "Characters with Devilforged levels", all: "Every character" },
    onChange: () => Object.values(ui.windows ?? {}).forEach(w => w.document?.documentName === "Actor" && w.render(false))
  });

  const types = CONFIG.DND5E?.activityConsumptionTypes;
  if (types && !(CONSUME in types)) {
    types[CONSUME] = {
      label: "Devilforged Infusion Charges",
      /** @this {ConsumptionTargetData} */
      async consume(config, updates) {
        const cost = (await this.resolveCost({ config, delta: { keyPath: CHARGES_PATH }, rolls: updates.rolls })).total;
        const pending = updates.actor?.[CHARGES_PATH];
        const current = Number.isFinite(pending) ? pending : devilforgedData(this.actor).charges;
        if (cost > current) {
          const Err = globalThis.dnd5e?.dataModels?.activity?.ConsumptionError ?? Error;
          throw new Err(`${this.item?.name ?? "This"} needs ${cost} Infusion Charge${cost === 1 ? "" : "s"}; ${this.actor?.name} has ${current}.`);
        }
        updates.actor ??= {};
        updates.actor[CHARGES_PATH] = Math.max(current - cost, 0);
      },
      /** @this {ConsumptionTargetData} */
      consumptionLabels(config) {
        const hint = typeof this._resolveHintCost === "function" ? this._resolveHintCost(config) : null;
        const cost = hint?.cost ?? this.value ?? "?";
        const simplified = Number(hint?.simplifiedCost ?? this.value) || 0;
        const current = devilforgedData(this.actor).charges;
        return { label: "Spend Infusion Charges", hint: `Spend ${cost} of ${current} Infusion Charge${current === 1 ? "" : "s"}.`, warn: simplified > current };
      }
    };
  }
});

Hooks.once("setup", () => {
  function addData(actor, data) {
    if (!data || typeof data !== "object") return data;
    try {
      let source = actor;
      if (actor?.type === "npc") {
        const owner = actor.getFlag?.(MOD, "bloodline")?.owner;
        source = owner ? docSync(owner) : null;
      }
      if (source?.type !== "character" || !classItem(source)) return data;
      const d = devilforgedData(source);
      data.dfg = { dc: d.dc, attack: d.attack, level: d.level, charges: d.charges, chargesMax: d.chargesMax, blastDice: d.blastDice };
    } catch (err) {
      console.error(`${MOD} | could not add Devilforged roll data`, err);
    }
    return data;
  }
  extendRollData(addData);
  addApi({ devilforgedData, refillCharges });
});

async function refillCharges(actor) {
  return actor.update({ [CHARGES_PATH]: null });
}

/** Infusion Charges come back on a short or long rest. */
Hooks.on("dnd5e.preRestCompleted", (actor, result, config) => {
  if (actor?.type !== "character" || !classItem(actor)) return;
  const long = result?.longRest || result?.type === "long" || config?.type === "long";
  const update = { [CHARGES_PATH]: null };
  // No Mi Stars: Second Chance and element features recharge; a long rest also heals the beasts.
  for (const w of devilforgedData(actor).weapons.filter(x => x.star)) {
    const base = `flags.${MOD}.weapons.${w.id}`;
    if (w.secondUsed) update[`${base}.secondUsed`] = false;
    const recharge = [BEAST_ELEMENTS[w.element]?.recharge, w.mastery === "unholy" ? BEAST_ELEMENTS[w.element2]?.recharge : null];
    if (w.elementUsed && (long || !recharge.includes("lr"))) update[`${base}.elementUsed`] = false;
    if (long) {
      update[`${base}.hp`] = null;
      if (w.status === "red") update[`${base}.status`] = "stored";
      const beast = beastDocs(w).bloodline;
      if (beast?.isOwner) beast.update({ "system.attributes.hp.value": beast.system.attributes.hp.max });
    }
  }
  if (result?.updateData) Object.assign(result.updateData, update);
  else actor.update(update);
});

/** Devil's Bounty: using it refills every charge. */
Hooks.on("dnd5e.postUseActivity", activity => {
  const item = activity?.item;
  if (item?.getFlag?.(MOD, "feature") !== "devils-bounty" || !item.actor?.isOwner) return;
  refillCharges(item.actor).then(() => ui.notifications?.info(`${item.actor.name} regains all Infusion Charges.`));
});

/* ------------------------------------------------------------------ */
/*  Tab HTML                                                          */
/* ------------------------------------------------------------------ */

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const signed = n => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);
const opts = (entries, selected, blank = "Choose…") =>
  (blank === null ? "" : `<option value="">${blank}</option>`)
  + entries.map(([k, label, disabled]) => `<option value="${esc(k)}" ${k === selected ? "selected" : ""} ${disabled ? "disabled" : ""}>${esc(label)}</option>`).join("");

const uiState = new Map();
function stateFor(actor) {
  let s = uiState.get(actor.uuid);
  if (!s) uiState.set(actor.uuid, s = { open: new Set(), closed: new Set(), active: false });
  return s;
}

function stat(value, label, tip, extra = "") {
  return `<div class="dfg-stat ${extra}" data-tooltip="${esc(tip)}"><span class="dfg-value">${value}</span><span class="dfg-label">${label}</span></div>`;
}

function headerHTML(d, editable) {
  const dis = editable ? "" : "disabled";
  const chargeTip = d.active
    ? `${d.active.families.map(f => FAMILY_LABEL[f]).join(" / ") || "No fruit type"} weapon at character level ${d.charLevel}. `
      + `Paramecia ${d.pCharges}, Logia ${d.lCharges}, Zoan 0. Refills on a short or long rest.`
    : "Set an active infused weapon: the charge pool depends on its fruit type.";
  const sub = d.subName ? `<span class="dfg-sub">${esc(d.subName)}</span>`
    : (d.level >= 3 ? `<span class="dfg-sub dfg-warn">No Devilsmith chosen</span>` : "");
  return `
  <header class="dfg-header">
    <div class="dfg-title">
      <h2>Devilforged <span class="dfg-lvl">${d.level ? ordinal(d.level) + " level" : "— no class levels"}</span></h2>
      ${sub}
    </div>
    <div class="dfg-stats">
      <div class="dfg-stat dfg-charges" data-tooltip="${esc(chargeTip)}">
        <span class="dfg-value">
          <input type="number" data-dfg-field="charges" value="${d.charges}" min="0" max="${d.chargesMax}" step="1" ${dis || (d.chargesMax ? "" : "disabled")}>
          <span class="dfg-sep">/</span><span class="dfg-max">${d.chargesMax}</span>
          ${editable && d.chargesMax ? `<a class="dfg-icon" data-dfg-action="refill" data-tooltip="Refill (short or long rest)"><i class="fa-solid fa-rotate-left"></i></a>` : ""}
        </span>
        <span class="dfg-label">Infusion Charges</span>
      </div>
      ${stat(d.dc, "Save DC", `8 + proficiency (${d.prof}) + INT (${d.int})`)}
      ${stat(signed(d.attack), "Attack", `Proficiency (${d.prof}) + INT (${d.int})`)}
      ${stat(`${d.usedSlots}/${d.maxInfused}`, "Infused", "Infused items maintained / maximum (a Twin Devil Blade counts as two)", d.usedSlots > d.maxInfused ? "dfg-over" : "")}
      ${d.modPoints ? stat(d.modPoints, "Mod Points", "Arsenal Modification Points per infused weapon") : ""}
    </div>
  </header>`;
}

function propsList(w, d) {
  const out = [];
  if (w.kind === "shield") {
    for (const f of w.families) for (const p of SHIELD_PROPS[f] ?? []) out.push(p);
  } else if (w.kind === "armor") {
    out.push(...ARMOR_PROPS);
  } else if (w.kind === "vessel") {
    out.push(...VESSEL_PROPS);
  } else {
    for (const t of w.types) for (const p of FRUIT_TYPES[t].props) out.push(p);
  }
  // Infused Arsenal + Green Blood Infusion, by family
  if (["weapon", "ranged", "shield", "armor"].includes(w.kind)) {
    if (w.families.includes("zoan")) out.push(["Zoan Armament", "Use INT for attack and damage; once per turn + INT damage on a hit."]);
    if (w.families.includes("paramecia")) out.push(["Paramecia Armament", "Use INT for attack and damage; an action Infusion Property as a bonus action (prof per long rest)."]);
    if (w.families.includes("logia")) out.push(["Logia Armament", `Spell range +½; Devil Fruit spell attacks deal +${d.logiaDice} damage die.`]);
    if (d.level >= 3 && w.families.includes("zoan")) out.push(["Green Blood: Release the Beast", "Bonus action: the weapon becomes the Zoan beast and acts after you (1/long rest)."]);
    if (d.level >= 3 && w.families.includes("logia")) out.push(["Green Blood: Logia Spells", `${d.logia.cantrips} cantrips, ${d.logia.spells} Logia spells up to ${ordinal(d.logia.maxLevel)} level.`]);
  }
  const seen = new Set();
  return out.filter(([k]) => !seen.has(k) && seen.add(k));
}

function warnings(w, d) {
  const out = [];
  const kind = KINDS[w.kind];
  if (kind?.families && w.families.some(f => !kind.families.includes(f))) out.push(`${kind.label} can only hold ${kind.families.map(f => FAMILY_LABEL[f]).join(" or ")} fruits.`);
  if (w.families.includes("zoan") && ZOAN_RARITY[w.rarity] && ZOAN_RARITY[w.rarity].rank > d.zoanLimit) {
    out.push(`A ${ZOAN_RARITY[w.rarity].label} Zoan is above your limit (${ZOAN_RARITY[RARITY_BY_RANK[d.zoanLimit]].label}${d.zoanLimit === 1 ? " or lower" : ""}).`);
  }
  const used = w.mods.length;
  if (used > d.modPoints) out.push(`${used} Arsenal Modifications installed, but each weapon has ${d.modPoints} point${d.modPoints === 1 ? "" : "s"}.`);
  return out;
}

function weaponCard(w, d, actor, editable) {
  const dis = editable ? "" : "disabled";
  const isActive = d.active?.id === w.id;
  const item = w.itemId ? actor.items.get(w.itemId) : null;
  const kinds = Object.entries(KINDS).filter(([k, v]) => k !== "star" && (!v.subclass || v.subclass === d.subId || k === w.kind))
    .map(([k, v]) => [k, v.label]);
  const typeOpts = Object.entries(FRUIT_TYPES).filter(([, t]) => !KINDS[w.kind]?.families || KINDS[w.kind].families.includes(t.family) || t === FRUIT_TYPES[w.type])
    .map(([k, t]) => [k, t.label]);
  const hasZoan = w.families.includes("zoan");
  const needsElement = w.families.includes("logia") || w.types.some(t => FRUIT_TYPES[t].element);
  const needsEffect = w.types.some(t => FRUIT_TYPES[t].effect) && !["shield", "armor", "vessel"].includes(w.kind);
  const greenBlood = d.level >= 3 && w.families.includes("paramecia");
  const field = (key, label, value, ph = "", wide = false) => `
      <label class="dfg-field ${wide ? "dfg-wide" : ""}"><span>${label}</span>
        <input type="text" data-dfg-weapon="${w.id}" data-key="${key}" value="${esc(value)}" placeholder="${esc(ph)}" ${dis}></label>`;

  // Arsenal Modifications
  let mods = "";
  if (d.modPoints) {
    const items = Object.entries(ARSENAL_MODS).map(([k, m]) => {
      const on = w.mods.includes(k);
      const eligible = m.families.some(f => w.families.includes(f)) && (!m.requires || w.mods.includes(m.requires));
      const full = !on && w.mods.length >= d.modPoints;
      const off = !editable || (!on && (!eligible || full));
      return `<label class="dfg-mod ${on ? "on" : ""} ${eligible ? "" : "dfg-ineligible"}" data-tooltip="${esc(m.text + (eligible ? "" : ` Requires: ${m.families.map(f => FAMILY_LABEL[f]).join(" or ")}${m.requires ? " and " + ARSENAL_MODS[m.requires].label : ""}.`))}">
        <input type="checkbox" data-dfg-mod="${k}" data-weapon="${w.id}" ${on ? "checked" : ""} ${off ? "disabled" : ""}> ${m.label}</label>`;
    }).join("");
    mods = `<div class="dfg-block"><div class="dfg-block-title">Arsenal Modifications <span class="dfg-count ${w.mods.length > d.modPoints ? "dfg-over" : ""}">${w.mods.length}/${d.modPoints}</span></div>
      <div class="dfg-mods">${items}</div></div>`;
  }

  // Devil Gunner Range Configuration
  let config = "";
  if (d.subId === "devil-gunner" && w.kind === "ranged") {
    const taken = new Set(d.weapons.filter(o => o.id !== w.id && o.kind === "ranged").map(o => o.config).filter(Boolean));
    const tier = d.level >= 14 ? 2 : d.level >= 10 ? 1 : 0;
    const c = RANGE_CONFIGS[w.config];
    const desc = c ? c.text.slice(0, tier + 1).map((t, i) => `<li>${i === 1 ? "<strong>Improved:</strong> " : ""}${esc(t)}</li>`).join("") : "";
    config = `<div class="dfg-block"><div class="dfg-block-title">Range Configuration</div>
      <select data-dfg-weapon="${w.id}" data-key="config" ${dis}>${opts(Object.entries(RANGE_CONFIGS).map(([k, v]) => [k, v.label + (taken.has(k) ? " (on another weapon)" : ""), taken.has(k)]), w.config ?? "", "None")}</select>
      ${desc ? `<ul class="dfg-config-text">${desc}</ul>` : ""}</div>`;
  }

  const warn = warnings(w, d).map(t => `<li><i class="fa-solid fa-triangle-exclamation"></i> ${esc(t)}</li>`).join("");
  const calib = d.calibration.weapon === w.id && CALIBRATIONS[d.calibration.type];
  const props = propsList(w, d);
  const open = !stateFor(actor).closed.has(w.id);

  return `
  <article class="dfg-card ${isActive ? "dfg-active" : ""}" data-weapon-id="${w.id}">
    <header class="dfg-card-head">
      ${editable ? `<a class="dfg-grip" draggable="true" data-tooltip="Drag to move"><i class="fa-solid fa-grip-vertical"></i></a>` : ""}
      <a class="dfg-active-toggle" data-dfg-action="activate" data-tooltip="${isActive ? "Active infused weapon" : "Make this the active infused weapon (Devil Swap)"}">
        <i class="${isActive ? "fa-solid" : "fa-regular"} fa-circle-dot"></i></a>
      <div class="dfg-link ${item ? "" : "empty"}" data-dfg-drop="${w.id}" data-tooltip="${item ? "Open the linked item" : "Drop the weapon or item here to link it"}">
        ${item ? `<img src="${esc(item.img)}" alt="" data-dfg-action="open-item">` : `<i class="fa-solid ${KINDS[w.kind]?.icon ?? "fa-sword"}"></i>`}
      </div>
      <input type="text" class="dfg-card-name" data-dfg-weapon="${w.id}" data-key="name" value="${esc(w.name ?? "")}" placeholder="${esc(item?.name ?? "Infused item name")}" ${dis}>
      ${calib ? `<span class="dfg-tag" data-tooltip="${esc(calib.text)}"><i class="fa-solid fa-sliders"></i> ${calib.label}</span>` : ""}
      ${w.slots > 1 ? `<span class="dfg-tag" data-tooltip="Counts as two infused weapons">Twin</span>` : ""}
      <a class="dfg-icon" data-dfg-action="toggle-card" data-tooltip="${open ? "Collapse" : "Expand"}"><i class="fa-solid fa-chevron-${open ? "up" : "down"}"></i></a>
      ${editable ? `<a class="dfg-icon" data-dfg-action="remove-weapon" data-tooltip="Remove infusion"><i class="fa-solid fa-trash"></i></a>` : ""}
    </header>
    <div class="dfg-card-body" ${open ? "" : "hidden"}>
      <div class="dfg-fields">
        <label class="dfg-field"><span>Item</span><select data-dfg-weapon="${w.id}" data-key="kind" ${dis}>${opts(kinds, w.kind ?? "weapon", null)}</select></label>
        ${field("fruit", "Devil Fruit", w.fruit ?? "", "e.g. Gomu Gomu no Mi")}
        <label class="dfg-field"><span>Fruit type</span><select data-dfg-weapon="${w.id}" data-key="type" ${dis}>${opts(typeOpts, w.type ?? "")}</select></label>
        ${hasZoan ? `<label class="dfg-field"><span>Zoan rarity</span><select data-dfg-weapon="${w.id}" data-key="rarity" ${dis}>${opts(Object.entries(ZOAN_RARITY).map(([k, r]) => [k, r.label]), w.rarity ?? "")}</select></label>` : ""}
        ${hasZoan && w.evolution ? `<div class="dfg-field"><span>Counts as</span><b>${esc(w.effectiveRarity)}</b></div>` : ""}
        ${d.twin && w.kind === "weapon" ? `<label class="dfg-field dfg-check"><input type="checkbox" data-dfg-weapon="${w.id}" data-key="twin" ${w.twin ? "checked" : ""} ${dis}> Twin Devil Blade</label>` : ""}
        ${d.twin && w.kind === "weapon" && w.twin ? field("fruit2", "Second fruit", w.fruit2 ?? "") + `<label class="dfg-field"><span>Second type</span><select data-dfg-weapon="${w.id}" data-key="type2" ${dis}>${opts(Object.entries(FRUIT_TYPES).map(([k, t]) => [k, t.label]), w.type2 ?? "")}</select></label>` : ""}
        ${needsElement ? field("element", "Elemental damage", w.element ?? "", "e.g. fire") : ""}
        ${needsEffect ? field("effect", "Fruit effect / substance", w.effect ?? "", "Feature chosen from the fruit's stat sheet", true) : ""}
        ${greenBlood ? field("greenBlood", d.level >= 11 ? "Green Blood features (2)" : "Green Blood feature", w.greenBlood ?? "", "Extra Paramecia feature(s)", true) : ""}
        ${field("notes", "Notes", w.notes ?? "", "", true)}
      </div>
      ${warn ? `<ul class="dfg-warnings">${warn}</ul>` : ""}
      ${(() => {
        const plan = infusionPlan(w, d, actor, item);
        if (plan) return `<div class="dfg-applied"><i class="fa-solid fa-wand-magic-sparkles"></i> <span><b>Applied to ${esc(item.name)}:</b> ${esc(plan.summary.join(", "))}.
          <span class="dfg-hint">Once-per-turn and situational effects aren't automatic.</span></span></div>`;
        if (["weapon", "ranged"].includes(w.kind) && w.types.length && !item) return `<div class="dfg-applied dfg-hint"><i class="fa-solid fa-link"></i> Drop the weapon from the inventory onto the icon above to apply this infusion to its rolls.</div>`;
        return "";
      })()}
      ${w.families.includes("zoan") ? statBlockHTML(w, d, editable) : ""}
      ${props.length ? `<div class="dfg-block"><div class="dfg-block-title">Infusion Properties</div><dl class="dfg-props">${props.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl></div>` : ""}
      ${config}
      ${mods}
    </div>
  </article>`;
}

/** No Mi Trainer: a No Mi Star and its Bloodline Beast. */
function starCard(w, d, actor, editable) {
  const dis = editable ? "" : "disabled";
  const { source, bloodline } = beastDocs(w);
  const beast = bloodline ?? source;
  const open = !stateFor(actor).closed.has(w.id);
  const el = BEAST_ELEMENTS[w.element];
  const el2 = w.mastery === "unholy" ? BEAST_ELEMENTS[w.element2] : null;
  const select = (key, label, table, value, blank = "Choose…") => `
      <label class="dfg-field"><span>${label}</span><select data-dfg-weapon="${w.id}" data-key="${key}" ${dis}>${opts(Object.entries(table).map(([k, v]) => [k, v.label ?? v]), value ?? "", blank)}</select></label>`;
  const field = (key, label, value, ph = "") => `
      <label class="dfg-field"><span>${label}</span><input type="text" data-dfg-weapon="${w.id}" data-key="${key}" value="${esc(value)}" placeholder="${esc(ph)}" ${dis}></label>`;

  const warn = [];
  if (ZOAN_RARITY[w.rarity] && ZOAN_RARITY[w.rarity].rank > d.zoanLimit) {
    warn.push(`A ${ZOAN_RARITY[w.rarity].label} Zoan is above your limit (${ZOAN_RARITY[RARITY_BY_RANK[d.zoanLimit]].label}${d.zoanLimit === 1 ? " or lower" : ""}).`);
  }
  if (w.type && FRUIT_TYPES[w.type]?.family !== "zoan") warn.push("A No Mi Star can only hold a Zoan Devil Fruit.");

  const elementInfo = e => e ? `<dt>${esc(e.label)} element</dt><dd>${esc(e.boost)}${e.resist ? `; resists ${esc(e.resist)}` : ""}${e.vuln ? `; vulnerable to ${esc(e.vuln)}` : ""}.
      <b>${esc(e.feature)}:</b> ${esc(e.text)}${e.recharge ? ` <i>(recharges on a ${e.recharge === "lr" ? "long" : "short or long"} rest)</i>` : ""}</dd>` : "";
  const info = [elementInfo(el), elementInfo(el2),
    d.level >= 6 && ENHANCEMENTS[w.enhancement] ? `<dt>${ENHANCEMENTS[w.enhancement].label}</dt><dd>${esc(ENHANCEMENTS[w.enhancement].text)}</dd>` : "",
    d.level >= 10 && BEAST_UPGRADES[w.upgrade] ? `<dt>${BEAST_UPGRADES[w.upgrade].label}</dt><dd>${esc(BEAST_UPGRADES[w.upgrade].text)}</dd>` : "",
    d.level >= 14 && MASTERIES[w.mastery] ? `<dt>${MASTERIES[w.mastery].label}</dt><dd>${esc(MASTERIES[w.mastery].text)}</dd>` : ""].join("");

  const usedBoxes = [
    (el?.recharge || el2?.recharge) ? `<label class="dfg-field dfg-check" data-tooltip="${esc([el, el2].filter(e => e?.recharge).map(e => e.feature).join(" / "))} used"><input type="checkbox" data-dfg-weapon="${w.id}" data-key="elementUsed" ${w.elementUsed ? "checked" : ""} ${dis}> Element feature used</label>` : "",
    d.level >= 6 && w.enhancement === "second" ? `<label class="dfg-field dfg-check"><input type="checkbox" data-dfg-weapon="${w.id}" data-key="secondUsed" ${w.secondUsed ? "checked" : ""} ${dis}> Second Chance used</label>` : ""
  ].join("");

  const canSummon = w.status !== "summoned" && w.status !== "red";
  const statusBtn = !editable ? "" : w.status === "summoned"
    ? `<button type="button" class="dfg-btn" data-dfg-action="recall" data-tooltip="Bonus action: back into its No Mi Star"><i class="fa-solid fa-star"></i> Recall</button>`
    : w.status === "red"
      ? `<button type="button" class="dfg-btn" data-dfg-action="restore" data-tooltip="Healed, or 1d8 hours passed"><i class="fa-solid fa-heart"></i> Star restored</button>`
      : `<button type="button" class="dfg-btn" data-dfg-action="summon" data-tooltip="Action: appears within 30 ft${d.summoned >= d.summonLimit ? ". Recalls your current beast" : ""}"><i class="fa-solid fa-paw"></i> Summon</button>`;

  return `
  <article class="dfg-card dfg-star dfg-star-${w.status}" data-weapon-id="${w.id}">
    <header class="dfg-card-head">
      ${editable ? `<a class="dfg-grip" draggable="true" data-tooltip="Drag to move"><i class="fa-solid fa-grip-vertical"></i></a>` : ""}
      <i class="fa-solid fa-star dfg-star-icon" data-tooltip="${esc(STAR_STATUS[w.status])}"></i>
      <div class="dfg-link ${beast ? "" : "empty"}" data-dfg-actor-drop="${w.id}" ${beast ? `data-dfg-action="beast-open" data-uuid="${beast.uuid}"` : ""} data-tooltip="${beast ? "Open the beast's sheet" : "Drag the Zoan creature's stat block here"}">
        ${beast ? `<img src="${esc(beast.img)}" alt="">` : `<i class="fa-solid fa-paw"></i>`}
      </div>
      <input type="text" class="dfg-card-name" data-dfg-weapon="${w.id}" data-key="name" value="${esc(w.name ?? "")}" placeholder="${esc(beast?.name ?? "Beast's given name")}" ${dis}>
      <span class="dfg-tag dfg-status">${esc(STAR_STATUS[w.status])}</span>
      <div class="dfg-hp" data-tooltip="${bloodline ? `${esc(bloodline.name)}'s hit points. ` : ""}2 × INT + 5 × Devilforged level${el?.hp ? ` + ${el.hp} (${el.label})` : ""}${MASTERIES[w.mastery]?.hp ? ` + ${MASTERIES[w.mastery].hp} (Perfected Guardian)` : ""}${w.hpBonus ? ` ${w.hpBonus > 0 ? "+" : "−"} ${Math.abs(w.hpBonus)} (your features)` : ""}${bloodline && Number(bloodline.system.attributes?.hp?.max) !== Number(bloodline._source?.system?.attributes?.hp?.max) ? `, plus effects on ${esc(bloodline.name)}` : ""}">
        <i class="fa-solid fa-heart"></i>
        <input type="number" data-dfg-weapon="${w.id}" data-key="hp" value="${w.hp}" min="0" max="${w.hpMax}" ${dis}><span>/${w.hpMax}</span>
      </div>
      ${statusBtn}
      <a class="dfg-icon" data-dfg-action="toggle-card" data-tooltip="${open ? "Collapse" : "Expand"}"><i class="fa-solid fa-chevron-${open ? "up" : "down"}"></i></a>
      ${editable ? `<a class="dfg-icon" data-dfg-action="remove-weapon" data-tooltip="Remove this No Mi Star"><i class="fa-solid fa-trash"></i></a>` : ""}
    </header>
    <div class="dfg-card-body" ${open ? "" : "hidden"}>
      <div class="dfg-fields">
        ${field("fruit", "Zoan fruit / creature", w.fruit ?? "", "e.g. Tiger")}
        ${select("rarity", "Zoan rarity", ZOAN_RARITY, w.rarity)}
        ${select("element", "Beast's element", BEAST_ELEMENTS, w.element)}
        ${d.level >= 14 && w.mastery === "unholy" ? select("element2", "Second element", BEAST_ELEMENTS, w.element2) : ""}
        ${d.level >= 6 ? select("enhancement", "Combat Efficiency", ENHANCEMENTS, w.enhancement) : ""}
        ${d.level >= 10 ? select("upgrade", "Twin Beast upgrade", BEAST_UPGRADES, w.upgrade) : ""}
        ${d.level >= 14 ? select("mastery", "Supreme Mastery", MASTERIES, w.mastery) : ""}
        ${usedBoxes}
        <label class="dfg-field dfg-wide"><span>Notes</span><input type="text" data-dfg-weapon="${w.id}" data-key="notes" value="${esc(w.notes ?? "")}" ${dis}></label>
      </div>
      ${warn.length ? `<ul class="dfg-warnings">${warn.map(t => `<li><i class="fa-solid fa-triangle-exclamation"></i> ${esc(t)}</li>`).join("")}</ul>` : ""}
      ${statBlockHTML(w, d, editable)}
      <div class="dfg-block"><div class="dfg-block-title">Bloodline Beast rules</div><dl class="dfg-props">
        <dt>Stat block</dt><dd>AC, speed, abilities, senses, features and actions of the Zoan creature; your proficiency bonus (+${d.prof}); ${d.level} Hit Dice (d8). Saves against its features use your DC ${d.dc}.</dd>
        <dt>In combat</dt><dd>Shares your initiative. Takes the Dodge action unless you command it with a bonus action. Zoan scaling for its attacks.</dd>
        ${info}
      </dl></div>
    </div>
  </article>`;
}

function calibrationHTML(d, editable) {
  if (d.level < 2) return "";
  const dis = editable ? "" : "disabled";
  const c = CALIBRATIONS[d.calibration.type];
  return `
  <div class="dfg-row dfg-calibration">
    <span class="dfg-row-title" data-tooltip="Chosen when you finish a short or long rest; only while you wield that weapon."><i class="fa-solid fa-sliders"></i> Field Calibration</span>
    <select data-dfg-field="calibration.weapon" ${dis}>${opts(d.weapons.filter(w => !w.star).map(w => [w.id, w.name || actorItemName(w) || "Unnamed infusion"]), d.calibration.weapon ?? "", "No weapon")}</select>
    <select data-dfg-field="calibration.type" ${dis}>${opts(Object.entries(CALIBRATIONS).map(([k, v]) => [k, v.label]), d.calibration.type ?? "", "No calibration")}</select>
    <span class="dfg-row-text">${c ? esc(c.text) : ""}</span>
  </div>`;
}
let currentActor = null;
const actorItemName = w => (w.itemId && currentActor?.items.get(w.itemId)?.name) || "";

function subclassHTML(d, actor, editable) {
  const dis = editable ? "" : "disabled";
  const rows = [];
  switch (d.subId) {
    case "bestial-klabautermann":
      rows.push(stat(d.dc, "Figurehead AC", "Equals your Devilforged save DC"),
        stat(2 * d.level, "Figurehead HP", "Twice your Devilforged level"),
        stat(d.level >= 10 ? 5 * d.level : "—", "Hybrid Hull THP", "Five times your Devilforged level (10th level, 1/long rest)"),
        stat(d.level >= 10 ? "50 ft" : "25 ft", "Vessel walk", "Hybrid Hull Form raises it to 50 ft"));
      break;
    case "devil-blade":
      rows.push(stat("+1", "AC (Hell's Duelist)", "While wielding a melee weapon infused with at least one Devil Fruit"),
        stat(d.prof, d.level >= 6 ? "Dual Strike uses" : "—", "Dual Lineage Strike: proficiency bonus per short or long rest"));
      break;
    case "devil-bulwark":
      rows.push(stat(`${d.blastDice}d10`, "Elemental Blast", "Logia shield: ranged Devilforged attack, 60 ft"),
        stat(d.leapAC ? `+${d.leapAC}` : "—", "Shield AC bonus", "Defenders Leap: extra AC from your infused shield"),
        stat(d.prof, "Stance uses", "Bulwark Stance: proficiency bonus per long rest"),
        stat(d.level >= 10 ? 2 * d.level : "—", "Stance THP", "Improved Bulwark Stance: double your Devilforged level"));
      break;
    case "devil-gunner": {
      const tier = d.level >= 14 ? "Enhanced (prof/long rest)" : d.level >= 10 ? "Improved" : "Base";
      const used = d.weapons.filter(w => w.kind === "ranged" && w.config).map(w => `${RANGE_CONFIGS[w.config].label} → ${esc(w.name || actorItemName(w) || "unnamed")}`);
      rows.push(stat(tier, "Configurations", "Range Configuration tier for your level"),
        `<div class="dfg-row-text dfg-grow">${used.length ? used.join(" · ") : "Add a ranged weapon infusion and pick its Range Configuration."}</div>`);
      break;
    }
    case "mechadevil": {
      const blast = `${d.blastDice}d10 + ${d.int}`;
      rows.push(stat(blast, "Elemental Blast", "Mechadevil Mark 1: ranged spell attack, 60 ft"),
        stat(d.level >= 14 ? "120 ft" : d.level >= 10 ? "60 ft" : "30 ft", "Fly speed", "From Mechadevil Mark 1, 3 and 4"));
      break;
    }
    case "no-mi-trainer": {
      const bond = actor.items.find(i => i.getFlag(MOD, "feature") === "trainers-bond");
      const max = Number(bond?.system.uses?.max) || 0;
      const bondUses = max ? `${bond.system.uses.value ?? max - (Number(bond.system.uses.spent) || 0)}/${max}` : "—";
      rows.push(stat(`${d.summoned}/${d.summonLimit}`, "Beasts out", d.summonLimit > 1 ? "Twin Beast Command: two beasts from different stars" : "One Bloodline Beast at a time"),
        stat(d.weapons.filter(w => w.star).length, "No Mi Stars", "Each counts against your maximum infusions (Infusion Specialist adds one slot)"),
        stat(2 * d.int + 5 * d.level + beastHpBonus(actor), "Beast base HP", `2 × INT + 5 × Devilforged level${beastHpBonus(actor) ? ` + ${beastHpBonus(actor)} from your features` : ""}, before element bonuses`),
        stat(d.dc, "Beast save DC", "Saves against your beasts' features use your Devilforged save DC"),
        `<div class="dfg-stat" data-tooltip="Trainer's Bond: proficiency bonus per long rest">
          <span class="dfg-value">${bondUses}${bond ? ` <a class="dfg-icon" data-dfg-action="use" data-item-id="${bond.id}" data-tooltip="Command with Trainer's Bond"><i class="fa-solid fa-dice-d20"></i></a>` : ""}</span>
          <span class="dfg-label">Trainer's Bond</span></div>`);
      const commands = `<div class="dfg-block"><div class="dfg-block-title">Trainer's Bond commands <span class="dfg-hint">bonus action, until the end of the beast's turn</span></div><dl class="dfg-props">
        <dt>Aggressive</dt><dd>+${d.prof} to its first damage roll.</dd>
        <dt>Defensive</dt><dd>${d.level} temporary hit points.</dd>
        <dt>Swift</dt><dd>+10 ft speed; no opportunity attacks during that move.</dd>
        <dt>Focused</dt><dd>+${Math.floor(d.prof / 2)} to its first attack roll.</dd></dl></div>`;
      return `<section class="dfg-section"><h3 class="dfg-section-title">${esc(d.subName)}
        ${editable ? `<a class="dfg-add" data-dfg-action="add-star" data-tooltip="Create a No Mi Star (counts as an infusion)"><i class="fa-solid fa-star"></i> New No Mi Star</a>` : ""}</h3>
        <div class="dfg-stats dfg-sub-stats">${rows.join("")}</div>${commands}</section>`;
    }
    default:
      return d.level >= 3 ? `<section class="dfg-section"><p class="dfg-hint">Choose a Devilsmith style by dropping one onto the sheet, or level up with the class to pick it.</p></section>` : "";
  }

  let systems = "";
  if (d.subId === "mechadevil" && d.level >= 6) {
    const owned = new Map(actor.items.filter(i => i.getFlag(MOD, "weaponSystem")).map(i => [i.getFlag(MOD, "weaponSystem"), i]));
    systems = `<div class="dfg-block"><div class="dfg-block-title">Weapon Systems <span class="dfg-count ${d.systems.length > d.systemCount ? "dfg-over" : ""}">${d.systems.length}/${d.systemCount}</span>
      <span class="dfg-hint">chosen after a long rest</span></div><div class="dfg-systems">
      ${Object.entries(WEAPON_SYSTEMS).map(([k, label]) => {
        const on = d.systems.includes(k);
        const item = owned.get(k);
        const uses = item?.system.uses?.max ? `${item.system.uses.value ?? 0}/${item.system.uses.max}` : "";
        return `<div class="dfg-system ${on ? "on" : ""}">
          <label><input type="checkbox" data-dfg-system="${k}" ${on ? "checked" : ""} ${!editable || (!on && d.systems.length >= d.systemCount) ? "disabled" : ""}> ${label}</label>
          ${item ? `<span class="dfg-uses">${uses}</span><a class="dfg-icon" data-dfg-action="use" data-item-id="${item.id}" data-tooltip="Activate"><i class="fa-solid fa-dice-d20"></i></a>`
            : `<span class="dfg-hint" data-tooltip="Drag it from the Devilforged compendium (Mechadevil Weapon Systems) onto the sheet">not on sheet</span>`}
        </div>`;
      }).join("")}</div></div>`;
  }
  return `<section class="dfg-section"><h3 class="dfg-section-title">${esc(d.subName)}</h3><div class="dfg-stats dfg-sub-stats">${rows.join("")}</div>${systems}</section>`;
}

function lineageHTML(d, editable) {
  if (d.level < 12) return "";
  return `<div class="dfg-row">
    <span class="dfg-row-title" data-tooltip="Reaction, 1 per short or long rest. Stored until the end of your next turn; damage, range and area halved."><i class="fa-solid fa-eye"></i> Lineage Imitation</span>
    <input type="text" class="dfg-grow" data-dfg-field="copied" value="${esc(d.copied)}" placeholder="Copied Devil Fruit feature" ${editable ? "" : "disabled"}>
    ${editable && d.copied ? `<a class="dfg-icon" data-dfg-action="clear-copied" data-tooltip="Clear"><i class="fa-solid fa-xmark"></i></a>` : ""}
  </div>`;
}

/** Devilforged features on the actor, sorted by level. */
function featureItems(actor) {
  return actor.items.filter(i => i.getFlag(MOD, "feature") && !i.getFlag(MOD, "weaponSystem"))
    .sort((a, b) => (a.getFlag(MOD, "level") ?? 0) - (b.getFlag(MOD, "level") ?? 0) || a.name.localeCompare(b.name));
}

function featuresHTML(actor, editable) {
  const state = stateFor(actor);
  const feats = featureItems(actor);
  if (!feats.length) return `<section class="dfg-section"><h3 class="dfg-section-title">Features</h3>
    <p class="dfg-hint">No Devilforged features yet. Drag the Devilforged class from the compendium onto the sheet.</p></section>`;
  const rows = feats.map(item => {
    const max = Number(item.system.uses?.max) || 0;
    const value = max ? (item.system.uses.value ?? max - (Number(item.system.uses.spent) || 0)) : null;
    const act = item.system.activities?.size ?? item.system.activities?.contents?.length ?? 0;
    const open = state.open.has(item.id);
    const lvl = item.getFlag(MOD, "level");
    const sub = item.getFlag(MOD, "subclass");
    return `<li class="dfg-feat" data-item-id="${item.id}">
      <div class="dfg-feat-row">
        <img src="${esc(item.img)}" alt="" ${act ? `data-dfg-action="use" data-item-id="${item.id}" data-tooltip="Use"` : ""} class="${act ? "dfg-usable" : ""}">
        <a class="dfg-feat-name" data-dfg-action="expand">${esc(item.name)}</a>
        <span class="dfg-feat-lvl">${lvl ? ordinal(lvl) : ""}${sub ? ` · ${esc(SUBCLASSES[sub] ?? "")}` : ""}</span>
        <span class="dfg-feat-uses">${max ? `<input type="number" class="dfg-uses-input" value="${value}" min="0" max="${max}" ${editable ? "" : "disabled"}><span>/${max}</span>` : ""}</span>
        <span class="dfg-feat-recovery">${max ? esc(item.labels?.recovery ?? "") : ""}</span>
        <a class="dfg-icon" data-dfg-action="edit" data-tooltip="Edit"><i class="fa-solid fa-pen-to-square"></i></a>
      </div>
      <div class="dfg-feat-desc" ${open ? "" : "hidden"}></div>
    </li>`;
  }).join("");
  const limited = feats.filter(i => Number(i.system.uses?.max)).length;
  return `<section class="dfg-section"><h3 class="dfg-section-title">Features <span class="dfg-count">${feats.length}</span>
    ${limited ? `<span class="dfg-hint">${limited} with limited uses</span>` : ""}</h3><ol class="dfg-feats">${rows}</ol></section>`;
}

const KIND_ORDER = ["weapon", "ranged", "shield", "armor", "vessel", "star"];
const KIND_GROUP = { weapon: "Melee weapons", ranged: "Ranged weapons", shield: "Shields", armor: "Mechadevil Armor", vessel: "Zoan Vessel", star: "No Mi Stars" };

/** Infused item cards, grouped by kind or in the player's own order. */
function cardsHTML(d, actor, editable, grouped) {
  const card = w => (w.star ? starCard(w, d, actor, editable) : weaponCard(w, d, actor, editable));
  if (!d.weapons.length) return `<p class="dfg-hint">No infused items yet. Use <b>Infuse</b> to add one, then drop the weapon from your inventory onto its icon.</p>`;
  if (!grouped) return `<div class="dfg-cards" data-dfg-group="all">${d.weapons.map(card).join("")}</div>`;
  return KIND_ORDER.map(kind => {
    const list = d.weapons.filter(w => (KINDS[w.kind] ? w.kind : "weapon") === kind);
    if (!list.length) return "";
    return `<div class="dfg-group"><div class="dfg-group-title">${KIND_GROUP[kind]} <span class="dfg-count">${list.length}</span></div>
      <div class="dfg-cards" data-dfg-group="${kind}">${list.map(card).join("")}</div></div>`;
  }).join("");
}

function tabHTML(actor, editable, { tidy = false } = {}) {
  currentActor = actor;
  const d = devilforgedData(actor);
  const full = d.usedSlots >= d.maxInfused;
  const grouped = actor.getFlag(MOD, "order") !== "custom";
  return `
  <div class="dfg-root ${tidy ? "dfg-tidy" : ""}">
    ${headerHTML(d, editable)}
    ${!d.isDevilforged ? `<p class="dfg-hint">This character has no Devilforged levels. Drag the Devilforged class from the “Devilforged (UEOP)” compendium onto the sheet.</p>` : ""}
    <section class="dfg-section">
      <h3 class="dfg-section-title">Infused Arsenal
        <span class="dfg-hint">Zoan limit: ${ZOAN_RARITY[RARITY_BY_RANK[d.zoanLimit]].label}${d.zoanLimit === 1 ? " or lower" : d.zoanLimit === 4 ? " or Legendary" : ""}</span>
        ${d.weapons.length > 1 ? `<a class="dfg-order" data-dfg-action="toggle-order" data-tooltip="${grouped ? "Sorted by type. Click for your own order" : "Your own order. Click to sort by type"}"><i class="fa-solid ${grouped ? "fa-layer-group" : "fa-arrow-down-short-wide"}"></i> ${grouped ? "By type" : "Custom order"}</a>` : ""}
        ${editable ? `<a class="dfg-add ${full ? "dfg-full" : ""}" data-dfg-action="add-weapon" data-tooltip="${full ? "You're at your maximum; adding one means another loses its infusion" : "Add an infusion"}"><i class="fa-solid fa-plus"></i> Infuse</a>` : ""}
      </h3>
      ${calibrationHTML(d, editable)}
      ${lineageHTML(d, editable)}
      ${cardsHTML(d, actor, editable, grouped)}
    </section>
    ${subclassHTML(d, actor, editable)}
    ${featuresHTML(actor, editable)}
  </div>`;
}

function safeTabHTML(actor, editable, options) {
  try {
    return tabHTML(actor, editable, options);
  } catch (err) {
    console.error(`${MOD} | could not draw the Devilforged tab`, err);
    return `<div class="dfg-root ${options?.tidy ? "dfg-tidy" : ""}"><div class="dfg-error"><strong>The Devilforged tab couldn't be drawn.</strong>
      <p>${esc(err?.message ?? err)}</p><p class="dfg-hint">Details are in the browser console (F12).</p></div></div>`;
  }
}

/* ------------------------------------------------------------------ */
/*  Tab behaviour                                                     */
/* ------------------------------------------------------------------ */

const newId = () => foundry.utils.randomID(8);

async function linkDropped(event, actor, weaponId) {
  let data;
  try { data = JSON.parse(event.dataTransfer.getData("text/plain")); } catch { return; }
  if (data?.type !== "Item") return;
  let item = data.uuid ? await fromUuid(data.uuid) : null;
  if (!item) return;
  if (item.parent !== actor) {
    const [created] = await actor.createEmbeddedDocuments("Item", [item.toObject()]);
    item = created;
  }
  const update = { [`flags.${MOD}.weapons.${weaponId}.itemId`]: item.id };
  const w = actor.getFlag(MOD, "weapons")?.[weaponId];
  if (!w?.name) update[`flags.${MOD}.weapons.${weaponId}.name`] = item.name;
  if (!w?.kind || w.kind === "weapon") {
    const ranged = item.system?.type?.value?.endsWith?.("R") || item.system?.actionType === "rwak";
    const shield = item.system?.type?.value === "shield";
    const heavy = item.system?.type?.value === "heavy";
    const d = devilforgedData(actor);
    if (ranged && d.subId === "devil-gunner") update[`flags.${MOD}.weapons.${weaponId}.kind`] = "ranged";
    if (shield && d.subId === "devil-bulwark") update[`flags.${MOD}.weapons.${weaponId}.kind`] = "shield";
    if (heavy && d.subId === "mechadevil") update[`flags.${MOD}.weapons.${weaponId}.kind`] = "armor";
  }
  await actor.update(update);
}

/* ------------------------------------------------------------------ */
/*  Applying infusions to the linked weapon                           */
/*    A dnd5e enchantment on the weapon carries the parts of its      */
/*    Infusion Properties that are always on (not once-per-turn ones).*/
/* ------------------------------------------------------------------ */

const DIE_STEPS = [4, 6, 8, 10, 12];
/** Always-on weapon bonuses per fruit type: +attack/damage, damage die steps, +1d6 element, extra reach. */
const TYPE_WEAPON = {
  body: { bonus: 2, die: 1 }, env: { bonus: 1 }, substance: { bonus: 1 }, specialP: {},
  zoan: { bonus: 2, die: 1 }, gas: { element: 1, reach: 10 }, liquid: { element: 1 }, solid: { element: 1 }, specialL: { element: 1 }
};

function damageTypeKey(text) {
  const t = String(text ?? "").trim().toLowerCase();
  if (!t) return null;
  const types = CONFIG.DND5E?.damageTypes ?? {};
  if (t in types) return t;
  for (const [k, v] of Object.entries(types)) if (game.i18n.localize(v.label ?? v).toLowerCase() === t) return k;
  return null;
}

/** What the infusion does to its linked weapon, as enchantment changes plus a readable summary. */
function infusionPlan(w, d, actor, item) {
  if (!item || item.type !== "weapon" || !["weapon", "ranged"].includes(w.kind) || !w.types.length) return null;
  const M = CONST.ACTIVE_EFFECT_MODES;
  const changes = [{ key: "system.properties", mode: M.ADD, value: "mgc" }];
  const summary = ["magical"];
  let bonus = 0, steps = 0, dice = 0, reach = 0, flatDmg = 0, atk = 0;
  for (const t of w.types) {
    const x = TYPE_WEAPON[t] ?? {};
    bonus += x.bonus ?? 0; steps += x.die ?? 0; dice += x.element ?? 0; reach += x.reach ?? 0;
  }
  if (w.mods.includes("accuracy")) bonus += 1;
  if (w.mods.includes("material")) steps += 1;
  const calibrated = d.calibration.weapon === w.id && d.calibration.type === "control";
  if (calibrated) atk += 1;

  if (bonus) { changes.push({ key: "system.magicalBonus", mode: M.ADD, value: String(bonus) }); summary.push(`+${bonus} attack and damage`); }
  if (atk) { changes.push({ key: "activities[attack].attack.bonus", mode: M.ADD, value: `+${atk}` }); summary.push(`+${atk} attack (Control Calibration)`); }
  if (steps) {
    const base = Number(item._source.system.damage?.base?.denomination) || 0;
    const idx = DIE_STEPS.indexOf(base);
    if (idx >= 0) {
      const to = Math.min(idx + steps, DIE_STEPS.length - 1);
      flatDmg += 2 * (idx + steps - to);   // Material Modification on a d12: +2 damage instead
      if (to !== idx) { changes.push({ key: "system.damage.base.denomination", mode: M.OVERRIDE, value: String(DIE_STEPS[to]) }); summary.push(`d${base} → d${DIE_STEPS[to]}`); }
    }
  }
  if (flatDmg) { changes.push({ key: "system.damage.base.bonus", mode: M.ADD, value: `+${flatDmg}` }); summary.push(`+${flatDmg} damage`); }
  if (dice) {
    const type = damageTypeKey(w.element);
    changes.push({ key: "activities[attack].damage.parts", mode: M.ADD, value: JSON.stringify({ number: dice, denomination: 6, types: type ? [type] : [] }) });
    summary.push(`+${dice}d6 ${type ? game.i18n.localize(CONFIG.DND5E.damageTypes[type]?.label ?? type).toLowerCase() : "elemental (set its type)"}`);
  }
  if (reach && w.kind === "weapon") {
    const baseReach = Number(item._source.system.range?.reach) || (item.system.properties?.has?.("rch") ? 10 : 5);
    changes.push({ key: "system.range.reach", mode: M.OVERRIDE, value: String(baseReach + reach) });
    summary.push(`reach ${baseReach + reach} ft`);
  }
  // Zoan / Paramecia Armament: Intelligence instead of Strength or Dexterity, when it's better.
  if (w.families.some(f => f === "zoan" || f === "paramecia")) {
    const ab = actor.system.abilities ?? {};
    const usual = Math.max(ab.str?.mod ?? -5, item.system.properties?.has?.("fin") || w.kind === "ranged" ? ab.dex?.mod ?? -5 : -5);
    if ((ab.int?.mod ?? -5) >= usual) { changes.push({ key: "activities[attack].attack.ability", mode: M.OVERRIDE, value: "int" }); summary.push("uses INT"); }
  }
  return { changes, summary };
}

const INFUSION_FLAG = "infusion";
let syncing = new Set();
const syncAgain = new Set();   // characters whose tab or scores changed while their sync was running
/** Make each linked weapon's infusion enchantment match the tab. */
async function syncInfusions(actor) {
  if (!actor?.isOwner || actor.type !== "character") return;
  if (syncing.has(actor.uuid)) { syncAgain.add(actor.uuid); return; }
  syncing.add(actor.uuid);
  try {
    const d = devilforgedData(actor);
    const wanted = new Map();
    if (d.isDevilforged) {
      for (const w of d.weapons) {
        const item = w.itemId ? actor.items.get(w.itemId) : null;
        const plan = infusionPlan(w, d, actor, item);
        if (plan) wanted.set(item.id, { w, plan, sig: JSON.stringify(plan.changes) });
      }
    }
    const origin = actor.items.find(i => i.getFlag(MOD, "feature") === "infuse-devil-fruit")?.uuid ?? d.cls?.uuid ?? actor.uuid;
    for (const item of actor.items) {
      const mine = item.effects.filter(e => e.getFlag(MOD, INFUSION_FLAG));
      const want = wanted.get(item.id);
      if (want && mine.length === 1 && mine[0].getFlag(MOD, INFUSION_FLAG) === want.sig) continue;
      if (mine.length) await item.deleteEmbeddedDocuments("ActiveEffect", mine.map(e => e.id));
      if (!want) continue;
      const label = want.w.types.map(t => FRUIT_TYPES[t].label).join(" + ");
      await item.createEmbeddedDocuments("ActiveEffect", [{
        name: `Devil Fruit Infusion (${label})`, type: "enchantment", origin, img: "icons/svg/aura.svg", disabled: false,
        description: `<p>${esc(want.w.fruit || "Devil Fruit")}: ${esc(want.plan.summary.join(", "))}.</p><p><em>Managed by the Devilforged tab; edit the infusion there.</em></p>`,
        changes: want.plan.changes, flags: { [MOD]: { [INFUSION_FLAG]: want.sig } }
      }]);
    }
  } catch (err) {
    console.error(`${MOD} | could not apply infusions for ${actor.name}`, err);
  } finally {
    syncing.delete(actor.uuid);
    if (syncAgain.delete(actor.uuid)) syncInfusions(actor);
  }
}

Hooks.on("updateActor", (actor, changes) => {
  if (actor.type === "character" && foundry.utils.hasProperty(changes, "system.abilities")) refreshBeasts(actor);
});
Hooks.on("updateItem", item => {
  if (item.parent?.type === "character" && item.type === "class" && item.system.identifier === CLASS_ID) refreshBeasts(item.parent);
});
Hooks.once("ready", async () => {
  if (!game.user.isGM) return;
  for (const b of game.actors.filter(a => a.getFlag(MOD, "bloodline"))) {
    const n = await applyBeastDCs(b);
    if (n) console.log(`${MOD} | ${b.name}: ${n} saving throw(s) now use the trainer's Devilforged DC`);
  }
});
Hooks.on("updateActor", (actor, changes, options, userId) => {
  if (userId !== game.user.id) return;
  if (foundry.utils.hasProperty(changes, `flags.${MOD}`) || foundry.utils.hasProperty(changes, "system.abilities")) syncInfusions(actor);
});
Hooks.on("updateItem", (item, changes, options, userId) => {
  if (userId !== game.user.id || !item.parent || item.type !== "class") return;
  if (item.system.identifier === CLASS_ID) syncInfusions(item.parent);
});
Hooks.once("ready", () => {
  if (game.users.activeGM?.isSelf === false || !game.user.isGM) return;
  for (const a of game.actors.filter(a => a.type === "character" && a.flags?.[MOD]?.weapons)) syncInfusions(a);
});

/* Effects and items can change a character's totals without an actor update: beasts and weapons follow those too. */

const beastNumbers = new Map();   // character uuid -> the save DC and attack its beasts were last prepared with
function currentNumbers(actor) {
  if (!classItem(actor)) return "";
  const d = devilforgedData(actor);
  return `${d.dc}/${d.attack}`;
}
Hooks.once("ready", () => {
  for (const a of game.actors.filter(a => a.type === "character")) beastNumbers.set(a.uuid, currentNumbers(a));
});
Hooks.on("createActor", actor => {
  if (actor.type === "character") beastNumbers.set(actor.uuid, currentNumbers(actor));
});

const followUps = new Map();   // character uuid -> { mine }, waiting for the timer below
/** Foundry recalculates the character only after these events' hooks, so look at the totals a moment later. */
function followTotals(actor, userId) {
  if (actor?.type !== "character") return;
  const uuid = actor.uuid;
  const mine = userId === game.user.id;
  const waiting = followUps.get(uuid);
  if (waiting) { waiting.mine ||= mine; return; }
  const entry = { mine };
  followUps.set(uuid, entry);
  setTimeout(() => {
    followUps.delete(uuid);
    if (entry.mine) syncInfusions(actor);
    if (beastNumbers.get(uuid) !== currentNumbers(actor)) refreshBeasts(actor);
  }, 50);
}
// The user id is the last argument of each of these hooks.
for (const h of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) Hooks.on(h, (effect, ...args) => {
  if (effect.getFlag(MOD, INFUSION_FLAG)) return;   // written by syncInfusions: don't loop
  followTotals(effect.parent instanceof Item ? effect.parent.parent : effect.parent, args.at(-1));
});
for (const h of ["createItem", "updateItem", "deleteItem"]) Hooks.on(h, (item, ...args) => followTotals(item.parent, args.at(-1)));

/* ------------------------------------------------------------------ */
/*  Stat blocks and Bloodline Beasts                                  */
/*    Any Zoan card can link a creature stat block (an Actor).        */
/*    No Mi Stars build a Bloodline Beast actor from it, which        */
/*    Summon puts on the open map and Recall takes off every map.     */
/* ------------------------------------------------------------------ */

/** Mechanical parts of each Beast's Element, applied as an Active Effect on the Bloodline Beast. */
const BPS = ["bludgeoning", "piercing", "slashing"];
const ELEMENT_FX = {
  clay: { con: 1, dr: ["slashing"], nonmagical: true }, darkness: { con: 2, dmg: 2, dv: BPS },
  fire: { str: 1, dmg: 1, dr: ["fire"] }, gas: { dr: BPS, nonmagical: true }, glass: { ac: 3, dv: ["bludgeoning"] },
  ice: { str: 1, dr: ["cold"] }, light: { dex: 1, atk: 1, dr: ["radiant"] }, lightning: { dex: 1, walk: 10, dr: ["lightning"] },
  magma: { str: 1, atk: 1, dmg: 1, dr: ["fire"] }, sand: { dex: 1, dr: ["fire"], dv: ["cold"] }, smoke: { dr: BPS, nonmagical: true },
  snow: { con: 1, dr: ["cold"] }, soot: { con: 1, fly: true, dr: ["fire"] }, swamp: { str: 1, dr: ["necrotic"] }, tree: { con: 2, dv: ["fire"] }
};
const ABILS = ["str", "dex", "con", "int", "wis", "cha"];
/** Element features that force a saving throw. */
const ELEMENT_SAVES = {
  darkness: { ability: "str", range: 15 }, gas: { ability: "con", radius: 15 },
  light: { ability: "dex", radius: 20 }, tree: { ability: "str", range: 10 }
};

/**
 * Every saving throw a Bloodline Beast forces uses its trainer's Devilforged save DC
 * (8 + proficiency + INT), through @dfg.dc so it follows the trainer's INT and level.
 */
async function applyBeastDCs(beast) {
  if (!beast?.isOwner) return 0;
  let n = 0;
  // Its spellcasting: spell save DC = your Devilforged DC, spell attacks = your Devilforged attack (prof + INT).
  const key = beast.system.attributes?.spellcasting || "int";
  const want = {
    "system.bonuses.spell.dc": `@dfg.dc - 8 - @prof - @abilities.${key}.mod`,
    "system.bonuses.msak.attack": `@dfg.attack - @prof - @abilities.${key}.mod`,
    "system.bonuses.rsak.attack": `@dfg.attack - @prof - @abilities.${key}.mod`
  };
  const actorUpdate = {};
  if (!beast.system.attributes?.spellcasting) actorUpdate["system.attributes.spellcasting"] = key;
  for (const [path, value] of Object.entries(want)) if (foundry.utils.getProperty(beast._source, path) !== value) actorUpdate[path] = value;
  if (Object.keys(actorUpdate).length) { await beast.update(actorUpdate); n++; }
  for (const item of beast.items) {
    const update = {};
    for (const a of item.system.activities ?? []) {
      const dc = a.type === "save" ? a.save?.dc : null;
      if (dc && !(dc.calculation === "" && dc.formula === "@dfg.dc")) {
        update[`system.activities.${a.id}.save.dc`] = { calculation: "", formula: "@dfg.dc" };
        n++;
      }
      // Spell attacks the stat block wrote with a flat bonus (e.g. "+12") use the spellcasting attack instead.
      if (a.type === "attack" && a.attack?.type?.classification === "spell" && a.attack.flat) {
        update[`system.activities.${a.id}.attack.flat`] = false;
        update[`system.activities.${a.id}.attack.bonus`] = "";
        update[`system.activities.${a.id}.attack.ability`] = "spellcasting";
        n++;
      }
    }
    if (Object.keys(update).length) await item.update(update);
  }
  return n;
}

/**
 * A Bloodline Beast's spell attack rolls show the trainer's Devilforged attack as one number
 * ("1d20 + 11") instead of the beast's modifier, proficiency and the correcting bonus.
 */
Hooks.on("dnd5e.postBuildAttackRollConfig", (process, config) => {
  const activity = process?.subject;
  const beast = activity?.actor;
  if (activity?.attack?.type?.classification !== "spell" || !beast?.getFlag?.(MOD, "bloodline") || !Array.isArray(config?.parts)) return;
  const attack = config.data?.dfg?.attack;
  if (!Number.isFinite(attack)) return;
  const replaced = new Set(["@mod", "@prof", "@actorBonus"]);
  config.parts = [String(attack), ...config.parts.filter(p => !replaced.has(p))];
});

/** Re-prepare a trainer's Bloodline Beasts so their DCs follow the trainer's INT and level. */
function refreshBeasts(owner) {
  beastNumbers.set(owner.uuid, currentNumbers(owner));
  for (const b of game.actors.filter(a => a.getFlag(MOD, "bloodline")?.owner === owner.uuid)) {
    b.reset();
    if (b.sheet?.rendered) b.sheet.render(false);
  }
}
/** Lowest CR that gives a proficiency bonus (the beast uses yours). */
const crForProf = prof => Math.max((prof - 2) * 4 + 1, 0);

const docSync = uuid => { try { return uuid ? fromUuidSync(uuid) : null; } catch { return null; } };
/** The linked stat block and, for a No Mi Star, the Bloodline Beast built from it. */
function beastDocs(w) {
  const source = docSync(w.beastUuid);
  const bloodline = docSync(w.beastActor);
  return { source, bloodline: bloodline?.system ? bloodline : null };
}

function statBlockHTML(w, d, editable) {
  const { source, bloodline } = beastDocs(w);
  const doc = bloodline ?? source;
  const title = w.star ? "Bloodline Beast" : "Beast stat block";
  if (!doc) {
    return `<div class="dfg-block"><div class="dfg-block-title">${title}</div>
      <div class="dfg-statdrop" data-dfg-actor-drop="${w.id}"><i class="fa-solid fa-paw"></i>
        Drag the ${w.star ? "Zoan creature's" : "beast's"} stat block here: a creature from the Actors sidebar or a compendium.</div></div>`;
  }
  const s = doc.system;
  const full = !!s?.abilities;
  const move = full ? Object.entries(s.attributes?.movement ?? {})
    .filter(([k, v]) => ["walk", "burrow", "climb", "fly", "swim"].includes(k) && Number(v) > 0)
    .map(([k, v]) => (k === "walk" ? `${v} ft` : `${k} ${v} ft`)).join(", ") : "";
  const abil = full ? ABILS.map(k => `<div class="dfg-abil"><b>${k.toUpperCase()}</b><span>${s.abilities[k]?.value ?? "—"} (${signed(s.abilities[k]?.mod ?? 0)})</span></div>`).join("") : "";
  const canRoll = !!bloodline?.isOwner || (!!doc.isOwner && !doc.pack && !w.star);
  const actions = full ? doc.items.filter(i => (i.system.activities?.size ?? 0) > 0 && ["weapon", "feat", "spell"].includes(i.type)) : [];
  const actionsHTML = actions.length ? `<div class="dfg-beast-actions">${actions.slice(0, 16).map(i =>
    `<a class="dfg-beast-action ${canRoll ? "" : "disabled"}" ${canRoll ? `data-dfg-action="beast-use" data-uuid="${i.uuid}"` : ""} data-tooltip="${esc(canRoll ? `Use ${i.name}` : w.star ? "Create the Bloodline Beast to roll its actions" : "Only the creature's owner can roll this")}">
      <img src="${esc(i.img)}" alt=""> ${esc(i.name)}</a>`).join("")}</div>` : "";

  let build = "";
  if (w.star && editable && source) {
    // The creature's base max HP (before its own effects), so an HP-raising effect on it doesn't flag it.
    const baseMax = Number(bloodline?._source?.system?.attributes?.hp?.max ?? bloodline?.system.attributes?.hp?.max);
    const stale = bloodline && baseMax !== w.hpTarget;
    build = bloodline
      ? `<button type="button" class="dfg-btn ${stale ? "dfg-attn" : ""}" data-dfg-action="beast-build" data-tooltip="${stale ? `Max HP should be ${w.hpTarget} now. ` : ""}Re-apply HP, proficiency, element and upgrades from this card"><i class="fa-solid fa-rotate"></i> Rebuild beast</button>`
      : `<button type="button" class="dfg-btn dfg-attn" data-dfg-action="beast-build" data-tooltip="Makes a creature you own from this stat block, with ${w.hpTarget} HP, your proficiency bonus and the element applied. Summon then puts it on the map."><i class="fa-solid fa-paw"></i> Create Bloodline Beast</button>`;
  }
  const sub = bloodline
    ? `Bloodline Beast from <a data-dfg-action="beast-open" data-uuid="${esc(source?.uuid ?? "")}">${esc(source?.name ?? "stat block")}</a>`
    : `${esc(doc.pack ? "Compendium" : "Actors sidebar")}${w.star ? " · not built yet" : ""}`;
  return `<div class="dfg-block"><div class="dfg-block-title">${title}</div>
    <div class="dfg-statblock" data-dfg-actor-drop="${w.id}">
      <div class="dfg-statblock-head">
        <img src="${esc(doc.img)}" alt="" data-dfg-action="beast-open" data-uuid="${doc.uuid}" data-tooltip="Open sheet">
        <div class="dfg-statblock-name"><a data-dfg-action="beast-open" data-uuid="${doc.uuid}">${esc(doc.name)}</a><span class="dfg-hint">${sub}</span></div>
        ${build}
        ${editable ? `<a class="dfg-icon" data-dfg-action="beast-unlink" data-tooltip="Unlink this stat block${bloodline ? " (the Bloodline Beast creature is kept)" : ""}"><i class="fa-solid fa-link-slash"></i></a>` : ""}
      </div>
      ${full ? `<div class="dfg-statline">
        <span><b>AC</b> ${s.attributes?.ac?.value ?? "—"}</span>
        <span><b>HP</b> ${s.attributes?.hp?.value ?? "—"}/${s.attributes?.hp?.max ?? "—"}</span>
        <span><b>Speed</b> ${esc(move || "—")}</span>
        <span><b>CR</b> ${esc(s.details?.cr ?? "—")}</span>
        <span><b>Size</b> ${esc(CONFIG.DND5E?.actorSizes?.[s.traits?.size]?.label ?? s.traits?.size ?? "—")}</span></div>
        <div class="dfg-abils">${abil}</div>` : `<p class="dfg-hint">Open the compendium entry to see its stats.</p>`}
      ${actionsHTML}
      ${editable && (bloodline || (!doc.pack && doc.isOwner && !w.star)) ? `<p class="dfg-hint dfg-drop-hint"><i class="fa-solid fa-hand-pointer"></i> Drop spells, features or weapons here to give them to ${esc(doc.name)}.</p>` : ""}
    </div></div>`;
}

/** Active Effects and feature items for a Bloodline Beast, from the star's choices. */
function bloodlineExtras(w, d) {
  const ADD = CONST.ACTIVE_EFFECT_MODES.ADD, UP = CONST.ACTIVE_EFFECT_MODES.UPGRADE;
  const flags = { [MOD]: { bloodline: true } };
  const effects = [], items = [];
  const feat = (name, html, recharge, save) => {
    const activities = {};
    if (save) {
      const id = foundry.utils.randomID();
      activities[id] = { _id: id, type: "save", name: "", activation: { type: save.activation ?? "action" },
        consumption: { targets: recharge ? [{ type: "itemUses", value: "1", target: "" }] : [] },
        save: { ability: [save.ability], dc: { calculation: "", formula: "@dfg.dc" } },
        damage: { onSave: "none", parts: [] },
        ...(save.range ? { range: { value: String(save.range), units: "ft" } } : {}),
        ...(save.radius ? { target: { template: { type: "radius", size: String(save.radius), units: "ft" }, affects: { type: "creature" }, prompt: true } } : {}) };
    }
    items.push({ name, type: "feat", img: "icons/svg/paw.svg", flags,
      system: { description: { value: html }, type: { value: "monster" }, activities,
        ...(recharge ? { uses: { max: "1", spent: 0, recovery: [{ period: recharge, type: "recoverAll" }] } } : {}) } });
  };
  const elements = [w.element, w.mastery === "unholy" && d.level >= 14 ? w.element2 : null].filter(k => BEAST_ELEMENTS[k]);
  for (const key of elements) {
    const e = BEAST_ELEMENTS[key], fx = ELEMENT_FX[key] ?? {};
    const changes = [];
    for (const a of ABILS) if (fx[a]) changes.push({ key: `system.abilities.${a}.value`, mode: ADD, value: String(fx[a]) });
    if (fx.ac) changes.push({ key: "system.attributes.ac.bonus", mode: ADD, value: `+${fx.ac}` });
    if (fx.walk) changes.push({ key: "system.attributes.movement.walk", mode: ADD, value: String(fx.walk) });
    if (fx.fly) changes.push({ key: "system.attributes.movement.fly", mode: UP, value: String(w._walk ?? 30) });
    for (const t of ["mwak", "rwak"]) {
      if (fx.atk) changes.push({ key: `system.bonuses.${t}.attack`, mode: ADD, value: `+${fx.atk}` });
      if (fx.dmg) changes.push({ key: `system.bonuses.${t}.damage`, mode: ADD, value: `+${fx.dmg}` });
    }
    for (const t of fx.dr ?? []) changes.push({ key: "system.traits.dr.value", mode: ADD, value: t });
    if (fx.nonmagical) changes.push({ key: "system.traits.dr.bypasses", mode: ADD, value: "mgc" });
    for (const t of fx.dv ?? []) changes.push({ key: "system.traits.dv.value", mode: ADD, value: t });
    effects.push({ name: `Beast's Element: ${e.label}`, img: "icons/svg/aura.svg", changes, transfer: false, disabled: false, flags,
      description: `<p>${esc(e.boost)}${e.resist ? `. Resistance: ${esc(e.resist)}` : ""}${e.vuln ? `. Vulnerability: ${esc(e.vuln)}` : ""}.</p>` });
    feat(`${e.feature} (${e.label})`, `<p>${esc(e.text)}</p><p><em>Beast's Element: ${esc(e.label)}. ${esc(e.boost)}.</em></p>`, e.recharge, ELEMENT_SAVES[key]);
  }
  if (d.level >= 6 && ENHANCEMENTS[w.enhancement]) {
    const x = ENHANCEMENTS[w.enhancement];
    if (w.enhancement === "reflexes") effects.push({ name: "Heightened Reflexes", img: "icons/svg/upgrade.svg", transfer: false, flags,
      changes: [{ key: "system.attributes.ac.bonus", mode: ADD, value: "+2" }, { key: "system.abilities.dex.bonuses.save", mode: ADD, value: "+2" }] });
    feat(x.label, `<p>${esc(x.text)}</p><p><em>Enhanced Combat Efficiency. Saves use your Devilforged save DC.</em></p>`, x.recharge,
      w.enhancement === "might" ? { ability: "str", activation: "special" } : null);
  }
  if (d.level >= 10 && BEAST_UPGRADES[w.upgrade]) feat(BEAST_UPGRADES[w.upgrade].label, `<p>${esc(BEAST_UPGRADES[w.upgrade].text)}</p><p><em>Twin Beast Command upgrade.</em></p>`);
  if (d.level >= 14 && MASTERIES[w.mastery]) feat(MASTERIES[w.mastery].label, `<p>${esc(MASTERIES[w.mastery].text)}</p><p><em>Supreme Combat Mastery.</em></p>`);
  return { effects, items };
}

/** Create (or rebuild) the Bloodline Beast creature for a No Mi Star. */
async function buildBloodlineBeast(actor, wid) {
  const d = devilforgedData(actor);
  const w = d.weapons.find(x => x.id === wid);
  const source = w?.beastUuid ? await fromUuid(w.beastUuid) : null;
  if (!source) return ui.notifications.warn("Drag the Zoan creature's stat block onto the star first.");
  const name = w.name || source.name;
  const data = source.toObject();
  w._walk = Number(data.system?.attributes?.movement?.walk) || 30;
  const { effects, items } = bloodlineExtras(w, d);
  const system = foundry.utils.mergeObject(data.system, {
    "attributes.hp": { value: w.hpTarget, max: w.hpTarget, formula: `${d.level}d8` },
    "details.cr": crForProf(d.prof)
  }, { inplace: false });
  const owners = Object.fromEntries(Object.entries(actor.ownership).filter(([k]) => k !== "default"));
  const existing = w.beastActor ? await fromUuid(w.beastActor) : null;
  try {
    if (existing) {
      await existing.update({ name, system, "prototypeToken.name": name });
      await existing.deleteEmbeddedDocuments("ActiveEffect", existing.effects.filter(e => e.getFlag(MOD, "bloodline")).map(e => e.id));
      await existing.deleteEmbeddedDocuments("Item", existing.items.filter(i => i.getFlag(MOD, "bloodline")).map(i => i.id));
      if (effects.length) await existing.createEmbeddedDocuments("ActiveEffect", effects);
      if (items.length) await existing.createEmbeddedDocuments("Item", items);
      await actor.update({ [`flags.${MOD}.weapons.${wid}.hp`]: null });
      await applyBeastDCs(existing);
      return ui.notifications.info(`${name} rebuilt. Its saves use your DC ${d.dc} and its spell attacks your +${d.attack}.`);
    }
    let folder = game.folders.find(f => f.type === "Actor" && f.name === "Bloodline Beasts")?.id ?? null;
    if (!folder && game.user.isGM) folder = (await Folder.create({ name: "Bloodline Beasts", type: "Actor", color: "#5a2a2a" }))?.id ?? null;
    delete data._id; delete data._stats; delete data.sort;
    const beast = await Actor.implementation.create({
      ...data, name, folder, system, ownership: { default: 0, ...owners },
      effects: [...(data.effects ?? []), ...effects], items: [...(data.items ?? []), ...items],
      prototypeToken: { ...(data.prototypeToken ?? {}), name, actorLink: true, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY },
      flags: { ...(data.flags ?? {}), [MOD]: { bloodline: { owner: actor.uuid, star: wid } } }
    });
    await applyBeastDCs(beast);
    await actor.update({ [`flags.${MOD}.weapons.${wid}.beastActor`]: beast.uuid, [`flags.${MOD}.weapons.${wid}.hp`]: null });
    ui.notifications.info(`${name} is ready in its No Mi Star. Use Summon to bring it onto the map.`);
  } catch (err) {
    console.error(`${MOD} | could not create the Bloodline Beast`, err);
    ui.notifications.error(`Couldn't create the Bloodline Beast${game.user.isGM ? "" : ": players need the “Create New Actors” permission, or ask the GM to press the button"}.`);
  }
}

const sceneTokensOf = (scene, beast) => (scene?.tokens ?? []).filter(t => t.actorId === beast?.id);

/** Put the beast's token on the current scene, next to the trainer's token (or the middle of the view). */
async function placeBeastToken(actor, beast) {
  if (!canvas?.ready || !canvas.scene) return false;
  if (sceneTokensOf(canvas.scene, beast).length) return true;
  const g = canvas.grid.size;
  const mine = actor.getActiveTokens(false, true)[0];
  const free = (x, y) => !canvas.scene.tokens.some(t => Math.abs(t.x - x) < g && Math.abs(t.y - y) < g);
  let pos = null;
  if (mine) {
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1], [2, 0], [0, 2]]) {
      const x = mine.x + dx * g * Math.max(mine.width, 1), y = mine.y + dy * g * Math.max(mine.height, 1);
      if (free(x, y)) { pos = { x, y }; break; }
    }
    pos ??= { x: mine.x + g, y: mine.y };
  } else {
    const c = canvas.stage.pivot;
    pos = canvas.grid.getTopLeftPoint ? canvas.grid.getTopLeftPoint({ x: c.x, y: c.y }) : { x: Math.round(c.x / g) * g, y: Math.round(c.y / g) * g };
  }
  try {
    const td = await beast.getTokenDocument({ x: pos.x, y: pos.y, hidden: false });
    await canvas.scene.createEmbeddedDocuments("Token", [td.toObject()]);
    canvas.ping?.({ x: pos.x + g / 2, y: pos.y + g / 2 });
    return true;
  } catch (err) {
    console.warn(`${MOD} | could not place the beast's token`, err);
    ui.notifications.warn(`Couldn't place ${beast.name} on the map${game.user.isGM ? "" : ": players need the “Create New Tokens” permission"}.`);
    return false;
  }
}

/** Take every token of the beast off every scene, open or not. */
async function removeBeastTokens(beast) {
  if (!beast) return;
  let failed = false;
  for (const scene of game.scenes ?? []) {
    const ids = sceneTokensOf(scene, beast).map(t => t.id);
    if (!ids.length) continue;
    try { await scene.deleteEmbeddedDocuments("Token", ids); }
    catch (err) {
      failed = true;
      console.warn(`${MOD} | could not remove the beast's token from ${scene.name}`, err);
    }
  }
  if (failed) ui.notifications.warn(`Couldn't remove ${beast.name} from every map: ${game.user.isGM ? "delete its token by hand" : "ask the GM to delete its token"}.`);
}

/** The star if it is summoned right now, and its Bloodline Beast. Read before a change that clears the beast's link. */
function summonedStar(actor, wid) {
  const star = devilforgedData(actor).weapons.find(x => x.id === wid && x.star && x.status === "summoned");
  return { star, beast: star ? beastDocs(star).bloodline : null };
}

async function summonStar(actor, wid) {
  const d = devilforgedData(actor);
  const w = d.weapons.find(x => x.id === wid);
  if (!w || w.status === "red") return;
  const update = { [`flags.${MOD}.weapons.${wid}.status`]: "summoned", [`flags.${MOD}.weapons.${wid}.summonedAt`]: Date.now() };
  const out = d.weapons.filter(x => x.star && x.status === "summoned" && x.id !== wid).sort((a, b) => (a.summonedAt ?? 0) - (b.summonedAt ?? 0));
  while (out.length >= d.summonLimit) {
    const o = out.shift();
    update[`flags.${MOD}.weapons.${o.id}.status`] = "stored";
    await removeBeastTokens(beastDocs(o).bloodline);
  }
  await actor.update(update);
  const beast = beastDocs(w).bloodline;
  if (beast) {
    if (await placeBeastToken(actor, beast)) ui.notifications.info(`${beast.name} is summoned.`);
  } else {
    ui.notifications.info(`${w.name || "The beast"} is marked as summoned. To put it on the map, drag its stat block onto the star and press Create Bloodline Beast.`);
  }
}

async function recallStar(actor, wid, status = "stored") {
  const w = devilforgedData(actor).weapons.find(x => x.id === wid);
  await actor.update({ [`flags.${MOD}.weapons.${wid}.status`]: status });
  await removeBeastTokens(beastDocs(w ?? {}).bloodline);
}

/** An effect on a Bloodline Beast changed (e.g. one that raises its max HP): redraw the trainer's star card. */
function onBeastEffect(effect) {
  const beast = effect?.parent instanceof Actor ? effect.parent : effect?.parent?.actor;
  const link = beast?.getFlag?.(MOD, "bloodline");
  if (!link?.owner) return;
  const owner = docSync(link.owner);
  if (owner?.sheet?.rendered) owner.sheet.render();
}
for (const h of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) Hooks.on(h, onBeastEffect);

/** A Bloodline Beast's HP changed: keep the star in step, apply Second Chance or turn the star red. */
Hooks.on("updateActor", async (beast, changes, options, userId) => {
  if (userId !== game.user.id) return;
  const link = beast.getFlag?.(MOD, "bloodline");
  if (!link?.owner || foundry.utils.getProperty(changes, "system.attributes.hp.value") === undefined) return;
  const owner = docSync(link.owner);
  if (!owner) return;
  const w = devilforgedData(owner).weapons.find(x => x.id === link.star);
  if (w && Number(beast.system.attributes.hp.value) <= 0 && w.status !== "red") {
    if (w.enhancement === "second" && !w.secondUsed && devilforgedData(owner).level >= 6) {
      await owner.update({ [`flags.${MOD}.weapons.${w.id}.secondUsed`]: true });
      await beast.update({ "system.attributes.hp.value": 1 });
      ui.notifications.info(`${beast.name} drops to 1 HP instead (Second Chance).`);
    } else {
      await recallStar(owner, w.id, "red");
      ui.notifications.info(`${beast.name} returns to its No Mi Star, which turns red.`);
    }
  }
  owner.sheet?.rendered && owner.sheet.render(false);
});

/** Drop data from a drag event, or null. */
function dropData(event) {
  try { return JSON.parse(event.dataTransfer.getData("text/plain")); } catch { return null; }
}

function wireTab(el, actor, editable) {
  const state = stateFor(actor);
  const stop = ev => { ev.preventDefault(); ev.stopPropagation(); };
  const set = (path, value) => actor.update({ [`flags.${MOD}.${path}`]: value });

  el.querySelectorAll("[data-dfg-field]").forEach(input => input.addEventListener("change", async ev => {
    ev.stopPropagation();
    if (!editable) return;
    const key = input.dataset.dfgField;
    if (key === "charges") {
      const max = devilforgedData(actor).chargesMax;
      return set("charges", Math.min(Math.max(Math.round(Number(input.value) || 0), 0), max));
    }
    return set(key, input.value);
  }));

  el.querySelectorAll("[data-dfg-weapon]").forEach(input => input.addEventListener("change", async ev => {
    ev.stopPropagation();
    if (!editable) return;
    const id = input.dataset.dfgWeapon;
    const key = input.dataset.key;
    let value = input.type === "checkbox" ? input.checked : input.value;
    const update = {};
    if (key === "hp") {
      const w = devilforgedData(actor).weapons.find(x => x.id === id);
      const beast = w ? beastDocs(w).bloodline : null;
      if (beast) return beast.update({ "system.attributes.hp.value": Math.min(Math.max(Math.round(Number(value) || 0), 0), w.hpMax) });
      value = Math.min(Math.max(Math.round(Number(value) || 0), 0), w?.hpMax ?? 0);
      if (value === 0 && w?.status !== "red") {
        if (w?.enhancement === "second" && !w.secondUsed && devilforgedData(actor).level >= 6) {
          value = 1;
          update[`flags.${MOD}.weapons.${id}.secondUsed`] = true;
          ui.notifications?.info(`${w.name || "The beast"} drops to 1 HP instead (Second Chance).`);
        } else update[`flags.${MOD}.weapons.${id}.status`] = "red";
      }
    }
    update[`flags.${MOD}.weapons.${id}.${key}`] = value;
    // Mods that no longer fit the fruit type are dropped when the type changes.
    if (key === "type" || key === "type2" || key === "twin" || key === "kind") {
      const w = { ...(actor.getFlag(MOD, "weapons")?.[id] ?? {}), [key]: value };
      const fams = familiesOf(weaponTypes(w, devilforgedData(actor).twin));
      const keep = (w.mods ?? []).filter(k => ARSENAL_MODS[k]?.families.some(f => fams.includes(f)));
      update[`flags.${MOD}.weapons.${id}.mods`] = keep.filter(k => !ARSENAL_MODS[k].requires || keep.includes(ARSENAL_MODS[k].requires));
    }
    await actor.update(update);
  }));

  el.querySelectorAll("[data-dfg-mod]").forEach(box => box.addEventListener("change", async ev => {
    ev.stopPropagation();
    if (!editable) return;
    const id = box.dataset.weapon;
    let mods = [...(actor.getFlag(MOD, "weapons")?.[id]?.mods ?? [])].filter(k => k !== box.dataset.dfgMod);
    if (box.checked) mods.push(box.dataset.dfgMod);
    mods = mods.filter(k => !ARSENAL_MODS[k]?.requires || mods.includes(ARSENAL_MODS[k].requires));
    await set(`weapons.${id}.mods`, mods);
  }));

  el.querySelectorAll("[data-dfg-system]").forEach(box => box.addEventListener("change", async ev => {
    ev.stopPropagation();
    if (!editable) return;
    const systems = new Set(actor.getFlag(MOD, "systems") ?? []);
    if (box.checked) systems.add(box.dataset.dfgSystem); else systems.delete(box.dataset.dfgSystem);
    await set("systems", [...systems]);
  }));

  el.querySelectorAll(".dfg-uses-input").forEach(input => input.addEventListener("change", async ev => {
    ev.stopPropagation();
    const item = actor.items.get(input.closest("[data-item-id]")?.dataset.itemId);
    const max = Number(item?.system.uses?.max) || 0;
    if (!item || !editable || !max) return;
    await item.update({ "system.uses.spent": max - Math.min(Math.max(Math.round(Number(input.value) || 0), 0), max) });
  }));
  el.querySelectorAll("input[type=number]").forEach(i => i.addEventListener("focus", () => i.select()));

  el.querySelectorAll("[data-dfg-action]").forEach(btn => btn.addEventListener("click", async ev => {
    stop(ev);
    const action = btn.dataset.dfgAction;
    const card = btn.closest("[data-weapon-id]");
    const wid = card?.dataset.weaponId;
    switch (action) {
      case "refill": return editable && refillCharges(actor);
      case "add-weapon": {
        if (!editable) return;
        const id = newId();
        const sort = Math.max(0, ...devilforgedData(actor).weapons.map(w => w.sort)) + 1;
        const first = !devilforgedData(actor).weapons.length;
        return actor.update({ [`flags.${MOD}.weapons.${id}`]: { kind: "weapon", sort, mods: [] }, ...(first ? { [`flags.${MOD}.active`]: id } : {}) });
      }
      case "remove-weapon": {
        if (!editable) return;
        const name = actor.getFlag(MOD, "weapons")?.[wid]?.name || "this infusion";
        const ok = await foundry.applications.api.DialogV2.confirm({
          window: { title: "Remove infusion" },
          content: `<p>Remove <strong>${esc(name)}</strong> from the Devilforged tab? The linked item stays in the inventory; the Devil Fruit reconstitutes as the handbook describes.</p>`
        }).catch(() => false);
        if (!ok) return;
        const { beast } = summonedStar(actor, wid);
        const update = { [`flags.${MOD}.weapons.-=${wid}`]: null };
        if (actor.getFlag(MOD, "active") === wid) update[`flags.${MOD}.active`] = null;
        if (actor.getFlag(MOD, "calibration")?.weapon === wid) update[`flags.${MOD}.calibration.weapon`] = "";
        await actor.update(update);
        return removeBeastTokens(beast);
      }
      case "activate": return editable && set("active", wid);
      case "toggle-order": return set("order", actor.getFlag(MOD, "order") === "custom" ? "category" : "custom");
      case "add-star": {
        if (!editable) return;
        const id = newId();
        const sort = Math.max(0, ...devilforgedData(actor).weapons.map(w => w.sort)) + 1;
        return actor.update({ [`flags.${MOD}.weapons.${id}`]: { kind: "star", type: "zoan", sort, status: "stored", hp: null } });
      }
      case "summon": return editable && summonStar(actor, wid);
      case "recall": return editable && recallStar(actor, wid);
      case "restore": {
        if (!editable) return;
        const w = devilforgedData(actor).weapons.find(x => x.id === wid);
        const beast = w ? beastDocs(w).bloodline : null;
        if (beast) await beast.update({ "system.attributes.hp.value": beast.system.attributes.hp.max });
        return actor.update({ [`flags.${MOD}.weapons.${wid}.status`]: "stored", [`flags.${MOD}.weapons.${wid}.hp`]: null });
      }
      case "beast-build": return editable && buildBloodlineBeast(actor, wid);
      case "beast-open": return btn.dataset.uuid && fromUuid(btn.dataset.uuid).then(doc => doc?.sheet.render(true));
      case "beast-use": return fromUuid(btn.dataset.uuid).then(item => item?.use({ event: ev }));
      case "beast-unlink": {
        if (!editable) return;
        const { star, beast } = summonedStar(actor, wid);
        const update = { [`flags.${MOD}.weapons.${wid}.beastUuid`]: null, [`flags.${MOD}.weapons.${wid}.beastActor`]: null };
        if (star) update[`flags.${MOD}.weapons.${wid}.status`] = "stored";
        await actor.update(update);
        return removeBeastTokens(beast);
      }
      case "toggle-card": {
        const body = card.querySelector(".dfg-card-body");
        body.hidden = !body.hidden;
        if (body.hidden) state.closed.add(wid); else state.closed.delete(wid);
        btn.querySelector("i").className = `fa-solid fa-chevron-${body.hidden ? "down" : "up"}`;
        return;
      }
      case "open-item": {
        const w = actor.getFlag(MOD, "weapons")?.[wid];
        return actor.items.get(w?.itemId)?.sheet.render(true);
      }
      case "clear-copied": return editable && set("copied", "");
      case "use": {
        const item = actor.items.get(btn.dataset.itemId);
        return item?.use({ event: ev });
      }
      case "edit": return actor.items.get(btn.closest("[data-item-id]")?.dataset.itemId)?.sheet.render(true);
      case "expand": {
        const li = btn.closest("[data-item-id]");
        const item = actor.items.get(li?.dataset.itemId);
        const desc = li?.querySelector(".dfg-feat-desc");
        if (!item || !desc) return;
        desc.hidden = !desc.hidden;
        if (desc.hidden) return state.open.delete(item.id);
        state.open.add(item.id);
        return fillDescription(desc, item);
      }
    }
  }));

  el.querySelectorAll(".dfg-feat-desc:not([hidden])").forEach(desc => {
    const item = actor.items.get(desc.closest("[data-item-id]")?.dataset.itemId);
    if (item) fillDescription(desc, item);
  });

  // Drop an item onto a card's icon to link it.
  el.querySelectorAll("[data-dfg-drop]").forEach(zone => {
    zone.addEventListener("dragover", ev => { ev.preventDefault(); zone.classList.add("dfg-dragover"); });
    zone.addEventListener("dragleave", () => zone.classList.remove("dfg-dragover"));
    zone.addEventListener("drop", ev => {
      zone.classList.remove("dfg-dragover");
      if (!editable) return;
      stop(ev);
      linkDropped(ev, actor, zone.dataset.dfgDrop).catch(err => console.error(`${MOD} | link failed`, err));
    });
    zone.addEventListener("click", ev => {
      const w = actor.getFlag(MOD, "weapons")?.[zone.dataset.dfgDrop];
      const item = actor.items.get(w?.itemId);
      if (item) { stop(ev); item.sheet.render(true); }
    });
  });

  const linkStatBlock = async (wid, data) => {
    const src = await fromUuid(data.uuid);
    if (!src) return;
    if (src.getFlag?.(MOD, "bloodline")) return ui.notifications.warn("That's already a Bloodline Beast. Drag the original creature instead.");
    const w = actor.getFlag(MOD, "weapons")?.[wid] ?? {};
    const update = { [`flags.${MOD}.weapons.${wid}.beastUuid`]: src.uuid };
    if (!w.name) update[`flags.${MOD}.weapons.${wid}.name`] = src.name;
    if (!w.fruit) update[`flags.${MOD}.weapons.${wid}.fruit`] = src.name;
    await actor.update(update);
    if (w.kind === "star") ui.notifications.info(w.beastActor ? "Stat block replaced. Press Rebuild beast to apply it." : "Stat block linked. Press Create Bloodline Beast to make it summonable.");
  };
  /** Spells, features or gear dropped on a stat block go onto that creature. */
  const addToBeast = async (wid, data) => {
    const w = devilforgedData(actor).weapons.find(x => x.id === wid);
    if (!w) return;
    const { source, bloodline } = beastDocs(w);
    let target = bloodline;
    if (!target && source) {
      const full = await fromUuid(source.uuid);
      if (full && !full.pack && full.isOwner) target = full;
    }
    if (!target) {
      return ui.notifications.warn(w.star
        ? (source ? "Press Create Bloodline Beast first, then drop spells and features onto it." : "Drag the creature's stat block here first.")
        : (source ? `You can't change ${source.name}${source.pack ? " in a compendium" : ""}. Import it into the Actors sidebar and link that copy.` : "Drag the creature's stat block here first."));
    }
    if (!target.isOwner) return ui.notifications.warn(`You don't own ${target.name}.`);
    let docs = [];
    if (data.type === "Folder") {
      const folder = await fromUuid(data.uuid);
      docs = folder?.type === "Item" ? folder.contents : [];
    } else {
      const item = await fromUuid(data.uuid);
      if (item) docs = [item];
    }
    docs = docs.filter(i => !["class", "subclass", "background", "race", "species"].includes(i.type));
    if (!docs.length) return ui.notifications.warn("Only spells, features, weapons and gear can go on a creature.");
    const created = await target.createEmbeddedDocuments("Item", docs.map(i => {
      const o = i.toObject();
      delete o._id;
      if (o.type === "spell" && o.system) {
        // Innate casting: no spell slots to track on a beast.
        if ("method" in o.system) o.system.method = "innate";
        else foundry.utils.setProperty(o, "system.preparation.mode", "innate");
      }
      return o;
    }));
    if (target.getFlag(MOD, "bloodline")) await applyBeastDCs(target);
    ui.notifications.info(`Added ${created.map(i => i.name).join(", ")} to ${target.name}${target.getFlag(MOD, "bloodline") ? ". Its saves and spell attacks use your Devilforged DC and attack" : ""}.`);
    actor.sheet?.render(false);
  };

  el.querySelectorAll("[data-dfg-actor-drop]").forEach(zone => {
    zone.addEventListener("dragover", ev => { ev.preventDefault(); zone.classList.add("dfg-dragover"); });
    zone.addEventListener("dragleave", ev => { if (!zone.contains(ev.relatedTarget)) zone.classList.remove("dfg-dragover"); });
    zone.addEventListener("drop", ev => {
      zone.classList.remove("dfg-dragover");
      const data = dropData(ev);
      if (data?.type === "Actor") {
        stop(ev);
        if (editable) linkStatBlock(zone.dataset.dfgActorDrop, data).catch(err => console.error(`${MOD} | stat block link failed`, err));
      } else if (data?.type === "Item" || data?.type === "Folder") {
        stop(ev);
        addToBeast(zone.dataset.dfgActorDrop, data).catch(err => console.error(`${MOD} | adding to the beast failed`, err));
      }
    });
  });
  // Drag a card by its grip to move it (within its group when sorted by type).
  let dragging = null;
  const clearMarks = () => el.querySelectorAll(".dfg-drop-before, .dfg-drop-after").forEach(n => n.classList.remove("dfg-drop-before", "dfg-drop-after"));
  el.querySelectorAll(".dfg-grip").forEach(grip => {
    const card = grip.closest("[data-weapon-id]");
    grip.addEventListener("dragstart", ev => {
      ev.stopPropagation();
      dragging = { id: card.dataset.weaponId, group: card.parentElement.dataset.dfgGroup };
      ev.dataTransfer.effectAllowed = "move";
      ev.dataTransfer.setData("text/plain", JSON.stringify({ type: "DevilforgedInfusion", id: dragging.id }));
      ev.dataTransfer.setDragImage?.(card, 20, 20);
      card.classList.add("dfg-dragging");
    });
    grip.addEventListener("dragend", () => { card.classList.remove("dfg-dragging"); clearMarks(); dragging = null; });
  });
  el.querySelectorAll(".dfg-cards > [data-weapon-id]").forEach(card => {
    card.addEventListener("dragover", ev => {
      if (!dragging || card.parentElement.dataset.dfgGroup !== dragging.group) return;
      ev.preventDefault(); ev.stopPropagation();
      ev.dataTransfer.dropEffect = "move";
      const r = card.getBoundingClientRect();
      const after = ev.clientY > r.top + r.height / 2;
      clearMarks();
      if (card.dataset.weaponId !== dragging.id) card.classList.add(after ? "dfg-drop-after" : "dfg-drop-before");
    });
    card.addEventListener("drop", async ev => {
      if (!dragging) return;
      ev.preventDefault(); ev.stopPropagation();
      const from = dragging.id, to = card.dataset.weaponId;
      const after = card.classList.contains("dfg-drop-after");
      clearMarks();
      dragging = null;
      if (!editable || from === to || card.parentElement.dataset.dfgGroup !== el.querySelector(`[data-weapon-id="${from}"]`)?.parentElement.dataset.dfgGroup) return;
      // New order across every card as currently shown, then store it as sort values.
      const ids = [...el.querySelectorAll(".dfg-cards > [data-weapon-id]")].map(n => n.dataset.weaponId).filter(id => id !== from);
      ids.splice(ids.indexOf(to) + (after ? 1 : 0), 0, from);
      const update = {};
      ids.forEach((id, i) => { update[`flags.${MOD}.weapons.${id}.sort`] = (i + 1) * 10; });
      await actor.update(update);
    });
  });

  const root = el.querySelector(".dfg-root") ?? el;
  root.addEventListener("dragover", ev => { if (devilforgedData(actor).subId === "no-mi-trainer") ev.preventDefault(); });
  root.addEventListener("drop", async ev => {
    const data = dropData(ev);
    if (data?.type !== "Actor" || !editable) return;
    stop(ev);
    const d = devilforgedData(actor);
    if (d.subId !== "no-mi-trainer") return ui.notifications.info("Drop the stat block onto a Zoan card's Beast stat block area.");
    const id = newId();
    await actor.update({ [`flags.${MOD}.weapons.${id}`]: { kind: "star", type: "zoan", sort: Math.max(0, ...d.weapons.map(w => w.sort)) + 1, status: "stored", hp: null } });
    await linkStatBlock(id, data);
  });

  el.querySelectorAll(".dfg-feat").forEach(li => {
    li.setAttribute("draggable", "true");
    li.addEventListener("dragstart", ev => {
      const item = actor.items.get(li.dataset.itemId);
      if (!item) return;
      ev.stopPropagation();
      ev.dataTransfer.setData("text/plain", JSON.stringify(item.toDragData()));
    });
  });
}

async function fillDescription(desc, item) {
  const TE = foundry.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
  desc.innerHTML = await TE.enrichHTML(item.system.description?.value ?? "", { relativeTo: item, rollData: item.getRollData?.(), secrets: item.isOwner });
  desc.dataset.loaded = "1";
}

const showTabFor = actor => actor?.type === "character"
  && ((() => { try { return game.settings.get(ID, "showTab"); } catch { return "class"; } })() === "all" || !!classItem(actor));

/* ------------------------------------------------------------------ */
/*  Default dnd5e sheet                                               */
/* ------------------------------------------------------------------ */

function injectTab(app, html) {
  const actor = app.document ?? app.actor;
  if (!showTabFor(actor)) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  if (!root) return;
  const nav = root.querySelector('nav.tabs[data-group="primary"]') ?? root.querySelector("nav.tabs");
  const body = root.querySelector(".tab-body");
  if (!nav || !body) return;
  nav.querySelectorAll(`[data-tab="${TAB}"]`).forEach(n => n.remove());
  body.querySelectorAll(`.tab[data-tab="${TAB}"]`).forEach(n => n.remove());
  const proto = nav.querySelector('[data-tab="features"]') ?? nav.querySelector("[data-tab]");
  if (!proto) return;
  const group = proto.dataset.group || nav.dataset.group || "primary";
  const editable = app.isEditable ?? app.options?.editable ?? actor.isOwner;
  const state = stateFor(actor);

  const btn = proto.cloneNode(false);
  btn.classList.remove("active");
  btn.removeAttribute("aria-selected");
  btn.dataset.tab = TAB;
  btn.dataset.group = group;
  btn.dataset.tooltip = "Devilforged";
  btn.setAttribute("aria-label", "Devilforged");
  btn.innerHTML = `<i class="fa-solid fa-hammer"></i>`;
  proto.after(btn);

  const section = document.createElement("section");
  section.className = "tab dfg-tab";
  section.dataset.tab = TAB;
  section.dataset.group = group;
  section.innerHTML = safeTabHTML(actor, editable);
  body.append(section);
  wireTab(section, actor, editable);

  if (!nav.dataset.dfg) {
    nav.dataset.dfg = "1";
    nav.addEventListener("click", ev => {
      const t = ev.target.closest("[data-tab]");
      if (t) stateFor(actor).active = t.dataset.tab === TAB;
    });
  }
  if (state.active) {
    try {
      if (app._tabs?.[0]?.activate) app._tabs[0].activate(TAB);
      else if (typeof app.changeTab === "function" && app.tabGroups) app.changeTab(TAB, group, { force: true, updatePosition: false });
    } catch {
      root.querySelectorAll(`[data-group="${group}"][data-tab]`).forEach(n => n.classList.toggle("active", n.dataset.tab === TAB));
    }
  }
}

Hooks.on("renderCharacterActorSheet", (app, html) => { try { injectTab(app, html); } catch (err) { console.error(`${MOD} | tab failed`, err); } });
Hooks.on("renderActorSheet5eCharacter2", (app, html) => { try { injectTab(app, html); } catch (err) { console.error(`${MOD} | tab failed`, err); } });

/* ------------------------------------------------------------------ */
/*  Tidy 5e Sheets                                                    */
/* ------------------------------------------------------------------ */

Hooks.once("tidy5e-sheet.ready", api => {
  try {
    api.registerCharacterTab(new api.models.HtmlTab({
      title: "Devilforged",
      tabId: TAB,
      iconClass: "fa-solid fa-hammer",
      renderScheme: "handlebars",
      enabled: data => showTabFor(data?.actor),
      html: data => (data?.actor ? safeTabHTML(data.actor, data.editable ?? data.actor.isOwner, { tidy: true }) : ""),
      onRender: params => {
        const actor = params.app?.document ?? params.data?.actor;
        if (!actor) return;
        const el = params.tabContentsElement
          ?? params.element?.querySelector(`[data-tab-contents-for="${TAB}"]`)
          ?? params.element?.querySelector(".dfg-root")?.parentElement;
        if (!el) return;
        const roots = el.querySelectorAll(".dfg-root");
        roots.forEach((r, i) => { if (i < roots.length - 1) r.remove(); });
        wireTab(el, actor, params.data?.editable ?? actor.isOwner);
      }
    }));
  } catch (err) {
    console.error(`${MOD} | could not add the Devilforged tab to Tidy 5e sheets`, err);
  }
});
