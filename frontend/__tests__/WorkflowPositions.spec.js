/**
 * Where the curator leaves each workflow box is saved with the record
 * (workflow.positions = {id: {x, y}}) and read back by the record page.
 * The drawing itself is vis-network, which jsdom cannot host, so these cover
 * the state, the save/load conversion and the shown gesture hints.
 */
import reducer from "../Context/Curator/curatorReducer";
import { DELETE, SET_WORKFLOW_POSITIONS } from "../Context/types";
import { cleanPositions } from "../Utils/workflowGraph";
import { convertReqSchematoState, convertStatetoReqSchema } from "../Utils/model";
import { graphHints } from "../components/Workflow/hints";

const base = () => ({
  curatorInfo: {},
  referenceInfo: {},
  paperInfo: { tags: [] },
  charts: [{ id: "c0" }, { id: "c1" }],
  datasets: [{ id: "d0" }],
  scripts: [{ id: "s0" }],
  tools: [],
  heads: [],
  workflow: {
    nodes: ["c0", "c1", "s0", "d0"],
    edges: [
      { from: "s0", to: "c0", type: "generates" },
      { from: "s0", to: "c1", type: "generates" },
    ],
  },
});

describe("cleanPositions", () => {
  it("keeps finite numbers, rounded, and drops everything else", () => {
    expect(
      cleanPositions({
        c0: { x: 10.6, y: -3.2 },
        c1: { x: "1", y: 2 },
        s0: { x: 1 },
        d0: null,
        t0: { x: Infinity, y: 0 },
      })
    ).toEqual({ c0: { x: 11, y: -3 } });
    expect(cleanPositions(undefined)).toEqual({});
    expect(cleanPositions([{ x: 1, y: 1 }])).toEqual({});
  });
});

describe("SET_WORKFLOW_POSITIONS", () => {
  it("stores where each box is without touching nodes or edges", () => {
    const state = base();
    const next = reducer(state, {
      type: SET_WORKFLOW_POSITIONS,
      payload: { c0: { x: 100, y: 20 }, s0: { x: -50.4, y: 0 } },
    });
    expect(next.workflow.positions).toEqual({ c0: { x: 100, y: 20 }, s0: { x: -50, y: 0 } });
    // Same arrays: the picture is not rebuilt for a moved box.
    expect(next.workflow.nodes).toBe(state.workflow.nodes);
    expect(next.workflow.edges).toBe(state.workflow.edges);
  });

  it("an empty map goes back to the automatic layout", () => {
    const moved = reducer(base(), {
      type: SET_WORKFLOW_POSITIONS,
      payload: { c0: { x: 1, y: 1 } },
    });
    const reset = reducer(moved, { type: SET_WORKFLOW_POSITIONS, payload: {} });
    expect(reset.workflow).not.toHaveProperty("positions");
  });
});

describe("deleting a box", () => {
  it("drops its position and moves the renumbered boxes' positions with them", () => {
    const state = {
      ...base(),
      workflow: {
        ...base().workflow,
        positions: { c0: { x: 0, y: 0 }, c1: { x: 300, y: 40 }, s0: { x: -200, y: 0 } },
      },
    };
    const next = reducer(state, { type: DELETE, payload: { type: "charts", id: "c0" } });
    // The old c1 is now c0, and keeps the place the curator gave it.
    expect(next.charts.map((c) => c.id)).toEqual(["c0"]);
    expect(next.workflow.positions).toEqual({ c0: { x: 300, y: 40 }, s0: { x: -200, y: 0 } });
  });
});

describe("saving and opening a record", () => {
  const doc = (workflow) => ({
    info: {},
    reference: {},
    charts: [{ id: "c0" }],
    scripts: [{ id: "s0" }],
    datasets: [],
    tools: [],
    heads: [],
    workflow,
  });

  it("round-trips the positions", () => {
    const positions = { c0: { x: 120, y: -40 }, s0: { x: -80, y: 0 } };
    const state = convertReqSchematoState(
      doc({ nodes: ["c0", "s0"], edges: [{ from: "s0", to: "c0", type: "generates" }], positions })
    );
    expect(state.workflow.positions).toEqual(positions);
    expect(convertStatetoReqSchema(state).workflow.positions).toEqual(positions);
  });

  it("an older record without positions opens and saves without them", () => {
    const state = convertReqSchematoState(doc({ nodes: [], edges: [] }));
    expect(state.workflow).toEqual({ nodes: [], edges: [] });
    expect(convertStatetoReqSchema(state).workflow).not.toHaveProperty("positions");
  });
});

describe("graphHints", () => {
  const text = (hints) => hints.map(({ keys, action }) => `${keys.join(" + ")}: ${action}`).join(" | ");

  it("names every gesture, including the multi-select ones", () => {
    const hints = text(graphHints({ savesPositions: true }));
    expect(hints).toMatch(/Scroll: Zoom/);
    expect(hints).toMatch(/Shift \+ Drag: Select several/);
    expect(hints).toMatch(/Ctrl\/⌘ \+ Click: Add or remove/);
    expect(hints).toMatch(/saved with the workflow/);
    expect(text(graphHints())).not.toMatch(/saved/);
  });

  it("gives every hint a unique action (used as its key)", () => {
    const actions = graphHints({ savesPositions: true }).map(({ action }) => action);
    expect(new Set(actions).size).toBe(actions.length);
  });
});
