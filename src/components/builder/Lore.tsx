import type { SpellLine, TraitLine } from "@/lib/character";
import styles from "./Sheet.module.css";

/**
 * Spells, features and the public backstory. The part of a sheet that is words
 * rather than numbers.
 *
 * Shared by the builder's preview and the table, so what a player sees while
 * writing it is what the table sees afterwards. It takes the public backstory
 * only: anything private is shown by whoever is allowed to read it, never here.
 *
 * Every `href` arrives already checked by `spellHref`, which only lets http and
 * https through. This component does not re-check it, and must not be handed a
 * link from anywhere else.
 */
export default function Lore({
  spells = [],
  traits = [],
  backstory = "",
}: {
  spells?: SpellLine[];
  traits?: TraitLine[];
  backstory?: string;
}) {
  const levels = [...new Set(spells.map((spell) => spell.level))].sort((a, b) => a - b);

  return (
    <>
      {spells.length > 0 ? (
        <section className={styles.block}>
          <h3 className={styles.blockTitle}>
            Spells
            <span className={styles.count}>{spells.length} known</span>
          </h3>
          {levels.map((level) => (
            <div key={level} className={styles.spellLevel}>
              <span className={styles.rowAbility}>
                {level === 0 ? "CANTRIPS" : `LEVEL ${level}`}
              </span>
              <ul className={styles.spellList}>
                {spells
                  .filter((spell) => spell.level === level)
                  .map((spell) => (
                    <li
                      key={spell.key}
                      title={
                        spell.time
                          ? [spell.school, spell.time, spell.range, spell.components, spell.duration]
                              .filter(Boolean)
                              .join(". ")
                          : undefined
                      }
                    >
                      {spell.href ? (
                        <a
                          href={spell.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.spellLink}
                        >
                          {spell.name}
                        </a>
                      ) : (
                        spell.name
                      )}
                      {spell.concentration ? (
                        <abbr className={styles.spellTag} title="Concentration">C</abbr>
                      ) : null}
                      {spell.ritual ? (
                        <abbr className={styles.spellTag} title="Ritual">R</abbr>
                      ) : null}
                    </li>
                  ))}
              </ul>
            </div>
          ))}
          <p className={styles.note}>Each name opens in a new tab.</p>
        </section>
      ) : null}

      {traits.length > 0 ? (
        <section className={styles.block}>
          <h3 className={styles.blockTitle}>Features and traits</h3>
          <dl className={styles.traits}>
            {traits.map((trait) => (
              <div key={trait.key} className={styles.trait}>
                <dt className={styles.traitName}>{trait.name || "Untitled"}</dt>
                {trait.text ? <dd className={styles.prose}>{trait.text}</dd> : null}
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {backstory ? (
        <section className={styles.block}>
          <h3 className={styles.blockTitle}>Backstory</h3>
          <p className={styles.prose}>{backstory}</p>
        </section>
      ) : null}
    </>
  );
}
