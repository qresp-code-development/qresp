import { EXTERNAL, prefixOf } from "./workflowGraph";
import { externalLabel } from "./externalData";

// WHAT AN ARTIFACT IS CALLED, in one place.
//
// The resource list and the workflow drawing must agree about this, because
// matching a row to a node is done by reading the name. They used to
// disagree: the drawing labelled its boxes with the raw id (`c0`, `s1`) and
// the list used the curator's own words, so nothing on screen connected the
// two and the id had to be printed on the list as well.
//
// An id is an INTERNAL REFERENCE. It is positional -- deleting one artifact
// renumbers the rest -- so showing it invites a curator to treat it as a
// permanent name for their own work, which it is not. It stays in state, in
// storage, in test ids and in data attributes, where it belongs.

const KIND_LABEL = {
  c: "Figure",
  s: "Script",
  d: "Dataset",
  t: "Tool",
  h: "External data",
};

/** "2" -> "Figure 2"; a number that already names itself ("Table S1") stays. */
export const figureLabel = (number) => {
  const n = String(number === undefined || number === null ? "" : number).trim();
  if (!n) return "";
  return /^[a-z]{2,}/i.test(n) ? n : `Figure ${n}`;
};

// The last segment of a path or URL: "/project/run/plot_dos.py" ->
// "plot_dos.py", "…/scripts/" -> "scripts". Query and fragment are dropped.
const baseName = (path) => {
  const trimmed = String(path || "")
    .trim()
    .replace(/[?#].*$/, "")
    .replace(/[\\/]+$/, "");
  const last = trimmed.split(/[\\/]/).pop() || "";
  try {
    return decodeURIComponent(last).trim();
  } catch (e) {
    return last.trim();
  }
};

const listOf = (value) =>
  (Array.isArray(value) ? value : String(value || "").split(","))
    .map((item) => String(item || "").trim())
    .filter(Boolean);

/**
 * What an artifact is called when nobody has written its name: the file it
 * is. A script with no description is still `plot_dos.py`, which a curator
 * recognises at once -- "Untitled script" says nothing. A figure falls back
 * to its image only (its `files` are what it was MADE FROM, not what it is);
 * scripts and datasets to their files or folder, then to any legacy link
 * they carry. "" when there is no file at all.
 */
export const fileNameOf = (artifact, id) => {
  if (!artifact || typeof artifact !== "object") return "";
  const files =
    prefixOf(id) === "c"
      ? [String(artifact.imageFile || "").trim()].filter(Boolean)
      : listOf(artifact.files);
  const named = files.map(baseName).filter(Boolean);
  if (named.length) {
    return named.length > 1 ? `${named[0]} (+${named.length - 1} more)` : named[0];
  }
  if (prefixOf(id) === "c") return "";
  // A link reads better whole than as its last segment ("record/123").
  const link = listOf(artifact.URLs)[0] || "";
  return link.replace(/^[a-z]+:\/\//i, "").replace(/\/+$/, "");
};

/** Never a bare id, never an empty label. */
export const artifactLabel = (artifact, id) => {
  if (prefixOf(id) === EXTERNAL) return externalLabel(artifact, id);
  // A figure is called by its number in the paper; the caption is too long
  // to be a name. Captions only stand in when there is no number yet.
  if (prefixOf(id) === "c" && artifact && figureLabel(artifact.number)) {
    return figureLabel(artifact.number);
  }
  // The first of these that says anything: a blank description must not
  // hide the file name behind it.
  const text = artifact
    ? [
        artifact.caption,
        artifact.packageName,
        artifact.programName,
        artifact.facilityName,
        artifact.executableName,
        artifact.readme,
        fileNameOf(artifact, id),
      ]
        .map((value) => String(value || "").replace(/\s+/g, " ").trim())
        .find(Boolean) || ""
    : "";
  if (text) return text.length > 60 ? `${text.slice(0, 59)}…` : text;
  // The one place an id is shown: an artifact with nothing else to call it.
  // Even here it reads as a fallback rather than as its name.
  return `Untitled ${KIND_LABEL[prefixOf(id)] || "item"} (${id})`;
};

export default artifactLabel;
