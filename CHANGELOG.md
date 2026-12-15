# Changelog

## 0.9.3 - 2026-12-15

- 速览（中文「官方问答」路径）：提问词不再固定「全文 1200 字以内」，改为按项目规模分档给预算——用缓存索引的 `totalChars` 线性缩放（`800 + 每千字符 1.1 字`），小仓库约 900–1200 字、超大仓库到 2400 字封顶；缺统计时按「页数 × 1 万字符」估算，两者都没有才退回旧的 1200 字口径。同一份预算再按小节权重（8/14/16/24/18/14/6）拆给 7 个小节、单节 ±30% 浮动，材料不足的节允许写短、余量让给 API 地图/架构/边界三节。提示词版本升到 `pv=2`，旧缓存自动作废重新生成。
- 速览与追问：移除上游在正文末尾追加的 `View this search on DeepWiki: https://deepwiki.com/search/<id>` 分享链接。清洗放在唯一取回点 `askQuestion()`（新增零依赖 `lib/text.js`），中文速览、面板追问 `/api/ask`、`deepwiki_ask` 工具三条路径一并生效；已落盘的旧 `wiki.zh.md` 在读取时过滤，不必手动重新生成。
- 面板：首次生成速览的载入文案由「首次由上游中文生成，约需 1–2 分钟」改为「正在生成速览，首次约需 20–30 秒…」，「官方问答」模式提示同步改成 20–30 秒，中英双语与 README 一并更新。
- 测试：新增 `briefBudget` 分档、页脚清洗（普通/加粗/markdown 链接/blockquote、旧缓存读取、落盘不含页脚、`askQuestion` 源处清洗、`/api/ask` 兜底）与加载文案键值断言。`node --test` 271 用例：267 通过、4 跳过（本地摘录撤下期间被开关关掉的旧界面用例）、0 失败。
## 0.9.2 - 2026-12-15

- 面板：速览页底部的追问输入框改成**和主界面同一条胶囊搜索栏**——复用 `.dw-fetch` + `.dw-input` + 圆形 `.dw-fetch-btn`（同款毛玻璃底色、聚焦高亮、品牌色圆形箭头按钮、宿主强制 999px 圆角补丁也一并继承），不再用自己那套方角输入框 + 文字「发送」按钮。输入框仍是单行 Enter 发送（原 Shift+Enter 换行随多行输入框一起取消），浮在面板底部与历史问答分离的结构不变。
- 测试：更新 2 个用例（追问输入框复用 `dw-fetch`/`dw-input`/`dw-fetch-btn` 组件与圆形箭头按钮；多语言占位文案改为只教 Enter）。`node --test` 267 用例：263 通过、4 跳过（本地摘录撤下期间被开关关掉的旧界面用例）、0 失败。
## 0.9.1 - 2026-12-15

- 面板：把「历史问答」和「提问框」拆开。历史问答回到正常文档流，贴着速览正文下面排（`.dw-ask-hist`，带分隔线、条数与「清空问答」），随页面上下滚动来回翻看；只有输入框保持 `position:sticky` 停在面板底部，翻正文或翻历史时随手就能接着问，不用滚回最底部。
- 测试：更新 2 个界面用例（历史块在流内且不 sticky、输入框单独 sticky、历史与输入框是两个组件、条数挂在历史头）。`node --test` 267 用例：263 通过、4 跳过（本地摘录撤下期间被开关关掉的旧界面用例）、0 失败。
## 0.9.0 - 2026-12-15

- 面板：速览页的「继续追问」改成**悬浮框**——`position:sticky` 停在面板滚动区底部，问答历史在框内自己的滚动区里（`max-height:min(38vh,320px)`），历史再多也不用往下滚页面；框头显示已缓存条数，带「清空问答」。
- 面板：追问历史与仓库缓存**同一个有效期**——读写时按 `ttlDays`（默认 7 天）丢掉过期条目并回写，设置里改了缓存有效期，历史跟着一起变；仓库被删除或清理时（`/delete`、`/cleanup`）对应仓库的历史整桶清掉，不会比缓存活得更久。
- 面板：**主界面不再展示追问线程**——历史只活在速览页的悬浮框里；在主界面搜索框直接提问会自动切到该仓库的速览页，答复就在底部悬浮框里（pending 先占位，切页回来也还在）。
- 测试：`test/client.test.js` +1（追问历史 TTL 与仓库一致：过期丢弃并回写、7 天边界保留、`ttlDays` 可配、删仓/全清各删各的桶），并更新界面断言（悬浮定位、历史框内滚动、主界面无问答线程、首页提问跳速览）。`node --test` 267 用例：263 通过、4 跳过（本地摘录撤下期间被开关关掉的旧界面用例）、0 失败。
## 0.8.0 - 2026-12-14

- 面板：速览页底部新增「继续追问」输入框，问题与回答按仓库留档（模块级 `qaMemo` + 浏览器里 `dsh-deepwiki.qa.<owner/repo>` 的 localStorage 键，最多 40 条），切到别的页面再回来、甚至刷新重开面板都不会从零开始；没发出去的草稿也按仓库保留。追问走既有 `/ask` 路由：先检索本地缓存给证据，再单次尝试上游官方问答，上游不可用时降级为本地证据并标注来源。主界面的问答线程共用这份账本，不同仓库互不串线；「清空问答」会连存储键一起删。
- 面板：本地摘录（缓存页摘录 + 宿主模型提炼）暂时从界面撤下——速览不再有「速览来源」分段控件，设置里不再有「本地摘录加工」区块。实现、配置字段与后端 `/brief` 的 local 分支一行没删：把 `client.js` 里的 `LOCAL_EXCERPT_UI` 改成 `true` 即整块复出，同名的 4 个客户端用例会自动从 skip 恢复执行。
- 测试：`test/client.test.js` +5（追问键双语齐全、按仓库存档与上限/清空、缺或坏的 localStorage 与脏数据不崩、`BriefAsk` 渲染与 Enter 发送 / Shift+Enter 换行、速览页挂载追问框且焦点切换不再清线程）。`node --test` 266 用例：262 通过、4 跳过（撤下期间被开关关掉的旧界面用例）、0 失败。

## 0.7.0 - 2026-12-03

- **「本地摘录」从英文摘录升级为 AI 提炼**：中文界面下的本地摘录不再是「中文标题 + 英文段落」的剪贴板。新 `lib/synthesize.js` 把 deepwiki-brief 技能的方法论搬进插件——**看目录 → 检索 → 成文 → 补写 → 闸门**：第一次模型调用只喂目录（`n. 标题 [字符数]`），拿回「每段读哪几页、搜哪些词」的 JSON 检索计划；材料由插件本地从缓存页摘取；第二次调用按七段模板成文。全程不碰网络，模型只走宿主 `ctx.llm`（跟随 DSH 已配置的凭证与模型，界面语言是什么就写什么）。
- 宿主调用层抽到 `lib/host-llm.js`（`runHostCall` / `outputBudget` / `listHostModels` / `pickAutoModel` / `collectStream`），`lib/translate.js` 改为共用同一层——0.6 的翻译行为、失败原因码与测试断言逐字不变。
- 材料预算与出处：每节 ≤6000 字符、全篇 ≤40000，节内按术语命中排序；每段材料带 `【页 n · 标题】` 出处，代码块逐字取自缓存页且只在上手/概念/架构三节附带（`WANT_CODE`）。
- 质量闸门（用户永远能看到内容，永不出错页）：成文格式崩 → 更硬指令重试一次；缺段 → 定向补写一次（≤4 段）；模型臆造代码块 → `unverifiedFences` 判定后整段作废并用摘录回填；第 7 段（阅读路径）与一句话结论本地兜底不花模型；`mergeWithExcerpt` 回填的段落标记 `fromExcerpt` 并在页顶提示「有 N 段没能提炼出来，已用原文摘录补齐」。
- 新配置 `aiProvider`（`ai` 默认 / `deepl` 只翻译 / `off` 不加工）、`aiModel`（`auto` 或 `provider/model`）、`aiTimeoutMs`（默认 90000，5000–300000）。0.6 的 `translateProvider` 在**读取时**一次性迁移（`hosted→ai`、`deepl-free→deepl`、`auto→off`，`translateModel` 一并带过来），绝不写回 profile 配置——写配置会让宿主重启本插件。
- 提炼结果缓存 `<cache>/<owner>__<repo>/brief.local-ai.json`，绑定 `index.fetchedAt` 与语言（重新抓取或切换界面语言即失效），缓存里存 `sources`/`provider`/计划指纹；`force` 跳过缓存重跑。`POST /brief` 的 `source` 新增 `local-ai`（已提炼）与 `local-ai-cache`（译文缓存沿用），成功响应带 `sources` 数组；失败回退时响应形状与 0.6 完全一致（不多塞 `sources: null`）。
- `GET /deepwiki/api/llm-models` 增返回 `ai`（归一后的生效值）与 `aiProviders`；`POST /config` 接受并校验 `aiProvider` / `aiModel` / `aiTimeoutMs`（枚举与 `provider/model` 语法不过一律 400 `BAD_CONFIG`）。
- 面板：⚙ 里「本地摘录中文翻译」区升级为「本地摘录加工」（处理方式下拉三选项 + 提炼模型下拉 + 超时），旧服务端（无 `aiProviders`）自动回落成 0.6 的翻译下拉；速览卡底部新增「依据：Overview、Getting Started…」出处行（`brief.sources`）；加载文案按处理方式分三态（提炼中 / 翻译中 / 摘录中）；`runBrief` 超时按模式算（`ai` 取 `3 × aiTimeoutMs` 封顶 240 秒——客户端先断也不要紧，服务端仍写缓存，再点一次就是秒开的缓存命中）。
- `lib/brief.js` 抽出可复用件：`sectionTitles(lang)`、`parseBriefMarkdown(md, index, {lang, minHeads})`（多语言七段解析，补写场景放宽到 1 段）、`readLocalAi`/`writeLocalAi`/`localAiKey`，`SECTION_MATCHERS`/`firstCodeBlock`/`clamp`/`joinParas` 改为导出。
- 测试：`test/synthesize.test.js`（新建 18 用例：配置归一与迁移、启发式计划、计划解析的脏数据过滤、节内排序与预算、材料包出处与代码保真、成文提示词双语契约、阅读路径兜底、臆造命令检测、管线的规划失败降级 / 格式重试 / 定向补写 / 代码闸门 / 宿主不可用早退）、`test/api.test.js` +10（提炼落盘与缓存、跨语言缓存不串、五种失败回退、新默认=提炼、0.6 配置迁移、`off` 保持旧形状、`deepl` 强制 DeepL、`mergeWithExcerpt`、`synthNote`、`config` 新键）、`test/client.test.js` 改写设置用例 +2、`test/panel.test.js` 端到端改成提炼链路（真 `index.js` + 真 `lib/*` + 假模型流，两次调用与 `prepareCall` 形状、落盘、二次读缓存、`force` 重跑）。`npm test` 259 用例全绿，全程离线。
- 提醒：`lib/*.js` 被宿主主进程的 Node 模块缓存钉住，本版要**重启应用**才生效（只把插件关再开不够；`client.js` 每次挂载重新求值，会出现「前端新、后端旧」）。
## 0.6.1 - 2026-12-03

- 修复「本地摘录中文翻译」在真机上必然失败：`lib/translate.js` 把 `messages[0].content` 写成字符串，而宿主适配器按内容块数组序列化（`packages/llm/llm-deepseek/src/serialize.ts` 里全是 `content.some/flatMap/filter`），字符串在适配器内抛 `TypeError`，被包成 `finish{kind:'error',failure:{code:'UNKNOWN'}}`，面板上只剩一句「模型返回错误，已回退英文原文」。现在统一发 `[{type:'text',text}]` 内容块（`buildHostMessages`）。
- 改走宿主正规入口：宿主暴露 `prepareCall` 时先 `prepareCall({provider,model}, signal, configure)`，再 `prepared.stream({...prepared.config, messages, purpose, signal})`，由宿主校验路由并补 adapter 默认值；没有该入口时仍回落 `llm.stream`（`ctx.llm` 缺席的判定也放宽成「既没有 stream 也没有 prepareCall」）。
- 输出预算不再写死 4096：`translateTokenBudget` 按原文总字符数取值并夹在 1024–8192，再与模型 `defaultMaxTokens` 取小值，避免七段长文被截断成「返回的分段数与原文不一致」。
- `auto` 现在最多试两条候选路由（`MAX_HOST_ATTEMPTS = 2`）：第一条一个字都没吐出来就换下一条；已经吐过一半则不重跑，不做双倍延迟。
- 失败提示带上技术原因：`finish{error|aborted}` 的 reason 由 `stream-error CODE` 扩成 `stream-error CODE: message`，`translateNote` 改表驱动并在中文说明后附括号原样给出（超 90 字截断），新增 `stream-failed` / `deepl-failed` 等键——截图即可定位，不用再猜。
- 测试：假 `ctx.llm` 现在和宿主一样严格（字符串 content 直接返回 `finish{kind:'error'}`），端到端走 `prepareCall`；新增 6 用例（内容块形状、预算区间、候选顺序与上限、失败换路由、`prepareCall` 配置透传、回退文案带错误码）。`npm test` 229 用例全绿，全程离线。
- 提醒：`lib/*.js` 被宿主主进程的 Node 模块缓存钉住，本修复要重启应用才生效（只把插件关再开不够；`client.js` 每次挂载重新求值，所以会出现「前端新、后端旧」）。
## 0.6.0 - 2026-12-03

- 本地摘录跟随 DSH 界面语言：中文界面下「本地摘录」的正文不再只是中文标题 + 英文段落。新增 `translateProvider`（`auto` 不翻译（默认，保持 0.5.0 纯离线行为）/ `hosted` 宿主模型 / `deepl-free` DeepL 免费接口）、`translateModel`（`auto` 或 `provider/model`）、`translateTimeoutMs`（默认 60000，5000–300000）三项配置。摘录生成后把「一句话结论 + 各节正文」作为分段一次性送译，代码块、行内码、URL、路径、命令、标识符要求逐字保留，译文按段落就地回填。
- 宿主模型走 `ctx.llm`（模型适配注册表，跟随 DSH 已配置的凭证与模型）：`index.js` 经既有的 `optionalService('llm')` 惰性取服务，不改 `inject`；`auto` 时在 provider/model 列表里优先挑小模型（`flash|lite|mini|turbo|nano|small|free|express|haiku` 命名匹配，否则取第一个）。DeepL 走 `api-free.deepl.com/v2/translations`，`DEEPL_API_KEY` 只从进程环境或 `DSH_HOME/.env`、`~/.dsh/.env` 读取（`lib/env.js`），绝不写进 profile 配置、绝不回显。
- 译文缓存 `<cache>/<owner>__<repo>/brief.local-zh.json`：头信息绑定 `index.fetchedAt`，重新抓取即失效；命中缓存时逐段比对原文，摘录内容漂移就重译而不是错位呈现；`force` 跳过缓存重译。来源行新增 `local-zh`（已译中，附 `provider/model`）与 `local-cache`（中文译文缓存）两种标注。
- 失败一律回退英文原文并在速览页说明原因，永不变空、永不卡死：`ctx.llm` 缺席 / 宿主没有已配置模型 / 指定模型不可用 / 流被中断或超时 / 上游返回错误 / DeepL 无密钥或 401·403·429 / 分段数不符 / 空段 / 译文代码块与原文不一致（`codeBlocksPreserved` 校验）。英文界面与 `auto` 完全不触发翻译。
- 新增 `GET /deepwiki/api/llm-models`：面板 ⚙ 弹窗的翻译模型下拉数据源（`llmReady` / `models` / `deeplReady` / `current`），探测不到宿主模型时返回空列表而非报错。`POST /config` 现接受 `translateProvider` / `translateModel` / `translateTimeoutMs`，枚举与 `provider/model` 语法校验不过一律 400 `BAD_CONFIG`；`translateTimeoutMs` 另设硬边界，调用方漏传 `ranges` 也钳得住。
- 面板：速览页顶部来源分段控件保留，本地摘录的加载文案分三种（摘录中 / 摘录并翻译中 / 官方问答生成中）；⚙ 弹窗新增「本地摘录中文翻译」区（翻译方式下拉 + 模型下拉 + 超时），模型不可用时给出中文说明而不是空白下拉；`runBrief` 超时按来源取 `translateTimeoutMs` / `askTimeoutMs`（顺带修掉原先误读 `meta.askTimeoutMs` 的死值）。zh/en 字典各新增 15 键并补齐 `brief.src.local-zh|local-cache`、`brief.loading.localTr`。
- 测试：`test/translate.test.js`（新建 13 用例：分段标记协议、小模型挑选、流式增量聚合、finish 失败态、DeepL 请求形状与错误码、代码块保真）、`test/api.test.js` +12（首次翻译落盘、二次只读缓存、`force` 重译、过期与漂移缓存重译、五种失败 note、代码块漂移拒绝、`auto` 零调用、`en` 不翻译、`llm-models` 展平与降级、`config` 新键校验）、`test/client.test.js` +3（下拉选项来自探测结果、探测缺失时的说明、来源行渲染）、`test/panel.test.js` +2（真 `index.js` + 真 `lib/*` + 假模型流的端到端接线、无 `ctx.llm` 时优雅回退）。`npm test` 223 用例全绿，全程离线。
- 面板 `local` 开关的 0.5.0 文案「不发任何请求」在启用翻译后不再成立，README 与 tooltip 已同步为「默认不发请求；启用翻译时另发一次」。

## 0.5.0 - 2026-12-03


- 速览内容来源改为可切换：`POST /brief` 请求体新增 `source`（`official` | `local`，缺省与任何非法值都归一为 `official`，行为与 0.3/0.4 完全一致）。`local` 在 `lang` 判定之前直接返回本地摘录，零网络——连 `wiki.zh.md` 也不读，因为那份缓存本身就是上游产物；`official` 仍是「缓存 → 一次官方问答 → 失败回退本地摘录」。`force` 语义不变（跳过 `wiki.zh.md` 重打上游）
- 面板速览页顶部新增「官方问答 / 本地摘录」分段控件（`.dw-seg` / `.dw-seg-btn`，`aria-pressed` 表达选中态，只用 `--dsw-alias-*` 设计令牌）：点击即写 `localStorage["dsh-deepwiki.briefSource"]` 并就地重跑速览，打开速览页时沿用上次选择；`localStorage` 缺失或被隐私模式拒绝时静默回落到 `official`（typeof 守卫 + try/catch 双层）。偏好不落 profile 配置——`lib/config-editor.js` 改插件自身条目会让宿主重启插件，为一个 UI 偏好代价过重。英文界面隐藏该控件：`lang=en` 时官方问答路径本就产出本地摘录（`buildZhPrompt` 是中文七段模板，`ask_wiki_question` 无语言开关），给出可点的开关等于给假选项
- 中文 `brief.loading` 保持「约需 1–2 分钟」的官方问答提示，新增 `brief.loading.local`（zh/en）供本地摘录路径显示秒回文案；字典双语键集同步新增 6 键
- 测试：`test/api.test.js` +4（local 分支零 `askQuestion`/零 `fetchImpl`、忽略热 `wiki.zh.md` 缓存、非法 `source` 归 `official`、未缓存仍 404 NO_CACHE），`test/client.test.js` +7（双语键集、localStorage 读写与脏值回落、缺失/抛错存储下的守卫、`briefRequestBody` 归一化、分段控件渲染与点击、en 与无 `onMode` 时隐藏、面板接线与样式令牌）；193 用例全绿
- 修复发版遗漏：`skill/SKILL.md` 的托管标记停在 `0.3.0` 而 `package.json` 已是 `0.4.0`，`test/plugin.test.js` 断言标记等于当前版本，导致 0.4.0 之后 `npm test` 一直红；随本次一并 bump 至 `0.5.0`

## 0.4.0 - 2026-11-30

- 中英双语跟随宿主语言：`makeT` 原本在 apply() 时一次性冻结语言（宿主切英文后面板仍中文），现在每次调用都重新解析 `locale.getLocale()`（对齐 one-pack 写法），`t.lang` 改为 getter，切换 DSH 语言后无需重挂载即生效；英文模式下 `POST /brief` 的 `lang=en` 现在真正产出英文速览——`lib/brief.js` 新增 `SECTION_TITLES_EN` 与 `lang` 选项，7 段标题、摘录页标签（【】→[]）、字符数提示（（约 N 字符）→ (~N chars)）、无简介兜底句全部本地化，`lib/api.js` 把 lang 透传给 `buildBrief`；EN `brief.loading` 文案改为如实描述本地摘录（不再提上游 1–2 分钟）；`client.test.js` 补「同一 t 实例 en↔zh 实时切换 + 英文渲染」测试，`brief.test.js` 补 lang=en 断言，`api.test.js` 断言 lang 透传
- 面板修复：仓库行与顶栏的体积显示「0 B」——`lib/manage.js` 的 `listRepos` 调用 `walkDir(dir)` 时漏传 `maxEntries`，循环守卫 `seen < undefined` 首次即为假，目录遍历从未执行、体积恒为 0；现在 `walkDir` 带默认上限 50000，`listRepos` 改走 `dirBytes(dir)`，`manage.test.js` 补「bytes > 0 且等于 dirBytes」回归断言
- 面板修复与调整：首页搜索框上下居中、「最近使用」紧跟框下——0.3.0 中栏重构把 `.dw-home-col` 钉在底部（`margin-top:auto`），丢失了 0.2.0「搜索框随剩余视口垂直居中」的行为；现在中栏 `flex:1` 撑满剩余高度，抓取框持顶部 auto 边距、末位子元素（列表/问答串/空态，靠基础规则的 `margin-bottom:auto`）持底部 auto 边距，搜索框与列表作为一组整体居中；提问进行中问答串与最近列表同属一条三元链互斥显示（回答时列表隐去，点「清空问答」后恢复）；内容变长时 auto 边距自动塌回常规排布；`client.test.js` 补 CSS 规则与问答/列表互斥结构断言

## 0.3.0 - 2026-11-24

三期：统一搜索框 + 整页速览（面板体验三条反馈落地）；后续三轮反馈（速览内容清洗、中文翻译与 Markdown 渲染、速览去弹窗改整页全展开）同版本一并落地。

- 「最近使用」宽度跟随搜索框：主界面内容统一收进一条 max-width 770px 的中栏（.dw-home-col），抓取框、问答串、最近使用共享同一宽度
- 搜索框自动去空白：输入内容先去掉全部空白再按 owner/repo 判定，「satori / ky」「 satori/ky 」都能正常抓取；识别不了的输入视为提问内容
- 抓取成功后以面板内整页呈现「一句话结论 + 7 段式速览」（后续反馈：废弃独立弹窗与文字外框；折叠交互先改受控 open + onToggle，最终按反馈彻底去掉——7 段恒全展开的静态标题行 + 正文，无 details/summary，正文不再限高滚动——顶栏返回退出）：新增 lib/brief.js，纯本地（无网络无 LLM）按页标题把缓存页映射进 deepwiki-brief 技能的固定 7 段模板；Overview 首段作一句话结论，各段标注来源页；抓取结束自动进入速览页，也可由仓库行悬停「速览」图标随时打开，首页不常驻速览；已有缓存时首屏自动聚焦最新仓库（输入框直接变提问框）；摘录清洗（Tencent/LoopForge 实盘暴露）：剥离页内 <details> 源码文件清单、[file.ext:12-34]() 式行引用、图片与 ** 加粗标记，Engine/Platform/Backend 等实现类页标题归入「架构一览」，无理念页时按首段论据兜底
- 中文速览：DeepWiki MCP 无语言开关（tools/list 实测 ask_wiki_question 仅 repoName/question），改为向官方问答发一次按 7 段模板逐字定型的中文提问，整篇中文文档缓存为各仓库目录的 wiki.zh.md（头行绑定 index.fetchedAt，刷新抓取即失效重建）；上游失败或未按格式返回时自动回退离线英文摘录并在弹窗标注来源与原因；POST /brief 请求体新增 lang/force，响应包裹为 {kind, source, note, brief}；lib/brief.js 新增 buildZhPrompt/parseZhBrief/readZhBrief/writeZhBrief
- 面板容错：宿主进程可能仍在运行旧版服务端代码（Node 模块缓存钉住 lib/*.js，重启应用才换新，而 client.js 每次挂载都重新求值），旧 /brief 未包裹的响应会让速览弹窗正文空白；client.js 新增 normalizeBriefData 统一两种响应形状（旧本体自动包成 {kind:'local', source:'local', note:null, brief}），并补单测
- 面板 Markdown 渲染：宿主 MarkdownText 不可复用（dsh-doc-refs practices.md 禁止把 Harness Client 包 require 为模块，且 ui-primitives 不注册进 __ModuleLoader__），client.js 自带迷你渲染器 mdBlocks/mdInline（标题/有序无序列表/围栏代码/引用/hr/粗斜体/行内码/链接；[README.md:38]() 式空链接按行内码保留文本；mermaid 等语言围栏按代码块展示），速览正文、一句话结论与追问回答统一走它；字典新增 brief.src.cache/upstream/local 三键（zh/en 同步）
- 搜索框即后续问答入口：聚焦仓库后占位符切换为提问提示，回车走新增 POST /ask —— 本地证据检索（取最长非停用词做单关键词检索，遵循 lib/search.js 行内 AND 语义）+ 上游 ask_wiki_question 单次尝试（与 deepwiki_ask 同裁定：不重试），上游不可用时降级为本地证据并标注来源
- 后端新增 POST /brief、POST /ask 路由：只读缓存不占抓取锁，未缓存返回 404 NO_CACHE 绝不静默联网；createHandler deps 新增 loadIndex/buildBrief/searchPages/askQuestion 注入口，新增测试全部离线
- zh/en 字典各新增 14 键（brief.*、qa.*、ask.btn、act.brief、err.BAD_QUESTION），双语键集保持一致；仓库行点击聚焦，「换仓库」退出；测试新增 brief/api/client 三层用例

## 0.2.0 - 2026-11-23

二期：Web 面板 + 已缓存仓库管理。

- 新增侧边栏「DeepWiki」面板：状态条（版本 / 缓存目录 / 仓库数 / 总占用）、抓取卡片（owner/repo，同步返回，命中新鲜缓存秒回）、仓库表格（页数 / 体积 / 抓取时间 / 新鲜度徽标：新鲜、即将过期、已过期、索引损坏），行内「刷新」「删除」，「清理过期缓存」「清空全部缓存」（二次确认），配置卡片（ttlDays / pageMaxChars / askTimeoutMs 保存后自动重启生效）
- 后端：`/deepwiki/api` 路由（webServer prefix 注册），GET repos|config、POST fetch|delete|cleanup|config；信封 {ok}/{error.code}，同仓库并发抓取 409 IN_FLIGHT；lib/manage.js 路径双保险（repo 语法 + 解析目录必须落在缓存根内），临时目录与损坏索引行可列可删不可刷
- 配置持久化走宿主 configEditor 写 profile 行配置（文档 configuration.md 路径）；不可用时返回 CONFIG_UNAVAILABLE 并在面板提示手改
- 面板为宿主 __ModuleLoader__ 工厂 + slots（sidebar.panellist + main），样式仅用 --dsw-alias-* 主题令牌；页脚含反馈问题链接与作者署名；zh/en 双语字典
- 面板视觉改版（安静的目录页）：主界面只剩页首状态行（汇总计数 + ↻/⚙ 图标按钮）、下划线抓取栏、仓库行列表（状态圆点 + 右对齐元信息 + 悬停浮现行内刷新/删除，无表格无常驻卡片）；配置与批量清理全部收进 ⚙ 设置弹窗（清理动作二次确认，弹窗同时只读展示缓存目录与版本）；仅用宿主 --dsw-alias-* 令牌，深色主题跟手；加载骨架、focus 可见、prefers-reduced-motion 降级
- `inject` 从 ['tools'] 扩为 ['tools','webServer']；locale/{zh,en}.json 元信息、icon.svg、package.json exports/./client 与 dsh.client 装配声明补齐
- 修复「插件关→开后面板消失」（真实根因在服务端）：`ctx.tools.register()` 返回的 dispose 被丢弃，fiber 销毁后四个工具滞留全局注册表，重新激活撞名抛 `tool "deepwiki_fetch" is already registered`，入口整体「未激活」，面板与路由一起消失。现按 one-pack 同款把每个 dispose 挂进 `ctx.effect` 清理，单个工具撞名也只告警不拖死入口；客户端 `apply` 同时补了半挂载 ctx 守卫（typeof effect、try/catch locale、字典回退内置表）。早前「宿主 bootstrap 已知限制」的判断有误，`immediately` 已回退为 true
- 修复「拨动后 bundle 报 SyntaxError: Identifier 'NS' has already been declared」：宿主重复 eval 同一 bundle 文本时，顶层 const 声明在同一个全局作用域二次声明直接解析失败，factory 根本没机会再注册。client.js 全部声明（NS/API_BASE/CSS/ZH/EN/工具函数/组件）移入 factory 内部，顶层零绑定，与 one-pack 结构一致；新增同 realm 双 eval 回归测试
- 首页改版（ChatGPT 式）：搜索框下方只列最近 3 个仓库（按抓取时间倒序，超过 3 个给「全部 N 个仓库 →」链接）；右上角新增历史缓存仓库入口（⏱），进入全量列表视图，左上角 ← 返回首页
- 抓取栏改为 ChatGPT 式胶囊：输入无边框内嵌于大圆角容器，发送圆形图标按钮嵌在胶囊右端（不再外挂独立按钮），聚焦时整框品牌色光晕；页面内容区随窗口伸缩（内边距 clamp(24px,5vw,88px)），胶囊本身定宽 768px 水平居中——对齐参考界面，不随窗口横向拉长；发送按钮拆出独立类 dw-fetch-btn（40px 正圆，此前误用 dw-primary 会把设置弹窗的保存按钮也变成圆形，已回正）；实测宿主把 button 圆角压成 ~14px（40px 按钮顶边平段 12px）且样式表 !important 不生效，胶囊 999px / 按钮 50% 圆角最终由 Panel 每次渲染后的 useEffect 主动 `document.querySelectorAll(...).style.setProperty('border-radius', v, 'important')` 写回行内样式（宿主 React 可能不执行 ref 回调，且宿主 button 圆角覆盖优先级高于单类选择器，实测样式表 !important 仍被压回 14px；行内+important 才是优先级天花板），端头为标准半圆；实测行内 !important 仍压不住（宿主疑似整体接管 `<button>` 渲染，包壳自带圆角背景），发送键最终改为 `span[role=button]`（tabIndex/aria-disabled/onKeyDown Enter+Space 齐备，busy 时 pointer 屏蔽），绕开宿主对 button 的一切处理；`.dw-fetch-btn` 增加 cursor:pointer、focus-visible 光晕，禁用态选择器改 `[aria-disabled="true"]`；同轮插入 focus-visible 规则时把 `.dw-fetch-btn` 拦腰截断（孤立尾段 background/display 被浏览器丢弃）导致 span 无背景「按钮消失」，已重建为单条完整规则；圆角兜底 effect 补 deps 数组（防宿主 React shim 跳过无依赖数组的 effect）；终极方案改走与 border-radius 无关的绘制层——胶囊加 `clip-path:inset(0 round 999px) !important`、按钮用 `radial-gradient(circle farthest-side … 0 99%,transparent 100%)` 画品牌色圆（border-radius 被宿主压回也不影响视觉形状），effect 同步 setProperty clip-path；面板临时加诊断行（胶囊下方小字显示 effect 执行次数 n、两元素 computed border-radius、按钮 inline radius），据截图反馈后可移除
- 圆角问题收官（用户确认「这次确实圆了」，diag n=4 证明带 deps 的 effect 正常执行，computed fetch=999px / btn=50%）：诊断行与 diagN/setDiag 脚手架已删除，clip-path 兜底与行内写回保留。背景毛玻璃升级为 Apple 液态玻璃（用户给了 iOS 控件参考图，首版「效果不明显」——纯深色底上 blur 无内容可糊）：面板底铺三团品牌色/暖橙 radial 环境光给玻璃提供可模糊的彩色；胶囊=白色渐变叠层(13%→5%)+blur(28px) saturate(180%)+高光描边(白26%混 border-l2)+顶部 inset 反光+双层柔影；focus 态保玻璃加品牌 ring；按钮加 inset 高光+品牌色投影；弹窗 10%→3% 白叠层+blur(30px)+inset 反光+16px 圆角；均带 -webkit- 前缀。同时撤掉 clip-path 兜底（diag 证明 computed border-radius 已生效，clip-path 反而裁掉了投影与光晕），effect 只写回圆角
- 液态玻璃首版反馈「边缘非常模糊、按钮锯齿、又不圆」（浅色主题截图实测：胶囊端头其实已是 27px 标准半圆，「不圆/模糊」全部来自 30px 大投影 + 28px backdrop-blur 在浅色底上糊掉了轮廓；按钮是 radial-gradient 99%→100% 硬停 0.2px 过渡产生锯齿）。修正：按钮回归纯色背景（border-radius 裁剪自带抗锯齿），hover 同步纯色；胶囊投影降到 6px/16px+.10 与 1px/3px+.08，backdrop blur 28→18 saturate 180→150；focus 投影 8px/20px+.12；面板环境光 blob 透明度减半（9%/7%/6%）适配浅色主题
- 暗色主题下「按钮和搜索框又不是标准圆」（像素实测：按钮 40px 圆角方块 r≈13、胶囊端头 r≈20）：定位 effect 行内样式只在挂载那次渲染存活——宿主换主题会重建 DOM 节点，deps 未变 effect 不再跑，行内圆角随旧节点一起丢失。结论：只有样式表规则（类选择器）能跨节点重建存活。clip-path 恢复进样式表复合规则（inset(0 round 999px)/circle(50%)，均 !important）作为形状保证层，effect 同时写回 radius+clip-path 双保险；被 clip 裁不到的外投影/外光圈全部换成 inset（胶囊顶部高光、focus 改 inset 2px 品牌内光环、按钮 inset 高光 + focus inset 白环），玻璃观感不再依赖会被裁的层
- 双主题截图反馈两处：①「待输入情况下橙色阴影很奇怪，不要跟随强调色」——focus-within 的描边/内环原用品牌色（该宿主主题品牌=橙色），改为中性：描边 `color-mix(label-primary 38%, border-l2)`、内环 `inset 0 0 0 1.5px label-primary 10%`；②「白色背景下搜索框左右半圆几乎不可见」——胶囊描边原被白 26% 混薄、填充仅 30% 透明，浅色底整体隐形；改回 border-l2 实描边 + 72% 半实填充（focus 82%），玻璃感靠 blur(18px)+inset 高光维持，两主题端头轮廓均清晰；后续反馈浅色下仍看不见左右边框——border-l2 token 在浅色主题本身接近白色，描边改为 `color-mix(label-primary 26%, border-l2)` 自适应中性色（浅色变灰、深色变亮）
- 「两侧圆弧上半下半不可见」（右端裁图像素图定位：弧线只剩中段竖线）：宿主把胶囊 div 的 border-radius 压到 ~20px（优先级高于我们类选择器 !important），而样式表 clip-path 999px 照常生效——小半径描边弧的上下半段落在大半径裁剪轮廓之外被裁掉，只剩中段。修复：胶囊与发送按钮 JSX 加 id（dsh-dw-fetch / dsh-dw-fetch-btn），CSS 增加 `#id { border-radius:999px/50% !important }` id 级规则压过宿主类级覆盖；半径与 clip 轮廓一致后裁断消失，effect 行内写回继续作为第三层保险
- id 级规则实测仍无变化 → 判定宿主覆盖是渲染器在节点创建时写的行内 !important（样式表任何权重都赢不了行内 important），级联路线终结。架构改为「轮廓与 border-radius 彻底解耦」：胶囊自身 border 移除（半截弧正是被 clip 裁掉的 border），新增外层 .dw-fetch-wrap（定宽 770、居中），用 `filter:drop-shadow(0 0 1px label-primary 34%)` 沿 clip-path 后的真实胶囊轮廓描出 1px 完整边线（drop-shadow 跟随裁剪后的像素，与被压小的 border-radius 无关），focus-within 提亮到 55%；胶囊填充形状继续由样式表 clip-path 保证。按钮维持 clip-path circle 正圆
- 面板细节调整：页首固定顶部，搜索框随剩余视口垂直居中（内容变长自动回落为常规排布）；移除「按 Enter 抓取」提示；反馈问题与作者署名页脚移入 ⚙ 弹窗底部；侧边栏与面板标题统一为 DeepWiki
- 测试 112 → 151：manage 9、api 13、panel 装配（hostile ctx 不影响四工具注册）7、client 沙箱冒烟 6（字典键对齐、slot 注册、页脚渲染）
- 速览技能与四工具行为无变化；发布暂不进行（本地验证版）

## 0.1.0 - 2026-11-20

- 首个版本：DeepWiki 只读消费四件套——`deepwiki_fetch`（抓取 + 落盘切页缓存，7 天新鲜期）、`deepwiki_page`（按页号/标题读取，超长自动分页续读）、`deepwiki_search`（缓存内多关键词 AND 检索）、`deepwiki_ask`（官方问答兜底，默认 90 秒超时不重试）。
- 配套 `deepwiki-brief` 技能：安装时自装到 `~/.dsh/skills/`，带托管标记随插件升级；固定七段中文速览模板 + 追问模式 + 未收录仓库话术。
- 缓存原子写入（临时目录换入 + 4 MB 体量保护 + `splitFailed` 整体单页兜底）；工具输出全部有界。
- 依赖 DeepWiki 官方 MCP（`mcp.deepwiki.com`），公开仓库免鉴权，纯只读。
- 配置无 UI，写在 profile 配置的 `deepwiki` 节：`dataDir` / `ttlDays` / `pageMaxChars` / `askTimeoutMs` / `skillsDir`。
- v1 无 Web 面板（缓存管理面板列入二期）。
