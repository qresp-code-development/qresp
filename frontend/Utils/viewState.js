// WHAT A LIST PAGE LOOKED LIKE, for the Back button.
//
// Opening a record and pressing Back remounts Explore from scratch: every
// filter, the keyword, the sort and the page went back to their defaults.
// Each entry in the tab's history gets its own saved view, keyed on the
// key Next's router stores in `history.state` -- so Back (the same history
// entry) restores what the reader left, while clicking "Explore" again (a new
// entry, a new key) opens the page fresh.
//
// sessionStorage only: it is per tab, gone when the tab closes, and nothing
// in it leaves the browser. Every access is guarded -- private browsing and
// storage quotas can make it throw, and a lost view is never worth an error.

const STORAGE_KEY = "qresp.viewState";
// Old history entries are dropped so the map cannot grow without bound.
const MAX_ENTRIES = 20;

const historyKey = () => {
  if (typeof window === "undefined") return "";
  const state = window.history && window.history.state;
  return (state && state.key) || window.location.pathname || "";
};

const readAll = () => {
  try {
    const parsed = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch (e) {
    return {};
  }
};

const entryKey = (name) => `${historyKey()}:${name}`;

/** The view saved under `name` for THIS history entry, or null. */
export const readViewState = (name) => {
  if (typeof window === "undefined") return null;
  const saved = readAll()[entryKey(name)];
  return saved && typeof saved === "object" ? saved.value || null : null;
};

/** Save `value` (a plain JSON object) under `name` for this history entry. */
export const writeViewState = (name, value) => {
  if (typeof window === "undefined") return;
  try {
    const all = readAll();
    all[entryKey(name)] = { at: Date.now(), value };
    const keys = Object.keys(all).sort((a, b) => (all[b].at || 0) - (all[a].at || 0));
    keys.slice(MAX_ENTRIES).forEach((key) => delete all[key]);
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch (e) {
    // Storage unavailable or full: the page just opens with defaults.
  }
};

export const VIEW_STATE_STORAGE_KEY = STORAGE_KEY;
