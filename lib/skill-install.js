// lib/skill-install.js — managed self-install of skill/SKILL.md into the user
// skills root (Task 7). Pure fs logic: NO DSH APIs here — index.js resolves the
// two paths at runtime (srcFile = plugin's own skill/SKILL.md, dstDir = user
// skills root, e.g. ~/.dsh/skills; overridable via the `skillsDir` config so
// tests can point elsewhere).
//
// Contract (task-7-brief + controller rulings):
//   export async function syncSkill({ srcFile, dstDir, version, log })
//     → 'installed' | 'updated' | 'skipped-foreign' | 'failed:<msg>'
//   NEVER throws — every fs/parse error returns 'failed:<msg>'.
//
// Managed marker: exact line `<!-- dsh-deepwiki-managed:${version} -->`, the
// LAST line of SKILL.md (an HTML comment renders invisible in markdown).
// Ownership is a CONTAINS check over the whole dst text — a first-line check
// would misclassify our own freshly installed file as foreign on re-sync
// (frontmatter `---` occupies line 1). Any marker version counts as ours;
// dst exists WITHOUT the marker → the user hand-edited or wrote their own
// file → leave it untouched ('skipped-foreign', logged once; removing the
// marker is how a user opts out of management).

import fs from 'node:fs/promises';
import path from 'node:path';

const MARKER_RE = /(^|\n)<!-- dsh-deepwiki-managed:[^>]*-->(\s|$)/;

/**
 * Read the `name:` value from YAML frontmatter (first block only).
 * Returns null when absent/unparseable — caller turns that into 'failed:'.
 */
function skillNameFromFrontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!m) return null;
  const line = /^[ \t]*name[ \t]*:[ \t]*(.+?)[ \t]*$/m.exec(m[1]);
  if (!line) return null;
  let name = line[1];
  if (
    (name.startsWith('"') && name.endsWith('"') && name.length >= 2) ||
    (name.startsWith("'") && name.endsWith("'") && name.length >= 2)
  ) {
    name = name.slice(1, -1);
  }
  // Defensive: names are kebab-case dirs; refuse anything path-shaped.
  if (!name || /[\\/]/.test(name) || name === '.' || name === '..') return null;
  return name;
}

/**
 * Sync the bundled SKILL.md into `<dstDir>/<skill-name>/SKILL.md`.
 *
 * @param {object} opts
 * @param {string} opts.srcFile  absolute path to the plugin's skill/SKILL.md
 * @param {string} opts.dstDir   user skills root (created if missing)
 * @param {string} opts.version  plugin version, for the managed marker
 * @param {(msg: string) => void} [opts.log]
 * @returns {Promise<'installed'|'updated'|'skipped-foreign'|`failed:${string}`>}
 */
export async function syncSkill({ srcFile, dstDir, version, log = () => {} }) {
  try {
    if (!srcFile || !dstDir || !version) {
      return 'failed:syncSkill requires srcFile, dstDir and version';
    }
    const src = await fs.readFile(srcFile, 'utf8');

    const name = skillNameFromFrontmatter(src);
    if (!name) return `failed:could not read frontmatter name: from ${srcFile}`;
    if (!MARKER_RE.test(src)) {
      return `failed:bundled SKILL.md lacks its managed marker line (${srcFile})`;
    }

    const dstFile = path.join(dstDir, name, 'SKILL.md');

    let dst = null;
    try {
      dst = await fs.readFile(dstFile, 'utf8');
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }

    if (dst === null) {
      await fs.mkdir(path.dirname(dstFile), { recursive: true });
      await fs.writeFile(dstFile, src, 'utf8');
      return 'installed';
    }

    if (!MARKER_RE.test(dst)) {
      log(
        `deepwiki: skipped skill install — ${dstFile} exists without our managed marker ` +
          `(hand-written or user-edited). To opt this skill back into management, delete the ` +
          `file or add a line "<!-- dsh-deepwiki-managed:${version} -->" to it.`,
      );
      return 'skipped-foreign';
    }

    // Ours (any marker version). Content differs → overwrite; byte-identical →
    // rewrite anyway per brief ("harmless"), still reported as 'updated'.
    await fs.mkdir(path.dirname(dstFile), { recursive: true });
    await fs.writeFile(dstFile, src, 'utf8');
    return 'updated';
  } catch (err) {
    return `failed:${err && err.message ? err.message : String(err)}`;
  }
}
