# 0.7.0 设计：本地摘录从「剪贴板」改成「本地 AI 提炼」

日期：2026-12-03 · 状态：已实现并合入工作区（待提交）
来源：m01432 用户验收意见 + m01499 五项裁决；实现见 lib/synthesize.js、lib/host-llm.js、lib/brief.js、lib/api.js、index.js、client.js。

## 1. 问题

0.6.x 的「本地摘录」是 `lib/brief.js` 的 buildBrief：纯字符串处理，无网络无模型。用户拿 Tencent/LoopForge 对比官方问答后的结论是「质量太低，没有可比性」，四点具体症状：

1. 一句话总结驴唇不对马嘴——讲的是模块架构，没讲解决什么问题（来源：index.json 里 Overview 页首段就是这样）。
2. 「核心理念」整段缺失——SECTION_MATCHERS 只按页标题正则匹配，而 DeepWiki 生成的页标题里没有 philosophy/design-rationale 类词。
3. 「快速上手」「架构一览」不完整——只取匹配页的首段 + 第一个代码块。
4. 「边界与坑」不知所云——匹配到了监控/部署页，摘录的不是限制。

根因不是「没翻译」，而是**摘录不是提炼**：把英文段落搬过来再译成中文，得到的仍是段落搬运，而不是判断。质量标杆是同目录 wiki.zh.md（官方问答产物）：说清解决什么问题、三条设计取舍、可复制的 start.sh 命令、四条真坑（默认监听所有网卡、Docker socket 不构成多租户边界、不附带模型额度、SOP 导出本地执行尚未实现）、末尾注明依据哪些页。

## 2. 用户裁决（决定了形态）

- 语义：顶部控件仍是两段；「本地摘录」= 读缓存 + 宿主模型提炼，界面语言是什么就写什么；模型不可用自动回退纯摘录并页顶说明，用户永远能看到内容。
- 策略：**不要一次把全部内容塞进上下文**，走「看目录 → 检索 → 总结」，缺了再补写，既保质量又省上下文。
- 配置：统一成一组本地 AI 键（aiProvider/aiModel/aiTimeoutMs），0.6 的 translate* 首次读取自动迁移，DeepL 只留给纯摘录回退路径。
- 质量闸门：分级——格式崩 → 更硬指令重试一次 → 仍崩才回退；缺段 → 补写；代码块/命令丢失 → 只拒绝该段并回填原文命令。
- 默认：aiProvider 默认 ai（宿主模型）；速览卡片底部要「依据：…」页名行。

## 3. 管线（lib/synthesize.js）

1. **规划**：只喂目录（`编号. 标题 [字符数]`），要回 JSON：每段读哪几页、搜哪些词（最多 3 个检索词）。解析器容忍 ``` 围栏、前后废话、重复页、未知页号、过短词；解析不出合法计划 → 降级启发式选料（标题正则 + Overview 首段），不直接回退英文。
2. **检索**：插件本地执行计划，不调模型。每段按词命中排段落（rankParagraphs），取页首段兜底，段预算 ≤6000、全篇 ≤40000，逐字保留原文代码块，材料带 `【页 n · 标题】` 出处（lib/search.js 复用）。
3. **成文**：一次调用按七段模板成文（双语契约）。
4. **缺段**：定向补检索 + 补写一次（parseBriefMarkdown 传 minHeads:1，因为补写只回一段）。
5. **代码保真闸门**：unverifiedFences 把模型写的每个代码围栏与材料原文比对（空白差异容忍），臆造命令 → 该段作废并回填摘录。
6. **本地兜底**：阅读路径段（s7）与一句话结论由本地拼装，不额外花模型；mergeWithExcerpt 只补空段并打 fromExcerpt:true。

调用 purpose 依次是 `deepwiki-brief-plan` / `-write` / `-rewrite` / `-patch`；规划阶段返回传输级 reason（llm-unavailable 等）立即早退，不再白跑后续调用。缓存命中时零调用。

## 4. 配置与迁移（读取时，不写回）

`normalizeSynthConfig(getConfig())` 是唯一迁移入口（index.js 与 api.js 共用）：显式合法 aiProvider 优先；否则 translateProvider `deepl-free→deepl` / `hosted→ai` / `auto→off`；两者都没有 → `ai`。model 取 aiModel ?? translateModel（trim 后过 `provider/model` 形状校验，否则 auto）；aiTimeoutMs 越界或非整数 → 90000。

**apply() 里绝不自动写回配置**：saveConfig 走宿主 configEditor，写配置会让宿主重启本插件，自动写回会形成重启回路（见 dsh-panel-plugin-rules）。

## 5. 缓存与响应

- `brief.local-ai.json`：`{fetchedAt, savedAt, lang, provider, sources, plan(key), brief}`，绑定 index.fetchedAt 与界面语言；重新抓取或换语言自动失效；force 跳过。
- `/brief` 的 source 新增 `local-ai` / `local-ai-cache`；0.6 的 `local` / `local-zh` / `local-cache` 保留（走「只翻译」时照用）。失败响应不带 sources 键，保证 0.6 的整包断言不变。
- 失败时页顶 note 带宿主返回的 `CODE: message`（synthNote 表驱动，统一尾缀「，已回退本地摘录」），截图即可定位。

## 6. 离线不变量

提炼只走宿主 `ctx.llm`（用户已配置的模型与凭证），插件自身不新增任何外部 HTTP 请求；唯一可能出网的是用户显式选择的 DeepL 只翻译路径。测试全离线：注入 fetchImpl + 临时缓存目录 + vm 假 React，259 用例。

## 7. 面板

- 速览页顶分段控件（官方问答 / 本地摘录）不变；BriefCard 正文前加来源行（provider/model），底部加「依据：Overview、Getting Started…」页名行（dw-brief-pages）。
- 加载文案按加工方式区分：briefLoadingKey(source, aiProvider) → 官方问答 / 正在提炼 / 正在翻译 / 正在摘录。
- 设置弹窗新增「本地摘录加工」：处理方式下拉（宿主模型提炼 / 只翻译 / 不加工）、提炼模型下拉（auto + 宿主模型列表）、超时整数。对旧服务端（无 aiProviders 探测字段）自动回落显示 0.6 的翻译下拉（client.js legacyTr）。
- 所有新增声明待在 factory 体内（bundle 顶层零词法声明）；localStorage 访问带 typeof+try/catch 守卫。

## 8. 与最初设计的差异（实现时发现）

- aiProvider 取值定为 `ai` / `deepl` / `off`（`off` 即 0.5.0 纯摘录，替代原设计里想另开的零调用开关）。
- 补写解析必须 minHeads:1，否则定向补写永远判不合格。
- 计划解析失败要区分「传输级失败」（早退）与「文本不像 JSON」（降级启发式继续）——原设计未区分，会浪费三次调用。
- 未选方案：模型自主工具循环（30–90 秒、依赖模型工具能力）、一次把选料全塞进上下文（用户否掉）、纯启发式一次调用（质量不够）。
