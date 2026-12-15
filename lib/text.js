// lib/text.js — 上游 DeepWiki 回答的文本清洗（零依赖，供 mcp.js / brief.js 共用）。

// DeepWiki 问答会在正文末尾追一行
//   View this search on DeepWiki: https://deepwiki.com/search/<id>
// 那是上游会话的分享链接，对读者没有意义，还会在速览/追问末尾留下一条孤零零的外链。
// 按行判定而不是整行正则：上游这行会出现多种装饰（加粗、markdown 链接、尖括号、blockquote），
// 逐行只要有这行文案 + search 链接就丢掉，既覆盖所有变体，也不会误删正文里对 search 链接的引用。
const isUpstreamFooterLine = (line) =>
  /view this search on deepwiki/i.test(line) && /https?:\/\/deepwiki\.com\/search\//i.test(line);

/**
 * 去掉上游追加的分享页脚（可多次出现）。没有命中时原样返回，避免无谓改写。
 * @param {string} markdown
 * @returns {string}
 */
export function stripUpstreamFooter(markdown) {
  const src = String(markdown ?? '');
  const lines = src.replace(/\r\n/g, '\n').split('\n');
  const kept = lines.filter((line) => !isUpstreamFooterLine(line));
  if (kept.length === lines.length) return src;
  return kept.join('\n').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
