import { ABILITIES, ABILITY_KEYS, META, SKILLS, type AbilityKey, type Recovery } from "./rules";
import {
  allSkills,
  armorClass,
  attacks,
  chosenSpells,
  classResources,
  fmt,
  mod,
  pb,
  resolve,
  saveLines,
  skillLines,
  spellSlots,
  stats,
  hitPoints,
  type CharacterDoc,
  type Ctx,
  type AttackLine,
  type SkillLine,
  type SlotRow,
  type Stat,
} from "./engine";

export type { AttackLine };

/* ==========================================================================
   The resolved sheet

   **This is the contract.** A character built from the SRD and a character typed
   in by hand both resolve to this exact shape, and everything downstream reads
   only this. That is what lets the tracker, the game master's dashboard, rests
   and conditions work identically for both without ever asking which kind it is.

   If you find yourself adding `isCustom` to a condition anywhere below the
   sheet, something has gone wrong here instead.
   ========================================================================== */

export type ResourceRow = {
  key: string;
  label: string;
  max: number;
  recovery: Recovery;
  /** Uses a short rest gives back when the rest of the refill waits for a long one. */
  shortRestRegain?: number;
};

export type AbilityLine = {
  key: AbilityKey;
  name: string;
  score: number;
  modifier: number;
};

export type SaveLine = {
  key: AbilityKey;
  name: string;
  proficient: boolean;
  modifier: number;
};

/** A spell as the table sees it: a name, a level, and where to read it. */
export type SpellLine = {
  key: string;
  name: string;
  /** 0 is a cantrip. */
  level: number;
  /** Always http(s), or empty. Never trusted straight from the form. */
  href: string;
  /* The casting header, for a spell that came from the SRD list. A spell typed
     in by hand has none of these, and the sheet shows what there is. */
  school?: string;
  time?: string;
  range?: string;
  components?: string;
  duration?: string;
  concentration?: boolean;
  ritual?: boolean;
};

export type TraitLine = {
  key: string;
  name: string;
  text: string;
};

export type ResolvedSheet = {
  name: string;
  /** "Fighter 4", or whatever a custom sheet calls itself. */
  build: string;
  isCustom: boolean;
  level: number;
  maxHitPoints: number;
  armorClass: number;
  speed: string;
  hitDice: string;
  proficiencyBonus: number;
  passivePerception: number;
  stats: Stat[];
  abilities: AbilityLine[];
  saves: SaveLine[];
  skills: SkillLine[];
  slots: SlotRow[];
  resources: ResourceRow[];
  spells: SpellLine[];
  /** Weapons carried, as attacks. Empty on a custom sheet, which types its own. */
  attacks: AttackLine[];
  /** Where the Armor Class came from, when the engine worked it out. */
  armorFrom?: string;
  /** Everything else carried, as typed. */
  pack: string;
  traits: TraitLine[];
  /**
   * The public backstory, and only that. **Nothing private may ever join this
   * type**: a resolved sheet is what gets copied to the table, where everybody
   * at it can read every field. The private backstory and the secrets travel
   * separately, see `CharacterStory`.
   */
  backstory: string;
};

const abilityName = (key: AbilityKey) => ABILITIES.find((a) => a.key === key)?.name ?? key;

/* ==========================================================================
   Built from the SRD
   ========================================================================== */

export const blankCharacter = (): CharacterDoc => ({
  schemaVersion: 1,
  rulesetId: META.rulesetId,
  rulesetVersion: META.version,
  level: 1,
  choices: {
    asi: { mode: "2-1" },
    abilities: { method: "standard-array", assignment: {} },
    skills: [],
    extraSkill: [],
    cantrips: [],
    spells: [],
    equipment: { weapons: [] },
    details: {},
  },
});

export function sheetFromBuild(doc: CharacterDoc): ResolvedSheet {
  const ctx: Ctx = resolve(doc);
  const className = typeof ctx.class?.name === "string" ? ctx.class.name : "";

  return {
    name: doc.choices.details.name?.trim() || "Unnamed",
    build: className ? `${className} ${doc.level}` : `Level ${doc.level}`,
    isCustom: false,
    level: doc.level,
    maxHitPoints: ctx.class ? hitPoints(ctx) : 0,
    armorClass: armorClass(ctx).value,
    armorFrom: armorClass(ctx).from,
    speed: ctx.species ? `${ctx.species.speed} ft` : "",
    hitDice: ctx.class ? `${doc.level}d${ctx.class.hitDie}` : "",
    proficiencyBonus: pb(doc.level),
    passivePerception:
      10 + mod(ctx.scores.wis) + (allSkills(ctx).includes("perception") ? pb(doc.level) : 0),
    stats: stats(ctx),
    abilities: ABILITY_KEYS.map((key) => ({
      key,
      name: abilityName(key),
      score: ctx.scores[key],
      modifier: mod(ctx.scores[key]),
    })),
    saves: saveLines(ctx).map((s) => ({ ...s, name: abilityName(s.key) })),
    skills: skillLines(ctx),
    slots: spellSlots(ctx),
    /* Rage, focus points, channel divinity and the rest, read off the class
       tables in SRD 5.2.1 and carried on the class row. */
    resources: classResources(ctx).map((row) => ({
      key: row.key,
      label: row.label,
      max: row.max,
      recovery: row.recovery,
      ...(row.shortRestRegain ? { shortRestRegain: row.shortRestRegain } : {}),
    })),
    spells: chosenSpells(ctx).map((spell) => ({
      key: spell.key,
      name: spell.name,
      level: spell.level,
      href: spellHref(spell.name, ""),
      school: spell.school,
      time: spell.time,
      range: spell.range,
      components: spell.components,
      duration: spell.duration,
      concentration: spell.concentration,
      ritual: spell.ritual,
    })),
    attacks: attacks(ctx),
    pack: ctx.choices.equipment?.pack?.trim() ?? "",
    traits: [],
    backstory: "",
  };
}

/* ==========================================================================
   Typed in by hand

   Deliberately unvalidated beyond the obviously impossible. The whole point is
   that the rules here are not ours.
   ========================================================================== */

export type SpellEntry = {
  key: string;
  name: string;
  /** 0 is a cantrip. */
  level: number;
  /** Whatever the player pasted. Checked by `safeLink` before it is ever an href. */
  link: string;
};

export type TraitEntry = {
  key: string;
  name: string;
  text: string;
};

/**
 * The parts of a character that are not for everybody.
 *
 * - `public`: anybody at the table.
 * - `private`: the player and their game master.
 * - `secrets`: two, written by the player, seen by the player and their game
 *   master. The third secret is the game master's to write and lives on the
 *   table rather than here, because the player never sees it.
 */
export type CharacterStory = {
  public: string;
  private: string;
  secrets: [string, string];
};

export type CustomCharacter = {
  schemaVersion: 1;
  isCustom: true;
  name: string;
  build: string;
  level: number;
  maxHitPoints: number;
  armorClass: number;
  speed: string;
  hitDice: string;
  proficiencyBonus: number;
  abilities: Record<AbilityKey, number>;
  saveProficiencies: AbilityKey[];
  skillProficiencies: string[];
  slots: { spellLevel: number; max: number; recovery: Recovery }[];
  resources: ResourceRow[];
  spells: SpellEntry[];
  traits: TraitEntry[];
  story: CharacterStory;
  notes: string;
};

export const blankStory = (): CharacterStory => ({
  public: "",
  private: "",
  secrets: ["", ""],
});

export const blankCustom = (): CustomCharacter => ({
  schemaVersion: 1,
  isCustom: true,
  name: "",
  build: "",
  level: 1,
  maxHitPoints: 10,
  armorClass: 10,
  speed: "30 ft",
  hitDice: "1d8",
  proficiencyBonus: 2,
  abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
  saveProficiencies: [],
  skillProficiencies: [],
  slots: [],
  resources: [],
  spells: [],
  traits: [],
  story: blankStory(),
  notes: "",
});

/**
 * Fill in whatever an older draft is missing. Sheets saved before spells,
 * traits and the story existed must open rather than crash, so every load goes
 * through here.
 */
export function normalizeCustom(raw: Partial<CustomCharacter>): CustomCharacter {
  const blank = blankCustom();
  const story = { ...blank.story, ...(raw.story ?? {}) };
  const secrets: string[] = Array.isArray(story.secrets) ? story.secrets : [];

  return {
    ...blank,
    ...raw,
    abilities: { ...blank.abilities, ...(raw.abilities ?? {}) },
    spells: Array.isArray(raw.spells) ? raw.spells : [],
    traits: Array.isArray(raw.traits) ? raw.traits : [],
    story: {
      public: String(story.public ?? ""),
      private: String(story.private ?? ""),
      secrets: [secrets[0] ?? "", secrets[1] ?? ""],
    },
  } as CustomCharacter;
}

/**
 * A pasted link, if it is plainly http or https, and null otherwise.
 *
 * This ends up as an `href` on other people's screens, and `javascript:` is a
 * URL too. Nothing typed into the form becomes a link without passing here.
 */
export function safeLink(link: string): string | null {
  const pasted = link.trim();
  if (!pasted) return null;
  try {
    const url = new URL(pasted);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Where a spell's name should take you: the player's own link if it is a safe
 * one, and otherwise a search for the name on D&D Beyond. That is a link out to
 * the publisher's site, not content this site holds or ships, so the form stays
 * blank in the sense rule 13 means.
 */
export function spellHref(name: string, link: string): string {
  const own = safeLink(link);
  if (own) return own;
  const spell = name.trim();
  return spell ? `https://www.dndbeyond.com/search?q=${encodeURIComponent(spell)}` : "";
}

export function sheetFromCustom(c: CustomCharacter): ResolvedSheet {
  const proficientSkills = new Set(c.skillProficiencies);
  const proficientSaves = new Set(c.saveProficiencies);
  const abilityMod = (key: AbilityKey) => mod(c.abilities[key]);

  const skills: SkillLine[] = SKILLS.map((skill) => ({
    key: skill.key,
    name: skill.name,
    ability: skill.ability,
    proficient: proficientSkills.has(skill.key),
    modifier:
      abilityMod(skill.ability) + (proficientSkills.has(skill.key) ? c.proficiencyBonus : 0),
  }));

  const passivePerception =
    10 + abilityMod("wis") + (proficientSkills.has("perception") ? c.proficiencyBonus : 0);

  const statRows: Stat[] = [
    { key: "ac", label: "AC", value: String(c.armorClass) },
    { key: "hp", label: "Hit points", value: String(c.maxHitPoints) },
    { key: "init", label: "Initiative", value: fmt(abilityMod("dex")) },
    { key: "speed", label: "Speed", value: c.speed || "—" },
    { key: "pb", label: "Proficiency", value: fmt(c.proficiencyBonus) },
    { key: "hitDice", label: "Hit dice", value: c.hitDice || "—" },
    { key: "pp", label: "Passive Perception", value: String(passivePerception) },
  ].filter((r) => r.value !== "—");

  return {
    name: c.name.trim() || "Unnamed",
    build: c.build.trim() || `Level ${c.level}`,
    isCustom: true,
    level: c.level,
    maxHitPoints: c.maxHitPoints,
    armorClass: c.armorClass,
    speed: c.speed,
    hitDice: c.hitDice,
    proficiencyBonus: c.proficiencyBonus,
    passivePerception,
    stats: statRows,
    abilities: ABILITY_KEYS.map((key) => ({
      key,
      name: abilityName(key),
      score: c.abilities[key],
      modifier: abilityMod(key),
    })),
    saves: ABILITY_KEYS.map((key) => ({
      key,
      name: abilityName(key),
      proficient: proficientSaves.has(key),
      modifier: abilityMod(key) + (proficientSaves.has(key) ? c.proficiencyBonus : 0),
    })),
    skills,
    slots: c.slots
      .filter((s) => s.max > 0)
      .map((s) => ({
        label: `Level ${s.spellLevel}`,
        spellLevel: s.spellLevel,
        max: s.max,
        recovery: s.recovery,
      })),
    resources: c.resources,
    attacks: [],
    pack: "",
    spells: c.spells
      .filter((spell) => spell.name.trim())
      .map((spell) => ({
        key: spell.key,
        name: spell.name.trim(),
        level: spell.level,
        href: spellHref(spell.name, spell.link),
      }))
      .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name)),
    traits: c.traits
      .filter((trait) => trait.name.trim() || trait.text.trim())
      .map((trait) => ({ key: trait.key, name: trait.name.trim(), text: trait.text.trim() })),
    backstory: c.story.public.trim(),
  };
}

/* ==========================================================================
   Storage

   localStorage until Supabase lands. Building a character has never needed an
   account and never will, so there has to be somewhere to keep one meanwhile.
   ========================================================================== */

const KEY_BUILD = "qf:character:v1";
const KEY_CUSTOM = "qf:custom:v1";

function read<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    /* Corrupt or unavailable storage must never take the page down with it. */
    return null;
  }
}

function write(key: string, value: unknown) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Private browsing, or a full quota. Losing the draft beats crashing. */
  }
}

export const loadCharacter = () => read<CharacterDoc>(KEY_BUILD);
export const saveCharacter = (doc: CharacterDoc) => write(KEY_BUILD, doc);
export const loadCustom = () => {
  const raw = read<Partial<CustomCharacter>>(KEY_CUSTOM);
  return raw ? normalizeCustom(raw) : null;
};
export const saveCustom = (c: CustomCharacter) => write(KEY_CUSTOM, c);
