// What the mouse and keys do on the workflow picture, shown in the bar under
// it: the selection gestures are vis-network's own and nothing else on the
// page reveals them. Each is the keys/gesture to press and what it does.
// `savesPositions`: the curator, where a moved box is saved with the record.
export const graphHints = ({ savesPositions } = {}) => [
  { keys: ["Scroll"], action: "Zoom" },
  { keys: ["Drag background"], action: "Pan" },
  {
    keys: ["Drag box"],
    action: savesPositions ? "Move (saved with the workflow)" : "Move",
  },
  { keys: ["Shift", "Drag"], action: "Select several" },
  { keys: ["Ctrl/⌘", "Click"], action: "Add or remove from selection" },
  { keys: ["Drag selected"], action: "Move the group" },
];
