import {
  LAYOUT_DEFAULTS,
  LAYOUT_PREFS_KEY,
  TB_STEP_GAP,
  X_GAP,
  Y_GAP,
  layoutWorkflow,
  normalizeLayoutOptions,
  readLayoutPrefs,
  saveLayoutPrefs,
} from "../Utils/workflowLayout";

const column = (positions, id) => Math.round(positions[id].x / X_GAP);

describe("the workflow reads left to right", () => {
  it("puts inputs, then the code that used them, then the figures", () => {
    const { positions, columns } = layoutWorkflow(
      ["d0", "t0", "s0", "c0", "c1"],
      [
        { from: "d0", to: "s0", type: "consumes" },
        { from: "t0", to: "s0", type: "uses_tool" },
        { from: "s0", to: "c0", type: "generates" },
        { from: "s0", to: "c1", type: "generates" },
      ]
    );
    expect(columns).toBe(3);
    expect(column(positions, "d0")).toBe(0);
    expect(column(positions, "t0")).toBe(0);
    expect(column(positions, "s0")).toBe(1);
    expect(column(positions, "c0")).toBe(2);
    expect(column(positions, "c1")).toBe(2);
  });

  it("lines every figure up in the last column, however short its path", () => {
    const { positions } = layoutWorkflow(
      ["h0", "d0", "s0", "s1", "c0", "c1"],
      [
        ["d0", "s0"],
        ["s0", "s1"],
        ["s1", "c0"],
        { from: "h0", to: "c1", type: "consumes" },
      ]
    );
    expect(column(positions, "c1")).toBe(column(positions, "c0"));
    expect(column(positions, "c0")).toBe(3);
  });

  it("survives an unmarked cycle and ignores feedback for placement", () => {
    const { positions } = layoutWorkflow(
      ["s0", "s1", "c0"],
      [
        ["s0", "s1"],
        ["s1", "s0"],
        { from: "s1", to: "c0", type: "generates" },
      ]
    );
    expect(Object.keys(positions).sort()).toEqual(["c0", "s0", "s1"]);
  });

  it("places unconnected items by kind, centred and evenly spaced", () => {
    const { positions } = layoutWorkflow(["d0", "d1", "s0", "c0"], []);
    expect(column(positions, "d0")).toBe(0);
    expect(column(positions, "s0")).toBe(1);
    expect(column(positions, "c0")).toBe(2);
    expect(positions.d0.y).toBe(-positions.d1.y);
  });

  it("orders a column to follow its neighbours, so arrows do not cross", () => {
    const { positions } = layoutWorkflow(
      ["d0", "d1", "s0", "s1"],
      [
        ["d0", "s1"],
        ["d1", "s0"],
      ]
    );
    expect(positions.d0.y < positions.d1.y).toBe(positions.s1.y < positions.s0.y);
  });

  it("is the same picture every time", () => {
    const args = [["d0", "s0", "c0"], [["d0", "s0"], ["s0", "c0"]]];
    expect(layoutWorkflow(...args)).toEqual(layoutWorkflow(...args));
  });
});

describe("the curator's layout choice", () => {
  // A chain of five steps: d0 -> s0 -> s1 -> s2 -> c0.
  const CHAIN = [
    ["d0", "s0", "s1", "s2", "c0"],
    [["d0", "s0"], ["s0", "s1"], ["s1", "s2"], ["s2", "c0"]],
  ];

  it("changes nothing when left on its defaults", () => {
    expect(layoutWorkflow(...CHAIN, LAYOUT_DEFAULTS).positions).toEqual(
      layoutWorkflow(...CHAIN).positions
    );
    expect(normalizeLayoutOptions(undefined)).toEqual(LAYOUT_DEFAULTS);
  });

  it("wraps a long chain onto a new band after the chosen number of columns", () => {
    const { positions, columns, bands } = layoutWorkflow(...CHAIN, { columns: 2 });
    expect(columns).toBe(5);
    expect(bands).toBe(3);
    // Two steps across, then back to the first column one band lower.
    expect(positions.d0.x).toBe(0);
    expect(positions.s0.x).toBe(X_GAP);
    expect(positions.s1.x).toBe(0);
    expect(positions.c0.x).toBe(0);
    expect(positions.s1.y).toBeGreaterThan(positions.d0.y);
    expect(positions.c0.y).toBeGreaterThan(positions.s1.y);
    // Same band, same row.
    expect(positions.s0.y).toBe(positions.d0.y);
  });

  it("does not wrap when there are fewer steps than columns", () => {
    const { positions, bands } = layoutWorkflow(...CHAIN, { columns: 8 });
    expect(bands).toBe(1);
    expect(positions.c0.x).toBe(4 * X_GAP);
  });

  it("can read top to bottom instead", () => {
    const { positions, size } = layoutWorkflow(...CHAIN, { direction: "TB" });
    expect(positions.d0.y).toBe(0);
    expect(positions.c0.y).toBe(4 * TB_STEP_GAP);
    expect(positions.c0.x).toBe(positions.d0.x);
    expect(size.height).toBe(4 * TB_STEP_GAP);
    expect(size.width).toBe(0);
  });

  it("spaces boxes further apart or closer together", () => {
    const roomy = layoutWorkflow(...CHAIN, { spacing: "roomy" }).positions;
    const compact = layoutWorkflow(...CHAIN, { spacing: "compact" }).positions;
    expect(roomy.c0.x).toBeGreaterThan(4 * X_GAP);
    expect(compact.c0.x).toBeLessThan(4 * X_GAP);
  });

  it("reports its size, so the drawing can be tall enough", () => {
    const { size } = layoutWorkflow(["d0", "d1", "d2"], []);
    expect(size.height).toBe(2 * Y_GAP);
  });

  it("refuses nonsense rather than drawing it", () => {
    expect(
      normalizeLayoutOptions({ columns: "-3", direction: "diagonal", spacing: "huge" })
    ).toEqual(LAYOUT_DEFAULTS);
    expect(normalizeLayoutOptions({ columns: 99 }).columns).toBe(8);
    expect(normalizeLayoutOptions({ columns: "3" }).columns).toBe(3);
  });

  it("is kept in this browser, never in the record", () => {
    window.localStorage.removeItem(LAYOUT_PREFS_KEY);
    expect(readLayoutPrefs()).toEqual(LAYOUT_DEFAULTS);
    saveLayoutPrefs({ columns: 3, direction: "TB", spacing: "roomy" });
    expect(readLayoutPrefs()).toEqual({ columns: 3, direction: "TB", spacing: "roomy" });
    window.localStorage.setItem(LAYOUT_PREFS_KEY, "{not json");
    expect(readLayoutPrefs()).toEqual(LAYOUT_DEFAULTS);
    window.localStorage.removeItem(LAYOUT_PREFS_KEY);
  });
});
