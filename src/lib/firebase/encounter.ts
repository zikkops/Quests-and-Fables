"use client";

import { deleteDoc, doc, onSnapshot, setDoc } from "firebase/firestore";
import { db, unavailable } from "./client";

/**
 * A fight, in two documents with two audiences.
 *
 *     parties/{id}/encounter/current   the initiative order. The whole table
 *                                      reads it, the game master alone writes it.
 *     parties/{id}/gmTable/foes        the monsters' hit points, armour and
 *                                      notes. The game master's alone.
 *
 * The split is the feature. Everybody needs to see whose turn it is. Nobody but
 * the game master should see that the ogre is on 9, because a table that can
 * read the ogre's hit points plays the ogre's hit points rather than the fight.
 * A rule cannot hide one field of a readable document, so the foes live one
 * document over, as the sheets' private halves do.
 *
 * Nothing rolls. An initiative count is what somebody rolled on real dice at a
 * real table and said out loud, typed in by the game master. A monster's
 * default is the fixed initiative score printed in its SRD stat block, which is
 * the book's own alternative to rolling.
 */

function database() {
  const instance = db();
  if (!instance) throw new Error(unavailable());
  return instance;
}

const currentDoc = (partyId: string) => doc(database(), "parties", partyId, "encounter", "current");
const foesDoc = (partyId: string) => doc(database(), "parties", partyId, "gmTable", "foes");

export type Combatant = {
  key: string;
  name: string;
  /** The count, as rolled at the table. Ties keep the order they were added in. */
  init: number;
  kind: "pc" | "foe";
  /** For a character, whose sheet. Their screen lights up on their turn. */
  sheetId?: string;
};

export type Encounter = {
  active: boolean;
  round: number;
  /** Index into `order` of whoever is acting. */
  turn: number;
  order: Combatant[];
  updatedAt: number;
};

export type Foe = {
  key: string;
  /** The SRD stat block it came from, if any. */
  monster?: string;
  name: string;
  hp: number;
  hpMax: number;
  ac: number;
  conditions: string[];
  note: string;
};

export const MAX_COMBATANTS = 40;

export const emptyEncounter = (): Encounter => ({
  active: false,
  round: 1,
  turn: 0,
  order: [],
  updatedAt: Date.now(),
});

/** Highest first. A stable sort, so a tie stays in the order the game master settled it. */
export const sortOrder = (order: Combatant[]) =>
  order
    .map((combatant, index) => ({ combatant, index }))
    .sort((a, b) => b.combatant.init - a.combatant.init || a.index - b.index)
    .map(({ combatant }) => combatant);

export function watchEncounter(
  partyId: string,
  onChange: (encounter: Encounter | null) => void,
  onError: (problem: Error) => void,
): () => void {
  return onSnapshot(
    currentDoc(partyId),
    (snapshot) => onChange(snapshot.exists() ? (snapshot.data() as Encounter) : null),
    (problem) => onError(problem),
  );
}

export const saveEncounter = (partyId: string, encounter: Encounter) =>
  setDoc(currentDoc(partyId), {
    active: encounter.active,
    round: encounter.round,
    turn: encounter.turn,
    order: encounter.order.slice(0, MAX_COMBATANTS).map((combatant) => ({
      key: combatant.key,
      name: combatant.name.slice(0, 60),
      init: combatant.init,
      kind: combatant.kind,
      ...(combatant.sheetId ? { sheetId: combatant.sheetId } : {}),
    })),
    updatedAt: Date.now(),
  });

export const clearEncounter = (partyId: string) => deleteDoc(currentDoc(partyId));

export function watchFoes(
  partyId: string,
  onChange: (foes: Foe[]) => void,
  onError: (problem: Error) => void,
): () => void {
  return onSnapshot(
    foesDoc(partyId),
    (snapshot) => onChange(snapshot.exists() ? ((snapshot.data().foes ?? []) as Foe[]) : []),
    (problem) => onError(problem),
  );
}

export const saveFoes = (partyId: string, foes: Foe[]) =>
  setDoc(foesDoc(partyId), {
    foes: foes.slice(0, MAX_COMBATANTS).map((foe) => ({
      key: foe.key,
      ...(foe.monster ? { monster: foe.monster } : {}),
      name: foe.name.slice(0, 60),
      hp: foe.hp,
      hpMax: foe.hpMax,
      ac: foe.ac,
      conditions: foe.conditions,
      note: foe.note.slice(0, 500),
    })),
    updatedAt: Date.now(),
  });
