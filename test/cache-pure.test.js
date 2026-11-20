import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import {
  repoDirName,
  slugifyTitle,
  splitPages,
  isFresh,
  ageDays,
  findPages,
} from "../lib/cache.js";

const FIXTURE = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "ky-wiki.md"),
  "utf8"
);

// ---------------------------------------------------------------- repoDirName

test("repoDirName: owner/repo -> owner__repo", () => {
  assert.equal(repoDirName("sindresorhus/ky"), "sindresorhus__ky");
  assert.equal(repoDirName("a.b/c-d_e.f"), "a.b__c-d_e.f");
});

test("repoDirName: rejects invalid repos", () => {
  for (const bad of ["bad/../repo", "a", "", "owner/", "/repo", "own er/repo", "o/r/x"]) {
    assert.throws(() => repoDirName(bad), { message: `invalid repo: ${bad}` }, `should throw for ${JSON.stringify(bad)}`);
  }
});

// ---------------------------------------------------------------- slugifyTitle

test("slugifyTitle: normalizes titles", () => {
  assert.equal(slugifyTitle("Quick Start!"), "quick-start");
  assert.equal(slugifyTitle("  Hello,   World!!  "), "hello-world");
  assert.equal(slugifyTitle("Architecture v2 — Overview"), "architecture-v2-overview");
  assert.equal(slugifyTitle("!!!"), "page");
  assert.equal(slugifyTitle(""), "page");
  assert.equal(slugifyTitle("-abc-"), "abc");
});

// ---------------------------------------------------------------- splitPages

test("splitPages: fixture yields 41 pages with expected titles", () => {
  const pages = splitPages(FIXTURE);
  assert.equal(pages.length, 41);
  assert.equal(pages[0].n, 1);
  assert.equal(pages[0].title, "Overview");
  assert.equal(pages[1].title, "Quick Start");
  assert.equal(pages[2].title, "Comparison and Design Philosophy");
  assert.equal(pages[40].n, 41);
  // every page object carries its 1-based index
  pages.forEach((p, i) => assert.equal(p.n, i + 1));
});

test("splitPages: every page starts with its own '# Page:' header line", () => {
  const pages = splitPages(FIXTURE);
  for (const p of pages) {
    const nl = p.text.indexOf("\n");
    const header = nl === -1 ? p.text : p.text.slice(0, nl);
    assert.match(header, /^# Page:\s*\S/);
    assert.equal(header.replace(/^# Page:\s*/, "").replace(/\s+$/, ""), p.title);
  }
});

test("splitPages: byte-exact round-trip (nothing dropped between pages)", () => {
  const pages = splitPages(FIXTURE);
  assert.equal(pages.map((p) => p.text).join(""), FIXTURE);
});

test("splitPages: whitespace-only input returns []", () => {
  assert.deepEqual(splitPages(""), []);
  assert.deepEqual(splitPages("   \n\t \n"), []);
});

test("splitPages: no boundary but real content -> single Full Wiki page", () => {
  const text = "just some markdown\nwith lines\n";
  assert.deepEqual(splitPages(text), [{ n: 1, title: "Full Wiki", text }]);
});

test("splitPages: non-whitespace before first boundary is prepended to page 1", () => {
  const text = "PREAMBLE TEXT\n# Page: One\nbody one\n# Page: Two\nbody two\n";
  const pages = splitPages(text);
  assert.equal(pages.length, 2);
  assert.equal(pages[0].title, "One"); // title still from the first header
  assert.ok(pages[0].text.startsWith("PREAMBLE TEXT\n# Page: One"));
  assert.equal(pages.map((p) => p.text).join(""), text);
});

test("splitPages: handles CRLF boundaries without dropping bytes", () => {
  const text = "# Page: Alpha\r\nbody a\r\n# Page: Beta\r\nbody b\r\n";
  const pages = splitPages(text);
  assert.equal(pages.length, 2);
  assert.equal(pages[0].title, "Alpha");
  assert.equal(pages[1].title, "Beta");
  assert.equal(pages.map((p) => p.text).join(""), text);
});

// ---------------------------------------------------------------- isFresh / ageDays

test("isFresh: strict comparison against ttl window", () => {
  const now = Date.parse("2026-11-20T00:00:00.000Z");
  const idx = (daysAgo) => ({ fetchedAt: new Date(now - daysAgo * 86400000).toISOString() });
  assert.equal(isFresh(idx(0.5), 7, now), true);
  assert.equal(isFresh(idx(6.999), 7, now), true);
  assert.equal(isFresh(idx(7), 7, now), false); // exactly ttl old is stale
  assert.equal(isFresh(idx(30), 7, now), false);
  assert.equal(isFresh(idx(-1), 7, now), true); // future timestamp counts as fresh
});

test("ageDays: one decimal, rounded down-ish via toFixed", () => {
  const now = Date.parse("2026-11-20T00:00:00.000Z");
  assert.equal(ageDays({ fetchedAt: new Date(now - 86400000).toISOString() }, now), 1);
  assert.equal(ageDays({ fetchedAt: new Date(now - 1.2345 * 86400000).toISOString() }, now), 1.2);
  assert.equal(ageDays({ fetchedAt: new Date(now - 0.04 * 86400000).toISOString() }, now), 0);
});

// ---------------------------------------------------------------- findPages

test("findPages: numeric ref hit and miss (Review-Focus-3)", () => {
  const pages = splitPages(FIXTURE);
  const miss = findPages(pages, 99);
  assert.equal(miss.missing, true);
  assert.deepEqual(miss.matches, []);

  const hit = findPages(pages, 3);
  assert.equal(hit.missing, false);
  assert.equal(hit.matches.length, 1);
  assert.equal(hit.matches[0].n, 3);

  // numeric string behaves like the number
  const strHit = findPages(pages, "3");
  assert.equal(strHit.missing, false);
  assert.equal(strHit.matches.length, 1);
  assert.equal(strHit.matches[0].n, 3);

  // out-of-range numeric string also misses
  const strMiss = findPages(pages, "99");
  assert.equal(strMiss.missing, true);
  assert.deepEqual(strMiss.matches, []);
});

test("findPages: title substring, case-insensitive", () => {
  const pages = splitPages(FIXTURE);
  const q = findPages(pages, "quick");
  assert.equal(q.matches.length, 1);
  assert.equal(q.matches[0].title, "Quick Start");
  assert.equal(q.missing, false);

  const ambiguous = findPages(pages, "a");
  assert.ok(ambiguous.matches.length > 1, `expected >1 matches, got ${ambiguous.matches.length}`);
  assert.equal(ambiguous.missing, false);

  const none = findPages(pages, "zzz-no-such-title");
  assert.deepEqual(none.matches, []);
});
