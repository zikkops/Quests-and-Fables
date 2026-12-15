"use client";

import { useEffect, useState } from "react";
import {
  readGmSecret,
  readStory,
  writeGmSecret,
  type PrivateStory,
  type TableSheet,
} from "@/lib/firebase/party";
import type { Character } from "@/data/table";
import Lore from "../builder/Lore";
import styles from "./Stories.module.css";

/**
 * Who everybody at the table is: spells, features and their story.
 *
 * Three tiers, and **this component is not what enforces them**. It asks for
 * everything the viewer might be allowed and shows what comes back; the rules
 * on `private/` and `gm/` decide. A player who opened the dev tools and asked
 * for somebody else's private backstory would get the same refusal this page
 * never triggers.
 */
export default function Stories({
  partyId,
  role,
  uid,
  sheets,
}: {
  partyId: string;
  role: "player" | "gm";
  uid: string;
  sheets: TableSheet[];
}) {
  const brought = sheets.filter((sheet) => sheet.character);
  if (brought.length === 0) return null;

  return (
    <section className={styles.block}>
      <h3 className={styles.title}>Who they are</h3>
      <div className={styles.list}>
        {brought.map((sheet) => (
          <Story
            key={sheet.ownerId}
            partyId={partyId}
            sheet={sheet}
            isGm={role === "gm"}
            isMine={sheet.ownerId === uid}
          />
        ))}
      </div>
    </section>
  );
}

function Story({
  partyId,
  sheet,
  isGm,
  isMine,
}: {
  partyId: string;
  sheet: TableSheet;
  isGm: boolean;
  isMine: boolean;
}) {
  const character = sheet.character as Character;
  const [open, setOpen] = useState(false);
  const [story, setStory] = useState<PrivateStory | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [saved, setSaved] = useState<"idle" | "saving" | "saved" | "failed">("idle");

  const canReadPrivate = isGm || isMine;

  /* Only asked for once the card is opened, and only by somebody the rules
     will answer. Nothing here is fetched speculatively for a viewer who would
     be refused. */
  useEffect(() => {
    if (!open || !canReadPrivate) return;
    let live = true;

    readStory(partyId, sheet.ownerId)
      .then((found) => live && setStory(found))
      .catch(() => {});

    if (isGm) {
      readGmSecret(partyId, sheet.ownerId)
        .then((found) => live && setSecret(found?.text ?? ""))
        .catch(() => live && setSecret(""));
    }

    return () => {
      live = false;
    };
  }, [open, canReadPrivate, isGm, partyId, sheet.ownerId, sheet.updatedAt]);

  const saveSecret = async () => {
    if (secret === null) return;
    setSaved("saving");
    try {
      await writeGmSecret(partyId, sheet.ownerId, secret);
      setSaved("saved");
    } catch {
      setSaved("failed");
    }
  };

  const secrets = (story?.secrets ?? []).filter((text) => text.trim());
  const nothingPublic =
    !character.backstory && !character.spells?.length && !character.traits?.length;

  return (
    <details className={styles.card} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className={styles.summary}>
        <span className={styles.name}>{character.name}</span>
        <span className={styles.build}>{character.build}</span>
      </summary>

      <div className={styles.body}>
        {nothingPublic ? (
          <p className={styles.quiet}>
            No spells, features or public backstory on this sheet yet.
          </p>
        ) : (
          <Lore
            spells={character.spells}
            traits={character.traits}
            backstory={character.backstory}
          />
        )}

        {canReadPrivate ? (
          <div className={styles.tier}>
            <p className={styles.tierHead}>
              Private backstory and secrets
              <span className={styles.who}>
                {isMine ? "You and your GM" : "The player and you"}
              </span>
            </p>
            {story?.private.trim() ? (
              <p className={styles.prose}>{story.private}</p>
            ) : (
              <p className={styles.quiet}>No private backstory.</p>
            )}
            {secrets.length > 0 ? (
              <ol className={styles.secrets}>
                {secrets.map((text, i) => (
                  <li key={i} className={styles.prose}>{text}</li>
                ))}
              </ol>
            ) : null}
          </div>
        ) : null}

        {isGm ? (
          <div className={styles.tier}>
            <label className={styles.tierHead} htmlFor={`gm-secret-${sheet.ownerId}`}>
              Secret 3, yours to write
              <span className={styles.who}>You only</span>
            </label>
            <p className={styles.quiet}>
              Something true about this character that their player does not
              know. They can never read this, not even on their own sheet.
            </p>
            <textarea
              id={`gm-secret-${sheet.ownerId}`}
              className={styles.textarea}
              rows={3}
              value={secret ?? ""}
              disabled={secret === null}
              placeholder={secret === null ? "Opening it." : ""}
              onChange={(e) => {
                setSecret(e.target.value);
                setSaved("idle");
              }}
            />
            <div className={styles.saveRow}>
              <button
                type="button"
                className={styles.save}
                onClick={saveSecret}
                disabled={secret === null || saved === "saving"}
              >
                {saved === "saving" ? "Saving" : "Save the secret"}
              </button>
              {saved === "saved" ? <span className={styles.quiet}>Saved.</span> : null}
              {saved === "failed" ? (
                <span className={styles.error}>That did not save. Try again.</span>
              ) : null}
            </div>
          </div>
        ) : isMine ? (
          <p className={styles.quiet}>
            Your GM can add a third secret about your character. You will not
            see it, which is the point of it.
          </p>
        ) : null}
      </div>
    </details>
  );
}
