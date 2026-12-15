import type { Metadata } from "next";
import StubPage from "@/components/StubPage";
import Tracker from "@/components/Tracker";
import NotebookDemo from "@/components/notebook/NotebookDemo";

/**
 * The campaign tracker, with a working demo at the top of it.
 *
 * The demo below is the same tracker a real table gets, with four made up
 * characters and nobody else writing to it. The real one lives at
 * /campaign/[id] for a party with a game master: shared, saved as an event log,
 * with initiative, recaps and the next session. This page describes that one
 * and lets you try the parts that work alone.
 *
 * The "not built yet" badge came off when the shared version shipped. If this
 * page ever describes something that does not exist again, put it back.
 */
export const metadata: Metadata = {
  title: "Campaign tracker",
  description:
    "Hit points, conditions, spell slots, rests and initiative on one shared sheet the whole "
    + "table can see. The game master applies damage or a condition to anyone at "
    + "the table. Modifiers are shown and dice are never rolled.",
};

export default function CampaignPage() {
  return (
    <StubPage
      eyebrow="At the table"
      title="The campaign is the part that keeps you playing."
      lede={
        "Once your party has a game master it has a campaign: a live sheet the whole "
        + "table is looking at, on every phone at once. Try the one below. Take a character "
        + "apart, spend their slots, drop a condition on somebody and call a rest for everyone. "
        + "At a real table, five other people are doing the same thing with you."
      }
      stepsHeading="What your table gets"
      steps={[
        {
          title: "Everybody on the same sheet",
          body:
            "A party of four to six plus a game master, all looking at the same sheets in "
            + "the same evening. Spend a slot on your phone and it is spent on everybody's.",
        },
        {
          title: "Every change has an author",
          body:
            "Damage, healing, conditions, rests and spent resources are saved as entries with "
            + "a name on them, never an overwritten number. That is why undo is free and a "
            + "wrong number is one tap to fix instead of an argument.",
        },
        {
          title: "Initiative everybody can see",
          body:
            "You roll your own dice and say the number. The game master puts it in, steps "
            + "through the turns, and your row lights up when it is yours.",
        },
        {
          title: "The game master's side of the screen",
          body:
            "Every sheet at once, damage and conditions for anyone, and the monsters from the "
            + "SRD with their stat blocks, hit points and armour. Only the game master sees their side.",
        },
        {
          title: "The notebook, the recaps and the next session",
          body:
            "Everybody writes into the party's notebook as the night happens. The game master "
            + "writes a recap after it. The next session sits at the top with a button to put "
            + "it in your calendar.",
        },
        {
          title: "It picks up where you left off",
          body:
            "Hit points, slots and conditions are still where they were at the end of last "
            + "session, because nobody remembers by Thursday.",
        },
      ]}
      note={{
        title: "It is still not a virtual tabletop",
        body:
          "No maps, no tokens, no fog of war, and nothing on this page rolls anything. "
          + "The sheet shows you the modifier and you roll your own dice, at your own "
          + "table, with your own hands. That is the part worth protecting.",
      }}
      actions={[
        { href: "/parties", label: "Find a party", primary: true },
        { href: "/character-builder", label: "Build a character" },
        { href: "/join", label: "Run games with us" },
      ]}
    >
      <>
        <Tracker />
        <NotebookDemo />
      </>
    </StubPage>
  );
}
