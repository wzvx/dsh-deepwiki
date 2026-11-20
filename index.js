/**
 * dsh-deepwiki — plugin entry (Task 9).
 *
 * Registers the four agent tools (deepwiki_fetch / deepwiki_page /
 * deepwiki_search / deepwiki_ask) built by lib/tools.js, resolves config with
 * clamped defaults, and self-installs the bundled deepwiki-brief skill via
 * lib/skill-install.js AFTER registration — a sync failure can never block the
 * tools (Review Focus 4). No Web panel in v1; config arrives as the apply()
 * argument (the host wires the dsh.config schema in phase 2).
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildToolDefs } from './lib/tools.js';
import { syncSkill } from './lib/skill-install.js';

// 'tools' only. Do NOT add 'log': no provider named 'log' exists in the host,
// so declaring it parks activation in "pending (waiting for service: log)".
// Logging goes through ctx.logger (Cordis built-in) via say() below; the real
// ctx is a Proxy that throws on any non-injected prop read, so say() wraps
// everything in try/catch — same house pattern as dsh-github-trending-masonry.
export const inject = ['tools'];

// Version + skill source resolved relative to this module, not process.cwd():
// survives wherever the bundle gets installed.
// index.js lives beside package.json, so './package.json' (a '../' here would
// escape the bundle root).
const VERSION = JSON.parse(
  fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
).version;
const SKILL_SRC = fileURLToPath(new URL('./skill/SKILL.md', import.meta.url));

function parseNum(value, def, lo, hi) {
  const parsed = typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed)) return def;
  return Math.min(hi, Math.max(lo, Math.round(parsed)));
}

// Same ladder as dsh-github-trending-masonry/index.js:65-73, plugin segment
// 'deepwiki': config.dataDir → $DSH_PROFILE_DIR/plugin-data/deepwiki →
// ~/.dsh/profiles/$DSH_PROFILE/plugin-data/deepwiki → ~/.dsh/plugin-data/deepwiki.
function resolveDataDir(config) {
  const configured = typeof config?.dataDir === 'string' ? config.dataDir.trim() : '';
  if (configured) return path.resolve(configured);
  const profileDir = String(process.env.DSH_PROFILE_DIR ?? '').trim();
  if (profileDir) return path.join(profileDir, 'plugin-data', 'deepwiki');
  const profile = String(process.env.DSH_PROFILE ?? '').trim();
  if (profile) return path.join(os.homedir(), '.dsh', 'profiles', profile, 'plugin-data', 'deepwiki');
  return path.join(os.homedir(), '.dsh', 'plugin-data', 'deepwiki');
}

function resolveSkillsDir(config) {
  const configured = typeof config?.skillsDir === 'string' ? config.skillsDir.trim() : '';
  if (configured) return path.resolve(configured);
  return path.join(os.homedir(), '.dsh', 'skills');
}

export function apply(ctx, config = {}) {
  const cfg = config ?? {};
  const dataDir = resolveDataDir(cfg);
  const ttlDays = parseNum(cfg.ttlDays, 7, 1, 90);
  const pageMaxChars = parseNum(cfg.pageMaxChars, 18000, 1000, 60000);
  const askTimeoutMs = parseNum(cfg.askTimeoutMs, 90000, 5000, 300000);

  // Best-effort logging via the Cordis built-in logger (house pattern). The
  // real ctx Proxy throws on non-injected prop reads — even `ctx.logger?.`
  // does not survive the trap — so the whole access sits in try/catch.
  const say = (msg) => {
    try {
      ctx.logger?.info?.(msg);
    } catch {
      /* logging must never break activation */
    }
  };

  // Registration first and synchronous: everything below must not be able to
  // keep the tools from loading.
  for (const def of buildToolDefs({ cacheRoot: dataDir, ttlDays, pageMaxChars, askTimeoutMs })) {
    ctx.tools.register(def);
  }

  say(`dsh-deepwiki ready (data=${dataDir}, ttl=${ttlDays}d)`);

  // Skill self-install, detached: syncSkill itself never throws, but the
  // .catch is belt-and-braces so no rejection escapes; tools stay registered
  // either way.
  void syncSkill({
    srcFile: SKILL_SRC,
    dstDir: resolveSkillsDir(cfg),
    version: VERSION,
    log: say,
  })
    .then((result) => {
      say(`dsh-deepwiki: skill deepwiki-brief ${result}`);
    })
    .catch((err) => {
      say(`dsh-deepwiki: skill sync failed: ${err && err.message ? err.message : String(err)}`);
    });
}
