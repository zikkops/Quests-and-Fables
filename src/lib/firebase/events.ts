"use client";

import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from "firebase/firestore";
import { db, unavailable } from "./client";
import { withTimeout } from "./reach";
import { makeReducer, startFrom, type Action, type Live, type State } from "@/lib/tracker";
import type { Character } from "@/data/table";

/**
 * The live tracker at a real table, as an append-only log (README rule 11).
 *
 *     parties/{id}/events/{eventId}      one press of one button, by one person
 *     parties/{id}/tracker/checkpoint    the fold up to a moment, so a long
 *                                        campaign is not re-read from night one
 *
 * Nothing stores "Bram is on 12". Bram took 8 at 21:14, and 12 is what the log
 * adds up to on every screen at the table. Six people pressing at once never
 * overwrite each other, because nobody writes a number, only what happened.
 *
 * **Undo is free, and it is an event too.** It names the event it takes back,
 * and the fold skips both. Nothing is ever deleted: the rules refuse update and
 * delete on this collection outright.
 *
 * **Time is the server's.** `at` is a server timestamp, checked in the rules
 * against `request.time`, so two phones with clocks a minute apart still agree
 * on what happened first.
 */

function database() {
  const instance = db();
  if (!instance) throw new Error(unavailable());
  return instance;
}

const events = (partyId: string) => collection(database(), "parties", partyId, "events");
const checkpointDoc = (partyId: string) => doc(database(), "parties", partyId, "tracker", "checkpoint");

export type UndoAction = { type: "undo" };

export type TableEvent = {
  id: string;
  by: string;
  /** Milliseconds. An estimate until the server has confirmed it. */
  at: number;
  action: Action | UndoAction;
  /** The event this one takes back, for an undo. */
  undoes?: string;
};

export type Checkpoint = {
  party: Record<string, Live>;
  upTo: Timestamp;
  by: string;
};

export async function readCheckpoint(partyId: string): Promise<Checkpoint | null> {
  const snapshot = await withTimeout(getDoc(checkpointDoc(partyId)));
  return snapshot.exists() ? (snapshot.data() as Checkpoint) : null;
}

/**
 * Everything since the checkpoint, live.
 *
 * One listener per open campaign page, on the only collection at the table that
 * moves every few seconds during a fight. The checkpoint is what keeps this
 * small: without one, a year of Thursdays is a few thousand documents read
 * every time somebody opens the page.
 */
export function watchEvents(
  partyId: string,
  after: Timestamp | null,
  onChange: (log: TableEvent[]) => void,
  onError: (problem: Error) => void,
): () => void {
  const base = after
    ? query(events(partyId), where("at", ">", after), orderBy("at"))
    : query(events(partyId), orderBy("at"));

  return onSnapshot(
    base,
    { includeMetadataChanges: false },
    (snapshot) => {
      onChange(
        snapshot.docs.map((entry) => {
          const data = entry.data({ serverTimestamps: "estimate" }) as {
            by: string;
            at: Timestamp | null;
            action: TableEvent["action"];
            undoes?: string;
          };
          return {
            id: entry.id,
            by: data.by,
            at: data.at ? data.at.toMillis() : Date.now(),
            action: data.action,
            ...(data.undoes ? { undoes: data.undoes } : {}),
          };
        }),
      );
    },
    (problem) => onError(problem),
  );
}

/**
 * Append one press. The id is made here rather than by the server, so the page
 * can show the press before the write lands and recognise it when it does.
 */
export function newEventId(partyId: string): string {
  return doc(events(partyId)).id;
}

/** Drop anything undefined, which Firestore refuses, and nothing else. */
const clean = (action: Action | UndoAction) =>
  Object.fromEntries(Object.entries(action).filter(([, value]) => value !== undefined));

export const logEvent = (
  partyId: string,
  id: string,
  by: string,
  action: Action | UndoAction,
  undoes?: string,
) =>
  setDoc(doc(events(partyId), id), {
    by,
    at: serverTimestamp(),
    action: clean(action),
    ...(undoes ? { undoes } : {}),
  });

/**
 * Fold everything up to and including `upTo` into the checkpoint. Game master
 * only, and only from a fold of events the server has confirmed: a checkpoint
 * that included a press still in flight could count it twice.
 */
export const writeCheckpoint = (
  partyId: string,
  by: string,
  party: Record<string, Live>,
  upTo: number,
) =>
  setDoc(checkpointDoc(partyId), {
    party,
    upTo: Timestamp.fromMillis(upTo),
    by,
    at: serverTimestamp(),
  });

/* ==========================================================================
   The fold
   ========================================================================== */

/** Which events still count: every undo, and everything an undo named, drops out. */
export function standing(log: TableEvent[]): TableEvent[] {
  const undone = new Set(log.filter((event) => event.undoes).map((event) => event.undoes));
  return log.filter((event) => event.action.type !== "undo" && !undone.has(event.id));
}

/**
 * The state of the table: the checkpoint, then every standing event in order.
 *
 * `said` is whatever the last event said, so the live line under the controls
 * reads the same on every screen.
 */
export function fold(
  sheets: Character[],
  from: Record<string, Live> | undefined,
  log: TableEvent[],
): State {
  const reducer = makeReducer(sheets);
  const start = startFrom(sheets, from);
  const ordered = [...standing(log)].sort((a, b) => a.at - b.at);

  return ordered.reduce<State>(
    (state, event) => reducer(state, event.action as Action),
    log.length === 0 ? start : { ...start, said: "" },
  );
}

/** How many standing events before it is worth folding them into the checkpoint. */
export const CHECKPOINT_AFTER = 120;
