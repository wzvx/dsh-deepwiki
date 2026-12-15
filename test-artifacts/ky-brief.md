# ky 速览（sindresorhus/ky）

> 资料来源：DeepWiki 本地缓存（41 页，约 306K 字符），精读了 Overview、Quick Start、Comparison and Design Philosophy、Architecture、Advanced Features、Error Handling、Retry Mechanism 七页。

## 1. 一句话定位 + 它解决什么问题

**ky 是 sindresorhus 出品的极简 HTTP 客户端：包在原生 fetch 外面，把 retry / timeout / JSON / 非 2xx 自动抛错这些样板活全包了，零依赖、体积小到可以忽略。** 值不值得用：**值得**——只要你的目标运行时是现代浏览器 / Node / Bun / Deno，需要比裸 fetch 顺手但不想引入 axios 这种重型库，ky 基本是当前最优解；它的核心卖点就是"fetch 的 ergonomics 补丁"，而不是一个全新的网络层。

## 2. 核心理念 / 为什么这么设计

与同类方案的取舍（见 wiki 页 "Comparison and Design Philosophy"）：

- **不重造网络层，只包装 fetch**。axios 自带 XHR/adaptor 体系，got 有自己的连接管理；ky 直接调 `fetch()`，因此零依赖、体积小、行为可预测，代价是能力上限受 fetch 规范约束（例如上传进度要靠流包装模拟）。
- **ESM-only + tree-shaking 友好**。只发 ES 模块，打包器容易摇树，产物极小。
- **严格的参数校验哲学**。项目约定 `null` 不被接受（仅 `signal` 为兼容 `RequestInit` 例外），传 `null` 直接抛错点名该选项，而不是静默当 `undefined`——宁可开发者报错也不掩盖错误输入。
- **类型安全第一**。`.json<T>()` 等泛型默认 `unknown` 而非 `any`，强制调用方显式声明响应类型。
- **ResponsePromise 模式**：请求返回的不是普通 `Response`，而是一个带 `.json()/.text()/.blob()` 快捷方法的 Promise 包装，省掉"先 await response 再 await response.json()"两步。

对比裸 fetch：非 2xx 自动抛 `HTTPError`（fetch 默认 resolve）、内置重试/超时/进度/schema 校验（Standard Schema，Zod、Valibot 可用），这些 fetch 全要手写。

## 3. 快速上手：安装 + 最小可运行示例

```bash
npm install ky
```

```javascript
import ky from 'ky';

// GET：一行拿到 JSON（非 2xx 或空 body 会抛 HTTPError）
const users = await ky.get('https://api.example.com/users').json();

// POST JSON：自动 stringify + 设置 Content-Type/Accept
const newUser = await ky.post('https://api.example.com/users', {
  json: { name: 'Alice', email: 'alice@example.com' }
}).json();

// 带错误处理
import ky, { HTTPError } from 'ky';
try {
  const data = await ky.get('https://api.example.com/data').json();
} catch (error) {
  if (error instanceof HTTPError) {
    console.log('Status:', error.response.status);
    console.log('Body:', error.data); // 响应体已被自动预解析进 error.data
  }
}

// 复用实例：ky.create 定基础配置，ky.extend 继承并合并
const api = ky.create({ prefixUrl: 'https://api.example.com', headers: { Authorization: 'Bearer token123' } });
const usersApi = api.extend({ prefixUrl: 'https://api.example.com/users' });
const list = await usersApi.get('', { searchParams: { role: 'admin', limit: 10 } }).json();
```

TypeScript 泛型：`await ky.get<User>('/api/user').json()` 或 `.json<User>()`。CDN：`import ky from 'https://esm.sh/ky'`（jsdelivr/unpkg 亦可）。方法快捷键：`get/post/put/patch/head/delete/query`。

## 4. 核心概念与 API 地图

| 概念 | 含义 | 出处页 |
|------|------|--------|
| `ky(input, options)` / 快捷键 | 入口函数 + `ky.get()` 等方法糖，内部都走 `Ky.create()` | Overview / Quick Start |
| `ResponsePromise` | 返回体包装，直接挂 `.json()/.text()/.blob()` 快捷方法 | Comparison and Design Philosophy |
| `HTTPError` / `KyError` 家族 | 非 2xx 自动抛出；`TimeoutError`、`NetworkError`、`ResponseSizeError`、`SchemaValidationError` 等同源；另有 `isHTTPError()` 等跨 realm 类型守卫 | Error Handling |
| `error.data` | 抛 HTTPError 前自动预解析响应体（JSON/text），body 已消费，别再调 `.response.json()` | Error Handling |
| `retry` 选项 | 指数退避 + jitter 自动重试；默认 limit=2、状态码 [408,413,429,500,502,503,504] | Retry Mechanism |
| hooks 五件套 | `init` / `beforeRequest` / `afterResponse` / `beforeRetry` / `beforeError` 生命周期拦截 | Advanced Features / Hook System |
| `timeout` vs `totalTimeout` | 单次尝试超时 vs 整个重试流程总时限 | Timeout and Cancellation |
| `ky.create()` / `ky.extend()` | 新建实例 / 继承合并配置（headers、searchParams、hooks 深合并） | Instance Management |
| `prefixUrl`（新称 `prefix`） | 挂载 base endpoint | Quick Start / Overview |
| `searchParams` | 对象 / URLSearchParams / 二元组数组三种写法 | Quick Start |
| `throwHttpErrors` | true（默认）/ false / `(status)=>boolean` 谓词，控制是否抛错 | Error Handling |
| `maxResponseSize` | 响应体字节上限，超限断流抛 `ResponseSizeError` | Response Size Limits |
| Standard Schema 校验 | 接 Zod/Valibot 校验响应，失败抛 `SchemaValidationError` | Schema Validation |
| `onUploadProgress` / `onDownloadProgress` | 流式进度回调 | Progress Tracking |

## 5. 架构一览

分层很薄，就三层（wiki 页 "Architecture"）：

```mermaid
graph TB
    subgraph "Public API (source/index.ts)"
        ky["ky 默认实例"] --> createInstance["createInstance()"]
        methods["ky.get/post/..."] --> createInstance
        inst["ky.create/extend"] --> merge["validateAndMerge() (utils/merge.ts)"]
    end
    subgraph "Core Engine (source/core/Ky.ts)"
        KyClass["class Ky：hooks 执行 + #fetch() + #retry() 循环 + 超时管理"]
    end
    createInstance --> KyClass
    merge --> KyClass
    KyClass --> resp["ResponsePromise (types/)"]
```

一次请求的路径：用户调用 → `validateAndMerge` 归并选项 → `new Ky()` → init/beforeRequest hooks → 原生 `fetch()`（套 timeout 与 AbortController）→ afterResponse hooks → 状态检查：2xx 返回 ResponsePromise；可重试错误走 beforeRetry 循环；终局错误经 beforeError 抛 `HTTPError`。

## 6. 边界与坑：不适用场景、易错点

- **别用于需要老运行时兼容的项目**：ESM-only，无 CommonJS 构建；只面向现代浏览器 / Node / Bun / Deno。
- **别期待 axios 级拦截器生态**：ky 只有五个 hook，复杂中间件链（如统一鉴权重试 + 队列）要靠自己的组合。
- **`error.response.json()` 会失败**：抛 `HTTPError` 前 body 已被消费进 `error.data`，读错误详情用 `error.data`，这是最常见的坑（Error Handling 页明确写了）。
- **快捷键绕过 `throwHttpErrors:false`**：即使设了 `throwHttpErrors: false`，`.json()` 这类快捷方法在非 2xx 时仍会抛 `HTTPError`；想拿 4xx/5xx 响应体就 await 原始 Response。
- **重试默认不含 POST**：`retry.methods` 默认只有幂等方法（get/put/head/delete/options/trace/query），POST/PATCH 失败不自动重试，需要自己加。
- **重试读取 body 有护栏**：填充 `error.data` 受 timeout（关则 10s）、剩余 totalTimeout、10 MiB body 上限约束；期间超预算会改抛 `TimeoutError`/`ResponseSizeError` 而非 `HTTPError`。
- **网络错误语义细分**：连接中断发生在 `.json()` 读 body 阶段时包成 `NetworkError` 但**不再重试**（响应头已收到）。
- **`null` 一律报错**：任何选项传 `null`（除 `signal`）直接抛错，从别的库迁移时注意。

## 7. 深入阅读路径

本 wiki（41 页）里建议按此顺序精读：

- **"Overview"** — 特性总表 + 安装分发方式，5 分钟建立全貌。
- **"Quick Start"** — GET/POST/headers/searchParams/实例/TS 泛型的可复制示例。
- **"Comparison and Design Philosophy"** — 与 fetch 的特性矩阵、null 校验与 ESM-only 取舍。
- **"Architecture" + "Core Components"** — index.ts / Ky 类 / utils 的分层与职责。
- **"Request Lifecycle"** — 单次请求穿过 hooks、fetch、retry、清理的完整时序。
- **"Retry Mechanism" + "Retry Timing and Rate Limit Headers"** — retry 选项表、退避公式、Retry-After/RateLimit-Reset 解析。
- **"Error Handling"** — 错误家族图、类型守卫、`error.data` 机制、`throwHttpErrors`。
- **"Hook System" / "Timeout and Cancellation" / "Progress Tracking"** — 进阶三件套，按需查阅。
