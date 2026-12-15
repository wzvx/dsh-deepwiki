# Ky 快速上手速览（sindresorhus/ky）

> 资料来源：DeepWiki 缓存（41 页 / 306,593 字符），内容仅取自本会话 deepwiki_fetch / deepwiki_page（p1、p2、p3、p11）/ deepwiki_search / deepwiki_ask 的返回结果。

## 一句话定位

Ky 是一个基于 Fetch API 的「小而优雅」的零依赖 HTTP 客户端，面向现代浏览器、Node.js、Bun、Deno，用极小体积换来比原生 `fetch` 舒适得多的开发体验。

## 它解决什么问题

`deepwiki_ask` 的原话总结：「Ky 是一个基于 Fetch API 的轻量 HTTP 客户端，简化请求调用，并提供重试、超时、JSON 处理和更友好的错误处理等功能。它主要解决原生 `fetch` 使用不够方便的问题。」

具体来说，原生 `fetch` 的痛点在 Ky 里都被抹平了（p3 特性矩阵）：

| 能力 | 原生 `fetch` | `ky` |
| :--- | :--- | :--- |
| 非 2xx 状态码 | 照常 resolve，需手动检查 `response.ok` | 自动抛 `HTTPError`（重定向之后判定） |
| JSON 请求/响应 | 手动 `JSON.stringify()` + `await .json()` | 内置 `json` 选项与 `.json()` 快捷方法 |
| 重试 | 自己实现 | 内置可配置自动重试 |
| 超时 | 手搭 `AbortController` | 内置 `timeout` / `totalTimeout` |
| 上传/下载进度 | 手动读流 | `onUploadProgress` / `onDownloadProgress` |
| Schema 校验 | 无 | 集成 Standard Schema（Zod、Valibot 等） |

## 核心概念与架构

- **入口与内核**（p1）：`source/index.ts` 导出由 `createInstance()` 创建的默认 `ky` 实例；请求逻辑集中在 `Ky` 类（`source/core/Ky.ts`），统一协调 hooks、fetch 调用、超时管理与重试循环。
- **ResponsePromise**（p3）：Ky 返回的特殊 Promise 包装器，可直接调用 `.json()` / `.text()` / `.blob()`，无需先 await 中间的 `Response` 对象。
- **请求生命周期**（p1 时序图）：`ky(input, options)` → `Ky.create()` → `init` / `beforeRequest` hooks → `fetch(request)` → `afterResponse` hooks → 成功返回 `ResponsePromise`；可重试错误走 `beforeRetry` 循环；终局错误走 `beforeError` 并抛 `HTTPError`。
- **实例体系**（p1/p2）：`ky.create()` 造带自定义默认值的新实例，`ky.extend()` 继承并合并已有实例配置（headers、searchParams、hooks 等深合并）。
- **类型体系**（p1/p11）：`Options`（用户面）→ `InternalOptions`（必填字段补全）→ `NormalizedOptions`（hooks 里只读），类型安全贯穿网络边界。
- **错误层级**（p17 检索命中）：`KyError`、`HTTPError`、`TimeoutError`、`NetworkError`、`ResponseSizeError`、`SchemaValidationError`、`ForceRetryError`、`NonError`；错误对象会捕获响应体（受大小限制）与上下文选项，便于调试。

## 5 分钟上手

```bash
npm install ky
```

ESM 导入（也可走 jsdelivr / unpkg / esm.sh CDN，如 `import ky from 'https://esm.sh/ky';`）：

```javascript
import ky from 'ky';

// 1) GET：一行拿数据（非 2xx 直接抛错）
const users = await ky.get('https://api.example.com/users').json();

// 2) POST JSON：自动序列化 + 设置 Content-Type: application/json
const newUser = await ky.post('https://api.example.com/users', {
  json: { name: 'Alice', email: 'alice@example.com' }
}).json();

// 3) 错误处理：HTTPError 带 response / request / options
import ky, { HTTPError } from 'ky';
try {
  await ky.get('https://api.example.com/data').json();
} catch (error) {
  if (error instanceof HTTPError) {
    console.log('Status:', error.response.status);
  }
}

// 4) 抽公共配置成实例
const api = ky.create({ prefix: 'https://api.example.com', headers: { Authorization: 'Bearer token123' } });
const data = await api.get('users').json(); // → GET https://api.example.com/users
```

TypeScript 下泛型默认是 `unknown` 而非 `any`：`const user = await ky.get<User>('/api/user').json();` 或 `.json<User>()`。

## 典型用法

- **方法快捷方式**（p1/p2）：`ky.get()` / `ky.post()` / `ky.put()` / `ky.patch()` / `ky.head()` / `ky.delete()` / `ky.query()`，内部自动设置 `options.method`。
- **请求头**：普通对象或 `Headers` 实例均可；实例与请求级 headers 自动合并（值传 `undefined` 可删除某项）。
- **查询参数**（p2）：`searchParams` 支持对象、`URLSearchParams`、键值对数组（重复键场景）三种写法，并与 URL 上已有参数合并。
- **超时与取消**（p11/p17）：默认 `timeout: 10000` ms，传 `false` 关闭；`signal` 可传 `AbortSignal`，多个 signal 经 `AbortSignal.any()` 合并。
- **自动重试**（p11/p17）：默认按状态码/方法/网络或超时失败重试，指数退避加抖动；可解析 `Retry-After` 与 `RateLimit-Reset` 头（`source/core/retry-timing.ts`）；还能用 `ky.retry()` 在 `afterResponse` 中强制重试。
- **进度跟踪**：`onDownloadProgress` / `onUploadProgress` 回调，`Progress` 含 `percent`、`transferredBytes`、`totalBytes`。
- **Schema 校验**（p1）：`.json()` 可配合 Standard Schema 兼容校验器（Zod、Valibot 等）做响应校验。

## 配置项与扩展点

配置可在三个层级给出：实例默认值（`create`/`extend`）、单次请求选项、二者合并结果。选项按 `validateAndMerge` → `deepMerge` → `NormalizedOptions` 流程归一化（p11）。

**常用选项速查**（p11）：

| 选项 | 类型 / 默认值 | 说明 |
| :--- | :--- | :--- |
| `method` | `'get'` | 标准方法名自动大写 |
| `headers` | `{}` | 增量合并，`undefined` 删除 |
| `body` | `undefined` | 不能用于 GET/HEAD；被 `json` 覆盖 |
| `signal` | `undefined` | 多 signal 用 `AbortSignal.any()` 合并 |
| `json` | `undefined` | 覆盖 `body`，双方都是对象时深合并 |
| `searchParams` | `undefined` | string / Record / URLSearchParams / 数组 |
| `baseUrl`、`prefix` | `undefined` | 基础 URL / 挂载前缀（`prefix` 原名 `prefixUrl`，见 p1） |
| `retry` | `RetryOptions \| number` | 数字即 `limit`；默认 `limit: 2`、methods `['get','put','head','delete','options','trace']`、statusCodes `[408,413,429,500,502,503,504]`、delay ≈ `0.3 * 2^(attempt-1) * 1000` ms |
| `timeout` | `10000` | 毫秒，`false` 禁用 |
| `hooks` | `{}` | 见下 |
| `context` | `{}` | 传给 hooks 的用户数据，浅合并 |
| `parseJson` / `stringifyJson` | — | 自定义 JSON 序列化/反序列化 |

**扩展点——生命周期 hooks**（p1/p11）：`init`（可改写选项、清除继承的 `body`/`credentials`）、`beforeRequest`、`afterResponse`、`beforeRetry`、`beforeError`；合并时数组拼接，`undefined` 清空。此外还可整体替换为自定义 fetch 实现（p31 目录）、自定义 `ky.retry()` 强制重试。

## 边界与取舍

- **零依赖 + ESM-only**（p3）：完全依赖标准 Web 平台 API（`fetch`、`AbortController`、`URL`、`Response` 等），不打包 polyfill；换来的代价是只面向现代运行时，包以 ES module 分发。
- **不替换 fetch**（p3）：Ky 定位是给 `fetch` 包一层、消除样板代码，而不是发明私有网络层；没有 fetch 兜底等「大而全」承诺。
- **错误语义反转**（p3）：非 2xx（重定向之后）直接抛 `HTTPError`，从 `fetch` 迁移的代码要习惯「不再需要手动检查 `response.ok`」。
- **严格的参数校验**（p3）：除 `signal`（为 `RequestInit` 兼容保留）外，任何地方都不接受 `null`——传 `null` 视为开发者错误并抛出点名选项的异常，而不是静默回退；缺省一律用 `undefined` 表示（还可显式清除继承值）。
- **类型安全优先**（p3/p1）：泛型响应默认 `unknown` 而非 `any`，强制调用方处理数据形状。
- **体积上限保护**（p1/p24）：响应体大小有上限（`ResponseSizeError`），错误对象捕获响应体也受此限制。
