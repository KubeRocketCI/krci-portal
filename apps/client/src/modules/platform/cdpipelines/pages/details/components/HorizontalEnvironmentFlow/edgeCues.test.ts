import { describe, expect, it } from "vitest";
import { OVERFLOW_TOLERANCE_PX } from "@/core/utils/horizontal-scroll";
import { NO_CUES, cueSentence, edgeCues, type AttentionCounts, type CardBox } from "./edgeCues";

const VIEWPORT = { left: 0, right: 1000 };

/** Cards of 200 px with 100 px between them, in the order given, the first one starting at `start`. */
const row = (names: readonly string[], start = 0): CardBox[] =>
  names.map((name, index) => ({ name, left: start + index * 300, right: start + index * 300 + 200 }));

const attention = (entries: Record<string, Partial<AttentionCounts>>) =>
  new Map<string, AttentionCounts>(
    Object.entries(entries).map(([name, counts]) => [name, { Critical: 0, High: 0, ...counts }])
  );

const SIX = ["a", "b", "c", "d", "e", "f"];

describe("edgeCues", () => {
  it("shows no cue when every card is in view", () => {
    expect(edgeCues(row(["a", "b", "c"]), VIEWPORT, attention({ a: { Critical: 3 }, c: { High: 1 } }))).toEqual(
      NO_CUES
    );
  });

  it("shows no cue when the cards out of view have neither Critical nor High", () => {
    // a to c fit; d ends at 1100, so d, e and f are out of view.
    expect(edgeCues(row(SIX), VIEWPORT, attention({ a: { Critical: 2 }, b: { High: 1 } }))).toEqual(NO_CUES);
  });

  it("names the worst level out of view, how many Environments hold each level, and the nearest of the worst", () => {
    const cues = edgeCues(
      row(SIX),
      VIEWPORT,
      attention({ d: { High: 4 }, e: { Critical: 1, High: 2 }, f: { High: 9 } })
    );

    expect(cues).toEqual({
      left: null,
      right: { side: "right", hidden: 3, severity: "Critical", counts: { Critical: 1, High: 3 }, target: "e" },
    });
  });

  it("prints High where no card out of view has Critical, and goes to the first one with High", () => {
    const cues = edgeCues(row(SIX), VIEWPORT, attention({ e: { High: 2 }, f: { High: 1 } }));

    expect(cues.right).toEqual({
      side: "right",
      hidden: 3,
      severity: "High",
      counts: { Critical: 0, High: 2 },
      target: "e",
    });
  });

  it("counts a card wider than the row, out on both sides, as in view", () => {
    const cards = [
      { name: "a", left: -1300, right: -100 },
      { name: "b", left: -50, right: 1050 },
      { name: "c", left: 1150, right: 2350 },
    ];

    expect(edgeCues(cards, VIEWPORT, attention({ a: { High: 1 }, b: { Critical: 1 }, c: { High: 2 } }))).toEqual({
      left: { side: "left", hidden: 1, severity: "High", counts: { Critical: 0, High: 1 }, target: "a" },
      right: { side: "right", hidden: 1, severity: "High", counts: { Critical: 0, High: 1 }, target: "c" },
    });
  });

  it("goes past a nearer card with High to the nearest one with Critical", () => {
    const cues = edgeCues(row(SIX), VIEWPORT, attention({ d: { High: 5 }, f: { Critical: 1 } }));

    expect(cues.right).toMatchObject({ severity: "Critical", target: "f" });
  });

  it("shows the cue on the left after a scroll, and goes to the last card out of view there", () => {
    // Scrolled right: a to c are left of the viewport.
    const cues = edgeCues(
      row(SIX, -900),
      VIEWPORT,
      attention({ a: { Critical: 1 }, c: { Critical: 2 }, f: { Critical: 1 } })
    );

    expect(cues).toEqual({
      left: { side: "left", hidden: 3, severity: "Critical", counts: { Critical: 2, High: 0 }, target: "c" },
      right: null,
    });
  });

  it("shows both cues when cards out of view on both sides qualify", () => {
    const cues = edgeCues(row(SIX, -400), VIEWPORT, attention({ a: { High: 1 }, f: { Critical: 1 } }));

    expect(cues.left).toMatchObject({ severity: "High", counts: { Critical: 0, High: 1 }, target: "a", hidden: 2 });
    expect(cues.right).toMatchObject({
      severity: "Critical",
      counts: { Critical: 1, High: 0 },
      target: "f",
      hidden: 1,
    });
  });

  it("counts a card that sticks out by the tolerance as in view, and one that sticks out by more as out of view", () => {
    const within = VIEWPORT.right + OVERFLOW_TOLERANCE_PX;
    const edge: CardBox[] = [
      { name: "a", left: 0, right: 200 },
      { name: "b", left: 800, right: within },
      { name: "c", left: 801, right: within + 1 },
    ];

    expect(edgeCues(edge, VIEWPORT, attention({ b: { Critical: 1 } })).right).toBeNull();
    expect(edgeCues(edge, VIEWPORT, attention({ c: { Critical: 1 } })).right).toMatchObject({ hidden: 1, target: "c" });
  });

  it("does not depend on the order the cards are listed in", () => {
    const cards = row(SIX).reverse();

    expect(edgeCues(cards, VIEWPORT, attention({ e: { High: 1 }, f: { High: 1 } })).right?.target).toBe("e");
  });

  it("follows the visible width, not the width of a card", () => {
    const sharing = (width: number): CardBox[] =>
      ["a", "b", "c", "d"].map((name, index) => ({ name, left: index * width, right: (index + 1) * width }));
    const critical = attention({ d: { Critical: 1 } });

    // Four cards that grew to share a 1000 px row: all in view.
    expect(edgeCues(sharing(250), VIEWPORT, critical)).toEqual(NO_CUES);
    // Four cards of 300 px in the same view: the last one is out, however wide a card is.
    expect(edgeCues(sharing(300), VIEWPORT, critical).right).toMatchObject({ hidden: 1, target: "d" });
  });

  it("reads an Environment that is not in the map as having neither level", () => {
    expect(edgeCues(row(SIX), VIEWPORT, new Map())).toEqual(NO_CUES);
  });
});

describe("cueSentence", () => {
  const cue = {
    side: "right",
    hidden: 2,
    severity: "Critical",
    counts: { Critical: 1, High: 1 },
    target: "e",
  } as const;

  it("names the side, the Environments out of view and how many hold each level", () => {
    expect(cueSentence(cue)).toBe("2 Environments to the right: 1 with Critical, 1 with High vulnerabilities");
  });

  it("speaks of one Environment in the singular and leaves out a level that none holds", () => {
    expect(cueSentence({ ...cue, side: "left", hidden: 1, severity: "High", counts: { Critical: 0, High: 1 } })).toBe(
      "1 Environment to the left: 1 with High vulnerabilities"
    );
    expect(cueSentence({ ...cue, hidden: 5, counts: { Critical: 2, High: 0 } })).toBe(
      "5 Environments to the right: 2 with Critical vulnerabilities"
    );
  });

  it("counts the Environments out of view without Critical or High in the total only", () => {
    const cues = edgeCues(row(SIX), VIEWPORT, attention({ d: { High: 1 }, e: {}, f: {} }));

    expect(cues.right && cueSentence(cues.right)).toBe("3 Environments to the right: 1 with High vulnerabilities");
  });
});
