"use client";

import { deleteDoc, doc, onSnapshot, setDoc } from "firebase/firestore";
import { db, unavailable } from "./client";

/**
 * When and where the next night is.
 *
 *     parties/{id}/schedule/next
 *
 * Members only, written by the game master. Not on the party document, which
 * anybody can read: "Thursday at Orla's, the flat above the bakery" is exactly
 * the sort of thing rule 8 keeps away from strangers. The table needs to know
 * where to go; nobody else does.
 */

function database() {
  const instance = db();
  if (!instance) throw new Error(unavailable());
  return instance;
}

const nextDoc = (partyId: string) => doc(database(), "parties", partyId, "schedule", "next");

export type NextSession = {
  /** Start, in milliseconds. */
  at: number;
  /** How long the table expects to play. */
  minutes: number;
  where: string;
  note: string;
  updatedAt: number;
};

export const WHERE_LIMIT = 160;
export const NOTE_LIMIT = 500;

export function watchNext(
  partyId: string,
  onChange: (next: NextSession | null) => void,
  onError: (problem: Error) => void,
): () => void {
  return onSnapshot(
    nextDoc(partyId),
    (snapshot) => onChange(snapshot.exists() ? (snapshot.data() as NextSession) : null),
    (problem) => onError(problem),
  );
}

export const saveNext = (partyId: string, next: Omit<NextSession, "updatedAt">) =>
  setDoc(nextDoc(partyId), {
    at: Math.round(next.at),
    minutes: Math.round(next.minutes),
    where: next.where.trim().slice(0, WHERE_LIMIT),
    note: next.note.trim().slice(0, NOTE_LIMIT),
    updatedAt: Date.now(),
  });

export const clearNext = (partyId: string) => deleteDoc(nextDoc(partyId));
