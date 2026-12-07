// Script and figure search (Explore > "Scripts, figures & data").
// Backend: backend/project/artifact_search.py
//   GET  /api/artifacts/search      keyword ranking, public records, everyone
//   POST /api/assist/rank-artifacts Claude ranking + reasons, signed in, opt-in
// Everything here is pure so it can be tested without the page.

import { buildFileUrl, buildImageUrl } from "./fileServerUrl";

export const ARTIFACT_KINDS = [
  { key: "", label: "All" },
  { key: "figure", label: "Figures" },
  { key: "script", label: "Scripts" },
  { key: "dataset", label: "Datasets" },
  { key: "tool", label: "Tools" },
];

// Same palette as the workflow graph and its legend (components/Workflow/Types.js),
// so a "Script" looks like a script everywhere in Qresp.
export const KIND_LOOK = {
  figure: { name: "Figure", fill: "#FFF4E5", accent: "#E65100" },
  script: { name: "Script", fill: "#EAF6EC", accent: "#2E7D32" },
  dataset: { name: "Dataset", fill: "#EEF1F4", accent: "#455A64" },
  tool: { name: "Tool", fill: "#E8F1FD", accent: "#1565C0" },
  external: { name: "External data", fill: "#FDECEE", accent: "#B71C1C" },
};

// Questions to start from, shown under the box.
export const EXAMPLE_QUERIES = [
  "script that plots a 1D configuration coordinate diagram",
  "band structure figure",
  "Quantum ESPRESSO input files",
  "phonon frequencies dataset",
];

export const PAGE_SIZE = 20;

// The page's URL state <-> the search it shows (q, kind, code, smart).
export const searchFromQuery = (query = {}) => {
  const one = (value) => (Array.isArray(value) ? value[0] : value) || "";
  const kind = one(query.kind);
  return {
    q: String(one(query.q)).slice(0, 300),
    kind: ARTIFACT_KINDS.some((k) => k.key === kind) ? kind : "",
    code: String(one(query.code)).slice(0, 100),
    smart: one(query.smart) === "1",
  };
};

export const queryFromSearch = ({ q, kind, code, smart }) => {
  const out = {};
  if (q && q.trim()) out.q = q.trim();
  if (kind) out.kind = kind;
  if (code) out.code = code;
  if (smart) out.smart = "1";
  return out;
};

export const keywordParams = ({ q, kind, code }, offset = 0) => {
  const params = { limit: PAGE_SIZE };
  if (q && q.trim()) params.q = q.trim();
  if (kind) params.kind = kind;
  if (code) params.code = code;
  if (offset) params.offset = offset;
  return params;
};

export const rankBody = ({ q, kind, code }) => ({
  consent: true,
  q: String(q || "").trim(),
  ...(kind ? { kind } : {}),
  ...(code ? { code } : {}),
});

// Words of the question worth highlighting in a result (the same light
// filtering the backend does, minus stemming: a prefix match covers that).
const STOP = new Set(
  ("a an and are as at be by can do does find for from get give has have how i in into is it " +
    "its me my of on or our please show some that the their them this those to us use using " +
    "want was we what when where which who with would you your any all also generate generates " +
    "calculate calculates compute computes produce produces like such script scripts figure " +
    "figures dataset datasets data tool tools code").split(" ")
);

export const highlightTerms = (q, extra = []) => {
  const terms = new Set();
  const add = (text) =>
    String(text || "")
      .toLowerCase()
      .split(/[^a-z0-9+]+/)
      .filter((w) => (w.length > 1 || /\d/.test(w)) && !STOP.has(w))
      .forEach((w) => terms.add(w.length > 4 ? w.replace(/(es|s)$/, "") : w));
  add(q);
  (extra || []).forEach(add);
  return Array.from(terms).sort((a, b) => b.length - a.length);
};

// [{text, hit}] pieces of `text` with each term (as a word start) marked.
export const splitHighlights = (text, terms) => {
  const value = String(text || "");
  if (!value || !terms || !terms.length) return [{ text: value, hit: false }];
  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const pattern = new RegExp(`\\b(${escaped.join("|")})[a-z0-9]*`, "gi");
  const pieces = [];
  let last = 0;
  let match;
  while ((match = pattern.exec(value)) !== null) {
    if (match.index > last) pieces.push({ text: value.slice(last, match.index), hit: false });
    pieces.push({ text: match[0], hit: true });
    last = match.index + match[0].length;
    if (match[0].length === 0) pattern.lastIndex += 1;
  }
  if (last < value.length) pieces.push({ text: value.slice(last), hit: false });
  return pieces;
};

export const basename = (path) => String(path || "").replace(/\/+$/, "").split("/").pop();

// Where a result's file opens: the record's file server folder + the path.
export const fileLink = (result, path) => buildFileUrl(result && result.file_root, path);
export const imageLink = (result) =>
  result && result.image ? buildImageUrl(result.file_root, result.image) : "";

// The record page for a result on THIS server.
export const recordHref = (result, origin) => ({
  pathname: `/paperdetails/${encodeURIComponent((result && result.record && result.record.id) || "")}`,
  query: origin ? { server: origin } : {},
});

// "Matched in caption, file name" for a keyword result.
export const matchedText = (matched) =>
  matched && matched.length ? `Matched in ${matched.slice(0, 3).join(", ")}` : "";

export const RELEVANCE_LABEL = { 3: "Best match", 2: "Close match", 1: "Related" };

// Consent for Claude ranking, once per browser session (like the curator's).
const CONSENT_KEY = "qresp:artifactSearch:aiConsent";
export const readAiConsent = () => {
  try {
    return window.sessionStorage.getItem(CONSENT_KEY) === "1";
  } catch (e) {
    return false;
  }
};
export const saveAiConsent = (value) => {
  try {
    if (value) window.sessionStorage.setItem(CONSENT_KEY, "1");
    else window.sessionStorage.removeItem(CONSENT_KEY);
  } catch (e) {
    // No storage: asked again next time.
  }
};

// A failed request, in words a reader can act on.
export const errorMessage = (err, smart) => {
  const res = err && err.response;
  const status = res && res.status;
  const reason = res && res.data && res.data.error;
  if (smart && status === 401) return "Sign in to rank results with Claude.";
  if (smart && status === 429) return reason || "You have reached today's AI limit; showing keyword results.";
  if (smart && status === 503) return "Claude ranking is not available on this server right now.";
  if (status === 404) return "This Qresp server does not have script and figure search yet. If it was just updated, the backend needs a restart.";
  return reason || "The search could not be run. Please try again.";
};
