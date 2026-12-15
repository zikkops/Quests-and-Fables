"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CHECKPOINT_AFTER,
  fold,
  logEvent,
  newEventId,
  readCheckpoint,
  standing,
  watchEvents,
  writeCheckpoint,
  type Checkpoint,
  type TableEvent,
} from "@/lib/firebase/events";
import type { Action } from "@/lib/tracker";
import type { Character } from "@/data/table";
import Tracker from "../Tracker";
import styles from "./Campaign.module.css";

/**
 * The tracker, shared. Every screen at the table runs the same fold over the
 * same log, so the game master dealing 8 to Bram is on Bram's phone a moment
 * later, and on the next page load, and on next Thursday's.
 *
 * Presses show at once. Each one is held here as pending until the log comes
 * back with it, so a slow connection costs nothing but the green tick; a write
 * the rules refuse is dropped from pending and says why.
 */
export default function LiveTracker({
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
  const [checkpoint, setCheckpoint] = useState<Checkpoint | null | undefined>(undefined);
  const [log, setLog] = useState<TableEvent[]>([]);
  const [pending, setPending] = useState<TableEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const checkpointing = useRef(false);

  useEffect(() => {
    let alive = true;
    readCheckpoint(partyId)
      .then((found) => {
        if (alive) setCheckpoint(found);
      })
      .catch(() => {
        /* No checkpoint readable is the same as none: fold from the start. */
        if (alive) setCheckpoint(null);
      });
    return () => {
      alive = false;
    };
  }, [partyId]);

  useEffect(() => {
    if (checkpoint === undefined) return;
    return watchEvents(
      partyId,
      checkpoint?.upTo ?? null,
      (next) => {
        setLog(next);
        /* Anything the log now holds is no longer pending. */
        const arrived = new Set(next.map((event) => event.id));
        setPending((now) => now.filter((event) => !arrived.has(event.id)));
      },
      (problem) => setError(problem.message),
    );
  }, [partyId, checkpoint]);

  const everything = useMemo(() => [...log, ...pending], [log, pending]);
  const state = useMemo(
    () => fold(sheets, checkpoint?.party, everything),
    [sheets, checkpoint, everything],
  );

  /*
    The checkpoint, written by the game master's screen when the log has grown
    long enough to be worth it. Only confirmed events go in, never pending ones,
    and only one write at a time. After it lands the listener restarts from the
    new mark, which is the whole point: fewer documents on the next load.
  */
  useEffect(() => {
    if (role !== "gm" || checkpointing.current || pending.length > 0) return;
    const confirmed = standing(log);
    if (confirmed.length < CHECKPOINT_AFTER) return;

    const upTo = Math.max(...log.map((event) => event.at));
    const party = fold(sheets, checkpoint?.party, log).party;
    checkpointing.current = true;

    writeCheckpoint(partyId, uid, party, upTo)
      .then(() => readCheckpoint(partyId))
      .then((fresh) => {
        if (fresh) setCheckpoint(fresh);
      })
      .catch(() => {
        /* A missed checkpoint costs reads, not correctness. Try again later. */
      })
      .finally(() => {
        checkpointing.current = false;
      });
  }, [role, log, pending, sheets, checkpoint, partyId, uid]);

  const send = (action: TableEvent["action"], undoes?: string) => {
    setError(null);
    const id = newEventId(partyId);
    const event: TableEvent = { id, by: uid, at: Date.now(), action, ...(undoes ? { undoes } : {}) };
    setPending((now) => [...now, event]);

    logEvent(partyId, id, uid, action, undoes).catch((problem: Error) => {
      setPending((now) => now.filter((entry) => entry.id !== id));
      setError(
        problem.message.includes("permission")
          ? "That was not saved. You can change your own sheet, and the game master can change any of them."
          : problem.message,
      );
    });
  };

  /*
    What this person may press. The rules say the same, and they decide; this
    only keeps the buttons honest so nobody presses something that will bounce.
  */
  const canAct = (action: Action) => {
    if (role === "gm") return action.type !== "reset";
    if (action.type === "rest" || action.type === "revive" || action.type === "reset") return false;
    return "id" in action && action.id === uid;
  };

  /* The last standing thing this person did, or for the game master anybody's. */
  const lastUndoable = useMemo(() => {
    const live = standing(everything)
      .filter((event) => role === "gm" || event.by === uid)
      .sort((a, b) => b.at - a.at);
    return live[0] ?? null;
  }, [everything, role, uid]);

  const undoLabel = lastUndoable ? describe(lastUndoable.action as Action, sheets) : "";

  return (
    <>
      {error ? <p className={styles.error}>{error}</p> : null}
      <Tracker
        party={sheets}
        live={{
          state,
          act: (action) => send(action),
          canAct,
          undo: lastUndoable
            ? { label: `Undo: ${undoLabel}`, run: () => send({ type: "undo" }, lastUndoable.id) }
            : undefined,
          label: role === "gm" ? "Every sheet at the table, live" : "Your sheet is yours to work. Everyone sees it.",
        }}
      />
    </>
  );
}

/** A short name for an event, for the undo button. */
function describe(action: Action, sheets: Character[]): string {
  const who = "id" in action ? sheets.find((sheet) => sheet.id === action.id)?.name ?? "somebody" : "";
  switch (action.type) {
    case "hp":
      return action.by < 0 ? `${-action.by} damage to ${who}` : `${action.by} healing for ${who}`;
    case "temp":
      return `temporary hit points for ${who}`;
    case "slot":
      return `${who}'s level ${action.level} slot`;
    case "resource":
      return `${who}'s ${action.key.replace(/-/g, " ")}`;
    case "condition":
      return `${action.condition} on ${who}`;
    case "exhaustion":
      return `${who}'s exhaustion`;
    case "revive":
      return `reviving ${who}`;
    case "rest":
      return action.long ? "the long rest" : "the short rest";
    default:
      return "that";
  }
}
