# dsh-deepwiki

在 DeepSeek Harness 会话里直接消化 [DeepWiki](https://deepwiki.com) 的开源项目文档：抓取到本地缓存、按需分页读取、关键词检索，配合 `deepwiki-brief` 技能产出中文「速览」文档，之后随时追问。

二期起附带 Web 面板（侧边栏「DeepWiki」入口）：查看已缓存仓库、抓取/刷新/删除、过期批量清理，并直接在界面上改 TTL、分页窗口与问答超时。

## 安装

在 DSH 会话里说「安装 dsh-deepwiki」，或直接在终端执行：

```
dsh plugin --profile desktop add dsh-deepwiki
```

安装即激活，无需重启。首次使用任选一个已索引仓库说「速览 owner/repo」即可建立缓存。

## 界面预览

首页（浅色主题）：抓取与追问共用一个输入框，下方是最近使用列表。

![DeepWiki 面板首页](assets/screenshot-home.png)

中文速览整页（深色主题，示例 Tencent/LoopForge）：抓取成功后自动进入 7 段式速览，面板内直接阅读。

![DeepWiki 中文速览](assets/screenshot-brief.png)

## 它解决什么问题

DeepWiki 给每个热门开源项目生成了整站 wiki，但直接在网页上读有三个痛点：

1. **太长太碎**——一个项目动辄 40～50 页、几十万字，全塞进上下文根本不现实；
2. **英文为主**——网页机翻质量差；
3. **自带问答经常不可用**，原因不明。

这个插件把 DeepWiki 变成会话可用的数据源：一次抓取落盘缓存，之后按页、按关键词小口读取，由会话模型自己完成中文速览与追问，不再依赖 DeepWiki 官方问答（`deepwiki_ask` 只作为可选兜底，失败时自动指路本地检索）。

## 工作方式（Agent 工具）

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

## Web 面板（二期）

侧边栏「DeepWiki」打开面板：主界面是一条与搜索框同宽的中栏，从上到下依次是输入框、追问记录、最近使用；7 段式速览在面板内整页展示（无弹窗外框，7 段恒全展开、不可折叠，顶栏「←」返回），其余（配置、批量清理、目录与版本信息）收进右上角 ⚙ 弹窗。

| 区域 | 能做什么 |
| --- | --- |
| 搜索框（抓取 + 追问一体） | 输入 `owner/repo` 回车抓取——空格随意，`satori / ky`、` satori/ky ` 都会自动去除空白后识别；命中新鲜缓存秒回（`fromCache`），全量抓取约 5–30 秒。聚焦某个仓库后，同一个框就是问答入口：输入任何问题回车，先按最长实义词检索本地缓存给出证据，再向上游官方问答发起单次尝试（`askTimeoutMs` 超时控制），上游不可用时自动降级为本地证据并标注来源 |
| 一句话结论 + 7 段式速览 | 抓取成功后自动进入整页速览，也可随时点仓库行悬停的「速览」图标再看；不用弹窗也不套文字外框，7 段恒全展开（无折叠交互），直接铺满面板阅读。中文界面下默认走「官方问答」：让 DeepWiki 官方问答按 deepwiki-brief 技能的同一套 7 段模板用中文重写整篇文档（首次约 20–30 秒），成功后缓存在该仓库目录的 `wiki.zh.md`——秒开、刷新抓取后自动失效重建；上游不可用或格式不符时自动回退本地摘录，速览页顶部标注来源与回退原因。**速览页顶部有「官方问答 / 本地摘录」分段控件可随时切换内容来源**：选「本地摘录」则一行网络请求都不发（连 `wiki.zh.md` 也不读），纯从已缓存页面摘录拼装（Overview 首段作一句话结论，按页标题映射进 7 段模板），秒回、离线可用；选择记在浏览器本地，下次打开沿用。**「本地摘录」在 0.7 起是本地 AI 提炼**，不再是英文段落的剪贴板：插件把 deepwiki-brief 技能的方法论自己跑一遍——第一次模型调用只喂目录（`编号. 标题 [字符数]`），换回一份「每段读哪几页、搜哪些词」的 JSON 检索计划；材料由插件从缓存页本地摘取（每节 ≤6000 字符、全篇 ≤40000，带 `【页 n · 标题】` 出处，命令与代码块逐字保留）；第二次调用按同一套 7 段模板成文。界面语言是什么就写什么（中文界面出中文，英文界面出英文），全程不碰外网——模型走宿主 `ctx.llm`，用你在 DSH 里已配置的模型与凭证，不需要额外密钥。结果缓存在该仓库目录的 `brief.local-ai.json`（绑定抓取时间与界面语言，重新抓取或换语言自动失效，点「刷新」跳过缓存重跑），来源行标注「本地摘录（AI 提炼） · provider/model」，卡片底部列出「依据：Overview、Getting Started…」页名。质量闸门保证你既看不到空段也看不到编造：格式崩 → 更硬指令重试一次；缺段 → 定向补写一次；模型写出资料里没有的命令 → 该段作废并回填原文摘录（页顶提示「有 N 段没能提炼出来，已用原文摘录补齐」）；阅读路径段与一句话结论走本地兜底，不额外花模型。⚙ 设置里「本地摘录加工」三选一：**宿主模型提炼**（默认）/ **只翻译**（DeepL 免费接口，需在 `DSH_HOME/.env` 放一行 `DEEPL_API_KEY`；沿用 0.6 的 `brief.local-zh.json` 译文缓存）/ **不加工**（纯本地摘录，一次模型都不调，即 0.5.0 行为）。0.6 的 `translateProvider` 读取时自动迁移：`hosted`→提炼、`deepl-free`→只翻译、`auto`→不加工（`translateModel` 一并带过来），不会改写你的配置文件。宿主没配模型、超时、两次格式都不合格时一律回退本地摘录并在页顶说明原因（原因里带上宿主返回的错误码与消息，截图就能定位）。英文界面只有本地摘录一种（官方问答没有语言开关，中文模板写死），故不显示该控件。主界面（首页）本身不常驻速览内容 |
| 最近使用 | 中栏内只列最近 3 个仓库（按抓取时间倒序），宽度与搜索框一致；右上角 ⏱ 图标进入「历史缓存仓库」全量列表（左上角 ← 返回） |
| 仓库行 | 状态点（新鲜 / 即将过期 / 已过期 / 索引损坏）+ 仓库名 + `N 页 · 体积 · M 天前`；点击该行即聚焦（输入框切换为提问态），悬停浮现「速览」「刷新 ↻」「删除 ✕」，抓取时间悬停可见。已有缓存时首屏自动聚焦最新仓库 |
| ⚙ 设置弹窗 | `ttlDays` / `pageMaxChars` / `askTimeoutMs` 三项整数，加上「本地摘录加工」区（处理方式下拉：宿主模型提炼 / 只翻译 / 不加工；提炼模型下拉（`auto` 或具体 `provider/model`，列表来自宿主 `ctx.llm` 探测，探测不到只剩「自动」并给出说明）；超时一项整数），保存后插件自动重启生效；对着旧版服务端时下拉自动退回 0.6 的翻译三选项；只读展示缓存目录与版本；「维护」区「清理过期」「清空全部」（均二次确认），弹窗底部附反馈问题与作者署名。`dataDir` 与 `skillsDir` 仍只在 profile 配置里手改（改路径会孤立旧缓存） |

索引损坏的仓库可以删除、不能刷新；同一仓库并发抓取返回 409 提示；未缓存仓库直接提问返回明确提示（NO_CACHE），绝不静默联网抓取。速览与追问只读缓存，不占用抓取锁。例外有两条：「官方问答」来源的中文速览首次生成走普通问答通道；「本地摘录」默认会打 2 次宿主模型（规划 + 成文，最坏 4 次：格式重试 + 缺段补写），这只发生在宿主 `ctx.llm` 内部，不产生任何外部网络请求；选「只翻译」时另发一次 DeepL 请求（`api-free.deepl.com`），选「不加工」则一次请求都不发。速览页与追问回答按 Markdown 渲染：标题、列表、代码块、粗斜体、行内码、链接；mermaid 等语言围栏按代码块展示。面板写入的是 profile 中本插件行的配置，与手写配置同一份数据，无额外存储。

## 本地开发安装

从源码目录安装（开发者用）：对助手说「安装这个插件目录：`<本仓库绝对路径>`」，或使用插件管理：

```
plugin_manager → install_bundle → target: 本仓库目录的绝对路径
```

## 配置

`ttlDays` / `pageMaxChars` / `askTimeoutMs` / `aiProvider` / `aiModel` / `aiTimeoutMs` 可在 Web 面板里直接修改（保存后插件自动重启生效）；`translateProvider` / `translateModel` / `translateTimeoutMs` 是 0.6 遗留键（面板不再展示，手改仍生效，用于「只翻译」的超时与模型），同样可以手写。`dataDir` 与 `skillsDir` 仅支持手写：

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `dataDir` | 自动（`~/.dsh/plugin-data/deepwiki`，跟随 `DSH_PROFILE_DIR`/`DSH_PROFILE`） | 缓存根目录 |
| `ttlDays` | 7 | 缓存新鲜期（1–90 天），超期 fetch 自动重取 |
| `pageMaxChars` | 18000 | `deepwiki_page` 默认窗口（1000–60000） |
| `askTimeoutMs` | 90000 | `deepwiki_ask` 超时（5000–300000） |
| `aiProvider` | `ai` | 本地摘录的加工方式：`ai` 用宿主 `ctx.llm` 提炼成七段（默认）、`deepl` 只做翻译（需要 `DEEPL_API_KEY`）、`off` 纯本地摘录零调用。旧配置里的 `translateProvider` 会在读取时映射过来（`hosted`→`ai`、`deepl-free`→`deepl`、`auto`→`off`），不会被写回配置文件 |
| `aiModel` | `auto` | 提炼用哪个模型，写成 `provider/model`；`auto` 自动优先小模型（名字里带 flash/lite/mini/turbo 之类）。缺省时沿用旧的 `translateModel` |
| `aiTimeoutMs` | 90000 | 单次模型调用的超时（5000–300000）；整条管线最多 4 次调用，失败回退本地摘录 |
| `translateProvider` | `auto` | （0.6 遗留）只翻译路径的方式：`hosted` 宿主模型、`deepl-free` DeepL 免费接口（`DEEPL_API_KEY` 只从进程环境或 `DSH_HOME/.env`、`~/.dsh/.env` 读，绝不写进配置、绝不回显）；被 `aiProvider` 取代，仅在读取时作为迁移来源 |
| `translateModel` | `auto` | `hosted` 时用哪个模型，写成 `provider/model`；`auto` 自动优先小模型（名字里带 flash/lite/mini/turbo 之类） |
| `translateTimeoutMs` | 60000 | 一次翻译请求的超时（5000–300000），超时回退英文原文 |
| `skillsDir` | `~/.dsh/skills` | 技能自安装目标目录 |

## 已知边界

- 依赖 DeepWiki 官方 MCP（`mcp.deepwiki.com`，公开仓库、免鉴权）；仓库未被索引时返回 `ERROR not-indexed` 并给出索引链接，请到 https://deepwiki.com/<owner>/<repo> 触发索引。
- 抓取全量约 0.3–0.6 MB/项目，4 MB 封顶保护；超大文档的页面切分失败时整体作为单页保存（`splitFailed` 标记）。
- 面板抓取是同步请求，超大仓库接近 30 秒上限时前端会提示超时，但后台缓存写入照常完成，刷新列表即可看到。
- DeepWiki 内容版权归 DeepWiki（Cognition）与其数据源，本插件仅作只读消费；请在了解各项目自身 License 后再用于生产。

## 开发者

`npm test` 全离线（注入 fetchImpl / 假 `ctx.llm` 流 + 临时目录 + vm 沙箱假 React），259 个用例。仓库结构：`index.js`（装配 + HTTP 路由注册）、`client.js`（面板，宿主 `__ModuleLoader__` 工厂）、`lib/mcp.js`（官方 MCP 客户端）、`lib/cache.js`（原子缓存/切页）、`lib/search.js`、`lib/manage.js`（列缓存/删除/清理，路径双保险）、`lib/api.js`（`/deepwiki/api` 纯函数 handler 工厂）、`lib/brief.js`（7 段速览：离线摘录 + 双语模板/解析 + 中文简报与译文与提炼三份缓存）、`lib/synthesize.js`（0.7 提炼管线：目录规划 → 本地检索 → 成文 → 缺段补写 → 代码保真闸门）、`lib/host-llm.js`（宿主 `ctx.llm` 调用层：`prepareCall` 正规入口、流式聚合、输出预算、候选路由，被翻译与提炼共用）、`lib/translate.js`（摘录分段翻译：宿主 `ctx.llm` 流式聚合 / DeepL 免费接口，失败一律回退原文）、`lib/env.js`（读 `DSH_HOME/.env` 里的 `DEEPL_API_KEY`，只读不回显）、`lib/tools.js`（四工具定义）、`lib/skill-install.js`（技能托管自装）、`skill/SKILL.md`（七段模板）、`locale/{zh,en}.json`（插件元信息）。

面板联调循环：改完 `client.js` / `index.js` 后，在插件管理里把本插件**关→开**即可热生效（宿主借这次 fiber 重建重扫 bundle 元数据、更新 rev 并重新执行 apply），**无需刷新页面、无需重启宿主**；首次拿到本条修复需要重启一次宿主（清掉旧版泄漏的工具注册并加载新代码），之后拨动就是实时的。仅当改动 `package.json`（如 `dsh.client` 声明）时才需要重启宿主。「拨动后面板消失」是三层叠加的 bug，均已修复：① 服务端 `ctx.tools.register()` 返回的 dispose 被丢弃，fiber 销毁后四个工具滞留全局注册表，重新激活撞名抛 `tool "deepwiki_fetch" is already registered`，入口整体「未激活」——dispose 已挂进 `ctx.effect`（one-pack 同款）；② 宿主会把 bundle 文本在同一全局作用域**重复 eval**，我们原先把 `const NS/CSS/ZH/...` 放在顶层，第二次执行解析期就抛 `SyntaxError: Identifier 'NS' has already been declared`，整个 bundle 死亡——现所有声明都收进 factory 内部，顶层零绑定（one-pack 同款结构）；③ 客户端 apply 对半挂载 ctx 的 `ctx.locale` / `ctx.effect` 读取加了守卫。**注意 `lib/*.js` 是例外**：它们被宿主主进程的 Node 模块缓存钉住，改服务端代码要重启应用才生效，而 `client.js` 每次挂载重新求值——所以会出现「前端新、后端旧」的错配（面板看起来没反应时先确认这一点）。

## License

MIT © wzvx
