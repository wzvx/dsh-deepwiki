// lib/search.js — cross-page keyword search over the cached wiki (Task 6).
// Reads only: consumes the parsed index from loadIndex/fetchWiki and the page
// files under repoDirPath(). No network; async fs per the lib/cache.js house
// style (the brief's literal `export function` sketch cannot read files
// synchronously without blocking — precedent: renderPage went async, ratified).

import fs from 'node:fs/promises';
import path from 'node:path';

import { repoDirPath } from './cache.js';

/**
 * Search every cached page for lines containing ALL query terms.
 *
 * terms = query.toLowerCase().split(/\s+/) filtered of empty strings; a blank
 * query therefore has no terms and matches nothing (never "match everything").
 * A LINE matches iff its lowercased text contains every term as a substring.
 * Pages are scanned in ascending `n`; line numbers are 1-based into the page
 * FILE exactly as splitPages wrote it (so line 1 is its '# Page:' boundary).
 * Files are split on /\r?\n/ — CRLF `\r` never leaks into snippets; tabs and
 * other interior whitespace survive (context lines are trimmed at the edges).
 * snippet = lines [i-2..i+2] joined by '\n', each trimmed.
 *
 * Output caps: hits stop being added once `hits.length === limit` OR when the
 * next snippet would push the joined output length past `maxOutChars` (a hit
 * is dropped whole, never cut mid-snippet); either cap sets truncated:true.
 * totalMatches keeps counting after the caps — scan-all, cap output — so the
 * scan stops early only once BOTH the hit budget and the char budget are
 * spent; while either still has room later pages must be counted too. A page
 * file missing from disk is skipped silently (index may predate a partial rm).
 *
 * @param {{ repo: string, pages: Array<{ n: number, title: string, file: string }> }} index
 * @param {string} cacheRoot
 * @param {string} query
 * @param {{ limit?: number, contextLines?: number, maxOutChars?: number }} [opts]
 * @returns {Promise<{ hits: Array<{ n: number, title: string, line: number, snippet: string }>,
 *           totalMatches: number, truncated: boolean }>}
 */
export async function searchPages(
  index,
  cacheRoot,
  query,
  { limit = 20, contextLines = 2, maxOutChars = 4000 } = {},
) {
  const terms = String(query ?? "")
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t !== "");

  const dir = repoDirPath(cacheRoot, index.repo);
  const pages = [...index.pages].sort((a, b) => a.n - b.n);

  const hits = [];
  let totalMatches = 0;
  let outLen = 0;
  let truncated = false;
  if (!terms.length) return { hits, totalMatches, truncated };

  for (const page of pages) {
    // Once BOTH budgets are spent there is nothing left to emit and the
    // truncated flag is set — stop scanning. While either cap still has room,
    // keep counting totalMatches across the remaining pages.
    if (hits.length >= limit && outLen >= maxOutChars) break;
    let full;
    try {
      full = await fs.readFile(path.join(dir, page.file), 'utf8');
    } catch {
      continue; // indexed but gone from disk
    }

    const lines = full.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const low = lines[i].toLowerCase();
      if (!low || !terms.every((t) => low.includes(t))) continue;
      totalMatches++;
      if (hits.length >= limit) {
        truncated = true;
        continue;
      }
      const lo = Math.max(0, i - contextLines);
      const hi = Math.min(lines.length - 1, i + contextLines);
      const window = [];
      for (let j = lo; j <= hi; j++) window.push(lines[j].trim());
      const snippet = window.join('\n');
      const cost = hits.length ? 1 + snippet.length : snippet.length;
      if (outLen + cost > maxOutChars) {
        truncated = true;
        continue;
      }
      hits.push({ n: page.n, title: page.title, line: i + 1, snippet });
      outLen += cost;
    }
  }

  return { hits, totalMatches, truncated };
}
