"use client";

import { useEffect, useMemo, useState } from "react";
import {
  clearEncounter,
  emptyEncounter,
  MAX_COMBATANTS,
  saveEncounter,
  saveFoes,
  sortOrder,
  watchEncounter,
  watchFoes,
  type Combatant,
  type Encounter,
  type Foe,
} from "@/lib/firebase/encounter";
import { initiativeScore, loadMonsters, type Monster } from "@/lib/monsters";
import { CONDITIONS, type Character } from "@/data/table";
import MonsterBook, { StatBlock } from "./MonsterBook";
import styles from "./Table.module.css";

const key = () => Math.random().toString(36).slice(2, 10);

/**
 * A fight: the initiative order, and for the game master, the other side.
 *
 * **Everybody sees the order. Only the game master changes it.** Players at a
 * real table roll their own initiative on real dice and say the number out
 * loud; the game master types it in. Nobody's phone rolls anything, and a
 * player's screen lights up when it is their turn.
 *
 * The game master's half sits under it and nobody else gets it: the monsters'
 * hit points, armour and stat blocks, from the SRD bestiary.
 */
export default function Fight({
  partyId,
  uid,
  role,
  sheets,
}: {
  partyId: string;
  uid: string;
  role: "gm" | "player";
  sheets: Character[];
}) {
  const [encounter, setEncounter] = useState<Encounter | null>(null);
  const [foes, setFoes] = useState<Foe[]>([]);
  const [error, setError] = useState<string | null>(null);
  const gm = role === "gm";

  useEffect(
    () => watchEncounter(partyId, setEncounter, (problem) => setError(problem.message)),
    [partyId],
  );

  useEffect(() => {
    if (!gm) return;
    return watchFoes(partyId, setFoes, (problem) => setError(problem.message));
  }, [gm, partyId]);

  const order = useMemo(() => encounter?.order ?? [], [encounter]);
  const current = encounter?.active ? order[encounter.turn] : undefined;

  const commit = (next: Encounter) => {
    setError(null);
    setEncounter(next);
    saveEncounter(partyId, next).catch((problem: Error) => setError(problem.message));
  };

  const commitFoes = (next: Foe[]) => {
    setError(null);
    setFoes(next);
    saveFoes(partyId, next).catch((problem: Error) => setError(problem.message));
  };

  /** Re-sort, keeping whoever is acting as the one acting. */
  const withOrder = (base: Encounter, nextOrder: Combatant[]): Encounter => {
    const acting = base.order[base.turn]?.key;
    const sorted = sortOrder(nextOrder);
    const turn = Math.max(0, sorted.findIndex((combatant) => combatant.key === acting));
    return { ...base, order: sorted, turn: Math.min(turn, Math.max(0, sorted.length - 1)) };
  };

  const add = (combatants: Combatant[]) => {
    const base = encounter ?? emptyEncounter();
    commit(withOrder(base, [...base.order, ...combatants].slice(0, MAX_COMBATANTS)));
  };

  const remove = (combatantKey: string) => {
    if (!encounter) return;
    const index = encounter.order.findIndex((combatant) => combatant.key === combatantKey);
    const nextOrder = encounter.order.filter((combatant) => combatant.key !== combatantKey);
    const turn = index < encounter.turn ? encounter.turn - 1 : encounter.turn;
    commit({ ...encounter, order: nextOrder, turn: Math.max(0, Math.min(turn, nextOrder.length - 1)) });
    if (foes.some((foe) => foe.key === combatantKey)) {
      commitFoes(foes.filter((foe) => foe.key !== combatantKey));
    }
  };

  const setInit = (combatantKey: string, init: number) => {
    if (!encounter) return;
    commit(
      withOrder(
        encounter,
        encounter.order.map((combatant) => (combatant.key === combatantKey ? { ...combatant, init } : combatant)),
      ),
    );
  };

  const step = (by: 1 | -1) => {
    if (!encounter || encounter.order.length === 0) return;
    const size = encounter.order.length;
    let turn = encounter.turn + by;
    let round = encounter.round;
    if (turn >= size) {
      turn = 0;
      round += 1;
    } else if (turn < 0) {
      turn = round > 1 ? size - 1 : 0;
      round = Math.max(1, round - (round > 1 ? 1 : 0));
    }
    commit({ ...encounter, turn, round });
  };

  const addMonsters = (monster: Monster, count: number) => {
    const existing = foes.filter((foe) => foe.monster === monster.key).length;
    const made: Foe[] = Array.from({ length: count }, (_, i) => ({
      key: key(),
      monster: monster.key,
      name: count === 1 && existing === 0 ? monster.name : `${monster.name} ${existing + i + 1}`,
      hp: monster.hp,
      hpMax: monster.hp,
      ac: monster.ac,
      conditions: [],
      note: "",
    }));
    commitFoes([...foes, ...made]);
    add(made.map((foe) => ({ key: foe.key, name: foe.name, init: initiativeScore(monster), kind: "foe" })));
  };

  return (
    <section className={styles.panel}>
      <div className={styles.panelHead}>
        <h3 className={styles.title}>Initiative</h3>
        <span className={styles.quietInline}>
          {encounter?.active
            ? `Round ${encounter.round}${current ? `, ${current.name} to act` : ""}`
            : order.length > 0
              ? "Ready, not started"
              : "No fight on"}
        </span>
      </div>

      {error ? <p className={styles.error}>{error}</p> : null}

      {order.length === 0 ? (
        <p className={styles.quiet}>
          {gm
            ? "Ask the table to roll initiative, then put each count in below. Monsters come in from the bestiary at their printed score."
            : "When a fight starts, the order shows here and your turn lights up. The game master keeps it."}
        </p>
      ) : (
        <ol className={styles.order}>
          {order.map((combatant, index) => {
            const acting = encounter?.active && index === encounter.turn;
            const yours = combatant.sheetId === uid;
            return (
              <li
                key={combatant.key}
                className={[
                  styles.combatant,
                  acting ? styles.acting : "",
                  yours ? styles.yours : "",
                  combatant.kind === "foe" ? styles.foe : "",
                ].join(" ")}
                aria-current={acting ? "step" : undefined}
              >
                {gm ? (
                  <input
                    className={styles.initInput}
                    type="number"
                    value={combatant.init}
                    aria-label={`Initiative for ${combatant.name}`}
                    onChange={(e) => setInit(combatant.key, Number(e.target.value) || 0)}
                  />
                ) : (
                  <span className={styles.init}>{combatant.init}</span>
                )}
                <span className={styles.combatantName}>
                  {combatant.name}
                  {acting && yours ? <strong className={styles.yourTurn}> Your turn</strong> : null}
                </span>
                {gm ? (
                  <button
                    type="button"
                    className={styles.iconButton}
                    onClick={() => remove(combatant.key)}
                    aria-label={`Take ${combatant.name} out of the order`}
                  >
                    ×
                  </button>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}

      {gm ? (
        <>
          {order.length > 0 ? (
            <div className={styles.row}>
              {encounter?.active ? (
                <>
                  <button type="button" className={styles.secondary} onClick={() => step(-1)}>
                    Back
                  </button>
                  <button type="button" className={styles.primary} onClick={() => step(1)}>
                    Next turn
                  </button>
                  <button
                    type="button"
                    className={styles.secondary}
                    onClick={() => encounter && commit({ ...encounter, active: false })}
                  >
                    End the fight
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className={styles.primary}
                  onClick={() => encounter && commit({ ...encounter, active: true, turn: 0, round: 1 })}
                >
                  Start the fight
                </button>
              )}
              <button
                type="button"
                className={styles.plainButton}
                onClick={() => {
                  setEncounter(null);
                  clearEncounter(partyId).catch((problem: Error) => setError(problem.message));
                  commitFoes([]);
                }}
              >
                Clear it all
              </button>
            </div>
          ) : null}

          <AddCharacter
            sheets={sheets.filter((sheet) => !order.some((combatant) => combatant.sheetId === sheet.id))}
            onAdd={(sheet, init) =>
              add([{ key: sheet.id, name: sheet.name, init, kind: "pc", sheetId: sheet.id }])
            }
          />

          <Foes foes={foes} onChange={commitFoes} onRename={(foeKey, name) => {
            if (!encounter) return;
            commit({
              ...encounter,
              order: encounter.order.map((combatant) => (combatant.key === foeKey ? { ...combatant, name } : combatant)),
            });
          }} />

          <details className={styles.details}>
            <summary className={styles.summary}>The bestiary: 330 SRD monsters</summary>
            <MonsterBook onAdd={addMonsters} />
          </details>
        </>
      ) : null}
    </section>
  );
}

/** A character into the order, at the number their player rolled. */
function AddCharacter({
  sheets,
  onAdd,
}: {
  sheets: Character[];
  onAdd: (sheet: Character, init: number) => void;
}) {
  const [chosen, setChosen] = useState("");
  const [init, setInit] = useState("");

  if (sheets.length === 0) return null;
  const sheet = sheets.find((entry) => entry.id === chosen) ?? sheets[0];

  return (
    <form
      className={styles.row}
      onSubmit={(e) => {
        e.preventDefault();
        if (init.trim() === "") return;
        onAdd(sheet, Number(init));
        setInit("");
        setChosen("");
      }}
    >
      <label className={styles.label}>
        Character
        <select className={styles.select} value={sheet.id} onChange={(e) => setChosen(e.target.value)}>
          {sheets.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.name}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.label}>
        Rolled
        <input
          className={styles.number}
          type="number"
          value={init}
          placeholder="17"
          onChange={(e) => setInit(e.target.value)}
        />
      </label>
      <button type="submit" className={styles.secondary} disabled={init.trim() === ""}>
        Add to the order
      </button>
    </form>
  );
}

/**
 * The other side, for the game master's eyes only: hit points, armour,
 * conditions and the stat block, per foe.
 */
function Foes({
  foes,
  onChange,
  onRename,
}: {
  foes: Foe[];
  onChange: (foes: Foe[]) => void;
  onRename: (key: string, name: string) => void;
}) {
  const [amounts, setAmounts] = useState<Record<string, number>>({});
  const [reading, setReading] = useState<string | null>(null);
  const [monsters, setMonsters] = useState<Monster[] | null>(null);

  useEffect(() => {
    if (!reading || monsters) return;
    let alive = true;
    loadMonsters().then((all) => {
      if (alive) setMonsters(all);
    });
    return () => {
      alive = false;
    };
  }, [reading, monsters]);

  if (foes.length === 0) return null;

  const edit = (foeKey: string, change: (foe: Foe) => Foe) =>
    onChange(foes.map((foe) => (foe.key === foeKey ? change(foe) : foe)));

  return (
    <div className={styles.foes}>
      <p className={styles.subhead}>Their side. Only you can see this.</p>
      {foes.map((foe) => {
        const amount = amounts[foe.key] ?? 5;
        const down = foe.hp <= 0;
        const block = reading === foe.key && foe.monster
          ? monsters?.find((monster) => monster.key === foe.monster)
          : null;
        return (
          <div key={foe.key} className={down ? `${styles.foeCard} ${styles.foeDown}` : styles.foeCard}>
            <div className={styles.foeHead}>
              <input
                className={styles.foeName}
                value={foe.name}
                aria-label="Name"
                onChange={(e) => edit(foe.key, (now) => ({ ...now, name: e.target.value }))}
                onBlur={(e) => onRename(foe.key, e.target.value)}
              />
              <span className={styles.quietInline}>AC {foe.ac}</span>
              <span className={down ? styles.hpDown : styles.hp}>
                {foe.hp} / {foe.hpMax}
              </span>
            </div>
            <div className={styles.row}>
              <button
                type="button"
                className={styles.stepButton}
                onClick={() => edit(foe.key, (now) => ({ ...now, hp: Math.max(0, now.hp - amount) }))}
                aria-label={`Take ${amount} off ${foe.name}`}
              >
                −
              </button>
              <input
                className={styles.number}
                type="number"
                min={1}
                value={amount}
                aria-label={`Amount for ${foe.name}`}
                onChange={(e) =>
                  setAmounts({ ...amounts, [foe.key]: Math.max(0, Math.min(999, Number(e.target.value) || 0)) })
                }
              />
              <button
                type="button"
                className={styles.stepButton}
                onClick={() => edit(foe.key, (now) => ({ ...now, hp: Math.min(now.hpMax, now.hp + amount) }))}
                aria-label={`Give ${foe.name} back ${amount}`}
              >
                +
              </button>
              <select
                className={styles.select}
                value=""
                aria-label={`Add a condition to ${foe.name}`}
                onChange={(e) => {
                  const condition = e.target.value;
                  if (!condition) return;
                  edit(foe.key, (now) => ({
                    ...now,
                    conditions: now.conditions.includes(condition) ? now.conditions : [...now.conditions, condition],
                  }));
                }}
              >
                <option value="">+ Condition</option>
                {CONDITIONS.map((condition) => (
                  <option key={condition} value={condition}>
                    {condition}
                  </option>
                ))}
              </select>
              {foe.monster ? (
                <button
                  type="button"
                  className={styles.plainButton}
                  onClick={() => setReading(reading === foe.key ? null : foe.key)}
                >
                  {reading === foe.key ? "Hide stat block" : "Stat block"}
                </button>
              ) : null}
            </div>
            {foe.conditions.length > 0 ? (
              <div className={styles.row}>
                {foe.conditions.map((condition) => (
                  <button
                    key={condition}
                    type="button"
                    className={styles.chip}
                    onClick={() =>
                      edit(foe.key, (now) => ({
                        ...now,
                        conditions: now.conditions.filter((entry) => entry !== condition),
                      }))
                    }
                    aria-label={`Lift ${condition} from ${foe.name}`}
                  >
                    {condition} ×
                  </button>
                ))}
              </div>
            ) : null}
            {block ? <StatBlock monster={block} /> : null}
          </div>
        );
      })}
    </div>
  );
}
