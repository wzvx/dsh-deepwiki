// lib/cache.js — cache pure helpers (part 1). The disk layer is added in Task 4.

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
