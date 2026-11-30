// lib/manage.js — cached-repo inventory and housekeeping for the Web panel
// (phase 2). Pure fs, never network. Every destructive entry point is
// double-guarded: the repo must pass the same grammar as lib/tools.js
// validRepo (dot-prefixed segments rejected — '../evil' maps to '..__evil',
// a real parent directory name), and the resolved directory must be a direct
// child of cacheRoot. Rows never throw on damage: an unreadable index.json
// yields a corrupt row (deletable, not refreshable).

import fs from 'node:fs/promises';
import path from 'node:path';

import { repoDirName, repoDirPath, isFresh, ageDays } from './cache.js';

const REPO_RE = /^([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+)$/;
const TMP_DIR_RE = /\.tmp-\d+-\d+$/; // fetchWiki's interrupted-build dirs

export class ManageError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ManageError';
    this.code = code;
  }
}

// Same rulings as lib/tools.js validRepo (CR/LF guard, dot-prefixed segments).
function validRepo(repo) {
  if (typeof repo !== 'string' || /[\r\n]/.test(repo) || !REPO_RE.test(repo)) return false;
  const parts = repo.split('/');
  return parts.length === 2 && parts.every((p) => !p.startsWith('.'));
}

/** Recursive file-size sum of `dir`; 0 when missing. Symlinks not followed. */
export function dirBytes(dir, maxEntries = 50000) {
  return walkDir(dir, maxEntries);
}

async function walkDir(root, maxEntries = 50000) {
  let total = 0;
  let seen = 0;
  const stack = [root];
  while (stack.length > 0 && seen < maxEntries) {
    const current = stack.pop();
    let entries;
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch {
      continue; // vanished mid-walk counts as nothing
    }
    for (const e of entries) {
      if (++seen > maxEntries) break;
      const full = path.join(current, e.name);
      if (e.isDirectory()) stack.push(full);
      else if (e.isFile()) {
        try {
          total += (await fs.stat(full)).size;
        } catch {
          /* raced deletion */
        }
      }
    }
  }
  return total;
}

/**
 * Inventory every cached repo under `cacheRoot`.
 * Returns rows (newest fetch first, corrupt rows last, ties by name):
 *   { dir, repo, corrupt, pageCount, totalChars, splitFailed,
 *     fetchedAt, ageDays, fresh, bytes }
 * `repo` comes from index.json when it validates (its repoDirName must equal
 * the directory name — a planted index pointing elsewhere is corrupt); the
 * dirname guess is used for corrupt rows.
 */
export async function listRepos(cacheRoot, { ttlDays = 7, now = Date.now } = {}) {
  let entries;
  try {
    entries = await fs.readdir(cacheRoot, { withFileTypes: true });
  } catch (err) {
    if (err && err.code === 'ENOENT') return [];
    throw err;
  }
  const rows = [];
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    if (TMP_DIR_RE.test(e.name) || e.name.startsWith('.')) continue;
    const dir = path.join(cacheRoot, e.name);
    const guess = e.name.replace('__', '/');
    let idx = null;
    try {
      idx = JSON.parse(await fs.readFile(path.join(dir, 'index.json'), 'utf8'));
    } catch {
      idx = null;
    }
    const bytes = await dirBytes(dir);
    const ok =
      idx &&
      typeof idx === 'object' &&
      !Array.isArray(idx) &&
      validRepo(idx.repo) &&
      repoDirName(idx.repo) === e.name &&
      Array.isArray(idx.pages) &&
      typeof idx.fetchedAt === 'string' &&
      Number.isFinite(Date.parse(idx.fetchedAt));
    if (!ok) {
      rows.push({
        dir: e.name,
        repo: guess,
        corrupt: true,
        pageCount: 0,
        totalChars: 0,
        splitFailed: false,
        fetchedAt: null,
        ageDays: null,
        fresh: false,
        bytes,
      });
      continue;
    }
    rows.push({
      dir: e.name,
      repo: idx.repo,
      corrupt: false,
      pageCount: Number.isInteger(idx.pageCount) ? idx.pageCount : idx.pages.length,
      totalChars: Number.isFinite(idx.totalChars)
        ? idx.totalChars
        : idx.pages.reduce((s, p) => s + (p.chars || 0), 0),
      splitFailed: !!idx.splitFailed,
      fetchedAt: idx.fetchedAt,
      ageDays: ageDays(idx, now()),
      fresh: isFresh(idx, ttlDays, now()),
      bytes,
    });
  }
  const stamp = (r) => {
    const v = r.fetchedAt ? Date.parse(r.fetchedAt) : NaN;
    return Number.isFinite(v) ? v : -1; // corrupt rows sort last
  };
  rows.sort((a, b) => stamp(b) - stamp(a) || a.repo.localeCompare(b.repo));
  return rows;
}

/** Resolve `repo`'s cache dir under the double guard; throws ManageError. */
function guardedDir(cacheRoot, repo) {
  if (!validRepo(repo)) {
    throw new ManageError('BAD_REPO', `invalid repo: ${JSON.stringify(String(repo ?? ''))}`);
  }
  const root = path.resolve(cacheRoot);
  const dir = repoDirPath(root, repo);
  const name = repoDirName(repo);
  if (path.dirname(dir) !== root || path.basename(dir) !== name || name.startsWith('.')) {
    throw new ManageError('BAD_REPO', 'repo resolves outside the cache root');
  }
  return dir;
}

/** Delete one repo's cache dir. Throws BAD_REPO / NO_CACHE. */
export async function deleteRepo(cacheRoot, repo) {
  const dir = guardedDir(cacheRoot, repo);
  try {
    await fs.stat(dir);
  } catch {
    throw new ManageError('NO_CACHE', `no cached wiki for ${repo}`);
  }
  await fs.rm(dir, { recursive: true, force: true });
  return { repo };
}

/**
 * Bulk sweep. mode 'expired' removes non-fresh rows (corrupt included);
 * mode 'all' removes every repo dir plus fetchWiki tmp leftovers. Returns
 * { removed: string[], kept: number } naming repos (tmp dir name for leftovers).
 */
export async function cleanupRepos(cacheRoot, { mode = 'expired', ttlDays = 7, now = Date.now } = {}) {
  if (mode !== 'expired' && mode !== 'all') {
    throw new ManageError('BAD_MODE', `unknown cleanup mode: ${String(mode)}`);
  }
  const root = path.resolve(cacheRoot);
  const rows = await listRepos(root, { ttlDays, now });
  const removed = [];
  const targets = mode === 'all' ? rows : rows.filter((r) => !r.fresh);
  for (const r of targets) {
    try {
      await fs.rm(path.join(root, r.dir), { recursive: true, force: true });
      removed.push(r.repo);
    } catch {
      /* raced: skip */
    }
  }
  if (mode === 'all') {
    let entries = [];
    try {
      entries = await fs.readdir(root, { withFileTypes: true });
    } catch {
      entries = [];
    }
    for (const e of entries) {
      if (e.isDirectory() && TMP_DIR_RE.test(e.name)) {
        await fs.rm(path.join(root, e.name), { recursive: true, force: true }).catch(() => {});
        removed.push(e.name);
      }
    }
  }
  return { removed, kept: Math.max(0, rows.length - targets.length) };
}
