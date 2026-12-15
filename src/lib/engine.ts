import {
  ABILITY_KEYS,
  ARMOR,
  CONTENT,
  FULL_CASTER_SLOTS,
  HALF_CASTER_SLOTS,
  PACT_MAGIC,
  SHIELD,
  SKILLS,
  SPELLS,
  STEPS,
  WEAPONS,
  type AbilityKey,
  type ClassResource,
  type Recovery,
  type Row,
  type SpellRow,
  type Step,
  type UnarmoredDefense,
  type WeaponTraining,
} from "./rules";

/* ==========================================================================
   Small helpers
   ========================================================================== */

export const mod = (score: number | undefined) => Math.floor(((score ?? 10) - 10) / 2);
export const fmt = (n: number) => (n >= 0 ? "+" : "") + n;
/** Proficiency bonus. The one piece of 5e maths that is genuinely universal. */
export const pb = (level: number) => Math.ceil(level / 4) + 1;

/* Typed reads off loosely-typed content rows. The JSON is data, not a class
   hierarchy, so accessors are how we stay honest about that. */
const str = (row: Row | undefined, field: string): string | undefined =>
  typeof row?.[field] === "string" ? (row[field] as string) : undefined;
const num = (row: Row | undefined, field: string): number | undefined =>
  typeof row?.[field] === "number" ? (row[field] as number) : undefined;
const bool = (row: Row | undefined, field: string): boolean => row?.[field] === true;
const list = (row: Row | undefined, field: string): string[] =>
  Array.isArray(row?.[field]) ? (row[field] as string[]) : [];

/* ==========================================================================
   The character document: choices, never computed results

   Everything on a sheet is recomputed from these on load, so fixing a ruleset
   bug repairs every character that already exists.
   ========================================================================== */

export type Choices = {
  species?: string;
  lineage?: string;
  class?: string;
  subclass?: string;
  background?: string;
  asi: { mode: "2-1" | "1-1-1"; two?: AbilityKey; one?: AbilityKey };
  abilities: { method: "standard-array" | "point-buy"; assignment: Partial<Record<AbilityKey, number>> };
  skills: string[];
  extraSkill: string[];
  fightingStyle?: string;
  extraOriginFeat?: string;
  generalFeat?: string;
  epicBoon?: string;
  /** Spell keys. Optional because drafts saved before spells existed have none. */
  cantrips?: string[];
  spells?: string[];
  equipment?: Equipment;
  details: Record<string, string>;
};

/** What a character carries. Keys into the equipment data, plus a free pack list. */
export type Equipment = {
  armor?: string;
  shield?: boolean;
  weapons: string[];
  /** Everything else, typed. Rope, rations, a letter from home. */
  pack?: string;
};

export type CharacterDoc = {
  schemaVersion: 1;
  rulesetId: string;
  rulesetVersion: string;
  level: number;
  choices: Choices;
};

export type Ctx = {
  level: number;
  choices: Choices;
  species?: Row;
  lineage?: Row;
  class?: Row;
  subclass?: Row;
  background?: Row;
  base: Record<AbilityKey, number>;
  bonus: Record<AbilityKey, number>;
  scores: Record<AbilityKey, number>;
  /** How many cantrips and prepared spells this class has at this level. */
  spellcasting: { cantrips: number; prepared: number; maxLevel: number };
};

const find = (source: keyof typeof CONTENT, key?: string) =>
  key ? CONTENT[source].find((r) => r.key === key) : undefined;

export function resolve(doc: CharacterDoc): Ctx {
  const species = find("species", doc.choices.species);
  const lineage = find("lineages", doc.choices.lineage);
  const klass = find("classes", doc.choices.class);
  const subclass = find("subclasses", doc.choices.subclass);
  const background = find("backgrounds", doc.choices.background);

  const bonus = {} as Record<AbilityKey, number>;
  for (const k of ABILITY_KEYS) bonus[k] = 0;

  const asi = doc.choices.asi;
  if (background) {
    const options = list(background, "abilityOptions") as AbilityKey[];
    if (asi.mode === "1-1-1") {
      for (const k of options) bonus[k] += 1;
    } else {
      if (asi.two) bonus[asi.two] += 2;
      if (asi.one) bonus[asi.one] += 1;
    }
  }

  const base = {} as Record<AbilityKey, number>;
  const scores = {} as Record<AbilityKey, number>;
  for (const k of ABILITY_KEYS) {
    base[k] = doc.choices.abilities.assignment[k] ?? 10;
    scores[k] = base[k] + bonus[k];
  }

  const partial = { level: doc.level, choices: doc.choices, species, lineage, class: klass, subclass, background, base, bonus, scores };
  return { ...partial, spellcasting: spellcastingFor(partial) };
}

/** Read the class row's 20-level tables. A class without one casts nothing from it. */
function spellcastingFor(ctx: Omit<Ctx, "spellcasting">): Ctx["spellcasting"] {
  const level = Math.min(Math.max(ctx.level, 1), 20);
  const at = (field: string) => {
    const table = ctx.class?.[field];
    return Array.isArray(table) ? Number(table[level - 1] ?? 0) : 0;
  };
  const slots = spellSlots(ctx as Ctx);
  return {
    cantrips: at("cantripsKnown"),
    prepared: at("preparedSpells"),
    maxLevel: slots.reduce((highest, row) => Math.max(highest, row.spellLevel), 0),
  };
}

/* ==========================================================================
   Expression evaluator

   Deliberately tiny. It reads `$path.to.value` out of the context and compares
   it, and that is all. It is not a scripting language and must not become one:
   the moment a ruleset can run arbitrary code, homebrew becomes a security
   problem instead of a data problem.
   ========================================================================== */

function lookup(path: string, ctx: Ctx): unknown {
  if (!path.startsWith("$")) {
    const asNumber = Number(path);
    return Number.isNaN(asNumber) ? path : asNumber;
  }
  const segments = path.slice(1).split(".");
  let value: unknown = ctx;
  for (const segment of segments) {
    if (value == null) return undefined;
    value = (value as Record<string, unknown>)[segment];
  }
  return value;
}

export function evalExpr(expr: string, ctx: Ctx): unknown {
  const comparison = expr.match(/^(\S+)\s*(<=|>=|==|!=|<|>)\s*(\S+)$/);
  if (comparison) {
    const a = lookup(comparison[1], ctx);
    const b = lookup(comparison[3], ctx);
    switch (comparison[2]) {
      case "<=": return Number(a) <= Number(b);
      case ">=": return Number(a) >= Number(b);
      case "<": return Number(a) < Number(b);
      case ">": return Number(a) > Number(b);
      case "==": return a === b;
      case "!=": return a !== b;
    }
  }
  return lookup(expr, ctx);
}

/* ==========================================================================
   Steps
   ========================================================================== */

export const stepVisible = (step: Step, ctx: Ctx) =>
  !step.showWhen || Boolean(evalExpr(step.showWhen, ctx));

export const visibleSteps = (ctx: Ctx) => STEPS.filter((s) => stepVisible(s, ctx));

export const titleFor = (step: Step, ctx: Ctx) => {
  if (!step.dynamicTitle) return step.title;
  const dynamic = evalExpr(step.dynamicTitle, ctx);
  return typeof dynamic === "string" && dynamic ? dynamic : step.title;
};

export function optionsFor(step: Step, ctx: Ctx): Row[] {
  if (!step.source) return [];
  const rows = CONTENT[step.source] ?? [];
  if (!step.filter) return rows;

  return rows.filter((row) =>
    Object.entries(step.filter!).every(([field, rule]) => {
      const value = row[field];

      if (rule.startsWith("in:")) {
        const target = evalExpr(rule.slice(3), ctx);
        return Array.isArray(target) && target.includes(value as string);
      }
      if (rule.startsWith("contains:")) {
        const target = evalExpr(rule.slice(9), ctx);
        return Array.isArray(value) && value.includes(target as string);
      }
      if (/^(<=|>=|==|!=|<|>)/.test(rule)) {
        const [, op, operand] = rule.match(/^(<=|>=|==|!=|<|>)\s*(\S+)$/) ?? [];
        const target = Number(evalExpr(operand, ctx));
        const n = Number(value);
        switch (op) {
          case "<=": return n <= target;
          case ">=": return n >= target;
          case "<": return n < target;
          case ">": return n > target;
          case "==": return n === target;
          case "!=": return n !== target;
        }
      }
      if (rule.startsWith("$")) return value === evalExpr(rule, ctx);
      return value === rule;
    }),
  );
}

export const countFor = (step: Step, ctx: Ctx): number =>
  typeof step.count === "string" ? Number(evalExpr(step.count, ctx) ?? 0) : (step.count ?? 0);

export function stepComplete(step: Step, ctx: Ctx): boolean {
  if (!step.required) return true;
  const choices = ctx.choices as unknown as Record<string, unknown>;
  const value = choices[step.id];

  switch (step.type) {
    case "single-select":
      return Boolean(value);
    case "multi-select":
      return Array.isArray(value) && value.length === countFor(step, ctx);
    case "ability-bonus":
      return ctx.choices.asi.mode === "1-1-1"
        || Boolean(ctx.choices.asi.two && ctx.choices.asi.one);
    case "ability-scores":
      return ABILITY_KEYS.every((k) => ctx.choices.abilities.assignment[k] != null);
    default:
      return true;
  }
}

/* ==========================================================================
   The sheet
   ========================================================================== */

export type SkillLine = {
  key: string;
  name: string;
  ability: AbilityKey;
  proficient: boolean;
  modifier: number;
};

export type SlotRow = {
  label: string;
  spellLevel: number;
  max: number;
  recovery: Recovery;
};

export type Stat = { key: string; label: string; value: string };

/** Every skill the character is proficient in, from every source. */
export function allSkills(ctx: Ctx): string[] {
  return [
    ...list(ctx.background, "skills"),
    ...ctx.choices.skills,
    ...ctx.choices.extraSkill,
  ];
}

/** Every feat, from every source. Feats change derived numbers, so this matters. */
export function allFeats(ctx: Ctx): Row[] {
  const keys = [
    str(ctx.background, "originFeat"),
    ctx.choices.fightingStyle,
    ctx.choices.extraOriginFeat,
    ctx.choices.generalFeat,
    ctx.choices.epicBoon,
  ].filter(Boolean) as string[];
  return keys.map((k) => find("feats", k)).filter(Boolean) as Row[];
}

export const hasFeat = (ctx: Ctx, key: string) => allFeats(ctx).some((f) => f.key === key);

export function skillLines(ctx: Ctx): SkillLine[] {
  const proficient = new Set(allSkills(ctx));
  return SKILLS.map((skill) => ({
    key: skill.key,
    name: skill.name,
    ability: skill.ability,
    proficient: proficient.has(skill.key),
    modifier: mod(ctx.scores[skill.ability]) + (proficient.has(skill.key) ? pb(ctx.level) : 0),
  }));
}

export function saveLines(ctx: Ctx) {
  const proficient = new Set(list(ctx.class, "saves"));
  return ABILITY_KEYS.map((key) => ({
    key,
    proficient: proficient.has(key),
    modifier: mod(ctx.scores[key]) + (proficient.has(key) ? pb(ctx.level) : 0),
  }));
}

/**
 * Spell slots for the level. Which table to read is a property of the class row,
 * never a branch on its name, and the recovery rule rides along with the slots
 * so that rests never need to know what a warlock is.
 */
export function spellSlots(ctx: Ctx): SlotRow[] {
  const klass = ctx.class;
  if (!klass || !bool(klass, "isSpellcaster")) return [];
  const level = Math.min(Math.max(ctx.level, 1), 20);

  if (bool(klass, "pactMagic")) {
    const pact = PACT_MAGIC[level - 1];
    return [{
      label: `Pact magic, level ${pact.slotLevel}`,
      spellLevel: pact.slotLevel,
      max: pact.slots,
      recovery: "short-rest",
    }];
  }

  const table = bool(klass, "halfCaster") ? HALF_CASTER_SLOTS : FULL_CASTER_SLOTS;
  return table[level - 1]
    .map((max, i) => ({
      label: `Level ${i + 1}`,
      spellLevel: i + 1,
      max,
      recovery: "long-rest" as Recovery,
    }))
    .filter((row) => row.max > 0);
}

/**
 * The derived stats. A list of rows, so adding one is adding a row, and a stat
 * that cannot be worked out yet returns null and disappears rather than showing
 * a zero that looks like an answer.
 */
export function stats(ctx: Ctx): Stat[] {
  const rows: { key: string; label: string; value: string | null }[] = [
    { key: "ac", label: "AC", value: String(armorClass(ctx).value) },
    {
      key: "hp",
      label: "Hit points",
      value: ctx.class
        ? String(hitPoints(ctx))
        : null,
    },
    {
      key: "init",
      label: "Initiative",
      value: fmt(mod(ctx.scores.dex) + (hasFeat(ctx, "alert") ? pb(ctx.level) : 0)),
    },
    { key: "speed", label: "Speed", value: ctx.species ? `${num(ctx.species, "speed")} ft` : null },
    { key: "pb", label: "Proficiency", value: fmt(pb(ctx.level)) },
    { key: "hitDice", label: "Hit dice", value: ctx.class ? `${ctx.level}d${num(ctx.class, "hitDie")}` : null },
    {
      key: "pp",
      label: "Passive Perception",
      value: String(10 + mod(ctx.scores.wis) + (allSkills(ctx).includes("perception") ? pb(ctx.level) : 0)),
    },
    {
      key: "dc",
      label: "Spell save DC",
      value: spellAbility(ctx)
        ? String(8 + pb(ctx.level) + mod(ctx.scores[spellAbility(ctx)!]))
        : null,
    },
    {
      key: "atk",
      label: "Spell attack",
      value: spellAbility(ctx)
        ? fmt(pb(ctx.level) + mod(ctx.scores[spellAbility(ctx)!]))
        : null,
    },
  ];
  return rows.filter((r): r is Stat => r.value != null);
}

const spellAbility = (ctx: Ctx): AbilityKey | undefined =>
  bool(ctx.class, "isSpellcaster")
    ? (str(ctx.class, "spellcastingAbility") as AbilityKey | undefined)
    : undefined;

/** Max HP: full hit die at level 1, then the average rounded up per level. */
export function hitPoints(ctx: Ctx): number {
  const die = num(ctx.class, "hitDie") ?? 8;
  const conMod = mod(ctx.scores.con);
  const perLevel = Math.floor(die / 2) + 1;
  /* A subclass that hardens you, like draconic resilience, adds per level. */
  const bonus = (num(ctx.subclass, "bonusHpPerLevel") ?? 0) * ctx.level;
  return die + conMod + (ctx.level - 1) * (perLevel + conMod) + bonus;
}

/* ==========================================================================
   Spells

   Which spells a class may choose is the spell's own `lists` field, and how
   many is the class row's table. Neither is a branch on a class name.
   ========================================================================== */

export function spellOptions(ctx: Ctx, range: "cantrips" | "leveled"): SpellRow[] {
  const classKey = str(ctx.class, "key");
  if (!classKey) return [];
  return SPELLS.filter(
    (spell) =>
      spell.lists.includes(classKey)
      && (range === "cantrips"
        ? spell.level === 0
        : spell.level >= 1 && spell.level <= ctx.spellcasting.maxLevel),
  ).sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
}

/** The chosen spells that are still legal, so a change of class or level drops the rest quietly. */
export function chosenSpells(ctx: Ctx): SpellRow[] {
  const legal = new Map(
    [...spellOptions(ctx, "cantrips"), ...spellOptions(ctx, "leveled")].map((s) => [s.key, s]),
  );
  return [...(ctx.choices.cantrips ?? []), ...(ctx.choices.spells ?? [])]
    .map((key) => legal.get(key))
    .filter((spell): spell is SpellRow => Boolean(spell));
}

/* ==========================================================================
   Equipment
   ========================================================================== */

const training = (ctx: Ctx): WeaponTraining =>
  (ctx.class?.weaponTraining as WeaponTraining | undefined) ?? { simple: true, martial: "none" };

export const armorTraining = (ctx: Ctx): string[] => list(ctx.class, "armorTraining");

export function proficientWith(ctx: Ctx, weapon: (typeof WEAPONS)[number]): boolean {
  const t = training(ctx);
  if (weapon.category === "simple") return t.simple;
  if (t.martial === "all") return true;
  if (t.martial === "none") return false;
  return weapon.tags.some((tag) => t.martial.includes(tag));
}

/**
 * Armor Class, and where it came from.
 *
 * Every formula that could apply is worked out and the best one wins, which is
 * how the rules read: a barbarian in no armour uses unarmoured defence because
 * it is higher, not because they are a barbarian. Unarmoured defence is a field
 * on the class or subclass row, so a monk and a draconic sorcerer get theirs
 * without this function knowing either word.
 */
export function armorClass(ctx: Ctx): { value: number; from: string } {
  const gear = ctx.choices.equipment;
  const dex = mod(ctx.scores.dex);
  const armor = gear?.armor ? ARMOR.find((row) => row.key === gear.armor) : undefined;
  const shield = gear?.shield ? SHIELD.bonus : 0;

  if (armor) {
    const fromDex = armor.dexCap === null ? dex : Math.min(dex, armor.dexCap);
    return {
      value: armor.base + fromDex + shield,
      from: shield ? `${armor.name} and a shield` : armor.name,
    };
  }

  const options: { value: number; from: string }[] = [{ value: 10 + dex, from: "No armour" }];

  for (const row of [ctx.class, ctx.subclass]) {
    const ud = row?.unarmoredDefense as UnarmoredDefense | undefined;
    if (!ud || (ud.minLevel && ctx.level < ud.minLevel)) continue;
    if (gear?.shield && !ud.shield) continue;
    options.push({
      value: 10 + ud.abilities.reduce((total, key) => total + mod(ctx.scores[key]), 0),
      from: "Unarmored defense",
    });
  }

  const best = options.reduce((a, b) => (b.value > a.value ? b : a));
  return { value: best.value + shield, from: shield ? `${best.from} and a shield` : best.from };
}

export type AttackLine = {
  key: string;
  name: string;
  /** The number added to the d20, already signed when shown. */
  toHit: number;
  /** "1d8 + 3 Slashing". Dice are shown, never rolled. */
  damage: string;
  properties: string;
  mastery: string;
  proficient: boolean;
};

/**
 * Each weapon carried, as an attack. Ranged weapons use Dexterity, finesse ones
 * whichever is better, the rest Strength. Proficiency comes from the class
 * row's training, so a wizard with a greatsword is shown honestly: no bonus.
 */
export function attacks(ctx: Ctx): AttackLine[] {
  const str = mod(ctx.scores.str);
  const dex = mod(ctx.scores.dex);

  return (ctx.choices.equipment?.weapons ?? [])
    .map((key) => WEAPONS.find((row) => row.key === key))
    .filter((weapon): weapon is (typeof WEAPONS)[number] => Boolean(weapon))
    .map((weapon) => {
      const ability = weapon.kind === "ranged"
        ? dex
        : weapon.tags.includes("finesse") ? Math.max(str, dex) : str;
      const proficient = proficientWith(ctx, weapon);
      const plus = ability === 0 ? "" : ` ${ability > 0 ? "+" : "-"} ${Math.abs(ability)}`;
      return {
        key: weapon.key,
        name: weapon.name,
        toHit: ability + (proficient ? pb(ctx.level) : 0),
        damage: `${weapon.damage}${plus} ${weapon.damageType}`,
        properties: weapon.properties,
        mastery: weapon.mastery,
        proficient,
      };
    });
}

/* ==========================================================================
   Class resources: rage, focus points, channel divinity and the rest

   Rows on the class, each with its own recovery. Rests read the recovery; they
   never ask whose rage it is.
   ========================================================================== */

export function classResources(ctx: Ctx): (ClassResource & { max: number })[] {
  const rows = Array.isArray(ctx.class?.resources) ? (ctx.class.resources as ClassResource[]) : [];
  const level = Math.min(Math.max(ctx.level, 1), 20);
  return rows
    .map((row) => ({ ...row, max: row.byLevel[level - 1] ?? 0 }))
    .filter((row) => row.max > 0);
}
