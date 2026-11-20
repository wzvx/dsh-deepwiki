---
name: deepwiki-brief
description: 用 DeepWiki 缓存给任意 GitHub 仓库写中文「速览」文档并做追问。当用户说「速览 / 上手 / 值不值得用 / 帮我看看 <owner>/<repo> 这个仓库 / deepwiki」时使用。工具：deepwiki_fetch / deepwiki_page / deepwiki_search / deepwiki_ask。
---

# deepwiki-brief：仓库速览与追问

本技能由 dsh-deepwiki 插件托管安装，配合插件注册的四个工具使用：
`deepwiki_fetch`（拉取整站 wiki 入缓存）、`deepwiki_page`（按页精读）、
`deepwiki_search`（跨页关键词检索）、`deepwiki_ask`（官方问答，仅兜底）。

## 一、速览工作流（写文档的固定流程）

1. **确认仓库格式**：必须是 `owner/repo`（如 `vitejs/vite`）。用户只给名字时先问全或搜索确认。
2. **拉取**：调用 `deepwiki_fetch`。返回目录树（页号 + 标题）。若报未收录，跳到第四节话术。
3. **选页**：从目录树挑 **4~7 页**，优先级：Overview → Quick Start → 核心概念类页 → 架构类页。
   宁少勿多；不确定某页价值就不选，后面靠 search 补。
4. **逐页精读**：对选中页依次调用 `deepwiki_page`。**进上下文的原文总预算 ≤ ~60KB**：
   每页先用默认截断读，超预算的长页只读开头或换 offset 续读关键段；读完一页再读下一页。
5. **成文**：严格按第二节七段模板，在当前工作区写文件 `deepwiki-<owner>-<repo>.md`
   （`/` 换成 `-`，如 `deepwiki-vitejs-vite.md`），内容用中文（跟随会话语言）。
6. **交付**：用 present 展示该文件，并在回复里给出「值不值得用」的一句话结论。

## 二、七段模板（标题固定，内容随项目）

文档正文必须依次包含以下七段，标题原样使用：

### 1. 一句话定位 + 它解决什么问题
开头即给出「值不值得用」的判断，不绕弯。

### 2. 核心理念 / 为什么这么设计
与同类方案对比，说明设计取舍。

### 3. 快速上手：安装 + 最小可运行示例
代码保留英文 API，示例力求能跑。

### 4. 核心概念与 API 地图
表格形式：概念 → 含义 → 出处页。

### 5. 架构一览
最多一张 mermaid 图或文字图，不堆砌。

### 6. 边界与坑：不适用场景、易错点
明确说出什么时候不该用它。

### 7. 深入阅读路径
指向本 wiki 的具体页名，每页一句话导读。

## 三、追问模式（速览之后用户继续提问）

回答顺序固定：

1. `deepwiki_search` 用 1~3 个关键词定位命中页（跨全部缓存页，带行号和上下文片段）。
2. 对最相关的 1~2 页调用 `deepwiki_page` 精读相关段落。
3. 中文作答，**引用出处页标题**（如「见 wiki 页 “Configuration”」）。
4. `deepwiki_ask` 仅作兜底/交叉验证：本地 search 无命中、或问题需要跨页综合推理时才用；
   它走网络且较慢，答案仍要尽量用 search/page 核实后再给出。

缓存里没有该仓库时，任何 page/search 前先 `deepwiki_fetch`。

## 四、未收录仓库的话术

fetch 报 `Repository not found` / 未收录时，不要裸报错，照此指引：

> 这个仓库还没有被 DeepWiki 索引。请到 https://deepwiki.com/<owner>/<repo> 触发一次索引
> （通常几分钟），索引完成后回来让我重新 `deepwiki_fetch` 即可。
> 在此期间我可以先直接读仓库 README 给你一个粗略版本，需要吗？

## 五、其他约定

- 输出语言跟随会话语言，默认中文。
- 速览文档只写进当前工作区一个文件，重复速览同一仓库时覆盖同名文件。
- 原文预算是硬约束：宁可少读一页，也不要把整站 wiki 灌进上下文。

<!-- dsh-deepwiki-managed:0.1.0 -->
