import { isGraph } from "../Utils/graph";

// Accepting a guided setup adds items AND their links in one change; the
// workflow's node list catches up one render later. These checks must not
// crash in that render (they did: "reading 'push'" in createGraph).
describe("isGraph with edges to nodes not listed yet", () => {
  const halfSynced = {
    nodes: ["c0"],
    edges: [
      { from: "s0", to: "c0" },
      { from: "d0", to: "s0" },
    ],
  };

  it("cyclic does not throw and finds no loop in a chain", () => {
    expect(() => isGraph.cyclic(halfSynced)).not.toThrow();
    expect(isGraph.cyclic(halfSynced)).toBe(false);
  });

  it("cyclic still finds a loop through unlisted nodes", () => {
    const loop = {
      nodes: ["c0"],
      edges: [
        { from: "s0", to: "d0" },
        { from: "d0", to: "s0" },
      ],
    };
    expect(isGraph.cyclic(loop)).toBe(true);
  });

  it("connected does not throw and judges only listed nodes", () => {
    expect(() => isGraph.connected(halfSynced)).not.toThrow();
    expect(isGraph.connected(halfSynced)).toBe(true);
    expect(isGraph.connected({ nodes: ["c0", "c1"], edges: [{ from: "s0", to: "c0" }] })).toBe(false);
  });

  it("accepts [from, to] pairs and a workflow with missing lists", () => {
    expect(isGraph.cyclic({ nodes: ["a"], edges: [["a", "b"], ["b", "a"]] })).toBe(true);
    expect(isGraph.cyclic({})).toBe(false);
    expect(isGraph.cyclic({ nodes: ["a"] })).toBe(false);
  });

  it("keeps the old answers for a fully listed workflow", () => {
    const wf = { nodes: ["d0", "s0", "c0"], edges: [{ from: "d0", to: "s0" }, { from: "s0", to: "c0" }] };
    expect(isGraph.cyclic(wf)).toBe(false);
    expect(isGraph.connected(wf)).toBe(true);
    wf.edges.push({ from: "c0", to: "d0" });
    expect(isGraph.cyclic(wf)).toBe(true);
  });
});
