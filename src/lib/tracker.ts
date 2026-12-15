import type { Character } from "@/data/table";

/**
 * The tracker's rules, with no React in them.
 *
 * Lifted out of `Tracker.tsx` so the same reducer can run two ways. On the
 * homepage and the `/campaign` demo it runs in memory and Reset puts it back.
 * At a real table it is a fold: every press is an event in
 * `parties/{id}/events`, and the state on every screen is this reducer run over
 * that log, in order (README rule 11). Nobody stores "Bram is on 12". Bram took
 * 8 at 21:14, and 12 is what that adds up to.
 *
 * **Nothing here asks what class anyone is.** A short rest gives back whatever
 * says `short` on it, slots and resources alike.
 */

export type Live = {
  hp: number;
  /** The buffer. Damage eats it first and healing never puts it back. */
  temp: number;
  /** Spent slots per level, so a pip can be given back by clicking it again. */
  spent: Record<number, number>;
  /** Spent uses per class resource, by key. */
  used: Record<string, number>;
  conditions: string[];
  exhaustion: number;
};

export type State = { party: Record<string, Live>; said: string };

export type Action =
  | { type: "hp"; id: string; by: number }
  | { type: "temp"; id: string; by: number }
  | { type: "slot"; id: string; level: number; spend: boolean }
  | { type: "resource"; id: string; key: string; spend: boolean }
  | { type: "condition"; id: string; condition: string }
  | { type: "exhaustion"; id: string }
  | { type: "revive"; id: string }
  | { type: "rest"; long: boolean }
  | { type: "reset" };

/** The action types a real table writes to its log. Reset is the demo's alone. */
export const LOGGED_ACTIONS = [
  "hp",
  "temp",
  "slot",
  "resource",
  "condition",
  "exhaustion",
  "revive",
  "rest",
] as const;

export const freshLive = (character: Character): Live => ({
  hp: character.hp,
  temp: 0,
  spent: Object.fromEntries(character.slots.map((slot) => [slot.level, 0])),
  used: Object.fromEntries((character.resources ?? []).map((row) => [row.key, 0])),
  conditions: [...character.conditions],
  exhaustion: character.exhaustion,
});

/**
 * Where a table starts.
 *
 * Built from whatever characters it was handed rather than from a constant,
 * because this runs over four made up adventurers on the homepage and over a
 * real party's sheets on `/campaign/[id]`. Neither knows which it is.
 *
 * `from` is a saved state to start from instead, for a table whose log has a
 * checkpoint. A sheet the checkpoint has never seen starts fresh.
 */
export const startFrom = (party: Character[], from?: Record<string, Live>): State => ({
  party: Object.fromEntries(
    party.map((character) => [
      character.id,
      from?.[character.id] ? normalise(from[character.id], character) : freshLive(character),
    ]),
  ),
  said:
    party.length === 1
      ? "One sheet, live. Everything here is yours to change."
      : `${party.length} sheets, live. Everything here is yours to change.`,
});

/** A saved state for a sheet that has since been brought again, with different slots or resources. */
function normalise(live: Live, character: Character): Live {
  const fresh = freshLive(character);
  return {
    ...fresh,
    ...live,
    hp: Math.min(live.hp, character.hpMax),
    spent: { ...fresh.spent, ...pick(live.spent, Object.keys(fresh.spent)) },
    used: { ...fresh.used, ...pick(live.used ?? {}, Object.keys(fresh.used)) },
    conditions: Array.isArray(live.conditions) ? live.conditions : [],
  };
}

const pick = <T,>(record: Record<string, T>, keys: string[]) =>
  Object.fromEntries(Object.entries(record).filter(([key]) => keys.includes(key)));

const clamp = (value: number, max: number) => Math.max(0, Math.min(max, value));

/**
 * The reducer, closed over the characters it is reducing.
 *
 * Every action is checked against the sheets it names, and an action about a
 * sheet that is not here does nothing. At a real table that is not paranoia:
 * the log outlives sheets, and an event about somebody who has since left must
 * fold to nothing rather than to a crash.
 */
export function makeReducer(partySheets: Character[]) {
  const find = (id: string) => partySheets.find((character) => character.id === id);
  const START = startFrom(partySheets);

  return function reducer(state: State, action: Action): State {
    if ("id" in action && (!find(action.id) || !state.party[action.id])) return state;

    const edit = (id: string, change: (live: Live) => Live, said: string): State => ({
      party: { ...state.party, [id]: change(state.party[id]) },
      said,
    });

    switch (action.type) {
      case "hp": {
        const sheet = find(action.id) as Character;
        const live = state.party[action.id];

        /* Dead is dead. A potion is not the answer and neither is a long rest. */
        if (live.hp <= -sheet.hpMax) {
          return { ...state, said: `${sheet.name} is dead. That needs more than a potion.` };
        }

        /*
          Down to zero is unconscious, and the count keeps going into the
          negative because the number that matters next is how far past zero
          the damage went. At minus their own maximum they are gone, which is
          the massive damage rule and the reason the floor is -hpMax.

          Healing starts again from zero, not from wherever the negative got
          to. Damage goes through the temporary hit points first and only what
          is left over reaches the real ones. Healing never touches them.
        */
        const soaked = action.by < 0 ? Math.min(live.temp, -action.by) : 0;
        const temp = live.temp - soaked;
        const through = action.by < 0 ? action.by + soaked : action.by;

        const hp =
          through < 0
            ? Math.max(live.hp + through, -sheet.hpMax)
            : Math.min(Math.max(live.hp, 0) + through, sheet.hpMax);

        const said =
          hp <= -sheet.hpMax
            ? `${sheet.name} is dead. Damage past their own maximum.`
            : hp <= 0 && live.hp > 0
              ? `${sheet.name} drops. Unconscious at ${hp}.`
              : hp > 0 && live.hp <= 0
                ? `${sheet.name} is up again on ${hp}.`
                : soaked > 0 && through === 0
                  ? `${sheet.name}'s temporary hit points take all ${soaked} of it.`
                  : soaked > 0
                    ? `${soaked} off the temporary, ${-through} off ${sheet.name}.`
                    : action.by < 0
                      ? `${sheet.name} takes ${-action.by}.`
                      : `${sheet.name} heals ${action.by}.`;

        return edit(action.id, (now) => ({ ...now, hp, temp }), said);
      }

      case "temp": {
        /* Temporary hit points do not stack: you keep the better offer. */
        const sheet = find(action.id) as Character;
        const live = state.party[action.id];
        const kept = Math.max(live.temp, action.by);

        return edit(
          action.id,
          (now) => ({ ...now, temp: kept }),
          kept === live.temp && action.by > 0
            ? `${sheet.name} already has ${live.temp} temporary. They do not stack, so the ${action.by} is dropped.`
            : `${sheet.name} takes ${action.by} temporary hit points.`,
        );
      }

      case "revive": {
        /* Straight back on one hit point, which is where every raise dead in
           the book puts you. Not full, and not where they were. */
        const sheet = find(action.id) as Character;
        return edit(
          action.id,
          (now) => ({ ...now, hp: 1 }),
          `${sheet.name} is back, on one hit point. Somebody owes a diamond.`,
        );
      }

      case "slot": {
        const sheet = find(action.id) as Character;
        const slot = sheet.slots.find((candidate) => candidate.level === action.level);
        if (!slot) return state;
        const live = state.party[action.id];
        const spent = clamp((live.spent[action.level] ?? 0) + (action.spend ? 1 : -1), slot.total);
        return edit(
          action.id,
          (now) => ({ ...now, spent: { ...now.spent, [action.level]: spent } }),
          action.spend
            ? `${sheet.name} casts with a level ${action.level} slot.`
            : `${sheet.name} takes a level ${action.level} slot back.`,
        );
      }

      case "resource": {
        const sheet = find(action.id) as Character;
        const row = (sheet.resources ?? []).find((candidate) => candidate.key === action.key);
        if (!row) return state;
        const live = state.party[action.id];
        const used = clamp((live.used?.[action.key] ?? 0) + (action.spend ? 1 : -1), row.total);
        return edit(
          action.id,
          (now) => ({ ...now, used: { ...now.used, [action.key]: used } }),
          action.spend
            ? `${sheet.name} uses ${row.label}. ${row.total - used} left.`
            : `${sheet.name} gets a use of ${row.label} back.`,
        );
      }

      case "condition": {
        const sheet = find(action.id) as Character;
        const live = state.party[action.id];
        const had = live.conditions.includes(action.condition);
        return edit(
          action.id,
          (now) => ({
            ...now,
            conditions: had
              ? now.conditions.filter((condition) => condition !== action.condition)
              : [...now.conditions, action.condition],
          }),
          had
            ? `${action.condition} lifted from ${sheet.name}.`
            : `${sheet.name} is ${action.condition.toLowerCase()}.`,
        );
      }

      case "exhaustion": {
        const sheet = find(action.id) as Character;
        const exhaustion = clamp(state.party[action.id].exhaustion + 1, 6);
        return edit(
          action.id,
          (now) => ({ ...now, exhaustion }),
          `${sheet.name} is at exhaustion ${exhaustion}.`,
        );
      }

      case "rest": {
        /*
          The whole party at once, and the only thing that decides what comes
          back is the recovery written on each slot and resource. A short rest
          returns the short ones, and one use of anything that gives one back.
          A long rest returns everything, fills the hit points and lifts one
          level of exhaustion.
        */
        let anyDead = false;

        const party = Object.fromEntries(
          partySheets
            .filter((sheet) => state.party[sheet.id])
            .map((sheet) => {
              const live = state.party[sheet.id];
              const dead = live.hp <= -sheet.hpMax;
              if (dead) anyDead = true;

              const spent = { ...live.spent };
              for (const slot of sheet.slots) {
                if (action.long || slot.recovery === "short") spent[slot.level] = 0;
              }

              const used = { ...(live.used ?? {}) };
              for (const row of sheet.resources ?? []) {
                if (row.recovery === "never") continue;
                if (action.long || row.recovery === "short") used[row.key] = 0;
                else if (row.shortRegain) used[row.key] = Math.max(0, (used[row.key] ?? 0) - row.shortRegain);
              }

              /* A long rest fills everyone still alive. It does not raise the
                 dead, and temporary hit points end with it. */
              return [
                sheet.id,
                action.long && !dead
                  ? {
                      ...live,
                      hp: sheet.hpMax,
                      temp: 0,
                      spent,
                      used,
                      exhaustion: clamp(live.exhaustion - 1, 6),
                    }
                  : { ...live, spent, used },
              ];
            }),
        );

        return {
          party,
          said: action.long
            ? `Long rest. Hit points full, every slot and use back, one level of exhaustion gone.${
                anyDead ? " The dead stay dead." : ""
              }`
            : "Short rest. Only what comes back on a short rest did.",
        };
      }

      case "reset":
        return START;

      default:
        return state;
    }
  };
}
