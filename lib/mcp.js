// DeepWiki MCP client: JSON-RPC 2.0 over HTTP with SSE-or-plain-JSON responses.
// The only place in dsh-deepwiki that touches the network in v1.

import { stripUpstreamFooter } from './text.js';

export const MCP_ENDPOINT = 'https://mcp.deepwiki.com/mcp';

const NOT_INDEXED_RE = /^Error fetching wiki/;
const REPO_NOT_FOUND_RE = /Repository not found/;

/**
 * MCP-layer error. `kind` drives caller behaviour:
 * - 'not-indexed': repo has no DeepWiki page (agent should tell the user to index it)
 * - 'transient':   retryable (HTTP >= 400, unparsable body, timeout, network failure)
 * - 'tool-error':  server-side tool/RPC failure that retrying will not fix
 */
export class McpError extends Error {
  constructor(kind, message) {
    super(message);
    this.name = 'McpError';
    this.kind = kind;
  }
}

function parseSseBody(body) {
  // SSE frames: concat every `data:` line, then parse the LAST one as JSON.
  const dataLines = [];
  for (const line of body.split(/\r?\n/)) {
    if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
  }
  if (dataLines.length === 0) return null;
  try {
    return JSON.parse(dataLines[dataLines.length - 1]);
  } catch {
    return null;
  }
}

function classifyRpcPayload(payload) {
  // Returns text on success; throws McpError per the classification rules.
  if (payload.error) {
    throw new McpError('tool-error', `MCP error ${payload.error.code ?? ''}: ${payload.error.message ?? 'unknown'}`.trim());
  }
  const result = payload.result;
  if (result && Array.isArray(result.content)) {
    const text = result.content.map((c) => c.text ?? '').join('\n');
    if (result.isError === true || NOT_INDEXED_RE.test(text)) {
      if (REPO_NOT_FOUND_RE.test(text)) {
        throw new McpError('not-indexed', text);
      }
      throw new McpError('tool-error', text);
    }
    return text;
  }
  throw new McpError('transient', `Unexpected MCP response shape: ${JSON.stringify(payload).slice(0, 200)}`);
}

/**
 * Extract the content text from a raw MCP response. Pure — no fetch.
 * @param {{ status: number, body: string }} res
 * @returns {string}
 * @throws {McpError}
 */
export function extractText({ status, body }) {
  if (status >= 400) {
    throw new McpError('transient', `HTTP ${status}: ${body.slice(0, 200)}`);
  }
  const trimmed = body.trim();
  let payload;
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      payload = JSON.parse(trimmed);
    } catch {
      payload = undefined;
    }
  }
  if (payload === undefined && /^event:|^(data:|id:|retry:)/m.test(body)) {
    payload = parseSseBody(body) ?? undefined;
  }
  if (payload === undefined) {
    // Not JSON and not SSE-parseable. Plain text may still be an error message
    // ("Error fetching wiki … Repository not found"); anything else is transient noise (HTML etc.).
    if (NOT_INDEXED_RE.test(trimmed)) {
      if (REPO_NOT_FOUND_RE.test(trimmed)) throw new McpError('not-indexed', trimmed);
      throw new McpError('tool-error', trimmed);
    }
    throw new McpError('transient', `Unparseable MCP body: ${trimmed.slice(0, 200)}`);
  }
  return classifyRpcPayload(payload);
}

/**
 * POST a tools/call JSON-RPC request and return the joined content text.
 * @param {string} name tool name
 * @param {object} args tool arguments
 * @param {{ timeoutMs?: number, fetchImpl?: typeof fetch }} [opts]
 */
export async function callTool(name, args, { timeoutMs = 30000, fetchImpl = globalThis.fetch } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try {
    response = await fetchImpl(MCP_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'User-Agent': 'dsh-deepwiki/0.1.0',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: Date.now(),
        method: 'tools/call',
        params: { name, arguments: args },
      }),
      signal: controller.signal,
    });
  } catch (err) {
    const reason = err?.name === 'AbortError' ? `timed out after ${timeoutMs}ms` : String(err?.message ?? err);
    throw new McpError('transient', `MCP request failed: ${reason}`);
  } finally {
    clearTimeout(timer);
  }

  let body;
  try {
    body = await response.text();
  } catch (err) {
    throw new McpError('transient', `MCP body read failed: ${String(err?.message ?? err)}`);
  }
  return extractText({ status: response.status, body });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * callTool with a single retry for transient failures only.
 * @param {string} name
 * @param {object} args
 * @param {{ retries?: number, delayMs?: number, timeoutMs?: number, fetchImpl?: typeof fetch }} [opts]
 */
export async function callToolWithRetry(
  name,
  args,
  { retries = 1, delayMs = 1500, ...callOpts } = {},
) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await callTool(name, args, callOpts);
    } catch (err) {
      if (err instanceof McpError && err.kind === 'transient' && attempt < retries) {
        await sleep(delayMs);
        continue;
      }
      throw err;
    }
  }
}

export const readStructure = (repo, opts) => callTool('read_wiki_structure', { repoName: repo }, opts);
export const readContents = (repo, opts) => callTool('read_wiki_contents', { repoName: repo }, opts);
// 上游问答会在正文末尾追一行「View this search on DeepWiki: https://deepwiki.com/search/<id>」。
// 那是上游会话的分享链接，对读者没意义：统一在取回处剥掉，速览、面板追问、deepwiki_ask 工具
// 三条消费路径都不用各自处理（速览另有老的磁盘缓存要清洗，所以 brief.js 里也会再过滤一次）。
export const askQuestion = async (repo, question, opts) =>
  stripUpstreamFooter(await callTool('ask_wiki_question', { repoName: repo, question }, opts));
