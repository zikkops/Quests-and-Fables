"use client";

import { useMemo, useReducer, useState } from "react";
import { makeReducer, startFrom, type Action, type State } from "@/lib/tracker";
import {
  ABILITIES,
  CONDITIONS,
  PARTY,
  SKILLS,
  initiative,
  passivePerception,
  saveMod,
  signed,
  skillMod,
  type Character,
} from "@/data/table";
import styles from "./Tracker.module.css";

/**
 * The tracker, small enough to sit on a homepage and real enough to poke.
 *
 * It used to be a picture of a dashboard. A picture cannot show the one thing
 * worth showing, which is how little work it is: spend a slot, drop a
 * condition on somebody, call a long rest and watch four sheets refill at once.
 * So it is a working reducer over four made up characters, and every rule it
 * obeys is the rule the real tracker will obey.
 *
 * Three of those rules matter more than the rest.
 *
 * **Nothing asks what class anyone is.** A short rest gives back the slots
 * whose `recovery` says "short", which happens to be the warlock's, and no line
 * of this file knows the word warlock. README rule 11, in the smallest possible
 * space.
 *
 * **Exhaustion is a level, not a flag.** It is the condition every table
 * forgets, so it counts up on repeated presses and a long rest takes one off.
 *
 * **No dice.** Modifiers are shown so you can roll your own. The moment this
 * demo rolls something it is telling a lie about what the product is.
 */

/**
 * What a real table hands the tracker instead of letting it keep its own state.
 *
 * `state` is the fold of the table's event log, `act` appends to it, and
 * `canAct` says whether this person may press a given button: a player works
 * their own sheet, the game master works all of them. The rules say the same
 * thing again, and they are the ones that count.
 */
export type LiveTable = {
  state: State;
  act: (action: Action) => void;
  canAct: (action: Action) => boolean;
  /** Take back the last thing this person did, if there is one. */
  undo?: { label: string; run: () => void };
  /** Shown in the bar instead of "A game master's view". */
  label?: string;
};

export default function Tracker({
  party = PARTY,
  live,
}: {
  party?: Character[];
  live?: LiveTable;
}) {
  const reducer = useMemo(() => makeReducer(party), [party]);
  const [local, localDispatch] = useReducer(reducer, party, (sheets) => startFrom(sheets));
  const state = live ? live.state : local;
  const dispatch = (action: Action) => (live ? live.act(action) : localDispatch(action));
  const may = (action: Action) => (live ? live.canAct(action) : true);
  const [picking, setPicking] = useState<string | null>(null);
  /* How much the next press is worth, per character. Input, not sheet state,
     so it never belongs in the reducer. */
  const [amounts, setAmounts] = useState<Record<string, number>>({});

  return (
        <div className={styles.demo}>
          <div className={styles.bar}>
            <p className={styles.demoLabel}>{live?.label ?? <>A game master&rsquo;s view</>}</p>

            <div className={styles.controls}>
              {may({ type: "rest", long: false }) ? (
                <>
                  <button
                    type="button"
                    className={styles.rest}
                    onClick={() => dispatch({ type: "rest", long: false })}
                  >
                    Short rest
                  </button>
                  <button
                    type="button"
                    className={styles.restLong}
                    onClick={() => dispatch({ type: "rest", long: true })}
                  >
                    Long rest
                  </button>
                </>
              ) : null}
              {live ? (
                live.undo ? (
                  <button type="button" className={styles.reset} onClick={live.undo.run}>
                    {live.undo.label}
                  </button>
                ) : null
              ) : (
                <button
                  type="button"
                  className={styles.reset}
                  onClick={() => dispatch({ type: "reset" })}
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          <p className={styles.said} aria-live="polite">
            {state.said}
          </p>

          <div className={styles.cards}>
            {party.map((sheet) => {
              const live = state.party[sheet.id];
              if (!live) return null;
              /* Whether this person may touch this sheet at all. */
              const mine = may({ type: "hp", id: sheet.id, by: 0 });
              const pct = Math.max(0, Math.round((live.hp / sheet.hpMax) * 100));
              const low = pct <= 25;

              /*
                The bar carries the shield as well as the health.

                It is scaled to whichever is bigger, the hit point maximum or
                what they are actually standing behind, so a full sheet with
                temporary hit points on top reads as a full bar with a gold cap
                rather than a green bar that has mysteriously shrunk. With no
                temporary hit points the scale is the maximum and nothing about
                the bar changes.
              */
              const shielded = Math.max(0, live.hp) + live.temp;
              const scale = Math.max(sheet.hpMax, shielded);
              const hpWidth = (Math.max(0, live.hp) / scale) * 100;
              const tempWidth = (live.temp / scale) * 100;
              const dead = live.hp <= -sheet.hpMax;
              const down = live.hp <= 0 && !dead;
              const amount = amounts[sheet.id] ?? 5;

              return (
                <article
                  key={sheet.id}
                  data-character={sheet.id}
                  className={dead ? `${styles.card} ${styles.dead}` : styles.card}
                >
                  {dead ? (
                    <div className={styles.deadMark}>
                      <p className={styles.deadWord} aria-hidden="true">
                        Dead
                      </p>
                      {may({ type: "revive", id: sheet.id }) ? (
                        <button
                          type="button"
                          className={styles.revive}
                          onClick={() => dispatch({ type: "revive", id: sheet.id })}
                          aria-label={`Revive ${sheet.name}`}
                        >
                          Revive
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                  {/*
                    A fieldset, so death disables every control on the sheet in
                    one attribute and disables it properly. Greying the card out
                    is not the same as making it unusable: a keyboard would have
                    tabbed straight into the buttons behind the banner, and a
                    pointer would have reached them the moment the banner did not
                    cover them exactly.
                  */}
                  <fieldset className={styles.body} disabled={dead || !mine}>
                  <header className={styles.cardHead}>
                    <p className={styles.name}>{sheet.name}</p>
                    <p className={styles.build}>{sheet.build}</p>
                  </header>

                  <div className={styles.hpRow}>
                    <p className={styles.hpNumbers}>
                      <span className={low ? styles.hpLow : styles.hp}>{live.hp}</span>
                      <span className={styles.hpMax}>/ {sheet.hpMax}</span>
                      {live.temp > 0 ? (
                        <span
                          className={styles.temp}
                          title="Temporary hit points. Damage takes these first."
                        >
                          +{live.temp}
                        </span>
                      ) : null}
                    </p>
                    {/*
                      The amount is typed, because damage is never five. The
                      buttons either side of it apply it as damage or as healing,
                      which keeps the whole control to three small things in a
                      card this narrow.
                    */}
                    <div className={styles.hpButtons}>
                      <button
                        type="button"
                        className={styles.step}
                        onClick={() => dispatch({ type: "hp", id: sheet.id, by: -amount })}
                        aria-label={`Take ${amount} off ${sheet.name}`}
                      >
                        −
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={999}
                        value={amount}
                        className={styles.amount}
                        aria-label={`How much to take off or give back to ${sheet.name}`}
                        onChange={(event) =>
                          setAmounts({
                            ...amounts,
                            [sheet.id]: Math.max(0, Math.min(999, Number(event.target.value) || 0)),
                          })
                        }
                      />
                      <button
                        type="button"
                        className={styles.step}
                        onClick={() => dispatch({ type: "hp", id: sheet.id, by: amount })}
                        aria-label={`Give ${sheet.name} back ${amount}`}
                      >
                        +
                      </button>
                      <button
                        type="button"
                        className={styles.stepTemp}
                        onClick={() => dispatch({ type: "temp", id: sheet.id, by: amount })}
                        aria-label={`Give ${sheet.name} ${amount} temporary hit points`}
                      >
                        T
                      </button>
                    </div>
                  </div>

                  <div className={styles.track}>
                    <span
                      className={low ? styles.fillLow : styles.fill}
                      style={{ width: `${hpWidth}%` }}
                    />
                    {live.temp > 0 ? (
                      <span className={styles.fillTemp} style={{ width: `${tempWidth}%` }} />
                    ) : null}
                  </div>

                  <dl className={styles.stats}>
                    <div className={styles.stat}>
                      <dt>AC</dt>
                      <dd>{sheet.ac}</dd>
                    </div>
                    <div className={styles.stat}>
                      <dt>Init</dt>
                      <dd>{signed(initiative(sheet))}</dd>
                    </div>
                    <div className={styles.stat}>
                      <dt>Passive</dt>
                      <dd>{passivePerception(sheet)}</dd>
                    </div>
                  </dl>

                  {/*
                    All eighteen skills and all six saves, folded away, and the
                    proficient ones are marked rather than listed separately.
                    Showing three at the top as well was showing the same numbers
                    twice and making the card taller for it, and it implied the
                    other fifteen were unavailable. They are not: nobody is
                    proficient in Nature until the night the answer is in a tree.

                    <details> rather than state, because it is the one widget the
                    browser already knows how to open with a keyboard.
                  */}
                  <details className={styles.more}>
                    <summary className={styles.moreSummary}>All skills and saves</summary>

                    <div className={styles.moreBody}>
                      <p className={styles.moreHeading}>Saving throws</p>
                      {/*
                        Each save is a labelled box rather than a row, because a
                        row of "Str +1 Dex +0 Con +2" puts more space between a
                        label and its own number than between one pair and the
                        next, and the eye pairs them wrongly. This was reported
                        as two missing saves, which is exactly what it looked
                        like.
                      */}
                      <ul className={styles.saves}>
                        {ABILITIES.map((ability) => (
                          <li
                            key={ability.key}
                            className={
                              sheet.saves.includes(ability.key) ? styles.saveOn : styles.save
                            }
                          >
                            <span className={styles.saveLabel}>{ability.label}</span>
                            <span className={styles.saveMod}>
                              {signed(saveMod(sheet, ability.key))}
                            </span>
                          </li>
                        ))}
                      </ul>

                      <p className={styles.moreHeading}>Skills</p>
                      <ul className={styles.allSkills}>
                        {SKILLS.map((skill) => {
                          const proficient = sheet.skills.includes(skill.name);
                          return (
                            <li
                              key={skill.name}
                              className={proficient ? styles.skillOn : styles.skill}
                            >
                              <span>
                                <span
                                  className={proficient ? styles.dotOn : styles.dot}
                                  aria-hidden="true"
                                />
                                {skill.name}
                              </span>
                              <span className={styles.mod}>
                                {signed(skillMod(sheet, skill.name))}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </details>

                  {sheet.attacks && sheet.attacks.length > 0 ? (
                    <ul className={styles.attacks}>
                      {sheet.attacks.map((attack) => (
                        <li key={attack.key} className={styles.attack}>
                          <span>{attack.name}</span>
                          <span className={styles.mod}>
                            {signed(attack.toHit)}, {attack.damage}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  {sheet.resources && sheet.resources.length > 0 ? (
                    <div className={styles.slots}>
                      {sheet.resources.map((row) => {
                        const used = live.used?.[row.key] ?? 0;
                        return (
                          <div key={row.key} className={styles.slotRow}>
                            <span className={styles.resourceLabel}>
                              {row.label}
                              {row.recovery === "short" ? (
                                <span className={styles.short} title="Comes back on a short rest">
                                  ↻
                                </span>
                              ) : null}
                            </span>
                            {row.total <= 12 ? (
                              <span className={styles.pips}>
                                {Array.from({ length: row.total }, (_, i) => {
                                  const open = i < row.total - used;
                                  return (
                                    <button
                                      key={i}
                                      type="button"
                                      className={open ? styles.pip : styles.pipSpent}
                                      aria-label={
                                        open
                                          ? `Use ${row.label} for ${sheet.name}`
                                          : `Give ${sheet.name} back a use of ${row.label}`
                                      }
                                      onClick={() =>
                                        dispatch({ type: "resource", id: sheet.id, key: row.key, spend: open })
                                      }
                                    />
                                  );
                                })}
                              </span>
                            ) : (
                              /* A pool of twenty focus points is a counter, not twenty buttons. */
                              <span className={styles.counter}>
                                <button
                                  type="button"
                                  className={styles.step}
                                  disabled={used >= row.total}
                                  onClick={() => dispatch({ type: "resource", id: sheet.id, key: row.key, spend: true })}
                                  aria-label={`Spend one ${row.label} for ${sheet.name}`}
                                >
                                  −
                                </button>
                                <span className={styles.counterValue}>
                                  {row.total - used} / {row.total}
                                </span>
                                <button
                                  type="button"
                                  className={styles.step}
                                  disabled={used <= 0}
                                  onClick={() => dispatch({ type: "resource", id: sheet.id, key: row.key, spend: false })}
                                  aria-label={`Give ${sheet.name} back one ${row.label}`}
                                >
                                  +
                                </button>
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : null}

                  {sheet.slots.length > 0 ? (
                    <div className={styles.slots}>
                      {sheet.slots.map((slot) => {
                        const spent = live.spent[slot.level];
                        return (
                          <div key={slot.level} className={styles.slotRow}>
                            <span className={styles.slotLevel}>
                              {slot.level}
                              {slot.recovery === "short" ? (
                                <span className={styles.short} title="Comes back on a short rest">
                                  ↻
                                </span>
                              ) : null}
                            </span>
                            <span className={styles.pips}>
                              {Array.from({ length: slot.total }, (_, i) => {
                                const open = i < slot.total - spent;
                                return (
                                  <button
                                    key={i}
                                    type="button"
                                    className={open ? styles.pip : styles.pipSpent}
                                    aria-label={
                                      open
                                        ? `Spend a level ${slot.level} slot for ${sheet.name}`
                                        : `Give ${sheet.name} back a level ${slot.level} slot`
                                    }
                                    onClick={() =>
                                      dispatch({
                                        type: "slot",
                                        id: sheet.id,
                                        level: slot.level,
                                        spend: open,
                                      })
                                    }
                                  />
                                );
                              })}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className={styles.noSlots}>No spell slots</p>
                  )}

                  <div className={styles.conditions}>
                    {/* Derived, not stored: it is true whenever the number says
                        it is, so it cannot fall out of step with the number. */}
                    {down ? <span className={styles.down}>Unconscious</span> : null}

                    {live.exhaustion > 0 ? (
                      <button
                        type="button"
                        className={styles.exhaustion}
                        onClick={() => dispatch({ type: "exhaustion", id: sheet.id })}
                        aria-label={`${sheet.name} is at exhaustion ${live.exhaustion}. Add a level.`}
                      >
                        Exhaustion {live.exhaustion}
                      </button>
                    ) : null}

                    {live.conditions.map((condition) => (
                      <button
                        key={condition}
                        type="button"
                        className={styles.condition}
                        onClick={() => dispatch({ type: "condition", id: sheet.id, condition })}
                        aria-label={`Lift ${condition} from ${sheet.name}`}
                      >
                        {condition}
                        <span aria-hidden="true"> ×</span>
                      </button>
                    ))}

                    <button
                      type="button"
                      className={styles.add}
                      aria-expanded={picking === sheet.id}
                      onClick={() => setPicking(picking === sheet.id ? null : sheet.id)}
                    >
                      + Condition
                    </button>
                  </div>

                  {picking === sheet.id ? (
                    <div className={styles.picker}>
                      {CONDITIONS.map((condition) => (
                        <button
                          key={condition}
                          type="button"
                          className={
                            live.conditions.includes(condition) ? styles.pickOn : styles.pick
                          }
                          onClick={() => dispatch({ type: "condition", id: sheet.id, condition })}
                        >
                          {condition}
                        </button>
                      ))}
                      <button
                        type="button"
                        className={styles.pick}
                        onClick={() => dispatch({ type: "exhaustion", id: sheet.id })}
                      >
                        Exhaustion +1
                      </button>
                    </div>
                  ) : null}
                  </fieldset>
                </article>
              );
            })}
          </div>
        </div>
  );
}
