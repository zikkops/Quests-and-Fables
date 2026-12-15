"use client";

import { useEffect, useState } from "react";
import {
  clearNext,
  NOTE_LIMIT,
  saveNext,
  watchNext,
  WHERE_LIMIT,
  type NextSession as Next,
} from "@/lib/firebase/schedule";
import { downloadIcs, googleCalendarLink, type CalendarEvent } from "@/lib/calendar";
import styles from "./Table.module.css";

/** A datetime-local value, in the browser's own time zone. */
const toLocalInput = (ms: number) => {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const whenText = (ms: number) =>
  new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(ms));

const lengthText = (minutes: number) => {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} minutes`;
  return rest === 0 ? `${hours} hour${hours === 1 ? "" : "s"}` : `${hours}h ${rest}m`;
};

/**
 * When the table next sits down. The game master sets it; everybody sees it
 * and can put it in their own calendar, as a file or as a Google link. Nothing
 * is sent anywhere: the file is made in the browser.
 */
export default function NextSession({
  partyId,
  partyName,
  role,
}: {
  partyId: string;
  partyName: string;
  role: "gm" | "player";
}) {
  const [next, setNext] = useState<Next | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const gm = role === "gm";
  // Read once, when the panel opens: whether the date has passed only needs to
  // be right to the visit, not to the second.
  const [now] = useState(() => Date.now());

  useEffect(() => watchNext(partyId, setNext, (problem) => setError(problem.message)), [partyId]);

  const event: CalendarEvent | null = next
    ? {
        uid: `next-${partyId}-${next.at}@questsandfables.com`,
        title: `${partyName}: next session`,
        start: next.at,
        minutes: next.minutes,
        where: next.where || undefined,
        details: next.note || undefined,
        url: typeof window === "undefined" ? undefined : window.location.href,
      }
    : null;

  const past = next ? next.at + next.minutes * 60_000 < now : false;

  return (
    <section className={styles.panel}>
      <div className={styles.panelHead}>
        <h3 className={styles.title}>Next session</h3>
        {gm && !editing ? (
          <button type="button" className={styles.plainButton} onClick={() => setEditing(true)}>
            {next ? "Change it" : "Set a date"}
          </button>
        ) : null}
      </div>

      {error ? <p className={styles.error}>{error}</p> : null}

      {editing ? (
        <Editor
          current={next ?? null}
          onCancel={() => setEditing(false)}
          onSave={async (value) => {
            setError(null);
            try {
              await saveNext(partyId, value);
              setEditing(false);
            } catch (problem) {
              setError((problem as Error).message);
            }
          }}
          onClear={async () => {
            setError(null);
            try {
              await clearNext(partyId);
              setEditing(false);
            } catch (problem) {
              setError((problem as Error).message);
            }
          }}
        />
      ) : next === undefined ? (
        <p className={styles.quiet}>Looking…</p>
      ) : next === null ? (
        <p className={styles.quiet}>
          {gm
            ? "No date yet. Set one and the whole table can put it in their calendar."
            : "No date yet. When the game master sets one it shows here."}
        </p>
      ) : (
        <>
          <p className={styles.when}>{whenText(next.at)}</p>
          <p className={styles.quietInline}>
            {lengthText(next.minutes)}
            {next.where ? ` · ${next.where}` : ""}
            {past ? " · this has been and gone" : ""}
          </p>
          {next.note ? <p className={styles.plain}>{next.note}</p> : null}
          {event && !past ? (
            <div className={styles.row}>
              <button type="button" className={styles.secondary} onClick={() => downloadIcs(event)}>
                Add to calendar
              </button>
              <a
                className={styles.secondary}
                href={googleCalendarLink(event)}
                target="_blank"
                rel="noopener noreferrer"
              >
                Google Calendar
              </a>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

function Editor({
  current,
  onSave,
  onCancel,
  onClear,
}: {
  current: Next | null;
  onSave: (value: Omit<Next, "updatedAt">) => void;
  onCancel: () => void;
  onClear: () => void;
}) {
  const [at, setAt] = useState(current ? toLocalInput(current.at) : "");
  const [hours, setHours] = useState(current ? String(current.minutes / 60) : "3");
  const [where, setWhere] = useState(current?.where ?? "");
  const [note, setNote] = useState(current?.note ?? "");

  const start = at ? new Date(at).getTime() : NaN;
  const minutes = Math.round(Number(hours) * 60);
  const valid = Number.isFinite(start) && minutes >= 1 && minutes <= 1440;

  return (
    <form
      className={styles.panel}
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onSave({ at: start, minutes, where, note });
      }}
    >
      <div className={styles.row}>
        <label className={styles.label}>
          When
          <input
            className={styles.select}
            type="datetime-local"
            value={at}
            onChange={(e) => setAt(e.target.value)}
            required
          />
        </label>
        <label className={styles.label}>
          Hours
          <input
            className={styles.number}
            type="number"
            min={0.5}
            max={24}
            step={0.5}
            value={hours}
            onChange={(e) => setHours(e.target.value)}
          />
        </label>
      </div>
      <label className={styles.label}>
        Where (online, or the town; never a home address)
        <input
          className={styles.input}
          value={where}
          maxLength={WHERE_LIMIT}
          placeholder="Online, the usual voice channel"
          onChange={(e) => setWhere(e.target.value)}
        />
      </label>
      <label className={styles.label}>
        A note for the table
        <textarea
          className={styles.textarea}
          style={{ minHeight: "5rem" }}
          value={note}
          maxLength={NOTE_LIMIT}
          placeholder="Bring your level 4 sheets. We pick up at the gates of the keep."
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      <div className={styles.row}>
        <button type="submit" className={styles.primary} disabled={!valid}>
          Save
        </button>
        <button type="button" className={styles.secondary} onClick={onCancel}>
          Cancel
        </button>
        {current ? (
          <button type="button" className={styles.plainButton} onClick={onClear}>
            Clear the date
          </button>
        ) : null}
      </div>
    </form>
  );
}
