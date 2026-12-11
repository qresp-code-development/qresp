// Where a record's files live, from its file server path: one of the file
// servers in data/http_servers.js (RCC, NERSC), its GitHub/GitLab repository,
// or somewhere else / nowhere. Explore filters and tags records by it.
//
// Matching ignores the scheme and trailing slashes, so a legacy record saved
// as "http://notebook.rcc.uchicago.edu/files/x" still counts as RCC.

import httpServers from "../data/http_servers";
import { isRepoFilesPath } from "./workTypes";

export const CODE_HOST = "code";
export const ELSEWHERE = "elsewhere";

const comparable = (url) =>
  String(url || "")
    .trim()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, "")
    .replace(/\/+$/, "")
    .toLowerCase();

// [{ key, short, full, root }] for every configured file server, in order.
export const FILE_SERVERS = httpServers
  .filter((server) => server && server.value && server.short)
  .map((server) => ({
    key: server.short.toLowerCase(),
    short: server.short,
    full: server.full || server.short,
    root: comparable(server.value),
  }));

// The key of the place a file server path points to.
export const fileServerOf = (path) => {
  const where = comparable(path);
  if (!where) return ELSEWHERE;
  if (isRepoFilesPath(path)) return CODE_HOST;
  const server = FILE_SERVERS.filter(
    ({ root }) => where === root || where.startsWith(root + "/")
  ).sort((a, b) => b.root.length - a.root.length)[0];
  return server ? server.key : ELSEWHERE;
};

export const fileServerInfo = (key) =>
  FILE_SERVERS.find((server) => server.key === key) || null;
