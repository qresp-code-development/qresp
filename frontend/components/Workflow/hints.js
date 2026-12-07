// What the mouse and keys do on the workflow picture, always on show under
// it: the selection gestures are vis-network's own and nothing else on the
// page reveals them. `savesPositions`: the curator, where a moved box is
// saved with the record.
export const graphHints = ({ savesPositions } = {}) => [
  "Scroll to zoom",
  "Drag the background to pan",
  savesPositions ? "Drag a box to move it (saved with the workflow)" : "Drag a box to move it",
  "Shift + drag to select several boxes",
  "Ctrl/⌘ + click to add or remove a box",
  "Drag any selected box to move the group",
];
