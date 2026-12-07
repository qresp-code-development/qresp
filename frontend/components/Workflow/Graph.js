import { useEffect, useMemo, useState, useRef, Fragment, useContext } from "react";
import PropTypes from "prop-types";

import { Network, DataSet } from "vis-network/standalone";

import {
  Box,
  Button,
  IconButton,
  MenuItem,
  Paper,
  Popover,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  AccountTree,
  AddLink,
  CenterFocusStrong,
  DeleteOutlined,
  Download,
  Hub,
  Tune,
  ZoomIn,
  ZoomOut,
} from "@mui/icons-material";

import createNode, { nodeLabel } from "./Nodes";
import createEdge from "./Edges";
import { graphHints } from "./hints";
import DetailsDialog from "./Details";
import { IdTypeMap } from "./Types";
import {
  LAYOUT_DEFAULTS,
  MAX_COLUMNS,
  SPACING,
  layoutWorkflow,
  normalizeLayoutOptions,
  readLayoutPrefs,
  saveLayoutPrefs,
} from "../../Utils/workflowLayout";

import CuratorHelperContext from "../../Context/CuratorHelpers/curatorHelperContext";
import SpotlightContext from "../../Context/Spotlight/spotlightContext";

const FONT = '"Roboto", "Helvetica Neue", Arial, sans-serif';
const EDGE_COLOR = "#9AA7B0";
const EDGE_ACTIVE = "#37474F";
const EDGE_STYLE = {
  color: { color: EDGE_COLOR, highlight: EDGE_ACTIVE, hover: EDGE_ACTIVE, inherit: false },
  width: 1.4,
};

// Curves leave a box along the way the workflow reads.
const smoothFor = (direction) => ({
  enabled: true,
  type: "cubicBezier",
  forceDirection: direction === "TB" ? "vertical" : "horizontal",
  roundness: 0.45,
});

// A box picked as the start of "Link selected to…" is outlined dashed until
// the link is made or cancelled.
const SOURCE_MARK = { shapeProperties: { borderDashes: [6, 4], borderRadius: 6 } };
const SOURCE_UNMARK = { shapeProperties: { borderDashes: false, borderRadius: 6 } };

// The drawing's settings. No physics: the layout is computed (see
// workflowLayout), so nothing drifts, nothing jiggles when a node is dragged,
// and the same record always draws the same way.
const getOptions = (height, manipulation, direction) => ({
  height: `${height}px`,
  width: "100%",
  autoResize: true,
  physics: false,
  layout: { improvedLayout: false },
  nodes: {
    shape: "box",
    margin: { top: 9, bottom: 9, left: 12, right: 12 },
    borderWidth: 1.5,
    borderWidthSelected: 2.5,
    shapeProperties: { borderRadius: 6 },
    widthConstraint: { minimum: 112, maximum: 176 },
    shadow: { enabled: true, color: "rgba(15, 23, 42, 0.10)", size: 8, x: 0, y: 2 },
    font: {
      face: FONT,
      size: 13,
      color: "#263238",
      multi: "html",
      bold: { face: FONT, size: 10, color: "#607D8B", mod: "bold" },
    },
    chosen: { label: false, node: true },
  },
  edges: {
    arrows: { to: { enabled: true, scaleFactor: 0.55, type: "arrow" } },
    ...EDGE_STYLE,
    hoverWidth: 0.8,
    selectionWidth: 1.2,
    // Curves computed from the two endpoints every frame, so they follow a
    // dragged node from whichever side it now sits on.
    smooth: smoothFor(direction),
  },
  interaction: {
    hover: true,
    dragNodes: true,
    dragView: true,
    // Ctrl/⌘-click adds a box to the selection; shift-drag draws a box
    // around several (vis-network's own selection rectangle).
    multiselect: true,
    // The wheel zooms while the pointer is over the picture (up = in,
    // down = out); elsewhere the page scrolls as usual. Clamped below.
    zoomView: true,
    zoomSpeed: 0.6,
    tooltipDelay: 250,
    navigationButtons: false,
    keyboard: false,
  },
  manipulation: manipulation || { enabled: false },
});

const NO_POSITIONS = {};
// A key or gesture name in the controls bar.
const KBD = {
  fontFamily: "inherit",
  fontSize: "0.7rem",
  fontWeight: 600,
  lineHeight: 1.5,
  color: "#37474F",
  px: 0.6,
  borderRadius: 0.75,
  border: "1px solid #CFD8DC",
  borderBottomWidth: 2,
  bgcolor: "#fff",
  whiteSpace: "nowrap",
};
const MIN_SCALE = 0.3;
const MAX_SCALE = 2.5;
const clampScale = (scale) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));

const ToolButton = ({ title, onClick, children, disabled }) => (
  <Tooltip title={title} describeChild>
    <span>
      <IconButton size="small" onClick={onClick} disabled={disabled} aria-label={title}>
        {children}
      </IconButton>
    </span>
  </Tooltip>
);

const Graph = ({ workflow, data, manipulate = {} }) => {
  const [details, setDetails] = useState({});
  const [showDetails, setShowDetails] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [hasSelection, setHasSelection] = useState(false);
  // Every node currently selected, for "Link selected to…".
  const [selectedNodes, setSelectedNodes] = useState([]);
  // While picking targets: the boxes the new arrows start from.
  const [linkSources, setLinkSources] = useState(null);
  // The curator's layout choice (columns, direction, spacing).
  const [prefs, setPrefs] = useState(LAYOUT_DEFAULTS);
  const [layoutAnchor, setLayoutAnchor] = useState(null);

  const domNode = useRef(null);
  const network = useRef(null);
  const nodeSet = useRef(null);
  const edgeSet = useRef(null);
  // Where the reader has dragged nodes this session, so a rebuild keeps
  // them. In the curator (manipulate.onPositions) every drag is also handed
  // up and SAVED with the workflow (workflow.positions), and the record page
  // draws the boxes where the curator left them.
  const dragged = useRef({});
  // What the last network showed: its node set, every box's position and
  // the view (zoom + pan). A rebuild that only changed edges -- an arrow
  // just drawn -- puts all of it back instead of re-fitting, so the picture
  // does not jump or zoom out under the curator's hand.
  const carried = useRef(null);
  const lit = useRef("");
  const litWas = useRef(null);

  const helper = useContext(CuratorHelperContext) || {};
  const { fit, onClick } = helper.workflowHelper || {};
  const { spotlight, setSpotlight } = useContext(SpotlightContext) || {};

  const editable = Boolean(manipulate && manipulate.manipulation);
  const canLinkMany = editable && typeof manipulate.linkMany === "function";
  const onPositions =
    editable && typeof manipulate.onPositions === "function" ? manipulate.onPositions : null;
  const saved = workflow.positions || NO_POSITIONS;
  const hasSaved = Object.keys(saved).length > 0;

  const layout = useMemo(
    () => layoutWorkflow(workflow.nodes, workflow.edges, prefs),
    // Not on workflow itself: a moved box (workflow.positions) changes
    // nothing about the automatic layout.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workflow.nodes, workflow.edges, prefs]
  );
  const height = Math.min(640, Math.max(340, layout.size.height + 240));

  // Read after mount, not during render: the server has no storage, and the
  // first paint must match it.
  useEffect(() => {
    setPrefs(readLayoutPrefs());
  }, []);
  // Set by the curator's own layout choice, so only THAT re-arranges the
  // boxes -- not the stored choice being read back on load, which would
  // throw away the positions saved with the record.
  const prefsByUser = useRef(false);
  const updatePrefs = (change) => {
    prefsByUser.current = true;
    const next = normalizeLayoutOptions({ ...prefs, ...change });
    setPrefs(next);
    saveLayoutPrefs(next);
  };

  // What the boxes say, so a renamed caption updates without a rebuild.
  const labelsKey = workflow.nodes
    .map((id) => nodeLabel(IdTypeMap[id.charAt(0)], id, (data[id.charAt(0)] || {})[id]))
    .join("\u0001");

  const fitView = (animate = true) => {
    if (!network.current) return;
    network.current.fit({
      maxZoomLevel: 1.15,
      animation: animate ? { duration: 350, easingFunction: "easeInOutQuad" } : false,
    });
  };

  // Back to the automatic layout. In the curator that also clears the saved
  // positions, so the record shows what the curator now sees.
  const rearrange = () => {
    const wflow = network.current;
    if (!wflow) return;
    dragged.current = {};
    Object.entries(layout.positions).forEach(([id, pos]) => wflow.moveNode(id, pos.x, pos.y));
    if (onPositions) onPositions({});
    fitView();
  };

  const zoom = (factor) => {
    const wflow = network.current;
    if (!wflow) return;
    wflow.moveTo({
      scale: clampScale(wflow.getScale() * factor),
      animation: { duration: 200, easingFunction: "easeInOutQuad" },
    });
  };

  const downloadPng = () => {
    const canvas = domNode.current && domNode.current.querySelector("canvas");
    if (!canvas) return;
    const out = document.createElement("canvas");
    out.width = canvas.width;
    out.height = canvas.height;
    const ctx = out.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(canvas, 0, 0);
    const link = document.createElement("a");
    link.download = "workflow.png";
    link.href = out.toDataURL("image/png");
    link.click();
  };

  // Show a node's neighbourhood: everything not joined to it fades back.
  const focusOn = (id) => {
    const nodes = nodeSet.current;
    const edges = edgeSet.current;
    const wflow = network.current;
    if (!nodes || !edges || !wflow) return;
    const keep = new Set([id, ...wflow.getConnectedNodes(id)]);
    const keepEdges = new Set(wflow.getConnectedEdges(id));
    nodes.update(nodes.getIds().map((n) => ({ id: n, opacity: keep.has(n) ? 1 : 0.22 })));
    edges.update(
      edges.getIds().map((e) => ({
        id: e,
        color: {
          ...EDGE_STYLE.color,
          color: keepEdges.has(e) ? EDGE_ACTIVE : "rgba(154, 167, 176, 0.25)",
        },
        width: keepEdges.has(e) ? 2 : 1.4,
      }))
    );
  };
  const clearFocus = () => {
    const nodes = nodeSet.current;
    const edges = edgeSet.current;
    if (!nodes || !edges) return;
    nodes.update(nodes.getIds().map((n) => ({ id: n, opacity: 1 })));
    edges.update(edges.getIds().map((e) => ({ id: e, ...EDGE_STYLE })));
  };

  useEffect(() => {
    // Same boxes as last time (only the arrows changed): keep where every
    // box was and what the curator was looking at.
    const nodesKey = workflow.nodes.join("\u0001");
    const carry =
      carried.current && carried.current.nodesKey === nodesKey ? carried.current : null;
    const nodes = new DataSet(
      workflow.nodes.map((id) =>
        createNode(
          id,
          data,
          true,
          (carry && carry.positions[id]) ||
            dragged.current[id] ||
            saved[id] ||
            layout.positions[id] ||
            {}
        )
      )
    );
    // A new network starts with nothing selected and nothing being linked.
    setHasSelection(false);
    setSelectedNodes([]);
    setLinkSources(null);
    // Two nodes joined both ways get opposite curves so the arrows separate.
    const built = workflow.edges.map((pair) => createEdge(pair));
    const pairs = new Set(built.map((edge) => `${edge.from}\u0000${edge.to}`));
    const edges = new DataSet(
      built.map((edge) =>
        pairs.has(`${edge.to}\u0000${edge.from}`)
          ? { ...edge, smooth: { enabled: true, type: "curvedCW", roundness: 0.22 } }
          : edge
      )
    );

    let manipulation = null;
    if (editable) {
      const given = manipulate.manipulation;
      manipulation = {
        ...given,
        enabled: true,
        // The toolbar below replaces vis's own edit bar.
        initiallyActive: false,
        addEdge: (edgeData, callback) => {
          setConnecting(false);
          if (given.addEdge) given.addEdge(edgeData, callback);
          else callback(null);
        },
        // Stored edges have no ids; hand the handler the endpoints too.
        deleteEdge: (edgeData, callback) => {
          const endpoints = (edgeData.edges || [])
            .map((id) => edges.get(id))
            .filter(Boolean)
            .map(({ from, to }) => ({ from, to }));
          if (given.deleteEdge) given.deleteEdge({ ...edgeData, endpoints }, callback);
          else callback(null);
        },
      };
    }

    const wflow = new Network(
      domNode.current,
      { nodes, edges },
      getOptions(height, manipulation, prefs.direction)
    );
    network.current = wflow;
    nodeSet.current = nodes;
    edgeSet.current = edges;
    // Fit only a picture the curator has not been looking at yet.
    if (carry) {
      wflow.moveTo({ position: carry.position, scale: carry.scale, animation: false });
    } else {
      fitView(false);
    }

    if (onClick) {
      wflow.on("click", (params) => {
        if (params.nodes.length > 0) {
          const id = params.nodes[0];
          setDetails((data[id.charAt(0)] || {})[id] || {});
          setShowDetails(true);
        }
      });
    }
    // Read the selection back from the network itself: a click, a
    // Ctrl/⌘-click, a shift-drag box and a drag all change it.
    const syncSelection = () => {
      const picked = wflow.getSelectedNodes();
      setSelectedNodes(picked);
      setHasSelection(picked.length > 0 || wflow.getSelectedEdges().length > 0);
    };
    wflow.on("dragEnd", (params) => {
      params.nodes.forEach((id) => {
        dragged.current[id] = wflow.getPosition(id);
      });
      // A box (or a selected group) was moved: save where EVERY box is now,
      // so the record reproduces the picture exactly.
      if (onPositions && params.nodes.length) onPositions(wflow.getPositions());
      syncSelection();
    });
    // Wheel zoom stays within the toolbar's range. vis zooms about the
    // pointer, so an overshoot is pulled back about the SAME point: the spot
    // under the cursor stays put. (Re-zooming about the view's centre, as
    // this first did, slid the view toward the cursor on every extra wheel
    // step at the limit.) Steps past a limit never reach vis -- see
    // blockWheelAtLimit below -- so this only trims the last partial step.
    wflow.on("zoom", ({ scale, pointer }) => {
      const clamped = clampScale(scale);
      if (clamped === scale) return;
      const frame = domNode.current;
      const anchor = pointer || {
        x: (frame ? frame.clientWidth : 0) / 2,
        y: (frame ? frame.clientHeight : 0) / 2,
      };
      const under = wflow.DOMtoCanvas(anchor);
      const centre = {
        x: (frame ? frame.clientWidth : 0) / 2,
        y: (frame ? frame.clientHeight : 0) / 2,
      };
      wflow.moveTo({
        position: {
          x: under.x + (centre.x - anchor.x) / clamped,
          y: under.y + (centre.y - anchor.y) / clamped,
        },
        scale: clamped,
        animation: false,
      });
    });
    wflow.on("select", syncSelection);
    wflow.on("deselectNode", syncSelection);
    wflow.on("deselectEdge", syncSelection);
    wflow.on("hoverNode", (params) => {
      wflow.canvas.body.container.style.cursor = "pointer";
      focusOn(params.node);
      if (setSpotlight) setSpotlight(params.node);
    });
    wflow.on("blurNode", () => {
      wflow.canvas.body.container.style.cursor = "default";
      clearFocus();
      if (setSpotlight) setSpotlight("");
    });
    wflow.on("selectNode", (params) => {
      if (setSpotlight && params.nodes.length) setSpotlight(params.nodes[0]);
    });
    wflow.on("deselectNode", () => {
      if (setSpotlight) setSpotlight("");
    });

    // One network at a time: the old one is torn down, listeners and all.
    return () => {
      carried.current = {
        nodesKey,
        positions: wflow.getPositions(),
        position: wflow.getViewPosition(),
        scale: wflow.getScale(),
      };
      wflow.destroy();
      if (network.current === wflow) network.current = null;
    };
    // Not on workflow itself: saving a moved box (workflow.positions) must
    // not tear down the picture the curator is dragging in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workflow.nodes, workflow.edges, onClick, editable, height]);

  // AT A ZOOM LIMIT the wheel does nothing more: the event is stopped
  // before vis sees it (capture phase, on the container), so there is no
  // zoom-and-pull-back for the view to drift on. The page does not scroll
  // either -- the pointer is over the picture.
  useEffect(() => {
    const frame = domNode.current;
    if (!frame) return undefined;
    const blockWheelAtLimit = (event) => {
      const wflow = network.current;
      if (!wflow || !event.deltaY) return;
      const scale = wflow.getScale();
      const zoomingIn = event.deltaY < 0;
      if ((zoomingIn && scale >= MAX_SCALE - 1e-6) || (!zoomingIn && scale <= MIN_SCALE + 1e-6)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    frame.addEventListener("wheel", blockWheelAtLimit, { capture: true, passive: false });
    return () => frame.removeEventListener("wheel", blockWheelAtLimit, { capture: true });
  }, []);

  // Renamed artifacts: relabel in place.
  useEffect(() => {
    const nodes = nodeSet.current;
    if (!nodes) return;
    nodes.update(
      workflow.nodes
        .filter((id) => nodes.get(id))
        .map((id) => {
          const fresh = createNode(id, data, true);
          return { id, label: fresh.label, title: fresh.title };
        })
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [labelsKey]);

  // "Rearrange" from outside (e.g. after adding external data).
  const firstFit = useRef(true);
  useEffect(() => {
    if (firstFit.current) {
      firstFit.current = false;
      return;
    }
    // Asked for after adding external data: keep a picture the curator has
    // arranged and just bring everything into view.
    if (hasSaved) fitView();
    else rearrange();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fit]);

  // A NEW LAYOUT CHOICE redraws the picture in it: every box to its new
  // place (drags included -- the curator asked for a re-arrangement), the
  // curves turned to match, and the view fitted. Not on mount.
  const prefsSeen = useRef(null);
  useEffect(() => {
    const key = JSON.stringify(prefs);
    if (prefsSeen.current === null || prefsSeen.current === key) {
      prefsSeen.current = key;
      return;
    }
    prefsSeen.current = key;
    if (!network.current) return;
    network.current.setOptions({ edges: { smooth: smoothFor(prefs.direction) } });
    if (prefsByUser.current) {
      prefsByUser.current = false;
      rearrange();
      return;
    }
    // The stored choice, read on load: lay out only the boxes nobody placed.
    const wflow = network.current;
    Object.entries(layout.positions).forEach(([id, pos]) => {
      if (!saved[id] && !dragged.current[id]) wflow.moveNode(id, pos.x, pos.y);
    });
    fitView(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs]);

  // POINTED AT FROM THE LIST: outline the matching box. The fill is left
  // alone -- colour is how a curator tells a Figure from a Tool at a glance.
  useEffect(() => {
    const nodes = nodeSet.current;
    if (!nodes) return;
    const changes = [];
    if (lit.current && lit.current !== spotlight && litWas.current) {
      if (nodes.get(lit.current)) changes.push(litWas.current);
      litWas.current = null;
    }
    if (spotlight && spotlight !== lit.current) {
      const node = nodes.get(spotlight);
      if (node) {
        litWas.current = {
          id: spotlight,
          color: node.color,
          borderWidth: node.borderWidth === undefined ? 1.5 : node.borderWidth,
        };
        const fill =
          typeof node.color === "string" ? { background: node.color } : { ...(node.color || {}) };
        changes.push({ id: spotlight, color: { ...fill, border: "#111111" }, borderWidth: 3 });
      }
    }
    lit.current = spotlight;
    if (changes.length) nodes.update(changes);
  }, [spotlight]);

  const markSources = (ids, marked) => {
    const nodes = nodeSet.current;
    if (!nodes) return;
    nodes.update(
      ids
        .filter((id) => nodes.get(id))
        .map((id) => ({ id, ...(marked ? SOURCE_MARK : SOURCE_UNMARK) }))
    );
  };

  // LINK SELECTED TO…: the selection becomes the sources, and the next
  // selection is what they all link to.
  const startLink = () => {
    const wflow = network.current;
    if (!wflow || !selectedNodes.length) return;
    if (connecting) {
      wflow.disableEditMode();
      setConnecting(false);
    }
    const sources = selectedNodes.slice();
    wflow.unselectAll();
    setSelectedNodes([]);
    setHasSelection(false);
    markSources(sources, true);
    setLinkSources(sources);
  };
  const cancelLink = () => {
    if (linkSources) markSources(linkSources, false);
    setLinkSources(null);
  };
  const finishLink = () => {
    const sources = linkSources || [];
    const targets = selectedNodes.slice();
    cancelLink();
    if (network.current) network.current.unselectAll();
    setSelectedNodes([]);
    setHasSelection(false);
    if (sources.length && targets.length) manipulate.linkMany(sources, targets);
  };

  const toggleConnect = () => {
    const wflow = network.current;
    if (!wflow) return;
    if (linkSources) cancelLink();
    if (connecting) {
      wflow.disableEditMode();
      setConnecting(false);
    } else {
      wflow.addEdgeMode();
      setConnecting(true);
    }
  };

  const empty = workflow.nodes.length === 0;
  const panel = {
    position: "absolute",
    top: 8,
    zIndex: 2,
    display: "flex",
    border: "1px solid",
    borderColor: "divider",
    borderRadius: 1.5,
    bgcolor: "rgba(255,255,255,0.94)",
  };

  return (
    <Fragment>
      <DetailsDialog showDetails={showDetails} details={details} setShowDetails={setShowDetails} />
      {/* One frame: the picture (with its floating toolbars) and, under it
          in normal flow, the controls bar -- so neither can overlap the
          other or anything around the graph. */}
      <Box
        className="qresp-graph"
        sx={{
          border: "1px solid",
          borderColor: "divider",
          borderRadius: 2,
          overflow: "hidden",
          backgroundColor: "#fff",
        }}
      >
      <Box
        sx={{
          position: "relative",
          backgroundColor: "#FBFCFD",
          backgroundImage: "radial-gradient(#DCE3E8 1px, transparent 1px)",
          backgroundSize: "18px 18px",
        }}
      >
        {editable && linkSources ? (
          <Paper elevation={0} sx={{ ...panel, left: 8, p: 0.5, gap: 0.5 }}>
            <Button
              size="small"
              startIcon={<Hub />}
              variant="contained"
              disableElevation
              disabled={!selectedNodes.length}
              onClick={finishLink}
              sx={{ textTransform: "none" }}
              data-testid="graph-link-confirm"
            >
              {`Link ${linkSources.length} to ${selectedNodes.length} selected`}
            </Button>
            <Button
              size="small"
              onClick={cancelLink}
              sx={{ textTransform: "none" }}
              data-testid="graph-link-cancel"
            >
              Cancel
            </Button>
          </Paper>
        ) : editable ? (
          <Paper elevation={0} sx={{ ...panel, left: 8, p: 0.5, gap: 0.5 }}>
            <Button
              size="small"
              startIcon={<AddLink />}
              variant={connecting ? "contained" : "text"}
              onClick={toggleConnect}
              disableElevation
              sx={{ textTransform: "none" }}
              data-testid="graph-connect"
            >
              {connecting ? "Cancel connection" : "Draw connection"}
            </Button>
            {canLinkMany ? (
              <Tooltip
                title="Select several boxes (shift-drag around them, or Ctrl/⌘-click), then pick the boxes to link them all to."
                describeChild
              >
                <span>
                  <Button
                    size="small"
                    startIcon={<Hub />}
                    disabled={!selectedNodes.length}
                    onClick={startLink}
                    sx={{ textTransform: "none" }}
                    data-testid="graph-link-many"
                  >
                    {selectedNodes.length > 1
                      ? `Link ${selectedNodes.length} selected to…`
                      : "Link selected to…"}
                  </Button>
                </span>
              </Tooltip>
            ) : null}
            <Button
              size="small"
              startIcon={<DeleteOutlined />}
              disabled={!hasSelection}
              onClick={() => network.current && network.current.deleteSelected()}
              sx={{ textTransform: "none" }}
              data-testid="graph-delete"
            >
              Delete selected
            </Button>
          </Paper>
        ) : null}
        <Paper elevation={0} sx={{ ...panel, right: 8, p: 0.25 }}>
          <ToolButton title="Zoom in" onClick={() => zoom(1.25)}>
            <ZoomIn fontSize="small" />
          </ToolButton>
          <ToolButton title="Zoom out" onClick={() => zoom(0.8)}>
            <ZoomOut fontSize="small" />
          </ToolButton>
          <ToolButton title="Fit to view" onClick={() => fitView()}>
            <CenterFocusStrong fontSize="small" />
          </ToolButton>
          <ToolButton
            title={
              prefs.direction === "TB" ? "Re-arrange top to bottom" : "Re-arrange left to right"
            }
            onClick={rearrange}
          >
            <AccountTree fontSize="small" />
          </ToolButton>
          <ToolButton title="Layout options" onClick={(event) => setLayoutAnchor(event.currentTarget)}>
            <Tune fontSize="small" />
          </ToolButton>
          <ToolButton title="Download as PNG" onClick={downloadPng} disabled={empty}>
            <Download fontSize="small" />
          </ToolButton>
        </Paper>
        {connecting || linkSources ? (
          <Typography
            variant="caption"
            sx={{
              position: "absolute",
              bottom: 8,
              left: "50%",
              transform: "translateX(-50%)",
              zIndex: 2,
              px: 1.5,
              py: 0.5,
              borderRadius: 1,
              bgcolor: "#263238",
              color: "#fff",
            }}
          >
            {linkSources
              ? `Linking from ${linkSources.length} box${linkSources.length === 1 ? "" : "es"} (dashed). ` +
                "Select the boxes to link to (click, Ctrl/⌘-click or shift-drag), then press Link."
              : "Drag from one box to another to connect them."}
          </Typography>
        ) : null}
        {empty ? (
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{
              position: "absolute",
              inset: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 1,
              pointerEvents: "none",
            }}
          >
            Nothing in the workflow yet.
          </Typography>
        ) : null}
        <div ref={domNode} aria-label="Workflow diagram" role="img" />
      </Box>
      <Box
        component="ul"
        aria-label="Workflow controls"
        data-testid="graph-hints"
        sx={{
          listStyle: "none",
          m: 0,
          px: 1.5,
          py: 0.75,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          columnGap: 2,
          rowGap: 0.5,
          borderTop: "1px solid",
          borderColor: "divider",
          bgcolor: "#F7F9FA",
        }}
      >
        {graphHints({ savesPositions: Boolean(onPositions) }).map(({ keys, action }) => (
          <Box
            component="li"
            key={action}
            sx={{ display: "inline-flex", alignItems: "center", gap: 0.5, minWidth: 0 }}
          >
            {keys.map((key, i) => (
              <Fragment key={key}>
                {i ? (
                  <Typography component="span" variant="caption" color="text.disabled">
                    +
                  </Typography>
                ) : null}
                <Box component="kbd" sx={KBD}>
                  {key}
                </Box>
              </Fragment>
            ))}
            <Typography component="span" variant="caption" color="text.secondary">
              {action}
            </Typography>
          </Box>
        ))}
      </Box>
      </Box>
      {/* LAYOUT OPTIONS. How the picture is drawn, never what it says: kept
          in this browser, and not part of the record. */}
      <Popover
        open={Boolean(layoutAnchor)}
        anchorEl={layoutAnchor}
        onClose={() => setLayoutAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
      >
        <Box
          sx={{ p: 2, width: 280, display: "flex", flexDirection: "column", gap: 1.5 }}
          data-testid="graph-layout-options"
        >
          <Typography variant="subtitle2">Layout</Typography>
          <TextField
            select
            size="small"
            label={prefs.direction === "TB" ? "Rows" : "Columns"}
            value={prefs.columns}
            onChange={(event) => updatePrefs({ columns: event.target.value })}
            helperText="How many steps sit side by side before the workflow wraps. Auto keeps every step on one line."
          >
            <MenuItem value={0}>Auto</MenuItem>
            {Array.from({ length: MAX_COLUMNS }, (_, i) => i + 1).map((n) => (
              <MenuItem key={n} value={n}>
                {n}
              </MenuItem>
            ))}
          </TextField>
          <Box>
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 0.5 }}>
              Direction
            </Typography>
            <ToggleButtonGroup
              size="small"
              exclusive
              fullWidth
              value={prefs.direction}
              onChange={(event, value) => value && updatePrefs({ direction: value })}
              aria-label="Direction"
            >
              <ToggleButton value="LR" sx={{ textTransform: "none" }}>
                Left to right
              </ToggleButton>
              <ToggleButton value="TB" sx={{ textTransform: "none" }}>
                Top to bottom
              </ToggleButton>
            </ToggleButtonGroup>
          </Box>
          <Box>
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 0.5 }}>
              Spacing
            </Typography>
            <ToggleButtonGroup
              size="small"
              exclusive
              fullWidth
              value={prefs.spacing}
              onChange={(event, value) => value && updatePrefs({ spacing: value })}
              aria-label="Spacing"
            >
              {Object.keys(SPACING).map((key) => (
                <ToggleButton key={key} value={key} sx={{ textTransform: "none" }}>
                  {key.charAt(0).toUpperCase() + key.slice(1)}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          </Box>
          <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <Typography variant="caption" color="text.secondary">
              Saved in this browser only.
            </Typography>
            <Button
              size="small"
              onClick={() => updatePrefs(LAYOUT_DEFAULTS)}
              sx={{ textTransform: "none" }}
            >
              Reset
            </Button>
          </Box>
        </Box>
      </Popover>
      <style jsx global>{`
        .qresp-graph .vis-manipulation,
        .qresp-graph .vis-edit-mode,
        .qresp-graph .vis-close {
          display: none !important;
        }
        div.vis-tooltip {
          background: #ffffff;
          border: 1px solid #e0e6ea;
          border-radius: 8px;
          box-shadow: 0 8px 24px rgba(15, 23, 42, 0.14);
          padding: 10px 12px;
          font-family: ${FONT};
          font-size: 13px;
          color: #263238;
          white-space: normal;
        }
      `}</style>
    </Fragment>
  );
};

Graph.propTypes = {
  workflow: PropTypes.object,
  data: PropTypes.object,
  manipulate: PropTypes.object,
};

export default Graph;
