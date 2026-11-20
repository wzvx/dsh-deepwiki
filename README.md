# dsh-deepwiki

在 DeepSeek Harness 会话里直接消化 [DeepWiki](https://deepwiki.com) 的开源项目文档：抓取到本地缓存、按需分页读取、关键词检索，配合 `deepwiki-brief` 技能产出中文「速览」文档，之后随时追问。

## 它解决什么问题

DeepWiki 给每个热门开源项目生成了整站 wiki，但直接在网页上读有三个痛点：

1. **太长太碎**——一个项目动辄 40～50 页、几十万字，全塞进上下文根本不现实；
2. **英文为主**——网页机翻质量差；
3. **自带问答经常不可用**，原因不明。

这个插件把 DeepWiki 变成会话可用的数据源：一次抓取落盘缓存，之后按页、按关键词小口读取，由会话模型自己完成中文速览与追问，不再依赖 DeepWiki 官方问答（`deepwiki_ask` 只作为可选兜底，失败时自动指路本地检索）。

## 工作方式（v1：纯 Agent 工具）

四个工具：

| 工具 | 作用 | 输出上限 |
| --- | --- | --- |
| `deepwiki_fetch` | 抓取项目 wiki 全文并切页缓存（7 天新鲜期），返回页目录 | 结构化目录 + 页表 |
| `deepwiki_page` | 按页号或标题片段读单页，超长自动截断给 `nextOffset` 续读 | 默认 18000 字符，可调 1000–60000 |
| `deepwiki_search` | 缓存内多关键词 AND 检索，返回 `[pN · 标题 · 行号]` 命中行 | ≤20 命中 / ≤4000 字符 |
| `deepwiki_ask` | 兜底：转发 DeepWiki 官方问答（90 秒超时，不重试） | 答案原文 |

配套技能 `deepwiki-brief`（安装时自动写入 `~/.dsh/skills/`，带托管标记可随插件升级）：说「速览 owner/repo」「这个项目值不值得用」「帮我上手 xxx」即触发，按固定七段模板产出中文文档：一句话定位＋它解决什么问题 → 核心理念/为什么这么设计 → 快速上手（安装＋最小示例） → 核心概念与 API 地图 → 架构一览 → 边界与坑 → 深入阅读路径。

典型对话：

```
你：速览 sindresorhus/ky
AI：（fetch → 分页读取 → 写出 deepwiki-sindresorhus-ky.md，七段中文）
你：它的重试策略怎么配？
AI：（search + page 本地缓存作答，附页码出处）
```

## 安装

在 DSH 会话里对助手说「安装这个插件目录：`<本仓库绝对路径>`」，或使用插件管理：

```
plugin_manager → install_bundle → target: 本仓库目录的绝对路径
```

安装即激活，无需重启。首次使用任选一个已索引仓库 `deepwiki_fetch` 即可建立缓存。

## 配置（无 UI，写在 profile 配置的 `deepwiki` 节）

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `dataDir` | 自动（`~/.dsh/plugin-data/deepwiki`，跟随 `DSH_PROFILE_DIR`/`DSH_PROFILE`） | 缓存根目录 |
| `ttlDays` | 7 | 缓存新鲜期（1–90 天），超期 fetch 自动重取 |
| `pageMaxChars` | 18000 | `deepwiki_page` 默认窗口（1000–60000） |
| `askTimeoutMs` | 90000 | `deepwiki_ask` 超时（5000–300000） |
| `skillsDir` | `~/.dsh/skills` | 技能自安装目标目录 |

## 已知边界

- 依赖 DeepWiki 官方 MCP（`mcp.deepwiki.com`，公开仓库、免鉴权）；仓库未被索引时返回 `ERROR not-indexed` 并给出索引链接，请到 https://deepwiki.com/<owner>/<repo> 触发索引。
- 抓取全量约 0.3–0.6 MB/项目，4 MB 封顶保护；超大文档的页面切分失败时整体作为单页保存（`splitFailed` 标记）。
- v1 没有 Web 面板（缓存管理面板在二期计划内）；速览与追问都在会话里完成。
- DeepWiki 内容版权归 DeepWiki（Cognition）与其数据源，本插件仅作只读消费；请在了解各项目自身 License 后再用于生产。

## 开发者

`npm test` 全离线（注入 fetchImpl + 临时目录），112 个用例。仓库结构：`index.js`（装配）、`lib/mcp.js`（官方 MCP 客户端）、`lib/cache.js`（原子缓存/切页）、`lib/search.js`、`lib/tools.js`（四工具定义）、`lib/skill-install.js`（技能托管自装）、`skill/SKILL.md`（七段模板）。

## License

MIT © wzvx
