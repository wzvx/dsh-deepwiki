# Changelog

## 0.1.0 - 2026-11-20

- 首个版本：DeepWiki 只读消费四件套——`deepwiki_fetch`（抓取 + 落盘切页缓存，7 天新鲜期）、`deepwiki_page`（按页号/标题读取，超长自动分页续读）、`deepwiki_search`（缓存内多关键词 AND 检索）、`deepwiki_ask`（官方问答兜底，默认 90 秒超时不重试）。
- 配套 `deepwiki-brief` 技能：安装时自装到 `~/.dsh/skills/`，带托管标记随插件升级；固定七段中文速览模板 + 追问模式 + 未收录仓库话术。
- 缓存原子写入（临时目录换入 + 4 MB 体量保护 + `splitFailed` 整体单页兜底）；工具输出全部有界。
- 依赖 DeepWiki 官方 MCP（`mcp.deepwiki.com`），公开仓库免鉴权，纯只读。
- 配置无 UI，写在 profile 配置的 `deepwiki` 节：`dataDir` / `ttlDays` / `pageMaxChars` / `askTimeoutMs` / `skillsDir`。
- v1 无 Web 面板（缓存管理面板列入二期）。
