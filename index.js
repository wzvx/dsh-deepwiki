/**
 * dsh-deepwiki — plugin entry (Task 9).
 *
 * Registers the four agent tools (deepwiki_fetch / deepwiki_page /
 * deepwiki_search / deepwiki_ask) built by lib/tools.js, resolves config with
 * clamped defaults, and self-installs the bundled deepwiki-brief skill via
 * lib/skill-install.js AFTER registration — a sync failure can never block the
 * tools (Review Focus 4). Phase 2 adds the Web panel backend: a /deepwiki/api
 * route on webServer (lib/api.js + lib/manage.js) for listing, fetching,
 * deleting and cleaning cached repos plus row-config editing. Config arrives
 * as the apply() argument.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildToolDefs } from './lib/tools.js';
import { syncSkill } from './lib/skill-install.js';
import { createHandler, ApiError, normalizeTranslateConfig, sendJson } from './lib/api.js';
import { makeEnvReader } from './lib/env.js';
import { TRANSLATE_DEFAULTS, TRANSLATE_PROVIDERS } from './lib/translate.js';
import { SYNTH_DEFAULTS, normalizeSynthConfig } from './lib/synthesize.js';

// 'tools' only. Do NOT add 'log': no provider named 'log' exists in the host,
// so declaring it parks activation in "pending (waiting for service: log)".
// Logging goes through ctx.logger (Cordis built-in) via say() below; the real
// ctx is a Proxy that throws on any non-injected prop read, so say() wraps
// everything in try/catch — same house pattern as dsh-github-trending-masonry.
// 二期加入 'webServer'：本地面板（client.js）通过 /deepwiki/api 管理缓存仓库。
export const inject = ['tools', 'webServer'];

// 宿主按这个导出识别插件（与 cordis.patch.yml 的 id 一致）。
export const name = 'deepwiki';

// Version + skill source resolved relative to this module, not process.cwd():
// survives wherever the bundle gets installed.
// index.js lives beside package.json, so './package.json' (a '../' here would
// escape the bundle root).
const VERSION = JSON.parse(
  fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
).version;
const SKILL_SRC = fileURLToPath(new URL('./skill/SKILL.md', import.meta.url));

const API_PREFIX = '/deepwiki/api';

// 与 parseNum 的钳位区间保持一致，面板据此画输入框。
const CONFIG_DEFAULTS = {
  ttlDays: 7,
  pageMaxChars: 18000,
  askTimeoutMs: 90000,
  translateProvider: TRANSLATE_DEFAULTS.provider,
  translateModel: TRANSLATE_DEFAULTS.model,
  translateTimeoutMs: 60000,
  aiProvider: SYNTH_DEFAULTS.provider,
  aiModel: SYNTH_DEFAULTS.model,
  aiTimeoutMs: SYNTH_DEFAULTS.timeoutMs,
};
const CONFIG_RANGES = {
  ttlDays: [1, 90],
  pageMaxChars: [1000, 60000],
  askTimeoutMs: [5000, 300000],
  translateTimeoutMs: [5000, 300000],
  aiTimeoutMs: [5000, 300000],
};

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
  // 翻译方式必须是枚举值，模型名交给 api.normalizeTranslateConfig 统一校验（非法值退回默认）；
  // 这里只保证 getConfig() 出去的形状永远合法。
  const translate = normalizeTranslateConfig({
    translateProvider: TRANSLATE_PROVIDERS.includes(String(cfg.translateProvider ?? '').trim()) ? String(cfg.translateProvider).trim() : TRANSLATE_DEFAULTS.provider,
    translateModel: cfg.translateModel,
    translateTimeoutMs: parseNum(cfg.translateTimeoutMs, CONFIG_DEFAULTS.translateTimeoutMs, 5000, 300000),
  });
  // DeepL 密钥只在内存里读（进程环境 / .dsh/.env），绝不进 profile 配置、绝不回显。
  const readEnv = makeEnvReader();
  // 0.7.0：本地摘录默认交给宿主模型提炼。0.6 的 translateProvider 迁移写在
  // lib/synthesize.js 的 normalizeSynthConfig 里（服务端与面板共用一份判定，绝不写回
  // profile 配置——saveConfig 会让宿主重启本插件，自动写回就是自我重启回路）。
  const synth = normalizeSynthConfig(cfg);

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
  // keep the tools from loading. register() returns a disposal callback that
  // MUST be wired into ctx.effect: without it the tools leak from the global
  // registry when the fiber is disposed (plugin toggle off/on) and the next
  // apply() dies with 'tool "deepwiki_fetch" is already registered' — the
  // exact one-pack/index.js:641 pattern. Hostile ctx (no effect surface) must
  // still activate: a leaked tool beats a dead entry.
  for (const def of buildToolDefs({ cacheRoot: dataDir, ttlDays, pageMaxChars, askTimeoutMs })) {
    let dispose;
    try {
      dispose = ctx.tools.register(def);
    } catch (err) {
      // A duplicate here means a stale registration leaked from an activation
      // predating this disposal wiring; keep the entry alive (panel + route
      // below still register) and tell the user to restart the host once.
      say('deepwiki tool ' + def.name + ' not re-registered: ' + (err && err.message ? err.message : err));
      continue;
    }
    try {
      if (typeof ctx.effect === 'function') {
        ctx.effect(() => (typeof dispose === 'function' ? dispose : undefined), 'deepwiki: tool ' + def.name);
      }
    } catch {
      /* effect read or run failed — activation continues */
    }
  }

  // ---- 二期：面板 HTTP API（webServer 前缀路由，仿 one-pack 接线）----
  // 同仓库并发抓取互斥：面板连点或两个会话同时 fetch，后到的收 409 IN_FLIGHT。
  const inflight = new Set();
  const acquireFetch = (key) => {
    if (inflight.has(key)) return false;
    inflight.add(key);
    return true;
  };
  const releaseFetch = (key) => {
    inflight.delete(key);
  };

  // 服务可能在 apply 之后才挂载：每次用时惰性 ctx.get，绝不缓存引用。
  const optionalService = (name) => {
    try {
      return typeof ctx.get === 'function' ? ctx.get(name) : undefined;
    } catch {
      return undefined;
    }
  };

  const saveConfig = async (patch) => {
    let entry;
    try {
      entry = ctx.fiber ? ctx.fiber.entry : undefined;
    } catch {
      entry = undefined;
    }
    const editor = optionalService('configEditor');
    if (!entry || !editor || typeof editor.edit !== 'function') {
      throw new ApiError('CONFIG_UNAVAILABLE', 400, 'Configuration cannot be saved in this profile');
    }
    // 写普通字段会让宿主重启本插件：apply() 重跑，parseNum 二次钳位兜底。
    await editor.edit(entry, (current) => ({ ...(current || {}), ...patch }));
  };

  const apiHandler = createHandler({
    cacheRoot: dataDir,
    version: VERSION,
    getConfig: () => ({
      ttlDays,
      pageMaxChars,
      askTimeoutMs,
      translateProvider: translate.provider,
      translateModel: translate.model,
      translateTimeoutMs: translate.timeoutMs,
      aiProvider: synth.provider,
      aiModel: synth.model,
      aiTimeoutMs: synth.timeoutMs,
    }),
    // ctx.llm 是宿主模型适配注册表：惰性取，插件没配模型时返回 undefined，
    // 翻译路径自己回退英文原文（inject 里没有 'llm'，走 ctx.get 不必声明提供方）。
    getLLM: () => optionalService('llm'),
    readEnv,
    defaults: CONFIG_DEFAULTS,
    ranges: CONFIG_RANGES,
    saveConfig,
    acquireFetch,
    releaseFetch,
  });

  try {
    ctx.effect(() => ctx.webServer.register({
      kind: 'prefix',
      path: API_PREFIX,
      handler: async (req, res) => {
        // 连接鉴权先行：被宿主拒绝的请求不进路由（照抄 one-pack）。
        let rejected;
        try {
          const connection = optionalService('connection');
          rejected = connection && typeof connection.requestRejection === 'function'
            ? connection.requestRejection(req)
            : undefined;
        } catch {
          rejected = undefined;
        }
        if (typeof rejected === 'number') {
          sendJson(res, rejected, { ok: false, error: { code: 'forbidden', message: 'unauthorized' } });
          return;
        }
        await apiHandler(req, res);
      },
    }), 'deepwiki: http api');
  } catch (err) {
    // 注册失败只降级面板，四个工具照常可用
    say('deepwiki web api unavailable: ' + ((err && err.message) || err));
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
