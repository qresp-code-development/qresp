// An edge as {from, to}, whether stored as an object or as a [from, to]
// pair (the published metadata form); null if it has no usable endpoints.
const endpointsOf = (edge) => {
  const [from, to] = Array.isArray(edge) ? edge : [edge && edge.from, edge && edge.to];
  return from && to ? { from, to } : null;
};

const edgesOf = (workflow) =>
  ((workflow && workflow.edges) || []).map(endpointsOf).filter(Boolean);

// Every node the workflow mentions: its node list AND every edge endpoint.
//
// The two can briefly disagree. The curator's node list is synced from the
// charts/scripts/datasets/tools in an effect that runs AFTER children see
// the new state, so accepting a guided setup (new items + their links in one
// change) gives one render whose edges name nodes not listed yet. Reading
// graph[edge.from] then crashed the curator ("Cannot read properties of
// undefined (reading 'push')"). Edge endpoints count as nodes here, so the
// checks never crash and a loop through a not-yet-listed node is still found.
const nodesOf = (workflow) => {
  const nodes = new Set(((workflow && workflow.nodes) || []).filter(Boolean));
  edgesOf(workflow).forEach(({ from, to }) => {
    nodes.add(from);
    nodes.add(to);
  });
  return Array.from(nodes);
};

const createVisited = (nodes) => {
  const visited = {};

  nodes.forEach((node) => {
    visited[node] = false;
  });

  return visited;
};

const createGraph = (workflow) => {
  const graph = {};
  nodesOf(workflow).forEach((node) => {
    graph[node] = [];
  });
  edgesOf(workflow).forEach(({ from, to }) => {
    graph[from].push(to);
  });

  return graph;
};

// Returns the number of record in the corresponding section
const getNodeNumber = (id) => parseInt(id.substring(1));

/*
When a node is deleted, we rempa their ids to the lower number. 
So we also have to rempa the edges, this is what reduce means in this context. 
*/
const reduceEdgeNodeId = (node_number_to_delete, prefix, edge) => {
  if (edge.to.charAt(0) == prefix) {
    if (getNodeNumber(edge.to) > node_number_to_delete) {
      edge.to = prefix + (getNodeNumber(edge.to) - 1).toString();
    }
  }
  if (edge.from.charAt(0) == prefix) {
    if (getNodeNumber(edge.from) > node_number_to_delete) {
      edge.from = prefix + (getNodeNumber(edge.from) - 1).toString();
    }
  }
  return edge;
};

const isGraphCyclicUtil = (node, graph, visited, stack) => {
  if (!visited[node]) {
    visited[node] = true;
    stack[node] = true;

    for (let index = 0; index < graph[node].length; index++) {
      const adj = graph[node][index];
      if (!visited[adj]) {
        if (isGraphCyclicUtil(adj, graph, visited, stack)) return true;
      } else if (stack[adj]) return true;
    }
  }
  stack[node] = false;
  return false;
};

const isGraph = {
  // Only the LISTED nodes have to be linked; an edge to an unlisted one
  // does not make the workflow "connected".
  connected: (workflow) => {
    const visited = createVisited(((workflow && workflow.nodes) || []).filter(Boolean));

    edgesOf(workflow).forEach(({ from, to }) => {
      if (from in visited) visited[from] = true;
      if (to in visited) visited[to] = true;
    });

    return Object.values(visited).every((v) => v == true);
  },

  cyclic: (workflow) => {
    const graph = createGraph(workflow);
    const nodes = Object.keys(graph);
    const visited = createVisited(nodes);
    const stack = createVisited(nodes);

    const cycles = nodes.map((node) =>
      isGraphCyclicUtil(node, graph, visited, stack)
    );

    return cycles.some((v) => v == true);
  },
};

export { isGraph, getNodeNumber, reduceEdgeNodeId };
