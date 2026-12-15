"use client";

import { useState } from "react";
import { RECAP_LIMIT, saveRecap } from "@/lib/firebase/notebook";
import { byRecency, type PlaySession } from "@/lib/notebook";
import styles from "./Table.module.css";

/**
 * The game master's account of each night, newest first. Everybody reads
 * them; only the game master writes them. A recap sits beside the party's own
 * record and never inside it (rule 9): two voices, kept apart.
 */
export default function Recaps({
  partyId,
  role,
  sessions,
  onChanged,
}: {
  partyId: string;
  role: "gm" | "player";
  sessions: PlaySession[];
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const gm = role === "gm";

  const nights = [...sessions].sort(byRecency);
  const shown = gm ? nights : nights.filter((night) => night.recap);

  if (shown.length === 0) {
    if (gm) return null;
    return (
      <section className={styles.panel}>
        <h3 className={styles.title}>Recaps</h3>
        <p className={styles.quiet}>
          The game master has not written up a night yet. When they do, it shows here.
        </p>
      </section>
    );
  }

  return (
    <section className={styles.panel}>
      <div className={styles.panelHead}>
        <h3 className={styles.title}>Recaps</h3>
        <span className={styles.quietInline}>
          {gm ? "Your account of each night. The whole table reads it." : "The game master's account of each night"}
        </span>
      </div>

      {error ? <p className={styles.error}>{error}</p> : null}

      <div className={styles.recaps}>
        {shown.map((night) => (
          <article key={night.id} className={styles.recap}>
            <div className={styles.recapHead}>
              <p className={styles.recapTitle}>
                Session {night.number}
                {night.title ? `: ${night.title}` : ""}
              </p>
              {gm && editing !== night.id ? (
                <button
                  type="button"
                  className={styles.plainButton}
                  onClick={() => {
                    setEditing(night.id);
                    setDraft(night.recap ?? "");
                    setError(null);
                  }}
                >
                  {night.recap ? "Edit the recap" : "Write the recap"}
                </button>
              ) : null}
            </div>

            {editing === night.id ? (
              <form
                className={styles.recaps}
                onSubmit={async (e) => {
                  e.preventDefault();
                  setSaving(true);
                  setError(null);
                  try {
                    await saveRecap(partyId, night.id, draft);
                    setEditing(null);
                    onChanged();
                  } catch (problem) {
                    setError((problem as Error).message);
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                <textarea
                  className={styles.textarea}
                  value={draft}
                  maxLength={RECAP_LIMIT}
                  placeholder="The party reached the keep at dusk, talked their way past the gate and lost the map to a very polite thief."
                  onChange={(e) => setDraft(e.target.value)}
                  aria-label={`Recap of session ${night.number}`}
                />
                <div className={styles.row}>
                  <button type="submit" className={styles.primary} disabled={saving}>
                    {saving ? "Saving…" : "Save the recap"}
                  </button>
                  <button type="button" className={styles.secondary} onClick={() => setEditing(null)}>
                    Cancel
                  </button>
                  <span className={styles.count}>
                    {draft.length} / {RECAP_LIMIT}
                  </span>
                </div>
              </form>
            ) : night.recap ? (
              <p className={styles.plain}>{night.recap}</p>
            ) : (
              <p className={styles.quiet}>Nothing written yet.</p>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
