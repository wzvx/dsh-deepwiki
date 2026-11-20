// lib/cache.js — DeepWiki page cache: pure helpers (part 1) + disk layer (parts 2, 3).

import fs from 'node:fs/promises';
import path from 'node:path';

import { McpError, readStructure, readContents } from './mcp.js';

const DAY_MS = 86400000;
const REPO_RE = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;
const PAGE_BOUNDARY_RE = /^# Page:\s*(.+?)\s*$/gm;

/**
 * 'owner/repo' -> 'owner__repo'. Throws on anything that is not a plain
 * owner/name pair (no path traversal, no empty segments).
 */
export function repoDirName(repo) {
  if (typeof repo !== "string" || !REPO_RE.test(repo)) {
    throw new Error(`invalid repo: ${repo}`);
  }
  return repo.replace("/", "__");
}

/**
 * Page title -> filesystem-safe slug. Runs of non [a-z0-9] become '-',
 * leading/trailing '-' trimmed; empty result falls back to 'page'.
 */
export function slugifyTitle(title) {
  const slug = String(title ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "page";
}

/**
 * Split DeepWiki markdown into pages at /^# Page:\s*(.+?)\s*$/gm boundaries.
 * Returns [{ n (1-based), title, text }] where text runs from the boundary
 * line up to (not including) the next one — concatenating every page.text
 * reproduces the input byte-for-byte. Non-whitespace text before the first
 * boundary is prepended to page 1's text. Whitespace-only input -> [].
 * No boundary with real content -> [{ n: 1, title: 'Full Wiki', text }].
 */
export function splitPages(text) {
  const src = String(text ?? "");
  if (!src.trim()) return [];

  const starts = [];
  PAGE_BOUNDARY_RE.lastIndex = 0;
  let m;
  while ((m = PAGE_BOUNDARY_RE.exec(src)) !== null) {
    starts.push({ index: m.index, title: m[1] });
    if (m.index === PAGE_BOUNDARY_RE.lastIndex) PAGE_BOUNDARY_RE.lastIndex++;
  }

  if (starts.length === 0) {
    return [{ n: 1, title: "Full Wiki", text: src }];
  }

  const pages = [];
  for (let i = 0; i < starts.length; i++) {
    const from = i === 0 ? 0 : starts[i].index;
    const to = i + 1 < starts.length ? starts[i + 1].index : src.length;
    pages.push({ n: i + 1, title: starts[i].title, text: src.slice(from, to) });
  }
  return pages;
}

/** Whether index.fetchedAt is younger than ttlDays (strictly less than). */
export function isFresh(index, ttlDays, now = Date.now()) {
  return now - Date.parse(index.fetchedAt) < ttlDays * DAY_MS;
}

/** Age of index.fetchedAt in days, rounded to one decimal. */
export function ageDays(index, now = Date.now()) {
  return Number((((now - Date.parse(index.fetchedAt)) / DAY_MS).toFixed(1)));
}

/**
 * Look up pages by ref. Numbers and numeric strings match the 1-based page
 * number ({ matches: [page], missing }); any other string is a
 * case-insensitive substring match against page titles.
 * `index` is the array returned by splitPages (the disk layer passes it on).
 */
export function findPages(index, ref) {
  const asNum = typeof ref === "number" ? ref : Number(String(ref).trim());
  const isNumeric =
    (typeof ref === "number" || (typeof ref === "string" && String(ref).trim() !== "")) &&
    Number.isInteger(asNum);

  if (isNumeric) {
    const page = index.find((p) => p.n === asNum);
    return page ? { matches: [page], missing: false } : { matches: [], missing: true };
  }

  const needle = String(ref ?? "").toLowerCase();
  const matches = index.filter((p) => p.title.toLowerCase().includes(needle));
  return { matches, missing: matches.length === 0 };
}

// ---------------------------------------------------------------------------
// Part 2 — disk layer: repoDirPath, loadIndex, fetchWiki
// ---------------------------------------------------------------------------

/** Absolute path of the cache directory for `repo` under `cacheRoot`. */
export function repoDirPath(cacheRoot, repo) {
  return path.join(cacheRoot, repoDirName(repo));
}

/**
 * Read and validate `<cacheRoot>/<owner>__<repo>/index.json`.
 * Returns the parsed index, or null when the dir/file is missing, the JSON is
 * corrupt, or the schema is violated (non-object, .repo mismatch, pages not an
 * array, unparsable fetchedAt).
 */
export async function loadIndex(cacheRoot, repo) {
  let raw;
  try {
    raw = await fs.readFile(path.join(repoDirPath(cacheRoot, repo), 'index.json'), 'utf8');
  } catch {
    return null;
  }
  let idx;
  try {
    idx = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!idx || typeof idx !== 'object' || Array.isArray(idx)) return null;
  if (idx.repo !== repo) return null;
  if (!Array.isArray(idx.pages)) return null;
  if (typeof idx.fetchedAt !== 'string' || !Number.isFinite(Date.parse(idx.fetchedAt))) return null;
  return idx;
}

function pad2(n) {
  return String(n).padStart(2, '0'); // beyond 99 the string simply grows
}

async function removeQuiet(p) {
  try {
    await fs.rm(p, { recursive: true, force: true });
  } catch {
    /* best-effort cleanup */
  }
}

/**
 * Fetch a repo's wiki (structure + full contents) and store it on disk, or
 * serve it from the cache when fresh.
 *
 * Write protocol: everything is built in `${repoDir}.tmp-<ts>-<pid>`, then the
 * old dir is removed and the tmp dir renamed into place. Any failure before
 * the rename removes the tmp dir and rethrows, leaving the old cache untouched.
 * Contents over `maxTotalChars` throw BEFORE any disk write.
 *
 * @param {string} repo 'owner/name'
 * @param {{ cacheRoot: string, ttlDays?: number, refresh?: boolean,
 *           maxTotalChars?: number, fetchImpl?: typeof fetch, now?: () => number }} opts
 * @returns {Promise<{ repo, fromCache, fresh, structure, totalChars, pageCount,
 *           splitFailed, fetchedAt, ageDays, pages: [{ n, title, file, chars }] }>}
 * @throws {McpError | Error('wiki too large: N chars')}
 */
export async function fetchWiki(repo, opts) {
  const {
    cacheRoot,
    ttlDays = 7,
    refresh = false,
    maxTotalChars = 4000000,
    fetchImpl,
    now = Date.now,
  } = opts;

  const dir = repoDirPath(cacheRoot, repo);

  // Fresh-cache short-circuit: no network at all. A cache whose index is fresh
  // but whose structure.txt is missing/incomplete falls through to refetch.
  if (!refresh) {
    const cached = await loadIndex(cacheRoot, repo);
    if (cached && isFresh(cached, ttlDays, now())) {
      let structure;
      try {
        structure = await fs.readFile(path.join(dir, 'structure.txt'), 'utf8');
      } catch {
        structure = null;
      }
      if (typeof structure === 'string') {
        return {
          repo,
          fromCache: true,
          fresh: true,
          structure,
          totalChars: cached.totalChars,
          pageCount: cached.pageCount,
          splitFailed: !!cached.splitFailed,
          fetchedAt: cached.fetchedAt,
          ageDays: ageDays(cached, now()),
          pages: cached.pages.map((p) => ({ n: p.n, title: p.title, file: p.file, chars: p.chars })),
        };
      }
    }
  }

  const [structure, contents] = await Promise.all([
    readStructure(repo, { fetchImpl }),
    readContents(repo, { fetchImpl }),
  ]);

  if (contents.length > maxTotalChars) {
    throw new Error(`wiki too large: ${contents.length} chars`);
  }

  const pages = splitPages(contents);
  const splitFailed = pages.length === 1 && pages[0].title === 'Full Wiki' && contents.trim() !== '';
  const fetchedAt = new Date(now()).toISOString();
  const totalChars = pages.reduce((sum, p) => sum + p.text.length, 0);

  const entries = pages.map((p) => ({
    n: p.n,
    title: p.title,
    file: `pages/${pad2(p.n)}-${slugifyTitle(p.title)}.md`,
    chars: p.text.length,
  }));
  const index = {
    repo,
    fetchedAt,
    pageCount: entries.length,
    totalChars,
    splitFailed,
    pages: entries,
  };

  // Build entirely inside a sibling tmp dir, then swap atomically-ish.
  const tmp = `${dir}.tmp-${Date.now()}-${process.pid}`;
  try {
    await fs.mkdir(path.join(tmp, 'pages'), { recursive: true });
    await fs.writeFile(path.join(tmp, 'structure.txt'), structure, 'utf8');
    for (let i = 0; i < pages.length; i++) {
      await fs.writeFile(path.join(tmp, entries[i].file), pages[i].text, 'utf8');
    }
    await fs.writeFile(path.join(tmp, 'index.json'), JSON.stringify(index, null, 2), 'utf8');
    await fs.rm(dir, { recursive: true, force: true });
    await fs.rename(tmp, dir);
  } catch (err) {
    await removeQuiet(tmp);
    throw err;
  }

  return {
    repo,
    fromCache: false,
    fresh: true,
    structure,
    totalChars,
    pageCount: entries.length,
    splitFailed,
    fetchedAt,
    ageDays: 0,
    pages: entries,
  };
}

// ---------------------------------------------------------------------------
// Part 3 — disk layer: renderPage (bounded page windowing)
// ---------------------------------------------------------------------------

/**
 * Render one cached page as a bounded character window.
 *
 * `index` is the repo's parsed index (the object loadIndex/fetchWiki returns);
 * `ref` is resolved against its pages via findPages (numeric = 1-based page
 * number, any other string = case-insensitive title substring). The window
 * slices the page FILE by characters — offset counts from char 0 of the file,
 * which includes its '# Page:' boundary line. When the slice stops before the
 * end of the file (offset >= size included, where the slice is empty), text
 * gets `\n[truncated: nextOffset=<offset + shown>]` appended; pass that back
 * as `offset` to continue. header reports the FULL file size, not the window.
 *
 * @param {{ repo: string, pages: Array<object> }} index parsed cache index
 * @param {string} cacheRoot
 * @param {string|number} ref page number or title substring
 * @param {{ maxChars?: number, offset?: number }} [opts]
 * @returns {Promise<{ ok: true, header: string, text: string } |
 *           { ok: false, kind: 'ambiguous' | 'missing', candidates?:
 *             Array<{ n: number, title: string }> }>}
 */
export async function renderPage(index, cacheRoot, ref, { maxChars = 18000, offset = 0 } = {}) {
  const dir = repoDirPath(cacheRoot, index.repo);
  const { matches, missing } = findPages(index.pages, ref);
  if (missing) return { ok: false, kind: 'missing' };
  if (matches.length > 1) {
    return { ok: false, kind: 'ambiguous', candidates: matches.map((p) => ({ n: p.n, title: p.title })) };
  }

  const page = matches[0];
  let full;
  try {
    full = await fs.readFile(path.join(dir, page.file), 'utf8');
  } catch {
    return { ok: false, kind: 'missing' }; // indexed but gone from disk
  }

  const from = Math.max(0, Math.floor(offset));
  const shown = Math.max(0, Math.floor(maxChars));
  const slice = full.slice(from, from + shown);
  const end = Math.min(from + slice.length, full.length);
  const truncated = end < full.length || from >= full.length;
  const text = truncated ? `${slice}
[truncated: nextOffset=${end}]` : slice;
  const header = `[page ${page.n} · "${page.title}" · ${full.length} chars · offset ${from}]`;
  return { ok: true, header, text };
}

