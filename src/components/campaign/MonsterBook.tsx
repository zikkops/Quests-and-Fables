"use client";

import { useEffect, useMemo, useState } from "react";
import { crValue, loadMonsters, type Monster } from "@/lib/monsters";
import styles from "./Table.module.css";

const mod = (score: number) => {
  const value = Math.floor((score - 10) / 2);
  return value >= 0 ? `+${value}` : `${value}`;
};

/**
 * One SRD stat block, as printed. Used in the book and again beside a foe in a
 * fight, so the game master reads the same thing in both places.
 */
export function StatBlock({ monster }: { monster: Monster }) {
  return (
    <article className={styles.statBlock}>
      <header>
        <p className={styles.statName}>{monster.name}</p>
        <p className={styles.statSub}>
          {monster.sizeType}, {monster.alignment}
        </p>
      </header>
      <p className={styles.statLine}>
        <strong>AC</strong> {monster.ac} <strong>HP</strong> {monster.hp}
        {monster.hitDice ? ` (${monster.hitDice})` : ""} <strong>Speed</strong> {monster.speed}{" "}
        <strong>Initiative</strong> {monster.initiative >= 0 ? "+" : ""}
        {monster.initiative} ({10 + monster.initiative})
      </p>
      <dl className={styles.statAbilities}>
        {(["str", "dex", "con", "int", "wis", "cha"] as const).map((key) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>
              {monster.abilities[key]} ({mod(monster.abilities[key])})
            </dd>
          </div>
        ))}
      </dl>
      {detailLines(monster.details).map(([label, text]) => (
        <p key={label} className={styles.statLine}>
          <strong>{label}</strong> {text}
        </p>
      ))}
      {monster.sections.map((section) => (
        <section key={section.title} className={styles.statSection}>
          <p className={styles.statSectionTitle}>{section.title}</p>
          {section.entries.map((entry, index) => {
            const stop = entry.indexOf(". ");
            return (
              <p key={index} className={styles.statEntry}>
                {stop > 0 && stop < 70 ? (
                  <>
                    <strong>{entry.slice(0, stop + 1)}</strong>
                    {entry.slice(stop + 1)}
                  </>
                ) : (
                  entry
                )}
              </p>
            );
          })}
        </section>
      ))}
      <p className={styles.statSource}>SRD 5.2.1, CC BY 4.0. See the licence page.</p>
    </article>
  );
}

/**
 * The bestiary, searchable, for a game master putting a fight together.
 *
 * Every row is an SRD 5.2.1 stat block. Adding one puts that many copies into
 * the game master's own list of foes, at average hit points, and into the
 * initiative order at the monster's printed initiative score.
 */
export default function MonsterBook({
  onAdd,
}: {
  onAdd: (monster: Monster, count: number) => void;
}) {
  const [monsters, setMonsters] = useState<Monster[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [maxCr, setMaxCr] = useState("any");
  const [open, setOpen] = useState<string | null>(null);
  const [count, setCount] = useState(1);

  useEffect(() => {
    let alive = true;
    loadMonsters()
      .then((all) => {
        if (alive) setMonsters(all);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const shown = useMemo(() => {
    if (!monsters) return [];
    const needle = query.trim().toLowerCase();
    const ceiling = maxCr === "any" ? Infinity : Number(maxCr);
    return monsters
      .filter(
        (monster) =>
          (!needle
            || monster.name.toLowerCase().includes(needle)
            || monster.sizeType.toLowerCase().includes(needle))
          && crValue(monster.cr) <= ceiling,
      )
      .sort((a, b) => crValue(a.cr) - crValue(b.cr) || a.name.localeCompare(b.name))
      .slice(0, 60);
  }, [monsters, query, maxCr]);

  if (failed) return <p className={styles.quiet}>The bestiary did not load. Try the page again.</p>;
  if (!monsters) return <p className={styles.quiet}>Opening the bestiary.</p>;

  const chosen = open ? monsters.find((monster) => monster.key === open) : null;

  return (
    <div className={styles.book}>
      <div className={styles.row}>
        <input
          className={styles.input}
          type="search"
          value={query}
          placeholder="Goblin, dragon, undead..."
          aria-label="Find a monster"
          onChange={(e) => setQuery(e.target.value)}
        />
        <label className={styles.label}>
          CR up to
          <select className={styles.select} value={maxCr} onChange={(e) => setMaxCr(e.target.value)}>
            <option value="any">any</option>
            {["0.25", "0.5", "1", "2", "3", "5", "8", "12", "17", "30"].map((value) => (
              <option key={value} value={value}>
                {value === "0.25" ? "1/4" : value === "0.5" ? "1/2" : value}
              </option>
            ))}
          </select>
        </label>
      </div>

      <ul className={styles.bookList}>
        {shown.map((monster) => (
          <li key={monster.key}>
            <button
              type="button"
              className={open === monster.key ? styles.bookRowOn : styles.bookRow}
              onClick={() => setOpen(open === monster.key ? null : monster.key)}
              aria-expanded={open === monster.key}
            >
              <span>{monster.name}</span>
              <span className={styles.quietInline}>
                CR {monster.cr}, AC {monster.ac}, HP {monster.hp}
              </span>
            </button>
          </li>
        ))}
        {shown.length === 0 ? <li className={styles.quiet}>Nothing by that name.</li> : null}
      </ul>

      {chosen ? (
        <div className={styles.bookChosen}>
          <div className={styles.row}>
            <label className={styles.label}>
              How many
              <input
                className={styles.number}
                type="number"
                min={1}
                max={12}
                value={count}
                onChange={(e) => setCount(Math.max(1, Math.min(12, Number(e.target.value) || 1)))}
              />
            </label>
            <button type="button" className={styles.primary} onClick={() => onAdd(chosen, count)}>
              Add to the fight
            </button>
          </div>
          <StatBlock monster={chosen} />
        </div>
      ) : null}
    </div>
  );
}

/*
  The PDF runs Skills, Gear, Senses, Languages and CR together on one line once
  the text is extracted. Every one of the 330 blocks splits cleanly on these
  labels, each appearing once, so the block reads the way the book prints it.
*/
const DETAIL_LABELS = ['Skills', 'Resistances', 'Vulnerabilities', 'Immunities', 'Gear', 'Senses', 'Languages', 'CR'];
const DETAIL_SPLIT = new RegExp(`(?:^|\\s)(${DETAIL_LABELS.join('|')})\\s(?=[^a-z])`, 'g');

function detailLines(details: string): [string, string][] {
  const lines: [string, string][] = [];
  let label: string | null = null;
  let from = 0;
  for (const match of details.matchAll(DETAIL_SPLIT)) {
    if (label) lines.push([label, details.slice(from, match.index).trim()]);
    label = match[1];
    from = (match.index ?? 0) + match[0].length;
  }
  if (label) lines.push([label, details.slice(from).trim()]);
  else if (details.trim()) lines.push(['', details.trim()]);
  return lines;
}
