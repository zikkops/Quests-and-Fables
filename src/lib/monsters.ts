/**
 * The SRD 5.2.1 bestiary: 330 stat blocks, read off the PDF.
 *
 * Loaded on demand. It is four hundred kilobytes that only a game master in the
 * middle of building a fight needs, so nothing imports it at the top of a page.
 */

export type MonsterSection = { title: string; entries: string[] };

export type Monster = {
  key: string;
  name: string;
  sizeType: string;
  alignment: string;
  ac: number;
  hp: number;
  hitDice: string;
  speed: string;
  abilities: Record<"str" | "dex" | "con" | "int" | "wis" | "cha", number>;
  /** The modifier. The printed initiative score is ten more than this. */
  initiative: number;
  /** "1/4", "5", "21". */
  cr: string;
  xp: number | null;
  /** Skills, senses, languages and the rest, as one printed line. */
  details: string;
  sections: MonsterSection[];
  source: string;
  license: string;
};

let cache: Promise<Monster[]> | null = null;

export function loadMonsters(): Promise<Monster[]> {
  cache ??= import("@/data/srd-5.2.1-monsters.json").then(
    (module) => (module.default as { monsters: Monster[] }).monsters,
  );
  return cache;
}

/** "1/4" to 0.25, for sorting and filtering. */
export const crValue = (cr: string) => {
  if (cr.includes("/")) {
    const [top, bottom] = cr.split("/").map(Number);
    return top / bottom;
  }
  return Number(cr) || 0;
};

/** The fixed initiative score SRD 5.2.1 prints for every monster: 10 plus its modifier. */
export const initiativeScore = (monster: Monster) => 10 + monster.initiative;
