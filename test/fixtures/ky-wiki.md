# Page: Overview

# Overview

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [license](license)
- [readme.md](readme.md)
- [source/index.ts](source/index.ts)
- [source/types/hooks.ts](source/types/hooks.ts)
- [test/context.ts](test/context.ts)

</details>



Ky is a tiny and elegant HTTP client library built on the [Fetch API](https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API) `[readme.md:12-12]()`. It provides a simplified interface with enhanced features while maintaining zero dependencies and a small footprint `[readme.md:17-19]()`.

As a parent overview page, this document introduces the core concepts, architecture, and features of Ky. For immediate usage examples, see [Quick Start](#1.1). For details on design constraints, ESM-only distribution, and how Ky compares to native `fetch`, see [Comparison and Design Philosophy](#1.2).

**Target Runtimes:**
- Modern browsers (Chrome, Firefox, Safari) `[readme.md:17-17]()`
- Node.js `[readme.md:17-17]()`
- Bun and Deno `[readme.md:17-17]()`

Sources: `[readme.md:12-19]()`

## Installation

```bash
npm install ky
```
`[readme.md:38-40]()`

The package is distributed as an ES module. Import it using:

```javascript
import ky from 'ky';
```
`[readme.md:53-54]()`

**CDN Options:**
- [jsdelivr](https://cdn.jsdelivr.net/npm/ky/+esm) `[readme.md:47-47]()`
- [unpkg](https://unpkg.com/ky) `[readme.md:48-48]()`
- [esm.sh](https://esm.sh/ky) `[readme.md:49-49]()`

For Deno or script tags using ES modules, import from a CDN URL:
```javascript
import ky from 'https://esm.sh/ky';
```
`[readme.md:88-88]()`

Sources: `[readme.md:38-50]`, `[readme.md:87-89]`

## Key Features

Ky enhances the native `fetch` API with a cleaner developer experience and robust defaults:

| Feature | Description |
|---------|-------------|
| **Method Shortcuts** | Convenience methods: `ky.get()`, `ky.post()`, `ky.put()`, `ky.patch()`, `ky.head()`, `ky.delete()`, `ky.query()` `[readme.md:150-156]()` |
| **Error Handling** | Non-2xx status codes automatically throw an `HTTPError` `[readme.md:25-25]()` |
| **Retry Logic** | Automatic retries with exponential backoff and jitter `[readme.md:26-26]()` |
| **JSON Support** | Built-in `json` option for serialization and automatic generic parsing via `.json()` `[readme.md:27-27]`, `[readme.md:111-124]()` |
| **Timeout Support** | Built-in timeout handling via `AbortController` `[readme.md:28-28]()` |
| **Progress Tracking** | `onUploadProgress` and `onDownloadProgress` callbacks `[readme.md:29-29]()` |
| **Base URL** | `prefix` (formerly `prefixUrl`) option for mounting clients to a base endpoint `[readme.md:30-30]`, `[readme.md:168-168]()` |
| **Instances** | Reusable clients created via `ky.create()` and `ky.extend()` `[readme.md:31-31]`, `[source/index.ts:33-50]()` |
| **Hooks** | Lifecycle hooks (`init`, `beforeRequest`, `afterResponse`, `beforeRetry`, `beforeError`) `[readme.md:32-32]`, `[source/types/hooks.ts:30-111]()` |
| **Validation** | Response validation using [Standard Schema](https://standardschema.dev) compatible validators (Zod, Valibot, etc.) `[readme.md:33-33]`, `[readme.md:126-142]()` |

Sources: `[readme.md:21-35]`, `[readme.md:150-156]`, `[source/index.ts:33-50]`, `[source/types/hooks.ts:30-111]`

## Core Architecture

The entry point `[source/index.ts:1-60]()` exports a default `ky` instance created by `createInstance()` `[source/index.ts:33-56]()`. This factory attaches HTTP method shortcuts that internally invoke `Ky.create()` `[source/index.ts:17-31]()`. The underlying request logic resides in the `Ky` class `[source/core/Ky.ts]`, which coordinates hook execution, fetching, timeout management, and the retry loop.

```mermaid
graph TB
    subgraph "PublicAPI["source/index.ts"]"
        DefaultInstance["ky"]
        HTTPMethods["ky.get / ky.post / ky.put"]
        InstanceMethods["ky.create / ky.extend"]
    end
    
    subgraph "CoreEngine["source/core/Ky.ts"]"
        KyClass["class Ky"]
        KyCreate["Ky.create"]
    end
    
    subgraph "Utilities["source/utils/merge.ts"]"
        Merge["validateAndMerge"]
    end
    
    DefaultInstance --> KyCreate
    HTTPMethods --> KyCreate
    InstanceMethods --> Merge
    KyCreate --> KyClass
```
Sources: `[source/index.ts:1-60]`, `[source/utils/merge.ts:1-15]`

## Request Lifecycle

Requests flow through a structured series of hooks, execution phases, and error handlers.

```mermaid
sequenceDiagram
    participant User
    participant API["ky (source/index.ts)"]
    participant Ky["Ky class (source/core/Ky.ts)"]
    participant Hooks["Hook System"]
    participant Fetch["fetch()"]
    
    User->>API: "ky(input, options)"
    API->>Ky: "Ky.create()"
    Ky->>Hooks: "init & beforeRequest hooks"
    Ky->>Fetch: "fetch(request)"
    Fetch-->>Ky: "Response"
    Ky->>Hooks: "afterResponse hooks"
    alt "Success (2xx)"
        Hooks-->>User: "ResponsePromise"
    else "Retryable Error"
        Ky->>Hooks: "beforeRetry hooks"
    else "Terminal Error"
        Ky->>Hooks: "beforeError hooks"
        Hooks-->>User: "throw HTTPError"
    end
```
Sources: `[source/index.ts:17-31]`, `[source/types/hooks.ts:30-111]`

## Type System

Ky provides strict TypeScript typings that flow from request options down to response body shortcuts. For example, generic parameters passed to `.json<T>()` enforce type safety across the network boundary `[readme.md:111-124]()`.

```mermaid
graph LR
    Options["Options"] --> NormalizedOptions["NormalizedOptions"]
    NormalizedOptions --> KyRequest["KyRequest"]
    KyRequest --> KyResponse["KyResponse"]
    KyResponse --> ResponsePromise["ResponsePromise<T>"]
```
Sources: `[readme.md:111-124]`, `[source/index.ts:62-95]`

## Instance Management

Custom client instances can be configured using `ky.create()` and extended using `ky.extend()` `[source/index.ts:42-50]()`. Instance defaults inherit and deep-merge options such as headers, search parameters, and hooks.

Sources: `[source/index.ts:33-56]`, `[test/context.ts:63-95]`

---

# Page: Quick Start

# Quick Start

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [readme.md](readme.md)
- [test/main.ts](test/main.ts)

</details>



This guide provides practical examples to get you started with Ky immediately. It covers the most common usage patterns including making requests, handling JSON, configuring headers, and creating custom instances.

For a comprehensive introduction to Ky's features and design philosophy, see [Overview](). For detailed API documentation, see [Making Requests](). For advanced features like hooks and retry logic, see [Advanced Features]().

## Installation

Install Ky using npm:

```bash
npm install ky
```

Or import directly from a CDN:

```javascript
import ky from 'https://esm.sh/ky';
```

Sources: [readme.md:38-40](), [readme.md:47-49]()

## Basic Request Flow

The following diagram shows how a simple request flows through Ky's core components:

```mermaid
graph LR
    User["User Code"] --> kyFunc["ky(input, options)"]
    User --> kyGet["ky.get(url)"]
    User --> kyPost["ky.post(url, options)"]
    
    kyFunc --> KyCreate["createInstance(defaultOptions)"]
    kyGet --> KyCreate
    kyPost --> KyCreate
    
    KyCreate --> KyInstance["new Ky()"]
    KyInstance --> fetchMethod["#fetch() method"]
    fetchMethod --> ResponsePromise["ResponsePromise"]
    
    ResponsePromise --> json[".json()"]
    ResponsePromise --> text[".text()"]
    ResponsePromise --> blob[".blob()"]
```

**Basic Request Flow**: User calls `ky()` or a method shortcut → `createInstance()` initializes options [source/core/Ky.ts:54-100]() → a `Ky` class instance is instantiated [source/core/Ky.ts:54-100]() → the request is executed via the private `#fetch()` method [source/core/Ky.ts:111-133]() → a `ResponsePromise` is returned, providing body parsing methods [source/core/ResponsePromise.ts:13-34]().

Sources: [source/core/Ky.ts:54-133](), [source/core/ResponsePromise.ts:13-34]()

## Making Simple Requests

### GET Request

The simplest way to make a GET request:

```javascript
import ky from 'ky';

// Basic GET request
const response = await ky.get('https://api.example.com/users');
const users = await response.json();

// Or use the shortcut method for a one-liner
const users = await ky.get('https://api.example.com/users').json();
```

The `ResponsePromise` returned by Ky includes all standard `Response` methods plus convenient shortcuts for parsing the body. Unlike standard `fetch`, `.json()` will throw an `HTTPError` if the response status is not 2xx or if the body is empty [readme.md:97-98]().

Sources: [readme.md:103-109](), [test/main.ts:111-118]()

### POST Request with JSON

Sending JSON data is streamlined with the `json` option:

```javascript
import ky from 'ky';

// POST with JSON body
const newUser = await ky.post('https://api.example.com/users', {
  json: {
    name: 'Alice',
    email: 'alice@example.com'
  }
}).json();
```

The `json` option automatically:
- Serializes the object using `JSON.stringify()` [readme.md:189]()
- Sets the `Content-Type: application/json` header [readme.md:191]()
- Sets the `Accept: application/json` header when using `.json()` [readme.md:97]()

Sources: [readme.md:53-60](), [readme.md:185-192](), [test/main.ts:188-204]()

## HTTP Method Shortcuts

Ky provides convenience methods for standard HTTP methods:

| Method | Usage | Internal Logic |
|--------|-------|---------|
| `ky.get(url, options?)` | `ky.get()` | Sets `method: 'get'` [readme.md:150]() |
| `ky.post(url, options?)` | `ky.post()` | Sets `method: 'post'` [readme.md:151]() |
| `ky.put(url, options?)` | `ky.put()` | Sets `method: 'put'` [readme.md:152]() |
| `ky.patch(url, options?)` | `ky.patch()` | Sets `method: 'patch'` [readme.md:153]() |
| `ky.head(url, options?)` | `ky.head()` | Sets `method: 'head'` [readme.md:154]() |
| `ky.delete(url, options?)` | `ky.delete()` | Sets `method: 'delete'` [readme.md:155]() |
| `ky.query(url, options?)` | `ky.query()` | Sets `method: 'query'` [readme.md:156]() |

Each method automatically sets `options.method` and passes it to the core request handler [readme.md:158]().

Sources: [readme.md:150-158](), [test/main.ts:111-186]()

## Request Configuration Patterns

The following diagram shows the relationship between configuration options and request execution:

```mermaid
graph TB
    Options["Options Object"] --> headers["headers"]
    Options --> json["json"]
    Options --> searchParams["searchParams"]
    Options --> timeout["timeout"]
    Options --> retry["retry"]
    
    headers --> mergeHeaders["mergeHeaders()"]
    json --> KyBody["#fetch() Body Handling"]
    searchParams --> addSearchParams["addSearchParams()"]
    timeout --> AbortController["AbortController"]
    retry --> retryLogic["#retry() method"]
    
    mergeHeaders --> KyInstance["Ky Instance"]
    addSearchParams --> KyInstance
    
    KyInstance --> fetchCall["window.fetch()"]
    AbortController --> fetchCall
    retryLogic --> fetchCall
```

**Configuration Flow**: Options are processed through specialized merge functions [source/utils/merge.ts]() → converted to standard `Request` and `URL` objects within the `Ky` class → passed to `fetch()` with timeout and retry logic applied [source/core/Ky.ts:111-133]().

Sources: [source/core/Ky.ts:111-133]()

## Working with Headers

Custom headers can be specified as an object or `Headers` instance:

```javascript
import ky from 'ky';

// Using plain object
const data = await ky.get('https://api.example.com/data', {
  headers: {
    'Authorization': 'Bearer token123',
    'X-Custom-Header': 'value'
  }
}).json();

// Using Headers instance
const headers = new Headers({
  'Authorization': 'Bearer token123'
});

const data = await ky.get('https://api.example.com/data', {
  headers
}).json();
```

Headers are automatically merged when using instances:

```javascript
// Base instance with auth header
const api = ky.create({
  headers: {
    'Authorization': 'Bearer token123'
  }
});

// Additional headers are merged
const data = await api.get('https://api.example.com/data', {
  headers: {
    'X-Request-ID': 'abc-123'
  }
}).json();
// Request includes both Authorization and X-Request-ID headers
```

Sources: [readme.md:191](), [test/main.ts:75-99]()

## Search Parameters

The `searchParams` option provides a flexible way to add query parameters:

```javascript
import ky from 'ky';

// Using object notation
await ky.get('https://api.example.com/users', {
  searchParams: {
    role: 'admin',
    status: 'active',
    limit: 10
  }
});
// → https://api.example.com/users?role=admin&status=active&limit=10

// Using URLSearchParams
await ky.get('https://api.example.com/users', {
  searchParams: new URLSearchParams({ role: 'admin' })
});

// Using array format (useful for duplicate keys)
await ky.get('https://api.example.com/users', {
  searchParams: [
    ['role', 'admin'],
    ['role', 'user']
  ]
});
```

Sources: [readme.md:210-213]()

## Error Handling

Ky throws an `HTTPError` for non-2xx status codes (after redirects) [readme.md:25]().

```javascript
import ky, { HTTPError } from 'ky';

try {
  const data = await ky.get('https://api.example.com/data').json();
} catch (error) {
  if (error instanceof HTTPError) {
    // Access the response that caused the error
    console.log('Status:', error.response.status);
    const errorBody = await error.response.json();
    console.log('Error details:', errorBody);
  }
}
```

The `HTTPError` instance includes the `response`, the original `request`, and the `options` used.

Sources: [readme.md:25]()

## Instance Management

### Creating Instances with `ky.create()`

Create a new instance with custom defaults:

```javascript
import ky from 'ky';

const api = ky.create({
  prefixUrl: 'https://api.example.com',
  headers: {
    'Authorization': 'Bearer token123'
  }
});

// All requests use these defaults
const users = await api.get('users').json();
// → GET https://api.example.com/users
```

### Extending Instances with `ky.extend()`

```mermaid
graph TB
    DefaultKy["ky (default instance)"]
    
    DefaultKy -->|".create()"| BaseAPI["Base API Instance<br/>prefixUrl: '/api'"]
    BaseAPI -->|".extend()"| UsersAPI["Users API Instance<br/>prefixUrl: '/api/users'"]
    
    UsersAPI -->|"Inherits"| BaseAPI
```

Extend an existing instance to inherit and merge its configuration:

```javascript
const api = ky.create({ prefixUrl: 'https://api.example.com' });

const usersApi = api.extend({
  prefixUrl: 'https://api.example.com/users' // Overrides
});
```

Sources: [test/main.ts:75-99]()

## TypeScript Support

Ky supports generics for JSON responses, defaulting to `unknown` instead of `any` [readme.md:34]():

```ts
import ky from 'ky';

interface User {
	name: string;
}

// Typed as User
const user = await ky.get<User>('/api/user').json();

// Or on the .json() method directly
const user2 = await ky.get('/api/user').json<User>();
```

Sources: [readme.md:34](), [readme.md:113-124]()

---

# Page: Comparison and Design Philosophy

# Comparison and Design Philosophy

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [AGENTS.md](AGENTS.md)
- [readme.md](readme.md)

</details>



This page details the design philosophy, architectural constraints, and key differentiators of `ky` compared to the native browser and runtime `fetch` API and other HTTP clients. It covers `ky`'s commitment to zero dependencies, ESM-only distribution, tree-shaking, and strict typing and input validation rules as documented in the codebase and guidelines.

## Purpose and Scope

`ky` is designed to be a tiny, elegant HTTP client built on top of the standard `fetch` API. Rather than replacing `fetch` or inventing a proprietary networking layer, `ky` wraps `fetch` to eliminate boilerplate, handle common edge cases (such as automatic error throwing on non-2xx status codes, retries, timeouts, and JSON parsing), and provide a more ergonomic developer experience in modern JavaScript and TypeScript environments.

Sources: `readme.md:12-19`

## Core Design Principles

### Zero Dependencies
`ky` relies entirely on standard web platform APIs (`fetch`, `AbortController`, `URL`, `Response`, etc.) without pulling in external utility libraries or polyfills. This minimizes bundle size, reduces supply chain attack surfaces, and ensures compatibility across modern runtimes without version conflicts.

### ESM-Only and Tree-Shaking
Built natively as an ECMAScript Module (ESM), `ky` allows bundlers to easily tree-shake unused utilities and features if specific sub-modules or optional paths are avoided, keeping production bundle sizes exceptionally small.

### Strict Argument and Option Validation (`null` vs `undefined`)
`ky` enforces strict rules regarding option inputs. Per project conventions, `null` is not an accepted value anywhere in the project except for the `signal` option (retained for `RequestInit` compatibility) [AGENTS.md:1-3](). Options, hook lists, arguments, and hook states use `undefined` to indicate absent values. Passing `null` is treated as a developer error rather than silently coerced to `undefined` [AGENTS.md:1-3]().

Sources: `readme.md:15-19`, `AGENTS.md:1-4`

## Comparison: `ky` vs Plain `fetch`

While native `fetch` provides a powerful low-level primitive, using it directly requires significant boilerplate code for standard tasks such as JSON serialization, error handling for non-2xx HTTP statuses, timeout management, and retries.

### Feature Matrix

| Feature | Native `fetch` | `ky` |
| :--- | :--- | :--- |
| **API Ergonomics** | Low-level, verbose | Streamlined method shortcuts (`ky.get()`, `ky.post()`) |
| **Non-2xx Status Handling** | Resolves successfully (requires manual `response.ok` checks) | Throws `HTTPError` automatically (after redirects) |
| **JSON Request/Response** | Requires manual `JSON.stringify()` and `.json()` awaits | Built-in `{json: ...}` option and `.json()` shortcuts |
| **Retries** | Manual implementation | Built-in automatic and configurable retries |
| **Timeouts** | Requires manual `AbortController` setup | Built-in `timeout` and `totalTimeout` options |
| **Progress Tracking** | Manual stream reader implementation | Native `onUploadProgress` and `onDownloadProgress` hooks |
| **Schema Validation** | None | Built-in Standard Schema integration |

Sources: `readme.md:21-35`

### Request Execution Flow Comparison

The following diagram illustrates how `ky` intercepts and enhances standard `fetch` behavior by introducing hooks, automatic error throwing, and response body shortcut decoration.

```mermaid
graph TD
    subgraph NativeFetchFlow ["Native Fetch Execution Flow"]
        A1["fetch() call"] --> B1["Network Request"]
        B1 --> C1["Response Received"]
        C1 --> D1{"response.ok?"}
        D1 -- "No" --> E1["Resolves Response (Developer manual check required)"]
        D1 -- "Yes" --> F1["Manual response.json()"]
    end

    subgraph KyRequestFlow ["Ky Enhanced Request Flow"]
        A2["ky() call / method shortcut"] --> B2["Init & beforeRequest Hooks"]
        B2 --> C2["fetch() dispatch"]
        C2 --> D2["afterResponse Hooks & Status Validation"]
        D2 --> E2{"Status in 200...299?"}
        E2 -- "No" --> F2["Throw HTTPError"]
        E2 -- "Yes" --> G2["Decorate Response & Return ResponsePromise with Body Shortcuts"]
    end
```
Sources: `readme.md:62-83`, `readme.md:93-102`

## Design Constraints and Architectural Philosophy

`ky` maintains strict design boundaries to remain lightweight and predictable:

1. **No Silent Fallbacks for `null`**: As codified in project conventions, widening types to tolerate `null` is prohibited. If an option receives `null`, it throws an explicit error naming the option rather than falling back [AGENTS.md:1-3]().
2. **First-Class TypeScript Generics**: `.json()` and method shortcuts accept optional type parameters defaulting to `unknown` rather than `any`, enforcing type safety across response payloads [readme.md:111-124].
3. **ResponsePromise Pattern**: `ky` returns a specialized promise wrapper (`ResponsePromise`) that allows calling body methods like `.json()`, `.text()`, or `.blob()` directly on the request call without awaiting the intermediate `Response` object first [readme.md:97-100].

Sources: `readme.md:97-124`, `AGENTS.md:1-4`

---

# Page: Architecture

# Architecture

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/core/Ky.ts](source/core/Ky.ts)
- [source/index.ts](source/index.ts)
- [source/types/hooks.ts](source/types/hooks.ts)
- [test/context.ts](test/context.ts)

</details>



Ky is organized into a modular, layered architecture where each subsystem has distinct responsibilities. The system is built around the `Ky` class [source/core/Ky.ts:1-12](), which orchestrates the complete request lifecycle and execution flow, while the public API layer [source/index.ts:33-56]() provides a factory-based interface via `createInstance()`. This page provides a high-level overview of the system design and how its major subsystems interact. 

For detailed information on each subsystem, see:
- [Core Components](#2.1) — Main building blocks: the `Ky` class, `source/index.ts` entry point, `createInstance`, constants, and utility modules.
- [Request Lifecycle](#2.2) — Complete flow of an HTTP request from initiation through hooks, fetch dispatch, retries, response decoration, and cleanup.
- [Type System](#2.3) — TypeScript types and interfaces: `Options`, `KyInstance`, `ResponsePromise`, request/response types, common and utility types, plus the `test-d` type-level test suite.
- [Internal Utilities](#2.4) — Reference for `source/utils`: `normalize`, `options`, `body`, `timeout`, `delay`, `is`/type-guards, and type helpers.

## System Overview

The following diagram illustrates the major components and code entities within Ky's architecture:

```mermaid
graph TB
    subgraph APILayer["Public API Layer (source/index.ts)"]
        ky["ky: KyInstance<br/>source/index.ts:58"]
        createInstance["createInstance()<br/>source/index.ts:33"]
        createRequest["createRequest()<br/>source/index.ts:17"]
    end
    
    subgraph CoreEngine["Core Engine (source/core/Ky.ts)"]
        KyClass["Ky Class<br/>source/core/Ky.ts:1"]
        KyCreate["Ky.create()<br/>source/core/Ky.ts:143"]
        FetchMethod["#fetch()<br/>source/core/Ky.ts:1"]
        RetryMethod["#retry()<br/>source/core/Ky.ts:1"]
    end
    
    subgraph Utilities["Utilities & Merging (source/utils/)"]
        validateAndMerge["validateAndMerge()<br/>source/utils/merge.ts"]
        normalize["normalizeRequestMethod()<br/>source/utils/normalize.ts"]
        bodyUtils["cancelBody()<br/>source/utils/body.ts"]
    end
    
    subgraph Types["Type System (source/types/)"]
        ResponsePromise["ResponsePromise<br/>source/types/ResponsePromise.ts"]
        Options["Options<br/>source/types/options.ts"]
    end

    ky --> createInstance
    createInstance --> createRequest
    createRequest --> KyCreate
    KyCreate --> KyClass
    KyClass --> FetchMethod
    KyClass --> RetryMethod
    createInstance --> validateAndMerge
    validateAndMerge --> Options
    KyClass --> ResponsePromise
    
    style APILayer fill:none,stroke:#333,stroke-width:2px
    style CoreEngine fill:none,stroke:#333,stroke-width:2px
    style Utilities fill:none,stroke:#333,stroke-width:2px
    style Types fill:none,stroke:#333,stroke-width:2px
```

Sources: [source/index.ts:1-60](), [source/core/Ky.ts:1-60](), [source/utils/merge.ts:1-30]()

## Layered Architecture

Ky follows a strict separation of concerns across its architectural tiers, routing requests from the public API through option normalization, request orchestration, and native network dispatch.

### Core Components
The core building blocks include the primary entry point in `source/index.ts`, instance factories, control symbols (`ky.stop`, `ky.retry`), and the central `Ky` engine class. For details on how these components are instantiated and wired together, see [Core Components](#2.1).

Sources: [source/index.ts:1-60](), [source/core/Ky.ts:1-60]()

### Request Lifecycle
Requests traverse a predictable lifecycle involving `init` hooks, option normalization, `beforeRequest` hooks, native `fetch` invocation, timeout management, `afterResponse` processing, retries (`beforeRetry`), and error handling (`beforeError`). For details on the complete execution sequence, see [Request Lifecycle](#2.2).

Sources: [source/core/Ky.ts:1-200](), [source/types/hooks.ts:1-120]()

### Type System
Ky is written with strict TypeScript definitions, exposing interfaces such as `Options`, `KyInstance`, `ResponsePromise`, and specialized hook signatures. It also includes comprehensive type-level testing. For details, see [Type System](#2.3).

Sources: [source/types/ky.ts:1-50](), [source/types/options.ts:1-50]()

### Internal Utilities
Low-level helper modules inside `source/utils/` manage URL normalization, deep option merging, header containers, timeout mechanisms, delay computation, and runtime type-guards. For details, see [Internal Utilities](#2.4).

Sources: [source/utils/merge.ts:1-50](), [source/utils/body.ts:1-40]()

## Component Interaction Flow

The interaction between the public API factory, option merging utilities, and the core engine during a request execution is illustrated below:

```mermaid
sequenceDiagram
    participant User as "User Code"
    participant API as "ky (KyInstance)<br/>source/index.ts:33"
    participant Merge as "validateAndMerge()<br/>source/utils/merge.ts"
    participant KyCore as "Ky Class<br/>source/core/Ky.ts:1"
    participant Fetch as "Native fetch()"

    User->>API: "ky.get(input, options)"
    API->>Merge: "validateAndMerge(defaults, options)"
    Merge-->>API: "Normalized Options"
    API->>KyCore: "Ky.create(input, options)"
    Note over KyCore: "Normalizes request & applies hooks"
    KyCore->>Fetch: "fetch(request)"
    Fetch-->>KyCore: "Response"
    KyCore-->>API: "ResponsePromise"
    API-->>User: "ResponsePromise"
```

Sources: [source/index.ts:17-31](), [source/core/Ky.ts:1-100]()

---

# Page: Core Components

# Core Components

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/core/Ky.ts](source/core/Ky.ts)
- [source/core/constants.ts](source/core/constants.ts)
- [source/index.ts](source/index.ts)
- [source/types/hooks.ts](source/types/hooks.ts)
- [test/context.ts](test/context.ts)

</details>



This document describes the fundamental building blocks of the ky HTTP client library. It covers the main `Ky` class, the entry point and instance creation system, and the core constants that underpin the library's functionality.

For information about the complete request lifecycle flow, see [Request Options](#3.2). For type system documentation, see [Response Handling](#3.3). For instance creation and configuration inheritance, see [Advanced Features](#5).

## Overview

The ky library is built around three primary components:

| Component | Location | Purpose |
|-----------|----------|---------|
| `Ky` class | [source/core/Ky.ts:1-100]() | Core request execution engine with retry logic and hook orchestration |
| Entry point | [source/index.ts:33-56]() | Default instance and factory functions for creating new instances |
| Constants | [source/core/constants.ts:4-37]() | Platform capability checks, HTTP methods, and control symbols |

### System Architecture Diagram

```mermaid
graph TB
    subgraph "Entry Point Space (source/index.ts)"
        DefaultInstance["ky: KyInstance<br/>(default export)"]
        CreateInstance["createInstance()<br/>Factory Function"]
        Shortcuts["HTTP Method Shortcuts<br/>get, post, put, etc."]
        FactoryMethods["Factory Methods<br/>ky.create(), ky.extend()"]
        Symbols["Control Symbols<br/>ky.stop, ky.retry"]
    end
    
    subgraph "Core Engine Space (source/core/Ky.ts)"
        KyClass["Ky Class"]
        StaticCreate["static create()<br/>Entry point to Ky"]
        Constructor["constructor()<br/>Initialize request"]
        FetchMethod["#fetch()<br/>Execute request + hooks"]
        RetryMethod["#retry()<br/>Retry orchestration"]
        CalculateRetryDelay["#calculateRetryDelay()<br/>Delay computation"]
        CalculateDelay["#calculateDelay()<br/>Backoff + jitter"]
    end
    
    subgraph "Constants Space (source/core/constants.ts)"
        PlatformChecks["Platform Capability Checks<br/>supportsRequestStreams<br/>supportsAbortController<br/>supportsAbortSignal<br/>supportsResponseStreams<br/>supportsFormData"]
        RequestMethods["requestMethods<br/>['get','post','put',...]"]
        ResponseTypes["responseTypes<br/>{json, text, formData, etc.}"]
        StopSymbol["stop: Symbol"]
        RetryMarker["RetryMarker Class"]
        RetryFunction["retry() Function"]
        MaxTimeout["maxSafeTimeout<br/>2_147_483_647"]
    end
    
    DefaultInstance --> CreateInstance
    CreateInstance --> StaticCreate
    Shortcuts --> StaticCreate
    FactoryMethods --> CreateInstance
    
    StaticCreate --> Constructor
    StaticCreate --> KyClass
    Constructor --> FetchMethod
    Constructor --> RetryMethod
    
    RetryMethod --> CalculateRetryDelay
    CalculateRetryDelay --> CalculateDelay
    
    KyClass --> PlatformChecks
    Constructor --> RequestMethods
    StaticCreate --> ResponseTypes
    RetryMethod --> StopSymbol
    StaticCreate --> RetryMarker
    Symbols --> StopSymbol
    Symbols --> RetryFunction
    Constructor --> MaxTimeout
```

Sources: [source/core/Ky.ts:1-200](), [source/index.ts:33-56](), [source/core/constants.ts:4-73]()

## The Ky Class

The `Ky` class [source/core/Ky.ts:1-100]() is the core engine responsible for executing HTTP requests. It is not instantiated directly by users; instead, the static `Ky.create()` method acts as the primary factory.

### Class Structure

```mermaid
classDiagram
    class Ky {
        +static create(input, options) ResponsePromise
        +request Request
        -#abortController AbortController
        -#retryCount number
        -#input Input
        -#options InternalOptions
        -#originalRequest Request
        -#userProvidedAbortSignal AbortSignal
        +constructor(input, options)
        -#fetch() Promise~Response~
        -#retry(function) Promise
        -#calculateRetryDelay(error) Promise~number~
        -#calculateDelay() number
        -#decorateResponse(response) Response
        -#getNormalizedOptions() NormalizedOptions
    }
```

Sources: [source/core/Ky.ts:1-200]()

### Static Factory Method

The `Ky.create()` method acts as the entry point that:
1. Orchestrates `init` hooks.
2. Instantiates the `Ky` class.
3. Returns a `ResponsePromise` that wraps the request lifecycle, including `beforeRequest` hooks and retries [source/index.ts:17-31]().
4. Attaches body parsing methods (`json`, `text`, etc.) to the promise [source/index.ts:24-27]().

Sources: [source/core/Ky.ts:1-100](), [source/index.ts:17-31]()

### Constructor

The constructor performs initialization including:
- Merging headers and hooks.
- Initializing the `AbortController` and merging signals.
- Handling JSON body stringification.
- Constructing the native `Request` instance [source/core/Ky.ts:1-100]()

Sources: [source/core/Ky.ts:1-100]()

## Entry Point and Default Instance

The `source/index.ts` file exports the default `ky` instance and provides the factory for creating specialized instances.

### createInstance Factory

The `createInstance()` function [source/index.ts:33-56]() generates a `KyInstance`. It attaches HTTP method shortcuts (`get`, `post`, etc.) and the instance management methods `create()` and `extend()`.

```mermaid
graph LR
    subgraph "Code Entity Space"
        CI["createInstance()"]
        KYS["ky.get, ky.post..."]
        KYC["ky.create()"]
        KYE["ky.extend()"]
        KYC_Static["Ky.create()"]
    end

    CI --> KYS
    CI --> KYC
    CI --> KYE
    KYS --> KYC_Static
    KYC --> CI
    KYE --> CI
```

Sources: [source/index.ts:33-56]()

### Default Instance

The library exports a default instance created without initial options [source/index.ts:58-60](). This instance provides the primary API for most users.

Sources: [source/index.ts:58-60]()

## Constants and Configuration

The `source/core/constants.ts` file defines platform detection and shared symbols.

### Platform Capability Detection

Ky performs runtime feature detection to ensure compatibility across browsers and Node.js:

| Constant | Detection Logic |
|----------|-----------------|
| `supportsRequestStreams` | Checks for `ReadableStream` body support and `duplex` requirement [source/core/constants.ts:4-31](). |
| `supportsAbortController` | Checks for `globalThis.AbortController` [source/core/constants.ts:33](). |
| `supportsAbortSignal` | Checks for `globalThis.AbortSignal.any` [source/core/constants.ts:34](). |
| `supportsResponseStreams` | Checks for `globalThis.ReadableStream` [source/core/constants.ts:35](). |
| `supportsFormData` | Checks for `globalThis.FormData` [source/core/constants.ts:36](). |

Sources: [source/core/constants.ts:4-36]()

### Control Symbols

Ky uses unique symbols to control flow without throwing standard errors:

- **`stop`**: Returned by `beforeRetry` hooks to halt retries (registered via `Symbol.for('ky.stop')`) [source/core/constants.ts:68-73]().
- **`RetryMarker`**: A class used by `ky.retry()` to signal a forced retry from an `afterResponse` hook [source/core/constants.ts:162-162]().

Sources: [source/core/constants.ts:68-162]()

### Shared Configuration

- **`requestMethods`**: Defines the supported methods: `get`, `post`, `put`, `patch`, `head`, `delete`, `query` [source/core/constants.ts:38]().
- **`responseTypes`**: Maps body parsing methods to `Accept` header values [source/core/constants.ts:46-55]().
- **`maxSafeTimeout`**: Set to `2_147_483_647` (32-bit integer limit) [source/core/constants.ts:63]().

Sources: [source/core/constants.ts:38-63]()

---

# Page: Request Lifecycle

# Request Lifecycle

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/core/Ky.ts](source/core/Ky.ts)
- [source/types/retry.ts](source/types/retry.ts)
- [source/utils/body.ts](source/utils/body.ts)
- [source/utils/normalize.ts](source/utils/normalize.ts)
- [source/utils/options.ts](source/utils/options.ts)
- [test-d/normalized-options.ts](test-d/normalized-options.ts)

</details>



## Purpose and Scope

This document provides a comprehensive technical overview of the complete lifecycle of an HTTP request within the Ky HTTP client library, from request initialization through hook execution, fetch dispatch, retry handling, response decoration, and resource cleanup.

For information on specific request configuration options, see [Request Options](). For details on the hook system and signatures, see [Hook System]().

Sources: [source/core/Ky.ts:1-200](), [source/utils/body.ts:1-110]()

## Overview

The request lifecycle in Ky follows a well-defined, robust pipeline orchestrated by the `Ky` class `[source/core/Ky.ts:1-]()` and wrapped by retry logic, automatic error mapping, and stream/timer resource cleanup.

### High-Level Request Flow

```mermaid
flowchart TD
    sub5[""Request Initiation"<br/>Ky.create()"] --> prep[""Request Preparation"<br/>new Ky(input, options)"]
    prep --> retry[""#retry() wrapper<br/>Wraps execution""]
    
    retry --> fetch[""#fetch() method""]
    fetch --> beforeReq[""beforeRequest hooks""]
    
    beforeReq --> checkResp[""Hook returns<br/>Response?""]
    checkResp -->|"Yes"| skipFetch[""Use Response<br/>Skip fetch""]
    checkResp -->|"No"| doFetch[""Execute fetch()<br/>with timeout""]
    
    doFetch --> cloneResp[""Clone for retries<br/>await response""]
    cloneResp --> afterResp[""afterResponse hooks""]
    
    afterResp --> checkRetry[""Hook returns<br/>ky.retry()?""]
    checkRetry -->|"Yes"| forceRetry[""Throw ForceRetryError<br/>Cancel response bodies""]
    checkRetry -->|"No"| checkOk[""response.ok?""]
    
    checkOk -->|"No & throwHttpErrors"| beforeErr[""beforeError hooks""]
    beforeErr --> throwHTTP[""Throw HTTPError""]
    
    checkOk -->|"Yes or !throwHttpErrors"| downProg[""onDownloadProgress?""]
    downProg -->|"Yes"| stream[""Stream response<br/>with progress""]
    downProg -->|"No"| returnResp[""Return response""]
    stream --> returnResp
    
    throwHTTP --> catchRetry[""Caught by #retry""]
    forceRetry --> catchRetry
    doFetch --> catchErr[""Network/Timeout Error""]
    catchErr --> catchRetry
    
    catchRetry --> calcDelay[""#calculateRetryDelay""]
    calcDelay --> checkLimit[""retryCount < retry.limit?""]
    checkLimit -->|"No"| finalThrow[""Throw error""]
    checkLimit -->|"Yes"| delayWait[""await delay(ms)""]
    
    delayWait --> applyCustom[""ForceRetryError<br/>customRequest?""]
    applyCustom -->|"Yes"| setCustom[""Apply custom Request<br/>with managed signal""]
    applyCustom -->|"No"| beforeRetry[""beforeRetry hooks""]
    setCustom --> beforeRetry
    
    beforeRetry --> checkStop[""Hook returns<br/>ky.stop""]
    checkStop -->|"Yes"| stopRetry[""Return undefined""]
    checkStop -->|"No"| checkResp2[""Hook returns<br/>Response?""]
    checkResp2 -->|"Yes"| returnHookResp[""Return Response""]
    checkResp2 -->|"No"| loopFetch[""Loop back to #fetch""]
    loopFetch --> fetch
    
    skipFetch --> returnResp
    returnResp --> cleanup[""Cleanup: Cancel<br/>unused body streams""]
    stopRetry --> cleanup
    returnHookResp --> cleanup
    finalThrow --> cleanup
```

Sources: [source/core/Ky.ts:153-175](), [source/core/Ky.ts:515-604]()

## Request Initialization

The lifecycle begins when invoking the `ky` export or an HTTP method shortcut (`ky.get()`, `ky.post()`, etc.), which delegates to `Ky.create()` and the `Ky` constructor `[source/core/Ky.ts:1-]()`.

### Initialization Sequence

```mermaid
sequenceDiagram
    participant Client
    participant index as "index.ts<br/>ky export"
    participant validateAndMerge
    participant KyCreate as "Ky.create()"
    participant KyConstructor as "new Ky()"
    
    Client->>index: ky(url, options) or ky.get(url, options)
    index->>validateAndMerge: validateAndMerge(defaults, options)
    Note over validateAndMerge: Merge headers, hooks,<br/>searchParams, signals, context
    validateAndMerge-->>index: mergedOptions
    
    index->>KyCreate: Ky.create(input, mergedOptions)
    KyCreate->>KyConstructor: new Ky(input, mergedOptions)
    
    Note over KyConstructor: Constructor Operations
    KyConstructor->>KyConstructor: Validate input type
    KyConstructor->>KyConstructor: mergeHeaders(input.headers, options.headers)
    KyConstructor->>KyConstructor: mergeHooks(defaults, options.hooks)
    KyConstructor->>KyConstructor: normalizeRequestMethod()
    KyConstructor->>KyConstructor: normalizeRetryOptions()
    KyConstructor->>KyConstructor: Process prefixUrl / baseUrl
    KyConstructor->>KyConstructor: Setup AbortController + AbortSignal.any()
    KyConstructor->>KyConstructor: Handle options.json → body + content-type
    KyConstructor->>KyConstructor: Delete content-type for FormData/URLSearchParams
    KyConstructor->>KyConstructor: new Request(input, options)
    KyConstructor->>KyConstructor: Process searchParams → recreate Request
    KyConstructor->>KyConstructor: #wrapRequestWithUploadProgress()
    
    KyConstructor-->>KyCreate: Ky instance
    KyCreate->>KyCreate: Create async function_()
    KyCreate->>KyCreate: Wrap in #retry(function_)
    KyCreate->>KyCreate: Attach body methods (json, text, etc.)
    KyCreate-->>Client: ResponsePromise
```

### Initialization Steps & Key Operations

| Operation | Description | Code Reference |
|-----------|-------------|----------------|
| **Input Validation** | Verifies that input is a `string`, `URL`, or `Request` | [source/core/Ky.ts:328-330]() |
| **Header Merging** | Combines input request headers and options headers via `mergeHeaders()` | [source/utils/merge.ts:27-28]() |
| **Hook Merging** | Concatenates arrays of lifecycle hooks using `mergeHooks()` | [source/utils/merge.ts:29]() |
| **Method Normalization** | Standardizes HTTP request methods via `normalizeRequestMethod()` | [source/utils/normalize.ts:6-7]() |
| **Retry Normalization** | Parses and validates retry options via `normalizeRetryOptions()` | [source/utils/normalize.ts:37-100]() |
| **Signal Management** | Constructs managed `AbortController` and merges user signal | [source/core/Ky.ts:344-348]() |
| **JSON Serialization** | Serializes `options.json` and sets appropriate `content-type` | [source/core/Ky.ts:355-358]() |
| **Request Construction** | Instantiates native `Request` and handles `searchParams` | [source/core/Ky.ts:371-384]() |
| **Upload Progress** | Wraps upload streams if `onUploadProgress` is provided | [source/core/Ky.ts:387-397]() |

Sources: [source/core/Ky.ts:302-398](), [source/utils/normalize.ts:6-100](), [source/utils/merge.ts:14-38]()

## Request Execution Flow

Execution is driven within `Ky.create()`, where an internal async function is executed and protected by `#retry()` `[source/core/Ky.ts:515-564]()`.

### Request Cloning Strategy

To guarantee that request bodies can be transmitted across multiple retry attempts, Ky clones request objects strategically:
1. `#originalRequest = this.request` stores the initial request prior to dispatch [source/core/Ky.ts:595]()
2. `this.request = #originalRequest.clone()` prepares a fresh clone for each execution attempt [source/core/Ky.ts:603]()

Sources: [source/core/Ky.ts:515-604]()

## Hook System Integration

Ky features a robust hook lifecycle consisting of `beforeRequest`, `afterResponse`, `beforeError`, and `beforeRetry`.

### Hook Execution Points and Return Semantics

| Hook | Arguments | Return Values & Semantics | Code Reference |
|------|-----------|---------------------------|----------------|
| **beforeRequest** | `(request, options, state)` | `Response`: Skips fetch entirely.<br/>`Request`: Uses modified request.<br/>`undefined`: Continues normal execution. | [source/core/Ky.ts:570-588]() |
| **afterResponse** | `(request, options, response, {retryCount})` | `ky.retry()`: Forces a retry (throws `ForceRetryError`).<br/>`Response`: Replaces response.<br/>`undefined`: Continues with current response. | [source/core/Ky.ts:166-195]() |
| **beforeError** | `(error, {retryCount})` | `Error`: Replaces or modifies the error object. | [source/core/Ky.ts:203-206]() |
| **beforeRetry** | `(request, options, error, retryCount)` | `ky.stop`: Halts retry and resolves with `undefined`.<br/>`Response`: Bypasses retry, uses response.<br/>`Request`: Uses modified request for retry.<br/>`undefined`: Proceeds with retry delay. | [source/core/Ky.ts:419-491]() |

Sources: [source/core/Ky.ts:166-212](), [source/core/Ky.ts:419-491](), [source/core/Ky.ts:570-588]()

## Response Processing

Once fetch completes successfully, the resulting `Response` is processed, decorated, evaluated against `throwHttpErrors`, and monitored for download progress.

### Response Decoration & Error Handling

- **`#decorateResponse()`**: Enhances response objects, notably by injecting custom JSON parsers (`options.parseJson`) [source/core/Ky.ts:493-507]() and managing body streams.
- **HTTP Error Creation**: When `!response.ok` and `throwHttpErrors` is truthy, an `HTTPError` is instantiated [source/core/Ky.ts:201](), passed through `beforeError` hooks [source/core/Ky.ts:203-206](), and thrown into the retry wrapper [source/core/Ky.ts:208]().

Sources: [source/core/Ky.ts:166-212](), [source/utils/body.ts:112-148]()

## Retry Mechanism

The retry engine coordinates attempt counting, delay calculation, jitter application, and retry timing header parsing.

### Retry Timing & Rate Limit Headers

When requests fail with status codes listed in `retry.afterStatusCodes` (e.g., `413`, `429`, `503`), Ky inspects response headers (`Retry-After`, `RateLimit-Reset`, `X-RateLimit-Retry-After`, etc.) to determine the precise backoff duration `[source/core/Ky.ts:464-491]()`. Jitter is omitted when explicit server timing headers are provided `[source/types/retry.ts:95]`.

Sources: [source/core/Ky.ts:419-491](), [source/types/retry.ts:21-189](), [source/utils/normalize.ts:25-100]()

## Progress Tracking

Progress tracking is implemented using web streams and transform streams `[source/utils/body.ts:78-110]()`:
- **Upload Progress (`onUploadProgress`)**: Encapsulates request bodies in a progress-tracking transform stream when supported `[source/core/Ky.ts:387-397]()`.
- **Download Progress (`onDownloadProgress`)**: Pipes response body streams through `streamResponse()` to fire progress updates with percentage and byte counts `[source/core/Ky.ts:213-227]()`.

Sources: [source/core/Ky.ts:213-227](), [source/core/Ky.ts:387-397](), [source/utils/body.ts:78-110]()

## Body Cleanup and Memory Safety

To prevent resource leaks and locked streams:
- **Request Cleanup**: In `finally()` blocks, request bodies (`#originalRequest` and `this.request`) are cancelled `[source/core/Ky.ts:510-511]()`.
- **Response Cleanup**: Unused response clones or abandoned responses are safely cancelled via `cancelBody()` `[source/utils/body.ts:15-20]()`.

Sources: [source/core/Ky.ts:499-513](), [source/utils/body.ts:15-20]()

---

# Page: Type System

# Type System

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/types/ResponsePromise.ts](source/types/ResponsePromise.ts)
- [source/types/common.ts](source/types/common.ts)
- [source/types/ky.ts](source/types/ky.ts)
- [source/types/options.ts](source/types/options.ts)
- [source/types/request.ts](source/types/request.ts)
- [source/types/response.ts](source/types/response.ts)
- [test-d/fetch-options.ts](test-d/fetch-options.ts)
- [test-d/forced-retry.ts](test-d/forced-retry.ts)
- [test-d/headers.ts](test-d/headers.ts)
- [test-d/request-clone.ts](test-d/request-clone.ts)
- [test-d/request-options.ts](test-d/request-options.ts)
- [test-d/response-clone.ts](test-d/response-clone.ts)

</details>



This page documents the TypeScript type system used within the Ky HTTP client library. The type system provides end-to-end type safety for API consumers while maintaining an intuitive developer experience across standard and custom request patterns.

Sources: [source/types/ky.ts:1-205](), [source/types/options.ts:1-555]()

## Core Type Interfaces

Ky's type system centers around several key interfaces that model the HTTP request and response lifecycle, public API surface, and configuration options.

### KyInstance

The `KyInstance` interface defines the callable shape of the main `ky` export and instances created via `ky.create()` or `ky.extend()`. It includes the primary invocation signature as well as shortcuts for HTTP methods (`get`, `post`, `put`, `delete`, `patch`, `head`, `query`) and instance management methods (`create`, `extend`, `stop`, `retry`).

Sources: [source/types/ky.ts:5-205]()

### Options System

Ky's configuration options merge standard Fetch API `RequestInit` properties with custom Ky options:

- `KyOptions`: Defines custom options such as `json`, `parseJson`, `stringifyJson`, `searchParams`, `baseUrl`, `prefix`, `retry`, `timeout`, `hooks`, `throwHttpErrors`, progress callbacks, and validation helpers [source/types/options.ts:45-555]().
- `Options`: Combines `KyOptions` and browser/runtime `RequestInit` properties [source/types/options.ts:246-290]().
- `NormalizedOptions`: The fully resolved, required options structure used internally [source/types/options.ts:292-315]().

Sources: [source/types/options.ts:45-315]()

### Request and Response Types

- `Input`: Union type representing valid request targets (`string`, `URL`, or `Request`) [source/types/options.ts:19]().
- `KyRequest`: Extends the standard `Request` object with typed `.json()` methods [source/types/request.ts:1-4]().
- `KyResponse`: Extends the standard `Response` object with typed `.json()` generic support [source/types/response.ts:1-4]().
- `ResponsePromise`: A specialized type combining `Promise<KyResponse<T>>` with direct body shortcut methods (`.json()`, `.text()`, `.blob()`, `.arrayBuffer()`, `.bytes()`, `.formData()`) [source/types/ResponsePromise.ts:9-71]().

Sources: [source/types/options.ts:19](), [source/types/request.ts:1-4](), [source/types/response.ts:1-4](), [source/types/ResponsePromise.ts:9-71]()

## Type Relationships

The following diagram bridges the conceptual module architecture with actual TypeScript code entities, showing how `KyInstance`, `Options`, `ResponsePromise`, and request/response wrappers relate.

**Diagram: Type Hierarchy and Relationships (Code Entity Space)**
```mermaid
classDiagram
    class "KyInstance" {
        +<T>(url: Input, options?: Options) ResponsePromise~T~
        +get<T>(url: Input, options?: Options) ResponsePromise~T~
        +post<T>(url: Input, options?: Options) ResponsePromise~T~
        +create(defaultOptions?: Options) KyInstance
        +extend(defaultOptions: Options | Function) KyInstance
        +readonly stop: typeof stop
        +retry(error?: unknown) ForceRetryError
    }

    class "Options" {
        +HttpMethod method
        +KyHeadersInit headers
        +unknown json
        +SearchParamsOption searchParams
        +Hooks hooks
        +RetryOptions retry
    }
    
    class "ResponsePromise" {
        +json~Schema~(schema)
        +json~T~()
        +text()
        +blob()
        +bytes()
    }
    
    class "KyResponse" {
        +clone() KyResponse
        +json~J~() Promise~J~
    }
    
    class "KyRequest" {
        +clone() KyRequest
        +json~J~() Promise~J~
    }

    class "KyOptions" {
        +json?: unknown
        +parseJson?: Function
        +stringifyJson?: Function
        +searchParams?: SearchParamsOption
        +baseUrl?: URL | string
    }

    "KyInstance" --> "ResponsePromise" : returns
    "Options" --|> "KyOptions" : extends
    "ResponsePromise" --|> "Promise~KyResponse~" : extends
    "KyResponse" --|> "Response" : extends
    "KyRequest" --|> "Request" : extends
```
Sources: [source/types/ky.ts:5-205](), [source/types/options.ts:45-290](), [source/types/ResponsePromise.ts:9-71](), [source/types/request.ts:1-4](), [source/types/response.ts:1-4]()

## Generic Type Support and Schema Validation

Ky leverages TypeScript generics and the Standard Schema specification to ensure runtime data matches static type expectations.

**Diagram: Generic Type Flow and Schema Validation**
```mermaid
flowchart LR
    subgraph "Execution Space [source/types/ky.ts]"
        A["ky.get&lt;T&gt;(url, options)"] --> B["ResponsePromise&lt;T&gt;"]
    end
    
    subgraph "Resolution Space [source/types/ResponsePromise.ts]"
        B -- "await" --> C["KyResponse&lt;T&gt;"]
        B -- ".json()" --> D["Promise&lt;T&gt;"]
        B -- ".json(schema)" --> E["Promise&lt;StandardSchemaV1InferOutput&lt;Schema&gt;&gt;"]
    end
```
Sources: [source/types/ky.ts:24](), [source/types/ResponsePromise.ts:9-71](), [source/types/standard-schema.ts:27-48]()

## Hook System Types

The hook lifecycle uses strict state objects to pass context between internal execution steps.

| Hook Type | State Object Interface | Key Properties & Role |
|-----------|------------------------|-----------------------|
| `InitHook` | `Options` | Modifies raw options before request construction [source/types/options.ts:45-290]() |
| `BeforeRequestHook` | `BeforeRequestState` | Contains `request` and `options` prior to dispatch [source/types/hooks.ts:30-40]() |
| `BeforeRetryHook` | `BeforeRetryState` | Contains `request`, `options`, `error`, and `retryCount` [source/types/hooks.ts:42-53]() |
| `AfterResponseHook` | `AfterResponseState` | Contains `request`, `options`, `response`, and `retryCount` [source/types/hooks.ts:73-86]() |
| `BeforeErrorHook` | `BeforeErrorState` | Contains `request`, `options`, `error`, and `retryCount` before throwing [source/types/hooks.ts:55-71]() |

Sources: [source/types/hooks.ts:5-86]()

## Error Type Guards

Ky exposes runtime type guards in `source/utils/type-guards.ts` to narrow unknown errors safely:

- `isKyError(error)`: Checks whether an error originates from Ky lifecycle processing.
- `isHTTPError(error)`: Narrows to `HTTPError`, exposing `.response` and `.request`.
- `isNetworkError(error)`: Narrows to `NetworkError`.
- `isTimeoutError(error)`: Narrows to `TimeoutError`.

Sources: [source/utils/type-guards.ts:1-130]()

## Type-Level Tests (`test-d`)

Ky uses `tsd` via the `test-d/` directory to verify its public type surface at compile time. These tests assert correct generic inference, response cloning behavior, and option typing.

- `test-d/request-clone.ts`: Asserts proper typing for `KyRequest` cloning and `.json()` inference [test-d/request-clone.ts:1-19]().
- `test-d/response-clone.ts`: Asserts proper typing for `KyResponse` cloning and `.json()` inference [test-d/response-clone.ts:1-12]().
- `test-d/headers.ts`: Validates header option structures [test-d/headers.ts:1-7]().
- `test-d/fetch-options.ts`: Validates custom fetch option typing [test-d/fetch-options.ts:1-6]().
- `test-d/request-options.ts`: Verifies reset options and hook mutable state properties [test-d/request-options.ts:1-34]().

Sources: [test-d/request-clone.ts:1-19](), [test-d/response-clone.ts:1-12](), [test-d/headers.ts:1-7](), [test-d/fetch-options.ts:1-6](), [test-d/request-options.ts:1-34]()

---

# Page: Internal Utilities

# Internal Utilities

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/errors/KyError.ts](source/errors/KyError.ts)
- [source/types/retry.ts](source/types/retry.ts)
- [source/utils/body.ts](source/utils/body.ts)
- [source/utils/delay.ts](source/utils/delay.ts)
- [source/utils/normalize.ts](source/utils/normalize.ts)
- [source/utils/options.ts](source/utils/options.ts)
- [source/utils/timeout.ts](source/utils/timeout.ts)
- [source/utils/type-guards.ts](source/utils/type-guards.ts)
- [source/utils/types.ts](source/utils/types.ts)
- [test-d/fetch-request.ts](test-d/fetch-request.ts)
- [test-d/normalized-options.ts](test-d/normalized-options.ts)
- [test/fetch.ts](test/fetch.ts)

</details>



This page documents the internal helper modules located in `source/utils/`, which handle option normalization, request body parsing and size estimation, timeout handling, async delays, type guards, and TypeScript type helpers.

---

## 1. Normalization Utilities (`normalize.ts` & `options.ts`)

The normalization utilities prepare raw user inputs, validate retry structures, filter unknown options for downstream `fetch` calls, and check search parameters.

`normalizeRequestMethod` ensures standard HTTP methods are capitalized while preserving custom casing, and `normalizeRetryMethod` handles case-insensitive checks for methods like `GET` and `TRACE` [source/utils/normalize.ts:6-15]().

`normalizeRetryOptions` validates input shapes for `retry` configurations, enforces boundaries on `limit`, `maxRetryAfter`, and `backoffLimit`, and sets default backoff functions [source/utils/normalize.ts:37-100]().

`findUnknownOptions` scans request configuration objects against `requestOptionsRegistry` and `kyOptionKeys`, preserving unhandled attributes to forward directly to custom `fetch` implementations [source/utils/options.ts:5-30]().

`hasSearchParameters` inspects various search parameter representations (arrays, `URLSearchParams`, plain objects, strings) to determine if parameters need appending [source/utils/options.ts:32-61]().

```mermaid
graph TD
    A["RawUserOptions"] --> B["normalizeRetryOptions"]
    A --> C["findUnknownOptions"]
    A --> D["hasSearchParameters"]
    B --> E["NormalizedRetryConfig"]
    C --> F["FetchInitObject"]
    D --> G["BooleanHasParams"]
```
*Diagram 1: Natural language option preparation mapped to code entity functions in `source/utils/normalize.ts` and `source/utils/options.ts`.*

Sources: `source/utils/normalize.ts`, `source/utils/options.ts`

---

## 2. Body Management and Progress Tracking (`body.ts`)

Body utilities provide mechanisms to clean up abandoned streams, estimate payload sizes for upload progress calculations, transform streams with progress hooks, and preserve error associations on cloned responses.

- `cancelBody`: Fire-and-forget cancellation utility that invokes `.cancel()` on active request or response bodies when streams are abandoned or superseded [source/utils/body.ts:15-20]().
- `getBodySize`: Computes byte length approximations for various `BodyInit` types (`FormData`, `Blob`, `ArrayBuffer`, `string`, `URLSearchParams`), handling multipart boundary accounting for `FormData` [source/utils/body.ts:29-76]().
- `withProgress`: Wraps a `ReadableStream` in a `TransformStream` to intercept chunks, compute transfer percentages against `totalBytes`, and invoke `onDownloadProgress` or `onUploadProgress` callbacks [source/utils/body.ts:78-110]().
- `copyResponseMetadata`: Copies immutable properties (`url`, `redirected`, `type`, `headers`, `clone`) onto constructed response wrappers while preserving custom response size error bindings [source/utils/body.ts:112-148]().

```mermaid
graph TD
    Sub["StreamOrBodyInput"] -->|getBodySize| Size["ByteLengthCalculation"]
    Sub -->|cancelBody| Cancel["StreamCancellation"]
    Sub -->|withProgress| Pipe["TransformStreamProgressInterceptor"]
    Sub -->|copyResponseMetadata| Meta["ResponseMetadataAndErrors"]
```
*Diagram 2: Flow of body processing utilities in `source/utils/body.ts`.*

Sources: `source/utils/body.ts`

---

## 3. Timeout and Delay Utilities (`timeout.ts` & `delay.ts`)

These modules manage asynchronous execution timing, race conditions, and signal-based cancellation.

`timeout` implements a wrapper around `Promise.race`-like timeout behavior. It starts a `setTimeout` timer that triggers an `AbortController.abort()` and rejects with a `TimeoutError` if the fetch promise does not settle within the configured limit [source/utils/timeout.ts:11-46](). It also ensures late-arriving responses have their bodies canceled to prevent resource leaks [source/utils/timeout.ts:34-37]().

`delay` creates a cancellable promise resolved after a given number of milliseconds, attaching an event listener to an optional `AbortSignal` to immediately reject if aborted [source/utils/delay.ts:9-29]().

```mermaid
graph TD
    Req["RequestExecution"] -->|timeout.ts| TimeoutCheck["setTimeout & AbortController"]
    TimeoutCheck -->|Exceeded| TE["TimeoutError"]
    TimeoutCheck -->|Resolved| Resp["ResponseObject"]
    DelayCall["delay(ms)"] -->|delay.ts| AbortList["Signal EventListener"]
```
*Diagram 3: Natural language timeout/delay logic mapped to `timeout()` and `delay()` functions.*

Sources: `source/utils/timeout.ts`, `source/utils/delay.ts`

---

## 4. Error Type Guards (`type-guards.ts`)

Type guards safely narrow unknown caught errors into precise subclasses of `KyError`, taking cross-realm execution contexts (such as iframes or different JS runtimes) into account via `isErrorType` [source/utils/type-guards.ts:9-10]().

- `isKyError`: Checks the `isKyError` property flag [source/utils/type-guards.ts:36-39]().
- `isHTTPError`: Checks for `HTTPError` instances or matching name and brand [source/utils/type-guards.ts:59-61]().
- `isNetworkError`: Checks for `NetworkError` instances [source/utils/type-guards.ts:81-83]().
- `isTimeoutError`: Checks for `TimeoutError` instances [source/utils/type-guards.ts:103-105]().
- `isForceRetryError`: Checks for `ForceRetryError` instances [source/utils/type-guards.ts:130-132]().
- `isResponseSizeError`: Checks for `ResponseSizeError` instances [source/utils/type-guards.ts:153-155]().

Sources: `source/utils/type-guards.ts`

---

## 5. TypeScript Helpers (`types.ts`)

The `source/utils/types.ts` module exports structural type manipulation helpers used throughout the codebase.

`Mutable<T>` maps across the keys of type `T`, stripping the `readonly` modifier from each property to allow in-place mutations [source/utils/types.ts:1-3]().

Sources: `source/utils/types.ts`

---

# Page: Making Requests

# Making Requests

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [readme.md](readme.md)
- [test/main.ts](test/main.ts)

</details>



The primary API for Ky revolves around making HTTP requests using the `ky()` function or its method shortcuts. Ky is built on top of the Fetch API but provides a more ergonomic interface, automatic retries, and enhanced response handling [readme.md:12-35]().

## Overview of Request Initiation

Requests in Ky are initiated through a `KyInstance`, which is a function that can be called directly or via property shortcuts. Every request eventually flows through the core request handler, which orchestrates the request lifecycle, hooks, and retries [source/core/Ky.ts:50-110]().

Title: Request Initiation Architecture
```mermaid
graph TD
    subgraph "Natural Language Space"
        UserRequest["User HTTP Request"]
    end
    subgraph "Code Entity Space"
        UserRequest --> KyIndex["sourceIndexTs"]
        KyIndex --> KyClass["KyClassCreate"]
        KyClass --> RespPromise["ResponsePromiseTs"]
    end
```

Sources: [source/index.ts:1-50](), [source/core/Ky.ts:1-60]()

## HTTP Method Shortcuts

Ky provides convenience methods for the most common HTTP verbs. These shortcuts automatically set the `method` option for the request, simplifying the syntax compared to plain `fetch` [readme.md:21-25]().

| Method | Shortcut |
| :--- | :--- |
| `GET` | `ky.get(input, options?)` [readme.md:150-150]() |
| `POST` | `ky.post(input, options?)` [readme.md:151-151]() |
| `PUT` | `ky.put(input, options?)` [readme.md:152-152]() |
| `PATCH` | `ky.patch(input, options?)` [readme.md:153-153]() |
| `HEAD` | `ky.head(input, options?)` [readme.md:154-154]() |
| `DELETE` | `ky.delete(input, options?)` [readme.md:155-155]() |

For details, see [HTTP Method Shortcuts](#3.1).

Sources: [source/index.ts:14-17](), [readme.md:150-175]()

## Request Options

Ky extends the standard `RequestInit` options from the Fetch API with several powerful features. These include shortcuts for JSON bodies, URL search parameters, and hooks for lifecycle management [readme.md:93-97]().

*   **`json`**: Automatically stringifies an object and sets `Content-Type: application/json` [readme.md:185-192]().
*   **`searchParams`**: A flexible way to define query parameters using objects, strings, or `URLSearchParams` [readme.md:193-195]().
*   **`prefix`**: A base URL to prepend to the input [readme.md:168-168]().
*   **`retry`**: Configuration for automatic retry logic on failure [readme.md:26-26]().

For details, see [Request Options](#3.2).

Sources: [readme.md:93-97](), [readme.md:185-195](), [source/types/options.ts:18-102]()

## Response Handling

Unlike `fetch`, which returns a standard `Promise<Response>`, Ky returns a `ResponsePromise`. This object is a standard `Promise` but includes added convenience methods that allow you to parse the body directly [readme.md:97-100]().

Title: Response Handling Pipeline
```mermaid
graph LR
    subgraph "Natural Language Space"
        HTTPResponse["HTTP Response Stream"]
    end
    subgraph "Code Entity Space"
        HTTPResponse --> ResponsePromiseClass["ResponsePromiseTs"]
        ResponsePromiseClass --> BodyParser["jsonTextArrayBufferBytes"]
        ResponsePromiseClass --> HttpErrorClass["HTTPErrorTs"]
        ResponsePromiseClass --> SchemaValidator["StandardSchemaV1Ts"]
    end
```

Key features of `ResponsePromise`:
*   **Direct Body Parsing**: Call `.json()`, `.text()`, or `.blob()` directly on the returned promise [readme.md:97-100]().
*   **Automatic Error Handling**: Throws an `HTTPError` for non-2xx status codes automatically [readme.md:97-97]().
*   **Schema Validation**: The `.json()` method accepts a schema (e.g., Zod) to validate the response structure [readme.md:126-142]().

For details, see [Response Handling](#3.3).

Sources: [readme.md:97-148](), [source/types/ResponsePromise.ts:11-39](), [test/main.ts:146-162]()

## Relationship to Other Components

Making a request is the entry point into the broader Ky ecosystem. The options provided here influence the **Request Lifecycle**, trigger specific **Hooks**, and determine how **Error Handling** is processed if the network or server fails [source/core/Ky.ts:57-110]().

Sources: [source/core/Ky.ts:57-110]()

---

# Page: HTTP Method Shortcuts

# HTTP Method Shortcuts

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/types/ResponsePromise.ts](source/types/ResponsePromise.ts)
- [source/types/ky.ts](source/types/ky.ts)
- [test/headers.ts](test/headers.ts)
- [test/http-semantics.ts](test/http-semantics.ts)
- [test/methods.ts](test/methods.ts)

</details>



## Purpose and Scope

This page documents Ky's HTTP method convenience functions that provide shortcuts for making requests with specific HTTP methods (`get`, `post`, `put`, `patch`, `delete`, `head`, and `query`). These methods automatically set the `method` option, reducing boilerplate when making typed requests.

For information about general request options and configuration, see [Request Options](). For response handling and body parsing, see [Response Handling]().

Sources: [source/types/ky.ts:5-81]()

## Overview

Ky provides seven HTTP method shortcuts on each instance (`KyInstance`). These shortcuts are thin wrappers around the core functionality that automatically inject the appropriate HTTP method into the request options.

| Method | HTTP Method | Typical Use Case | Body Allowed | Type Parameter |
|--------|-------------|------------------|--------------|----------------|
| `get` | GET | Retrieve resources | No | `<T>` for response type |
| `post` | POST | Create resources | Yes | `<T>` for response type |
| `put` | PUT | Update/replace resources | Yes | `<T>` for response type |
| `patch` | PATCH | Partially update resources | Yes | `<T>` for response type |
| `delete` | DELETE | Delete resources | Yes | `<T>` for response type |
| `head` | HEAD | Retrieve headers only | No | No type parameter |
| `query` | QUERY | Query resources with a request body | Yes | `<T>` for response type |

Sources: [source/types/ky.ts:27-81](), [test/methods.ts:79-97]()

## Method Shortcut Creation Flow

The following diagram bridges the natural language conceptual space to code entities involved in creating and configuring method shortcuts across Ky instances.

```mermaid
graph TB
    subgraph "Natural Language Space"
    "ConvenienceMethods"
    "RequestTypeOptions"
    "MergedConfiguration"
    end

    subgraph "Code Entity Space"
    createInstance["createInstance() [source/index.ts:10]"]
    KyInstanceType["KyInstance [source/types/ky.ts:5]"]
    KyCreate["Ky.create() [source/core/Ky.ts:25]"]
    ResponsePromise["ResponsePromise [source/types/ResponsePromise.ts:9]"]
    end

    "ConvenienceMethods" --- createInstance
    "RequestTypeOptions" --- KyInstanceType
    "MergedConfiguration" --- KyCreate

    createInstance --> KyInstanceType
    KyInstanceType -- "Defines get, post, put, delete, patch, head, query" --> KyCreate
    KyCreate --> ResponsePromise
```

**Method Creation Process**: Each HTTP method shortcut is defined on the `KyInstance` type and implemented at runtime via instance methods. The shortcut automatically merges `{method}` into the options before passing them to `Ky.create()`, eliminating the need for users to manually specify the method.

Sources: [source/types/ky.ts:5-81](), [source/index.ts:10-17]()

## Implementation Details

### Shortcut Function Signature

Each method shortcut follows a consistent invocation and execution flow:

```mermaid
graph LR
    subgraph "Natural Language Space"
    "UserShortcutCall"
    "NormalizedOptions"
    end

    subgraph "Code Entity Space"
    UserCall["ky.get(url, options) [source/types/ky.ts:32]"]
    ValidateAndMerge["validateAndMerge() [source/utils/merge.ts:16]"]
    KyCreate["Ky.create(input, options) [source/core/Ky.ts:25]"]
    end

    "UserShortcutCall" --- UserCall
    "NormalizedOptions" --- ValidateAndMerge

    UserCall --> ValidateAndMerge
    ValidateAndMerge --> KyCreate
```

The implementation shows that each shortcut:
1. Accepts `input: Input` (URL, Request, or string) and optional `options: Options` [source/types/ky.ts:24-80]().
2. Combines instance defaults, user options, and the specific `{method}` via merging utilities [source/index.ts:16]().
3. Delegates to `Ky.create()` with the merged options [source/core/Ky.ts:25]().
4. Returns a `ResponsePromise<T>` for type-safe response handling [source/types/ResponsePromise.ts:9]().

Sources: [source/types/ky.ts:24-80](), [source/types/ResponsePromise.ts:9-71]()

## Usage Examples

### Basic GET Request

```typescript
// Retrieve data with automatic type inference
const user = await ky.get<User>('https://api.example.com/users/123').json();
```

From tests at [test/methods.ts:130-138]():
```typescript
await ky.get(server.url).text();
```

### POST Request with JSON Body

```typescript
// Create a new resource
const response = await ky.post('https://api.example.com/users', {
  json: {
    name: 'John Doe',
    email: 'john@example.com'
  }
}).json();
```

### PUT Request

```typescript
const result = await ky.put(server.url, {json: {updated: true}}).json();
```

### PATCH Request

```typescript
const result = await ky.patch(server.url, {json: {name: 'New Name'}}).json();
```

### DELETE Request

```typescript
const result = await ky.delete(server.url).json();
```

### HEAD Request

```typescript
// HEAD requests return an empty body
const response = await ky.head(server.url);
const contentLength = response.headers.get('content-length');
```

Sources: [test/methods.ts:130-138](), [test/http-semantics.ts:15-38]()

### QUERY Request

Ky supports the `QUERY` HTTP method (often used for search or complex filter payloads where a GET body is semantically undesirable):

```typescript
const results = await ky.query('https://api.example.com/search', {
  json: {filter: {status: 'active'}}
}).json();
```

Sources: [test/methods.ts:79-97]()

## Method-Specific Behaviors

### GET, HEAD, and QUERY Normalization & Restrictions

- **GET and HEAD**: GET and HEAD methods cannot have a request body according to HTTP semantics. Ky enforces this restriction by throwing an error if you attempt to use `body` or `json` options with these methods.
- **Method Normalization**: Methods passed in options (such as `'get'`, `'query'`, `'Patch'`, `'Delete'`) are automatically normalized to uppercase standard forms (e.g., `'GET'`, `'QUERY'`, `'PATCH'`, `'DELETE'`), while custom methods preserve their casing [test/methods.ts:38-128]().

Sources: [test/methods.ts:38-128](), [test/http-semantics.ts:7-39]()

## Type Safety with Generic Parameters

All HTTP method shortcuts except `head` support generic type parameters for type-safe response parsing [source/types/ky.ts:24-80]().

### Type Flow Diagram

```mermaid
graph LR
    subgraph "Natural Language Space"
    "ExpectedOutputType"
    "AsyncResponsePromise"
    "TypedParsedData"
    end

    subgraph "Code Entity Space"
    MethodCall["ky.get<User>(url) [source/types/ky.ts:32]"]
    ResponsePromiseType["ResponsePromise<User> [source/types/ResponsePromise.ts:9]"]
    JsonMethod[".json() [source/types/ResponsePromise.ts:25]"]
    TypedResult["Promise<User>"]
    end

    "ExpectedOutputType" --- MethodCall
    "AsyncResponsePromise" --- ResponsePromiseType
    "TypedParsedData" --- TypedResult

    MethodCall --> ResponsePromiseType
    ResponsePromiseType --> JsonMethod
    JsonMethod --> TypedResult
```

**Type Parameter Propagation**: The generic type `T` specified when calling a method shortcut propagates directly to the `ResponsePromise<T>`, ensuring that body parsing methods like `.json()` return correctly typed values.

Sources: [source/types/ky.ts:24-80](), [source/types/ResponsePromise.ts:9-71]()

## Instance Methods vs. Shortcuts

HTTP method shortcuts are available on all Ky instances, including the default instance, instances created with `ky.create()`, and instances created with `ky.extend()` [source/types/ky.ts:5-124]().

**Instance Inheritance**: When you create or extend an instance, all seven HTTP method shortcuts are bound to the instance's default configuration and options [source/types/ky.ts:83-123]().

Sources: [source/types/ky.ts:5-124]()

## Relationship to Core ky() Function

The core `ky()` function can also be used with any HTTP method by specifying the `method` option explicitly [source/types/ky.ts:24](). The shortcuts are convenience wrappers around the base instance function.

**Recommendation**: Use method shortcuts for clarity, brevity, and improved readability. Use the core `ky()` function when you need to dynamically determine the HTTP method at runtime.

Sources: [source/types/ky.ts:24-80]()

## Integration with Other Features

### Works with All Request Options

Method shortcuts accept all standard Ky options and merge them seamlessly. For example, the `json` option combines automatically with `ky.post()` or `ky.query()`.

### Works with Context and Hooks

Method shortcuts fully integrate with the context system and lifecycle hooks (`init`, `beforeRequest`, `afterResponse`, etc.). Context and options are preserved across hooks regardless of which method shortcut is invoked.

Sources: [source/types/ky.ts:24-80](), [test/methods.ts:38-97]()

---

# Page: Request Options

# Request Options

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/types/options.ts](source/types/options.ts)
- [test-d/request-options.ts](test-d/request-options.ts)
- [test/request-options.ts](test/request-options.ts)

</details>



This page provides a comprehensive reference for all configuration options available when making HTTP requests with Ky. Request options control every aspect of request behavior, from basic HTTP settings to advanced features like retries, hooks, and progress tracking.

For information about instance-level defaults and option inheritance, see [Timeout and Cancellation](#5.3). For details on how hooks work, see [Request Body](#6.2). For retry configuration specifics, see [Headers](#6.1).

Sources: [source/types/options.ts:1-153](), [test/request-options.ts:1-48]()

## Overview

Request options in Ky consist of two categories: standard Fetch API options (inherited from `RequestInit`) and Ky-specific extensions. Options can be specified at three levels:

1.  **Default instance options** - Set via `ky.create()` or `ky.extend()`.
2.  **Per-request options** - Passed to individual method calls.
3.  **Merged options** - Combination of instance and request options.

Options are validated, merged, and normalized before being passed to the request lifecycle. The merging process follows special rules for certain option types (headers, hooks, searchParams, context, and signals). Furthermore, passing `undefined` for options allows clearing inherited instance defaults (e.g., `{body: undefined}`) [test/request-options.ts:4-28]().

```mermaid
graph LR
    UserOpts["User Options<br/>(Options)"]
    InstanceOpts["Instance Defaults<br/>(Options)"]
    Validate["validateAndMerge<br/>source/utils/merge.ts:6-14"]
    DeepMerge["deepMerge<br/>source/utils/merge.ts:86-175"]
    Internal["InternalOptions<br/>Required fields set"]
    Normalized["NormalizedOptions<br/>Read-only for hooks"]
    
    UserOpts --> Validate
    InstanceOpts --> Validate
    Validate --> DeepMerge
    DeepMerge --> Internal
    Internal --> Normalized
    
    DeepMerge -.special handling.-> Headers["mergeHeaders<br/>source/utils/merge.ts:16-30"]
    DeepMerge -.special handling.-> Hooks["mergeHooks<br/>source/utils/merge.ts:38-45"]
    DeepMerge -.special handling.-> SearchParams["appendSearchParameters<br/>source/utils/merge.ts:47-83"]
    DeepMerge -.special handling.-> Context["Shallow merge<br/>source/utils/merge.ts:109-122"]
    DeepMerge -.special handling.-> Signal["AbortSignal.any<br/>source/utils/merge.ts:103-106"]
```

**Options Processing Flow**

Sources: [source/utils/merge.ts:6-175](), [source/types/options.ts:312-384](), [test/request-options.ts:4-28]()

## Option Types Structure

The type system defines three levels of option representations to ensure type safety throughout the request lifecycle.

```mermaid
graph TB
    subgraph "Type Hierarchy"
        Options["Options<br/>User-facing API<br/>source/types/options.ts:312-356"]
        KyOptions["KyOptions<br/>Ky-specific options<br/>source/types/options.ts:40-300"]
        RequestInit["RequestInit<br/>Standard Fetch API"]
        
        Options -->|extends| KyOptions
        Options -->|extends| RequestInit
        
        InternalOptions["InternalOptions<br/>Internal representation<br/>source/types/options.ts:358-368<br/>- All required fields set<br/>- Headers: Required&lt;Headers&gt;<br/>- Hooks: Required&lt;Hooks&gt;<br/>- Retry: Required&lt;RetryOptions&gt;"]
        
        NormalizedOptions["NormalizedOptions<br/>Hook-safe read-only view<br/>source/types/options.ts:373-384<br/>- method: NonNullable<br/>- retry: RetryOptions<br/>- prefixUrl: string<br/>- context: Record&lt;string, unknown&gt;"]
        
        Options --> InternalOptions
        InternalOptions --> NormalizedOptions
    end
```

**Type Hierarchy**

Sources: [source/types/options.ts:40-384]()

## Core HTTP Options

These options control basic HTTP request behavior and are inherited from the standard Fetch API.

### method

**Type:** `string`  
**Default:** `'get'`

HTTP method used to make the request. Standard methods (`GET`, `POST`, `PUT`, `PATCH`, `HEAD`, `DELETE`) are automatically uppercased by `normalizeRequestMethod` to avoid server errors due to case sensitivity [source/utils/normalize.ts:5-6]().

```typescript
// Automatically uppercased
await ky('https://api.example.com', { method: 'post' });
```

Sources: [source/types/options.ts:16-17](), [source/utils/normalize.ts:5-6]()

### headers

**Type:** `KyHeadersInit`  
**Default:** `{}`

HTTP headers for the request. Accepts a `Headers` instance or plain object [source/types/options.ts:39](). Headers can be removed in extended instances or per-request by passing `undefined` as the value [source/utils/merge.ts:25-27](), [test/request-options.ts:4-28]().

**Merging behavior:** When multiple header sources are present, they are merged additively. If a header value is explicitly `undefined`, the header is deleted from the result [source/utils/merge.ts:16-30]().

Sources: [source/types/options.ts:39](), [source/utils/merge.ts:16-30](), [test/request-options.ts:4-28]()

### body

**Type:** `BodyInit`  
**Default:** `undefined`

Request body. Cannot be used with `GET` or `HEAD` methods [test/main.ts:134-152](). The `json` option overrides this if both are specified [test/main.ts:174-195](). Passing `undefined` clears an inherited parent body [test/request-options.ts:4-28]().

Sources: [test/main.ts:134-152](), [test/main.ts:174-195](), [test/request-options.ts:4-28]()

### signal

**Type:** `AbortSignal`  
**Default:** `undefined`

`AbortSignal` for request cancellation. When multiple signals are provided (from instance and request options), they are combined using `AbortSignal.any()` [source/utils/merge.ts:103-106]().

Sources: [source/utils/merge.ts:103-106]()

## Ky-Specific Options

These options extend the standard Fetch API with additional functionality specific to Ky.

### json

**Type:** `unknown`  
**Default:** `undefined`

Shortcut for sending JSON. Accepts any plain object or value, which will be stringified using `JSON.stringify()` (or `stringifyJson`) and sent in the body with the `application/json` content-type header [source/types/options.ts:45-53](). This option overrides the `body` option [test/main.ts:174-195]().

Sources: [source/types/options.ts:45-53](), [test/main.ts:174-195]()

### searchParams

**Type:** `SearchParamsOption`  
**Default:** `undefined`

Search parameters to include in the request URL. Setting this will merge with any existing search parameters in the input URL [source/types/options.ts:119-127](). Supports `string`, `Record`, `URLSearchParams`, and arrays [source/types/options.ts:6-14]().

Sources: [source/types/options.ts:6-14](), [source/types/options.ts:119-127]()

### baseUrl

**Type:** `URL | string`  
**Default:** `undefined`

A base URL to resolve the `input` against. Useful for creating niche-specific Ky instances via `ky.extend()` [source/types/options.ts:130-151]().

Sources: [source/types/options.ts:130-151]()

### retry

**Type:** `RetryOptions | number`  
**Default:** See [source/utils/normalize.ts:16-26]()

Controls retry behavior. If a number is provided, it is used as the `limit` [source/utils/normalize.ts:28-34]().

**Default values:**
- `limit`: `2`
- `methods`: `['get', 'put', 'head', 'delete', 'options', 'trace']`
- `statusCodes`: `[408, 413, 429, 500, 502, 503, 504]`
- `afterStatusCodes`: `[413, 429, 503]`
- `delay`: `attemptCount => 0.3 * (2 ** (attemptCount - 1)) * 1000`

Sources: [source/utils/normalize.ts:16-53](), [source/types/retry.ts:15-175]()

### timeout

**Type:** `number | false`  
**Default:** `10000`

Timeout in milliseconds for getting a response. Set to `false` to disable.

Sources: [source/types/options.ts:45-153]()

### hooks

**Type:** `Hooks`  
**Default:** `{}`

Lifecycle hooks: `init`, `beforeRequest`, `afterResponse`, `beforeRetry`, and `beforeError` [source/types/hooks.ts:1-74](). The `init` hook can mutate options, including clearing inherited request options like `body` or `credentials` [test/request-options.ts:30-48]().

Sources: [source/types/hooks.ts:1-74](), [test/request-options.ts:30-48]()

### onDownloadProgress / onUploadProgress

**Type:** `(progress: Progress, chunk: Uint8Array) => void`

Callbacks for monitoring transfer progress. The `Progress` object contains `percent`, `transferredBytes`, and `totalBytes` [source/types/options.ts:21-36]().

Sources: [source/types/options.ts:21-36]()

### parseJson / stringifyJson

Custom functions for JSON handling. `parseJson` receives the response text and a context object containing `request` and `response` [source/types/options.ts:55-90](). `stringifyJson` defines how the `json` option is serialized [source/types/options.ts:92-117]().

Sources: [source/types/options.ts:55-117]()

### context

**Type:** `Record<string, unknown>`  
**Default:** `{}`

User-defined data passed to hooks. It is shallow merged during option merging [source/utils/merge.ts:109-122]().

Sources: [source/types/options.ts:45-153](), [source/utils/merge.ts:109-122]()

## Options Merging Behavior

Options from multiple sources are merged using `deepMerge` [source/utils/merge.ts:86-175](). Setting options to `undefined` explicitly clears inherited values (such as `cache`, `credentials`, and `body`) [test/request-options.ts:4-28](), [test-d/request-options.ts:3-13]().

### Strategy Table

| Option | Merge Strategy | Implementation |
| :--- | :--- | :--- |
| `headers` | Additive merge; `undefined` removes key | `mergeHeaders` [source/utils/merge.ts:16-30]() |
| `hooks` | Array concatenation; `undefined` clears | `mergeHooks` [source/utils/merge.ts:38-45]() |
| `searchParams` | Appended via `URLSearchParams` | `appendSearchParameters` [source/utils/merge.ts:47-83]() |
| `context` | Shallow merge (top-level only) | [source/utils/merge.ts:109-122]() |
| `signal` | Combined via `AbortSignal.any()` | [source/utils/merge.ts:103-106]() |
| `json` | Deep merge if both are objects | [source/utils/merge.ts:133-150]() |

Sources: [source/utils/merge.ts:16-175](), [test/request-options.ts:4-28](), [test-d/request-options.ts:3-13]()

---

# Page: Response Handling

# Response Handling

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/types/ResponsePromise.ts](source/types/ResponsePromise.ts)
- [source/types/ky.ts](source/types/ky.ts)
- [test-d/response-promise.ts](test-d/response-promise.ts)
- [test/body-size.ts](test/body-size.ts)
- [test/bytes.ts](test/bytes.ts)
- [test/http-metadata.ts](test/http-metadata.ts)
- [test/http-redirects.ts](test/http-redirects.ts)
- [test/http-response-bodies.ts](test/http-response-bodies.ts)
- [test/response-consumption.ts](test/response-consumption.ts)
- [test/response-handling.ts](test/response-handling.ts)
- [test/validation.ts](test/validation.ts)

</details>



This page documents how Ky handles HTTP responses, focusing on the `ResponsePromise` type, its convenient body parsing methods (`json`, `text`, `arrayBuffer`, `blob`, `bytes`, `formData`), response consumption rules, response metadata, and redirect behaviors. Unlike the standard Fetch API, Ky provides enhanced response handling with automatic error checking, direct body method access, and TypeScript-friendly generics.

Sources: [source/types/ResponsePromise.ts:1-5]()

## ResponsePromise Type

Ky's HTTP methods return a `ResponsePromise<T>` instead of a standard `Promise<Response>`. This type extends `Promise<KyResponse<T>>` with additional body parsing methods that can be called directly without awaiting the response first.

```mermaid
graph TB
    subgraph "ResponseTypeHierarchy"
        ResponsePromise["ResponsePromise<T>"]
        KyResponse["KyResponse<T>"]
        NativeResponse["NativeResponse"]
    end
    
    subgraph "BodyMethods"
        json["json<J>"]
        text["text"]
        arrayBuffer["arrayBuffer"]
        blob["blob"]
        formData["formData"]
        bytes["bytes"]
    end
    
    ResponsePromise -->|"extends"| KyResponse
    KyResponse -->|"extends"| NativeResponse
    
    ResponsePromise -.->|"shortcuts"| json
    ResponsePromise -.->|"shortcuts"| text
    ResponsePromise -.->|"shortcuts"| arrayBuffer
    ResponsePromise -.->|"shortcuts"| blob
    ResponsePromise -.->|"shortcuts"| formData
    ResponsePromise -.->|"shortcuts"| bytes
```

**Sources:** [source/types/ResponsePromise.ts:9-71](), [source/types/ky.ts:5-24]()

The `ResponsePromise` interface exposes the following parsing methods:

| Method | Return Type | Description |
|--------|-------------|-------------|
| `json<JsonType>()` | `Promise<JsonType>` | Parses response body as JSON |
| `json(schema)` | `Promise<InferredOutput>` | Parses JSON and validates with a Standard Schema validator |
| `text()` | `Promise<string>` | Returns response body as text |
| `arrayBuffer()` | `Promise<ArrayBuffer>` | Returns response body as ArrayBuffer |
| `blob()` | `Promise<Blob>` | Returns response body as Blob |
| `formData()` | `Promise<FormData>` | Parses response body as FormData |
| `bytes()` | `Promise<Uint8Array>` | Returns response body as raw bytes (when supported by runtime) |

**Sources:** [source/types/ResponsePromise.ts:9-70]()

## Direct Body Method Access and Execution Flow

When calling a shortcut method like `ky.get(url).json()`, Ky delays the actual fetch execution slightly to configure appropriate headers (such as `Accept`) based on the selected body method.

```mermaid
sequenceDiagram
    participant User
    participant KyInstance as "KyInstance"
    participant ResponsePromise as "ResponsePromise"
    participant BodyMethod as "json() / text()"
    
    User->>KyInstance: "ky.get(url)"
    KyInstance->>ResponsePromise: "returns ResponsePromise"
    Note over ResponsePromise: "Deferred execution pending"
    
    User->>BodyMethod: "Calls body method on promise"
    BodyMethod->>BodyMethod: "Awaits internal response"
    BodyMethod->>BodyMethod: "Validates HTTP status (throws HTTPError if not 2xx)"
    BodyMethod->>BodyMethod: "Consumes and parses body stream"
    BodyMethod-->>User: "Returns parsed result"
```

**Sources:** [source/types/ResponsePromise.ts:1-5](), [test/response-consumption.ts:96-113]()

## Body Parsing Methods

### .json()

The `.json()` method parses response bodies as JSON. It supports standard type parameters as well as Standard Schema validation (e.g., Zod 3.24+).

```typescript
import ky from 'ky';
import {z} from 'zod';

const userSchema = z.object({name: z.string()});
const user = await ky('/api/user').json(userSchema);
```

**Sources:** [source/types/ResponsePromise.ts:25-68]()

### .text(), .arrayBuffer(), .blob(), and .formData()

These methods wrap the corresponding standard `Response` body readers while enforcing Ky's HTTP status validation (throwing `HTTPError` on non-2xx codes unless `throwHttpErrors: false` is set).

**Sources:** [source/types/ResponsePromise.ts:10-14](), [test/response-consumption.ts:43-61]()

### .bytes()

The `.bytes()` method extracts raw bytes as a `Uint8Array`. It is conditionally exposed on `ResponsePromise` depending on runtime support for `Response.prototype.bytes()`.

```typescript
const bytes = await ky(url).bytes();
```

Sources: [source/types/ResponsePromise.ts:16-22](), [test/bytes.ts:8-29]()

## Response Consumption Rules

Once a response body is read via any body method or consumed directly, the underlying stream is locked and marked as used (`response.bodyUsed === true`). Attempting to consume it a second time or clone an unusable stream throws a `TypeError`.

```mermaid
graph TB
    CallMethod["Body Method Invoked"]
    CheckUsed{"response.bodyUsed?"}
    ThrowTypeError["Throw TypeError (Body unusable)"]
    Consume["Consume Stream Once"]
    Success["Return Parsed Data"]
    
    CallMethod --> CheckUsed
    CheckUsed -->|"True"| ThrowTypeError
    CheckUsed -->|"False"| Consume
    Consume --> Success
```

**Sources:** [test/response-consumption.ts:96-113](), [test/response-handling.ts:74-85]()

If `maxResponseSize` is exceeded during consumption, Ky throws a `ResponseSizeError`, which persists across retried reads or stream cloning operations.

**Sources:** [test/response-handling.ts:74-112]()

## HTTP Metadata and Redirects

Ky preserves complete response metadata, including multi-value headers like `Set-Cookie` via `response.headers.getSetCookie()`, through cloning, custom parsers, and error structures (`HTTPError.response`).

**Sources:** [test/http-metadata.ts:5-66]()

### Redirect Handling

Ky follows standard HTTP redirect statuses (301, 302, 303, 307, 308) according to the Fetch specification, automatically handling method rewriting (e.g., converting POST to GET on 303 redirects) and relative `Location` URL resolution.

```mermaid
graph TB
    Request["Initial Request (e.g., 303 See Other)"]
    CheckStatus{"Redirect Status?"}
    Rewrite["Rewrite Method to GET if needed"]
    ResolveLocation["Resolve relative Location header"]
    DispatchRedirect["Dispatch Follow-up Request"]
    
    Request --> CheckStatus
    CheckStatus -->|"301/302/303/307/308"| Rewrite
    Rewrite --> ResolveLocation
    ResolveLocation --> DispatchRedirect
```

**Sources:** [test/http-redirects.ts:6-58](), [test/http-redirects.ts:122-139]()

Options such as `redirect: 'manual'` or `redirect: 'error'` can be supplied to override default follow behavior, returning manual redirect responses or throwing a `NetworkError`.

**Sources:** [test/http-redirects.ts:83-120]()

---

# Page: Instance Management

# Instance Management

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/index.ts](source/index.ts)
- [source/types/hooks.ts](source/types/hooks.ts)
- [source/utils/merge.ts](source/utils/merge.ts)
- [test/context.ts](test/context.ts)

</details>



## Purpose and Scope

This page provides a high-level overview of how Ky instances work, how they are constructed via factory functions, and how configuration is inherited or merged across instances. Ky uses a factory pattern that allows you to create and extend instances with custom default options, enabling configuration reuse across multiple requests.

This is a parent page. For detailed technical information and advanced patterns, refer to the following child pages:
- Creating Instances with `ky.create()` — see [Creating Instances](#4.1)
- Extending Instances with `ky.extend()` and callbacks — see [Extending Instances](#4.2)
- Options Merging Strategy and `replaceOption` markers — see [Options Merging Strategy](#4.3)

Sources: [source/index.ts:33-56]()

## What is a Ky Instance

A Ky instance is a callable `KyInstance` function object that provides HTTP method shortcuts (`get`, `post`, `put`, etc.) alongside factory methods (`create`, `extend`) and control symbols (`stop`, `retry`) [source/index.ts:33-56](). Each instance maintains its own closed-over default options, which are validated and merged with per-request options upon invocation [source/index.ts:35-40]().

```mermaid
graph TB
    subgraph "Code Entity Space"
        CI["createInstance() source/index.ts"] --> KI["KyInstance ky source/index.ts"]
        KI --> Methods["requestMethods source/core/constants.ts"]
        KI --> Create["ky.create() source/index.ts"]
        KI --> Extend["ky.extend() source/index.ts"]
        Create --> VM["validateAndMerge() source/utils/merge.ts"]
        Extend --> VM
        VM --> KyC["Ky.create() source/core/Ky.ts"]
    end
```

**Diagram: Instance Factory and Execution Flow**

Sources: [source/index.ts:33-56](), [source/utils/merge.ts:63-71]()

## 4.1 Creating Instances

The `ky.create()` method initializes a brand-new, independent Ky instance with custom default options [source/index.ts:42-42](). Unlike extended instances, a created instance starts fresh and does not inherit defaults from the parent instance it was spawned from, except when explicitly provided. 

For detailed usage, option validation rules, and examples, see [Creating Instances](#4.1).

Sources: [source/index.ts:42-42]()

## 4.2 Extending Instances

The `ky.extend()` method creates a child instance that inherits and builds upon the parent instance's configuration [source/index.ts:43-50](). It supports both static options objects and a callback form `(parentDefaults) => newDefaults` that receives a deep-cloned copy of the parent's defaults.

For detailed callback behaviors and merging mechanics, see [Extending Instances](#4.2).

```mermaid
graph LR
    subgraph "Code Entity Space"
        Parent["Parent KyInstance"] -->|ky.extend(newDefaults)| Check{"Is Function?"}
        Check -->|Yes| CB["Callback: parentDefaults => newDefaults"]
        Check -->|No| Merge["validateAndMerge(parent, newDefaults)"]
        CB --> Merge
        Merge --> Child["Child KyInstance"]
    end
```

**Diagram: Instance Extension Flow**

Sources: [source/index.ts:43-50](), [source/utils/merge.ts:63-71]()

## 4.3 Options Merging Strategy

When instances are created or extended, or when requests are dispatched, Ky merges options using `validateAndMerge()` [source/utils/merge.ts:63-71]() and `deepClone()` [source/utils/merge.ts:129-167](). Certain options have specialized merging behaviors:
- **Headers:** Merged case-insensitively, with `undefined` acting as a deletion marker [source/utils/merge.ts:73-86]().
- **Hooks:** Appended into combined execution arrays rather than overwritten.
- **Search Parameters:** Accumulated or combined.
- **Context:** Shallowly merged across extensions [test/context.ts:204-240]().
- **`replaceOption()`:** Wraps values to force complete replacement instead of appending or merging [source/utils/merge.ts:53-61]().

For comprehensive details on how options combine across hierarchy levels, see [Options Merging Strategy](#4.3).

Sources: [source/utils/merge.ts:53-86](), [test/context.ts:204-240]()

---

# Page: Creating Instances

# Creating Instances

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/index.ts](source/index.ts)
- [source/types/hooks.ts](source/types/hooks.ts)
- [test/context.ts](test/context.ts)
- [test/main.ts](test/main.ts)

</details>



This document covers the `ky.create()` method for creating new Ky instances with custom default options. For creating instances that inherit from a parent instance, see [Extending Instances](4.2). For details on how options are merged, see [Options Merging Strategy](4.3).

## Purpose and Scope

The `ky.create()` method creates a new Ky instance with completely fresh defaults, without inheriting any configuration from its parent. This is useful when you need isolated configurations for different API clients, endpoints, or environments.

**Key Characteristics:**
- Creates a new instance with **no inheritance** from parent defaults.
- Returns a fully-functional `KyInstance` with all HTTP method shortcuts.
- Accepts any valid `Options` object as default configuration.
- Validates that the options argument is a plain object.

Sources: [source/index.ts:33-56]()

## Basic Usage

```typescript
import ky from 'ky';

// Create an API client with custom defaults
const api = ky.create({
	prefixUrl: 'https://example.com/api',
	headers: {
		Authorization: 'Bearer token123',
	},
	timeout: 30000,
	retry: {
		limit: 3,
	},
});

// Use the instance like the default ky
const response = await api.get('users/123');
const user = await api.post('users', {json: {name: 'John'}}).json();
```

Sources: [source/index.ts:33-56](), [test/context.ts:69-72]()

## Instance Factory Architecture

The following diagram shows how `createInstance()` creates new Ky instances and wires up all methods:

**Instance Creation Flow**
```mermaid
graph TB
    Create["ky.create(newDefaults)"]
    ValidateAndMerge["validateAndMerge(newDefaults)"]
    CreateInstance["createInstance(defaults)"]
    
    subgraph "createInstance Function"
        MainFunc["Main ky function<br/>(input, options)"]
        MethodLoop["Loop over requestMethods<br/>['get', 'post', 'put', ...]"]
        AttachMethods["Attach HTTP method shortcuts"]
        AttachCreate["Attach .create() method"]
        AttachExtend["Attach .extend() method"]
        AttachSymbols["Attach .stop and .retry symbols"]
        Return["Return KyInstance"]
    end
    
    KyInstance["New KyInstance<br/>- ky(input, options)<br/>- ky.get/post/put/...<br/>- ky.create()<br/>- ky.extend()<br/>- ky.stop<br/>- ky.retry"]
    
    Create --> ValidateAndMerge
    ValidateAndMerge --> CreateInstance
    CreateInstance --> MainFunc
    MainFunc --> MethodLoop
    MethodLoop --> AttachMethods
    AttachMethods --> AttachCreate
    AttachCreate --> AttachExtend
    AttachExtend --> AttachSymbols
    AttachSymbols --> Return
    Return --> KyInstance
```

**Implementation Details:**

The `createInstance` function in [source/index.ts:33-56]() performs these steps:

1.  **Creates main function** ([source/index.ts:35]()): The core function that accepts `(input, options)` and calls `createRequest()` with merged defaults.
2.  **Attaches HTTP methods** ([source/index.ts:37-40]()): Loops through `requestMethods` and creates convenience methods that preset the method option.
3.  **Attaches factory methods** ([source/index.ts:42-50]()): Adds `.create()` and `.extend()` methods for creating child instances.
4.  **Attaches symbols** ([source/index.ts:52-53]()): Adds `ky.stop` and `ky.retry` symbols for flow control.

Sources: [source/index.ts:33-56]()

## Instance Properties and Methods

Each created instance is a complete `KyInstance` (defined in [source/types/ky.ts]()) with the following interface:

| Property/Method | Type | Description |
| :--- | :--- | :--- |
| `ky(input, options)` | Function | Main request function, calls `createRequest` with merged defaults. |
| `ky.get(input, options)` | Function | GET request with preset method. |
| `ky.post(input, options)` | Function | POST request with preset method. |
| `ky.put(input, options)` | Function | PUT request with preset method. |
| `ky.patch(input, options)` | Function | PATCH request with preset method. |
| `ky.delete(input, options)` | Function | DELETE request with preset method. |
| `ky.head(input, options)` | Function | HEAD request with preset method. |
| `ky.create(newDefaults)` | Function | Create a new instance with no inheritance. |
| `ky.extend(newDefaults)` | Function | Create a child instance that inherits defaults. |
| `ky.stop` | Symbol | Symbol for stopping retries in hooks. |
| `ky.retry` | Symbol | Symbol for forcing retries in hooks. |

Sources: [source/index.ts:33-56]()

## Default Options Merging

When creating an instance, the provided defaults are validated and stored. On each request, these defaults are merged with per-request options:

**Merging Sequence**
```mermaid
sequenceDiagram
    participant User
    participant Create as "ky.create(defaults)"
    participant Validate as "validateAndMerge"
    participant Instance as "KyInstance"
    participant Request as "ky.get(url, options)"
    participant Merge as "validateAndMerge"
    participant Core as "createRequest"
    
    User->>Create: "Pass default options"
    Create->>Validate: "Validate defaults"
    Validate-->>Create: "Validated defaults"
    Create->>Instance: "Return new instance"
    
    User->>Request: "Make request with options"
    Request->>Merge: "validateAndMerge(defaults, options, {method})"
    Merge-->>Request: "Merged options"
    Request->>Core: "Create and execute request"
    Core-->>User: "ResponsePromise"
```

**Merging Behavior:**

When the instance is called, options are merged in this order:
1.  Instance defaults (set in `ky.create()`).
2.  Per-request options (passed to method call).
3.  Method preset (e.g., `{method: 'get'}` for `ky.get()`).

Sources: [source/index.ts:33-40]()

## Input Validation

The `ky.create()` method uses `validateAndMerge` to ensure that the options argument is structured correctly:

```typescript
// Valid calls
ky.create({prefixUrl: 'https://api.com'});
ky.create({});
ky.create(); // undefined is allowed
```

The validation occurs internally within `validateAndMerge` called by `ky.create` ([source/index.ts:42]()), which checks each source argument to ensure it's either `undefined` or a plain object.

Sources: [source/index.ts:42]()

## Instance Isolation

Instances created with `ky.create()` are **completely isolated** from their parent:

**Isolation Hierarchy**
```mermaid
graph TB
    DefaultKy["Default ky instance<br/>(Internal Defaults)"]
    
    Api1["ky.create({prefixUrl: 'api1.com'})"]
    Api2["ky.create({prefixUrl: 'api2.com'})"]
    
    Api1Sub["api1.create({timeout: 5000})"]
    
    DefaultKy -.no inheritance.-> Api1
    DefaultKy -.no inheritance.-> Api2
    Api1 -.no inheritance.-> Api1Sub
```

**Key Points:**
- Changes to the parent instance (the `ky` export) do not affect child instances created via `.create()`.
- Each instance maintains its own default options via the closure in `createInstance` [source/index.ts:33-56]().
- Nested `.create()` calls invoke `createInstance(validateAndMerge(newDefaults))` [source/index.ts:42](), starting with an empty base.

Sources: [source/index.ts:33-56]()

## Code Entity Mapping

The following diagram maps the conceptual flow to actual code entities:

**Entity Mapping**
```mermaid
graph TB
    UserCall["User calls ky.create(defaults)"]
    
    subgraph "source/index.ts"
        KyCreate["ky.create property<br/>Line 42"]
        CreateInstanceCall["createInstance(validateAndMerge(newDefaults))"]
        CreateInstanceFunc["createInstance function<br/>Lines 33-56"]
        MainKy["ky function<br/>Line 35"]
        Methods["HTTP methods<br/>Lines 37-40"]
    end
    
    subgraph "source/utils/merge.ts"
        ValidateAndMerge["validateAndMerge"]
        DeepMerge["deepMerge"]
    end
    
    subgraph "source/core/Ky.ts"
        KyClass["Ky.create static method"]
    end
    
    UserCall --> KyCreate
    KyCreate --> CreateInstanceCall
    CreateInstanceCall --> ValidateAndMerge
    ValidateAndMerge --> DeepMerge
    CreateInstanceCall --> CreateInstanceFunc
    CreateInstanceFunc --> MainKy
    CreateInstanceFunc --> Methods
    MainKy --> KyClass
```

**Key Code Locations:**

- **Entry Point**: [source/index.ts:42]() - `ky.create` property definition.
- **Factory Function**: [source/index.ts:33-56]() - `createInstance()` implementation.
- **Main Function**: [source/index.ts:35]() - Core request function with defaults.
- **Method Shortcuts**: [source/index.ts:37-40]() - GET/POST/PUT/etc. method creation.
- **Validation and Merging**: [source/index.ts:33-56](), [source/index.ts:13]() - Options validation and merging pipeline.

Sources: [source/index.ts:13](), [source/index.ts:33-56]()

---

# Page: Extending Instances

# Extending Instances

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/index.ts](source/index.ts)
- [source/types/hooks.ts](source/types/hooks.ts)
- [test/context.ts](test/context.ts)
- [test/main.ts](test/main.ts)

</details>



This page documents the `ky.extend()` method implemented in `[source/index.ts]`, which creates child instances that inherit configuration from their parent instances. Unlike `ky.create()`, `extend()` preserves parent defaults and merges them with new options via `[source/utils/merge.ts]()`.

## Overview

The `ky.extend()` method creates a new `KyInstance` by combining existing instance defaults with provided overrides or a callback function. This enables hierarchical configuration where common settings are defined once and specialized instances build upon them.

**Key Differences from `create()`:**
- `ky.create(options)`: Starts fresh with no inheritance.
- `ky.extend(options)`: Inherits parent defaults and deep-merges them.

Sources: `[source/index.ts:33-56](), [source/utils/merge.ts:54-62]()`

## Method Signature and Code Entities

```mermaid
graph LR
    subgraph "source/index.ts"
        KyInstance["KyInstance"]
        CreateInstance["createInstance()"]
        Extend["ky.extend()"]
    end
    Input["ky.extend(newDefaults)"] --> Extend
    InputFn["ky.extend(fn)"] --> Extend
    Extend --> CreateInstance
    CreateInstance --> KyInstance
```

**Diagram: extend() Code Entity Bridge**

The `extend` function accepts either a `Partial<Options>` object or a callback receiving parent options. It delegates to `createInstance` to instantiate the new client.

Sources: `[source/index.ts:33-56]()`

## Implementation Details and Execution Flow

```mermaid
sequenceDiagram
    participant User
    participant kyExtend as "ky.extend()"
    participant cloneDeep as "cloneDeep()"
    participant validateAndMerge as "validateAndMerge()"
    participant createInstance as "createInstance()"
    
    User->>kyExtend: "extend(newDefaults)"
    alt "typeof newDefaults === 'function'"
        kyExtend->>cloneDeep: "cloneDeep(defaults)"
        cloneDeep-->>kyExtend: "clonedDefaults"
        kyExtend->>validateAndMerge: "validateAndMerge(clonedDefaults)"
        validateAndMerge-->>kyExtend: "parentDefaults"
        kyExtend->>kyExtend: "newDefaults = fn(parentDefaults)"
    end
    kyExtend->>validateAndMerge: "validateAndMerge(defaults, newDefaults)"
    validateAndMerge-->>kyExtend: "mergedOptions"
    kyExtend->>createInstance: "createInstance(mergedOptions)"
    createInstance-->>User: "KyInstance"
```

**Diagram: extend() Execution Flow**

When `newDefaults` is a function, `ky.extend()` passes a deep clone of the parent's defaults (`cloneDeep(defaults)`) through `validateAndMerge` before invoking the callback, preventing mutations from leaking into parent instances.

Sources: `[source/index.ts:43-50](), [source/utils/merge.ts:54-62]()`

## Basic Usage

```typescript
const api = ky.create({
	baseUrl: 'https://api.example.com',
	headers: {
		authorization: 'Bearer token123'
	},
	timeout: 5000
});

const usersApi = api.extend({
	baseUrl: 'https://api.example.com/users',
	retry: {limit: 5}
});
```

Sources: `[source/index.ts:33-56]()`

## Function Form

The callback form receives parent defaults:

```typescript
const api = ky.create({
	baseUrl: 'https://example.com/api'
});

const usersApi = api.extend(parentDefaults => ({
	baseUrl: `${parentDefaults.baseUrl}/users`
}));
```

Sources: `[source/index.ts:43-50]()`

## Replacing Instead of Merging

To override collection-like options (such as `hooks` or `headers`) entirely rather than merging them, wrap the option with `replaceOption`:

```typescript
import ky, {replaceOption} from 'ky';

const base = ky.create({
	hooks: {beforeRequest: [addAuth, addTracking]},
});

const extended = base.extend({
	hooks: replaceOption({beforeRequest: [onlyThis]}),
});
```

Sources: `[source/index.ts:111-111](), [source/utils/merge.ts:29-52]()`

## Removing Options

Setting inherited properties to `undefined` explicitly clears them during extension:

```typescript
const original = ky.create({
	headers: {'x-default': 'parent'},
	context: {label: 'parent'},
	hooks: {beforeRequest: [hookFn]}
});

const extended = original.extend({
	headers: undefined,
	hooks: undefined,
	context: undefined
});
```

Sources: `[test/main.ts:75-99]()`

## Type Safety

TypeScript types are preserved across extension boundaries. The resulting `KyInstance` retains full method overloads for `get`, `post`, `create`, `extend`, and shortcut methods.

Sources: `[source/index.ts:33-56](), [source/types/ky.ts]()`

---

# Page: Options Merging Strategy

# Options Merging Strategy

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/utils/merge.ts](source/utils/merge.ts)
- [test/merge.ts](test/merge.ts)

</details>



## Purpose and Scope

This document details how options are merged across Ky instance creation (`ky.create()`), instance extension (`ky.extend()`), and individual request calls. Ky employs specialized merging strategies for complex structures like headers, hooks, search parameters, and context, while using recursive deep merging for plain objects and concatenation for arrays. Additionally, the `replaceOption` utility allows callers to override default merging behavior and fully replace inherited properties.

Sources: [source/utils/merge.ts:1-177](), [test/merge.ts:1-183]()

---

## Merging Entry Points and Flow

Options are combined and validated at three primary stages in Ky's lifecycle:
1. **Instance Creation**: When calling `ky.create()`, user-supplied options are merged with internal defaults.
2. **Instance Extension**: When calling `ky.extend()`, new options are merged with the parent instance configuration.
3. **Request Execution**: When invoking `ky(url, options)` or an HTTP method shortcut, per-request options are merged over the instance configuration.

All merging operations pass through `validateAndMerge()`, which ensures that all source arguments are valid objects before invoking deep merging routines.

```mermaid
graph TB
    subgraph "Entry Points"
        Create["ky.create()"]
        Extend["ky.extend()"]
        Request["ky(url, options)"]
    end
    
    subgraph "Validation & Merging"
        Validate["validateAndMerge(...sources)<br/>merge.ts:63"]
        CheckSource["isNonArrayObject(source)<br/>merge.ts:65"]
        DeepMerge["deepMerge({}, ...sources)<br/>merge.ts:70"]
    end
    
    Create --> Validate
    Extend --> Validate
    Request --> Validate
    
    Validate --> CheckSource
    CheckSource -->|Valid| DeepMerge
    CheckSource -->|Invalid| ThrowError["Throw TypeError<br/>merge.ts:66"]
```

Sources: [source/utils/merge.ts:63-71]()

---

## General Merging Rules and Object Classification

Ky distinguishes between plain objects/arrays (which can be merged or cloned) and class instances or primitives (which are treated as atomic values).

| Value Type | Classification Function | Merging / Cloning Behavior |
| :--- | :--- | :--- |
| Primitives | `isNonArrayObject()` [source/utils/merge.ts:4]() | Overwritten by later sources |
| Plain Objects | `isPlainObject()` [source/utils/merge.ts:88]() | Recursively merged or cloned via `cloneDeep()` [source/utils/merge.ts:129]() |
| Arrays | `Array.isArray()` [source/utils/merge.ts:98]() | Concatenated or cloned pair-by-pair |
| Class Instances / Special Objects | `isMergeable()` [source/utils/merge.ts:98]() returns `false` | Replaced as a whole value to protect prototypes (e.g., `URLSearchParams`, `Date`, undici `Agent`) |

```mermaid
graph LR
    Value["Input Value"]
    CheckMergeable{"isMergeable(value)<br/>merge.ts:98"}
    
    PlainObj["Plain Object / Array<br/>merge.ts:98"]
    Atomic["Class Instance / Primitive<br/>merge.ts:97"]
    
    Clone["cloneDeep() / Recursive Merge<br/>merge.ts:129"]
    Replace["Replace As Whole<br/>merge.ts:97"]
    
    Value --> CheckMergeable
    CheckMergeable -->|Yes| PlainObj
    CheckMergeable -->|No| Atomic
    
    PlainObj --> Clone
    Atomic --> Replace
```

Sources: [source/utils/merge.ts:88-167]()

---

## Special Option Handling

### Headers Merging

Headers are processed via `mergeHeaders()` [source/utils/merge.ts:73](), which normalizes container types into a global `Headers` instance or plain objects.

1. **Additive Combination**: Headers from both sources are combined.
2. **Deletion Markers**: Setting a header value to `undefined` in a plain object or using string `'undefined'` in a `Headers` instance removes the header from the final set [source/utils/merge.ts:74-83]().

```mermaid
graph TB
    Start["mergeHeaders(source1, source2)<br/>merge.ts:73"]
    InitHeaders["result = new Headers(source1)<br/>source1 converted via toHeaderObject()<br/>merge.ts:75,170"]
    Iterate["Iterate entries of toHeaderObject(source2)<br/>merge.ts:77"]
    CheckUndef{"value === undefined?<br/>merge.ts:78"}
    Delete["result.delete(key)<br/>merge.ts:79"]
    Set["result.set(key, value)<br/>merge.ts:81"]
    
    Start --> InitHeaders
    InitHeaders --> Iterate
    Iterate --> CheckUndef
    CheckUndef -->|Yes| Delete
    CheckUndef -->|No| Set
```

Sources: [source/utils/merge.ts:73-86](), [source/utils/merge.ts:170-177](), [test/merge.ts:85-151]()

---

### Search Parameters Cloning and Deletion

Search parameters can be provided as strings, records, arrays of tuples, or `URLSearchParams` instances. Ky uses `cloneSearchParameters()` and `cloneShallow()` to duplicate search parameters safely without leaking mutations between requests [source/utils/merge.ts:100-126](). Setting a search parameter key to `undefined` clears it from inherited layers.

Sources: [source/utils/merge.ts:100-126](), [test/merge.ts:152-183]()

---

## Overriding the Merge Strategy: replaceOption

By default, `.extend()` deep-merges objects, concatenates arrays, and accumulates headers or search parameters. When you want to completely replace an inherited property rather than merging with it, wrap the value with `replaceOption()`.

```mermaid
graph LR
    Call["replaceOption(value)<br/>merge.ts:53"]
    Marked["Create ReplaceMarked<br/>[replaceSymbol]: true<br/>merge.ts:54"]
    CheckState["getReplaceState(value)<br/>merge.ts:20"]
    IsReplace{"isReplace === true?<br/>merge.ts:21"}
    ActionReplace["Assign raw value directly<br/>without deep merging"]
    ActionMerge["Proceed with deepMerge / append"]
    
    Call --> Marked
    Marked --> CheckState
    CheckState --> IsReplace
    IsReplace -->|Yes| ActionReplace
    IsReplace -->|No| ActionMerge
```

### Example Usage

```ts
import ky, {replaceOption} from 'ky';

const base = ky.create({
	hooks: {beforeRequest: [addAuth, addTracking]},
});

const extended = base.extend({
	hooks: replaceOption({beforeRequest: [onlyThis]}),
});
// hooks.beforeRequest is [onlyThis], not [addAuth, addTracking, onlyThis]
```

Sources: [source/utils/merge.ts:6-61](), [test/merge.ts:2-3]()

---

# Page: Advanced Features

# Advanced Features

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/core/Ky.ts](source/core/Ky.ts)
- [test/retry.ts](test/retry.ts)

</details>



This page provides a high-level overview of Ky's advanced features for sophisticated HTTP client use cases. These mechanisms enable fine-grained control over request execution, error recovery, lifecycle management, response sizing, and performance monitoring.

As a PARENT page, this document outlines the core concepts and links to dedicated child pages for deep technical details.

Sources: [source/core/Ky.ts:1-60]()

## Overview of Advanced Capabilities

Ky provides six primary advanced subsystems:

| Subsystem | Primary Purpose | Key Code Entities / Modules | Child Page Link |
|-----------|-----------------|-----------------------------|-----------------|
| Retry Mechanism | Automatic attempts on failure with backoff and jitter | `RetryOptions`, `calculateRetryTimingDelay()`, `stop()` | [Retry Mechanism (#5.1)]() |
| Hook System | Lifecycle interception at key execution stages | `init`, `beforeRequest`, `afterResponse`, `beforeRetry`, `beforeError` | [Hook System (#5.2)]() |
| Timeout & Cancellation | Request deadline enforcement and managed abort signals | `timeout`, `totalTimeout`, `AbortController` | [Timeout and Cancellation (#5.3)]() |
| Progress Tracking | Real-time upload and download transfer statistics | `onUploadProgress`, `onDownloadProgress`, `streamRequest()`, `streamResponse()` | [Progress Tracking (#5.4)]() |
| Error Handling | Structured error hierarchy and type-safe classification | `KyError`, `HTTPError`, `TimeoutError`, `NetworkError`, `ResponseSizeError` | [Error Handling (#5.5)]() |
| Response Size Limits | Body size accounting and premature stream termination | `maxResponseSize`, `limitResponseSize()` | [Response Size Limits (#5.6)]() |

Sources: [source/core/Ky.ts:1-59](), [source/core/Ky.ts:35-60]()

## Core Architecture Integration

The following diagram bridges natural language concepts to the underlying code entities inside `source/core/Ky.ts` and associated utilities.

```mermaid
graph TB
    subgraph "CodeEntitySpace [KyClassAndExecution]"
        KyConstructor["Ky.constructor()"]
        KyFetch["Ky.#fetch()"]
        KyRetry["Ky.#retry()"]
        RetryTiming["calculateRetryTimingDelay()<br/>source/core/retry-timing.ts"]
    end

    subgraph "CodeEntitySpace [UtilitiesAndHooks]"
        TimeoutUtil["timeout()<br/>source/utils/timeout.ts"]
        BodyStream["streamRequest() / streamResponse()<br/>source/utils/body.ts"]
        HookRunner["Execute Hooks<br/>init, beforeRequest, afterResponse, beforeRetry, beforeError"]
    end

    subgraph "CodeEntitySpace [ErrorHierarchy]"
        HTTPErr["HTTPError<br/>source/errors/HTTPError.ts"]
        TimeoutErr["TimeoutError<br/>source/errors/TimeoutError.ts"]
        NetErr["NetworkError<br/>source/errors/NetworkError.ts"]
        SizeErr["ResponseSizeError<br/>source/errors/ResponseSizeError.ts"]
    end

    KyConstructor --> KyFetch
    KyFetch --> HookRunner
    KyFetch --> TimeoutUtil
    TimeoutUtil --> BodyStream
    KyFetch --> HTTPErr
    KyFetch --> TimeoutErr
    HTTPErr --> KyRetry
    TimeoutErr --> KyRetry
    KyRetry --> RetryTiming
    RetryTiming --> KyFetch
```

Sources: [source/core/Ky.ts:1-60](), [source/core/retry-timing.ts:1-40](), [source/utils/timeout.ts:1-35]()

## Request Lifecycle with Advanced Features

The following sequence diagram illustrates how timeouts, hooks, retries, and progress tracking interleave during an HTTP request handled by `Ky`.

```mermaid
sequenceDiagram
    participant Client
    participant KyInstance as "Ky.#fetch()"
    participant Timeout as "timeout()"
    participant NativeFetch as "fetch()"
    participant Hooks as "Hook System"
    participant Retry as "Ky.#retry()"

    Client->>KyInstance: Execute request
    KyInstance->>Hooks: init & beforeRequest hooks
    KyInstance->>Timeout: Wrap fetch with timeout & signal
    Timeout->>NativeFetch: Dispatch request (with stream progress if configured)
    NativeFetch-->>Timeout: Response / Stream chunks
    Timeout-->>KyInstance: Response received
    KyInstance->>Hooks: afterResponse hooks
    
    alt Response fails status check
        KyInstance->>Hooks: beforeError hooks
        KyInstance->>Retry: Throw HTTPError / TimeoutError
        Retry->>Retry: Check shouldRetry() & calculate delays
        Retry->>Hooks: beforeRetry hooks
        Retry->>NativeFetch: Retry attempt (if permitted)
    else Success
        KyInstance-->>Client: ResponsePromise
    end
```

Sources: [source/core/Ky.ts:1-200](), [test/retry.ts:33-119]()

## Subsystem Overviews

### Retry Mechanism

Ky automatically retries failed requests based on HTTP status codes, request methods, and network or timeout failures. It supports exponential backoff, custom jitter calculations, parsing of `Retry-After` and `RateLimit-Reset` headers via `source/core/retry-timing.ts`, and forced retries using `ky.retry()`.

For comprehensive configuration options, delay formulas, and custom retry logic, see [Retry Mechanism (#5.1)]().

Sources: [source/core/Ky.ts:45-47](), [test/retry.ts:121-224]()

### Hook System

The hook system allows interception of the request lifecycle at defined phases: `init`, `beforeRequest`, `afterResponse`, `beforeRetry`, and `beforeError`. Hooks receive request/response contexts and can modify options, inspect errors, or control execution flow (e.g., stopping retries via `ky.stop`).

For hook signatures, ordering rules, and return-value semantics, see [Hook System (#5.2)]().

Sources: [source/core/Ky.ts:47-60](), [source/core/Ky.ts:197-200]()

### Timeout and Cancellation

Ky distinguishes between individual request attempt timeouts (`timeout`) and overall workflow deadlines (`totalTimeout`). It manages abort signals internally using `AbortController` composition to ensure resources are cleaned up cleanly.

For deadline tracking, timeout propagation, and manual cancellation rules, see [Timeout and Cancellation (#5.3)]().

Sources: [source/core/Ky.ts:64-80](), [test/retry.ts:22-119]()

### Progress Tracking

Upload and download progress can be monitored via `onUploadProgress` and `onDownloadProgress` callbacks. These leverage readable and writable stream wrappers to calculate transferred bytes against expected content lengths without buffering entire payloads in memory.

For callback structures, `Progress` object definitions, and stream handling, see [Progress Tracking (#5.4)]().

Sources: [source/core/Ky.ts:284-294](), [source/utils/body.ts:1-50]()

### Error Handling

Ky defines a structured error hierarchy extending from base error classes (`KyError`, `HTTPError`, `TimeoutError`, `NetworkError`, `ResponseSizeError`, `SchemaValidationError`, `ForceRetryError`, `NonError`). Errors capture response bodies (up to size limits) and context options to aid debugging.

For type guards, error data parsing, and `throwHttpErrors` behaviors, see [Error Handling (#5.5)]().

Sources: [source/core/Ky.ts:1-6](), [source/core/Ky.ts:62-63]()

### Response Size Limits

To protect against memory exhaustion or malicious server payloads, `maxResponseSize` enforces hard limits on incoming response bodies. Exceeding this limit terminates streams and throws a `ResponseSizeError`.

For size accounting and stream cancellation details, see [Response Size Limits (#5.6)]().

Sources: [source/core/Ky.ts:170-179](), [source/core/Ky.ts:178-180]()

---

# Page: Retry Mechanism

# Retry Mechanism

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/errors/ForceRetryError.ts](source/errors/ForceRetryError.ts)
- [source/types/retry.ts](source/types/retry.ts)
- [source/utils/is-network-error.ts](source/utils/is-network-error.ts)
- [source/utils/is.ts](source/utils/is.ts)
- [source/utils/normalize.ts](source/utils/normalize.ts)
- [source/utils/options.ts](source/utils/options.ts)
- [test-d/hooks.ts](test-d/hooks.ts)
- [test-d/normalized-options.ts](test-d/normalized-options.ts)
- [test/retry-decisions.ts](test/retry-decisions.ts)
- [test/retry-options.ts](test/retry-options.ts)
- [test/retry.ts](test/retry.ts)

</details>



The retry mechanism in Ky provides automated request retrying for transient failures, network dropouts, rate limiting, and server errors. It is controlled by options defined in `source/types/retry.ts` and normalized via `normalizeRetryOptions` in `source/utils/normalize.ts`.

Sources: [`source/types/retry.ts:21-189`](), [`source/utils/normalize.ts:37-100`]criptor

## Configuration Options

Retry behavior is configured using the `retry` option, which accepts either a non-negative integer limit or a detailed configuration object conforming to `RetryOptions`.

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `limit` | `number` | `2` | Maximum number of retry attempts. |
| `methods` | `readonly HttpMethod[]` | `['get', 'put', 'head', 'delete', 'options', 'trace', 'query']` | HTTP methods eligible for retry. |
| `statusCodes` | `readonly number[]` | `[408, 413, 429, 500, 502, 503, 504]` | Status codes that trigger a retry. |
| `afterStatusCodes` | `readonly number[]` | `[413, 429, 503]` | Status codes that respect retry timing headers. |
| `maxRetryAfter` | `number` | `Infinity` | Cap for header-based retry delays. |
| `backoffLimit` | `number` | `Infinity` | Upper limit of the computed exponential delay. |
| `delay` | `(attemptCount: number) => number` | `0.3 * (2 ** (attemptCount - 1)) * 1000` | Function calculating delay in milliseconds. |
| `jitter` | `boolean \| ((delay: number) => number)` | `undefined` | Randomness applied to delays to avoid thundering herds. |
| `retryOnTimeout` | `boolean` | `false` | Whether to retry when requests time out. |
| `shouldRetry` | `((state: ShouldRetryState) => boolean \| void \| Promise<boolean \| void>)` | `undefined` | Custom predicate for retry eligibility. |

Sources: [`source/types/retry.ts:21-189`](), [`source/utils/normalize.ts:25-35`]()

## Retry Flow and Architecture

The following diagram illustrates how Ky evaluates request failures, checks retry policies, computes backoff timing, and interacts with hooks and error handlers.

Title: "Ky Retry Execution Flow"
```mermaid
flowchart TD
    A["Fetch Dispatch"] --> B{"Response OK \nor Ignored?"}
    B -->|"Yes"| C["Return Response"]
    B -->|"No"| D{"Check shouldRetry \n(ShouldRetryState)"}
    D -->|"Returns false"| E["Throw Error"]
    D -->|"Returns true"| F["Bypass Standard Checks"]
    D -->|"Returns undefined"| G{"Match statusCodes \n& retryMethods?"}
    G -->|"No"| E
    G -->|"Yes"| H{"retryCount < limit?"}
    F --> H
    H -->|"No"| E
    H -->|"Yes"| I["Execute beforeRetry Hooks"]
    I -->|"Returns ky.stop"| E
    I -->|"Returns Request/Update"| J["Compute Delay \n(source/core/retry-timing.ts)"]
    J --> K["Wait via setTimeout"]
    K --> A
```

Sources: [`source/types/retry.ts:9-19`](), [`source/types/retry.ts:141-188`](), [`source/utils/normalize.ts:25-35`]()

## Retry Timing and Rate Limit Headers

Ky calculates wait intervals using either exponential backoff functions or explicit server headers such as `Retry-After` and `RateLimit-Reset`. 

For deep technical details on header parsing logic, `maxRetryAfter` constraints, exponential backoff formulas, and jitter strategies, see [Retry Timing and Rate Limit Headers](#5.1.1).

Sources: [`source/types/retry.ts:53-120`](), [`source/utils/normalize.ts:30-35`]()

## Customizing Retry Decisions and Forced Retries

Developers can customize retry behavior dynamically using the `shouldRetry` predicate or by forcing retries manually via `ky.retry()` inside `afterResponse` hooks, which instantiates a [`ForceRetryError`](../../source/errors/ForceRetryError.ts).

Title: "Custom Retry and Forced Retry Architecture"
```mermaid
flowchart TD
    subnames["Decision Mechanisms"]
    subnames --> A["shouldRetry(ShouldRetryState)"]
    subnames --> B["afterResponse Hook"]
    
    A -->|"Return true"| C["Force Retry Attempt"]
    A -->|"Return false"| D["Abort Retries"]
    A -->|"Return void"| E["Evaluate default statusCodes"]
    
    B -->|"Return ky.retry()"| F["Throw ForceRetryError"]
    F --> G["Captured by beforeRetry / beforeError"]
```

Sources: [`source/types/retry.ts:9-19`](), [`source/types/retry.ts:141-188`](), [`source/errors/ForceRetryError.ts:11-52`]()

---

# Page: Retry Timing and Rate Limit Headers

# Retry Timing and Rate Limit Headers

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/core/retry-timing.ts](source/core/retry-timing.ts)
- [source/utils/delay.ts](source/utils/delay.ts)
- [test/retry-timing.ts](test/retry-timing.ts)
- [test/retry.ts](test/retry.ts)

</details>



This page documents the delay computation internals implemented in `source/core/retry-timing.ts` and `source/utils/delay.ts`. It covers the parsing of standard `Retry-After` headers as well as various rate limit reset headers (`RateLimit-Reset`, `X-RateLimit-Retry-After`, `X-RateLimit-Reset`, and `X-Rate-Limit-Reset`), header precedence rules, strict HTTP date validations (IMF-fixdate, RFC 850, and asctime formats), threshold handling for epoch timestamps, and signal-aware asynchronous delay management.

---

## Header Discovery and Precedence

When an HTTP response indicates that a retry should be attempted (such as on 429 Too Many Requests or 503 Service Unavailable), Ky inspects the response headers for retry timing indicators. The function `getRetryTimingHeader` evaluates headers in a strict precedence order [source/core/retry-timing.ts:25-49]():

1. `Retry-After` (authoritative standard header, `allowTimestamp: false`) [source/core/retry-timing.ts:26-29]()
2. `RateLimit-Reset` (rate limit standard reset epoch, `allowTimestamp: true`) [source/core/retry-timing.ts:32-35]()
3. `X-RateLimit-Retry-After` (Symfony-based convention, `allowTimestamp: false`) [source/core/retry-timing.ts:37-40]()
4. `X-RateLimit-Reset` (GitHub convention, `allowTimestamp: true`) [source/core/retry-timing.ts:42-43]()
5. `X-Rate-Limit-Reset` (Twitter convention, `allowTimestamp: true`) [source/core/retry-timing.ts:43-46]()

```mermaid
graph TD
    A["Headers Object"] --> B{{"getRetryTimingHeader"}}
    B -->|"Retry-After present"| C["Value: Retry-After<br/>allowTimestamp: false"]
    B -->|"Missing Retry-After, RateLimit-Reset present"| D["Value: RateLimit-Reset<br/>allowTimestamp: true"]
    B -->|"X-RateLimit-Retry-After present"| E["Value: X-RateLimit-Retry-After<br/>allowTimestamp: false"]
    B -->|"X-RateLimit-Reset or X-Rate-Limit-Reset present"| F["Value: X-RateLimit-Reset<br/>allowTimestamp: true"]
    B -->|"None found"| G["Returns undefined"]

    style A fill:none,stroke:#000,stroke-width:1px
    style B fill:none,stroke:#000,stroke-width:1px
    style C fill:none,stroke:#000,stroke-width:1px
    style D fill:none,stroke:#000,stroke-width:1px
    style E fill:none,stroke:#000,stroke-width:1px
    style F fill:none,stroke:#000,stroke-width:1px
    style G fill:none,stroke:#000,stroke-width:1px
```

Sources: `source/core/retry-timing.ts:25-49`

---

## Delay Computation and Parsing Logic

The `calculateRetryTimingDelay` function takes a `RetryTimingHeader` configuration and resolves it into a millisecond delay value [source/core/retry-timing.ts:151-173](). 

### Integer Delays and Epoch Thresholds
If the header value matches the decimal digits pattern `delayPattern` (`/^\d+$/`) [source/core/retry-timing.ts:3, 152]():
- If `allowTimestamp` is enabled and the numeric value is greater than or equal to `timestampThresholdSeconds` (`1_000_000_000`, corresponding to 2001-09-09) [source/core/retry-timing.ts:1-2, 156-159](), the value is treated as an absolute epoch timestamp in seconds. The current system time (`Date.now()`) is subtracted to compute the remaining window [source/core/retry-timing.ts:160]().
- Otherwise, the value is treated as a delta-seconds duration and multiplied by `1000` to convert to milliseconds [source/core/retry-timing.ts:153]().

### HTTP-Date Parsing
If the header value is not purely numeric, `parseDate` attempts to match it against three strict HTTP-date formats [source/core/retry-timing.ts:88, 166]():
- **IMF-fixdate** (`imfDatePattern`) [source/core/retry-timing.ts:7, 89]()
- **RFC 850 date** (`rfc850DatePattern`) [source/core/retry-timing.ts:8, 101]()
- **asctime date** (`asctimeDatePattern`) [source/core/retry-timing.ts:9, 134]()

```mermaid
graph TD
    A["calculateRetryTimingDelay"] --> B{"Matches delayPattern?"}
    B -->|Yes| C{"allowTimestamp && value >= 1,000,000,000?"}
    C -->|Yes| D["delay = (value * 1000) - Date.now()"]
    C -->|No| E["delay = value * 1000"]
    B -->|No| F["parseDate"]
    F --> G["createTimestamp"]
    G --> H["delay = timestamp - Date.now()"]
    D --> I["Math.max(0, delay)"]
    E --> I
    H --> I

    style A fill:none,stroke:#000,stroke-width:1px
    style B fill:none,stroke:#000,stroke-width:1px
    style C fill:none,stroke:#000,stroke-width:1px
    style D fill:none,stroke:#000,stroke-width:1px
    style E fill:none,stroke:#000,stroke-width:1px
    style F fill:none,stroke:#000,stroke-width:1px
    style G fill:none,stroke:#000,stroke-width:1px
    style H fill:none,stroke:#000,stroke-width:1px
    style I fill:none,stroke:#000,stroke-width:1px
```

Sources: `source/core/retry-timing.ts:1-173`

---

## Date Validation and Round-Trip Verification

To protect against malformed timestamps or out-of-range calendar components, `createTimestamp` constructs a UTC date and performs strict round-trip checks [source/core/retry-timing.ts:51-84]():
- Validates ranges for hours (`0–23`), minutes (`0–59`), and seconds (`0–60`, accounting for leap seconds) [source/core/retry-timing.ts:57-62]().
- Uses `Date.UTC` and compares decomposed components back against the generated timestamp fields (`getUTCFullYear`, `getUTCMonth`, `getUTCDate`, `getUTCHours`, `getUTCMinutes`, `getUTCSeconds`) to reject overflow dates like February 29 on non-leap years or invalid month days [source/core/retry-timing.ts:67-81]().

Sources: `source/core/retry-timing.ts:51-84`

---

## Asynchronous Delay Execution

Once the delay duration in milliseconds is calculated, Ky pauses execution using the internal `delay` utility (`source/utils/delay.ts`) [source/utils/delay.ts:9-29](). 

The `delay` function wraps `setTimeout` in a Promise and integrates with an optional `AbortSignal` [source/utils/delay.ts:5-12]():
- It checks if the signal is already aborted using `signal.throwIfAborted()` [source/utils/delay.ts:15]().
- It registers an `abort` event listener to clear the active timer and reject the promise immediately if cancellation is requested [source/utils/delay.ts:16, 19-22]().
- Upon timeout completion, the event listener is cleaned up and the promise resolves [source/utils/delay.ts:24-27]().

Sources: `source/utils/delay.ts:1-29`

---

# Page: Hook System

# Hook System

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/index.ts](source/index.ts)
- [source/types/hooks.ts](source/types/hooks.ts)
- [test-d/hooks.ts](test-d/hooks.ts)
- [test/context.ts](test/context.ts)
- [test/hooks.ts](test/hooks.ts)
- [test/http-error.ts](test/http-error.ts)
- [test/retry-options.ts](test/retry-options.ts)

</details>



The Hook System provides lifecycle interception points that allow modification of requests, responses, and errors throughout Ky's request execution flow. This extensibility mechanism enables patterns such as authentication token refresh, response caching, conditional retries, and error transformation.

## Overview

Ky provides five hook types that execute at different stages of the request lifecycle. Hooks are defined as arrays of functions within the `hooks` property of the `Options` object (`[source/types/hooks.ts:112-424]()`).

| Hook Type | Execution Point | Primary Purpose | State Includes `retryCount` |
|-----------|----------------|-----------------|--------------------------|
| `init` | Before `Ky` instantiation | Modify raw options synchronously | No |
| `beforeRequest` | Before `fetch()` is called | Modify request, check cache, mock response | Yes (Always `0`) |
| `afterResponse` | After `fetch()` returns | Transform response, force retry, log | Yes (0 for initial, increments) |
| `beforeRetry` | Before retry attempt | Modify retry request, update retry options, cancel retry | Yes (≥1, only during retries) |
| `beforeError` | Before error is thrown | Transform error, add context | Yes (0 for initial, increments) |

Sources: [source/types/hooks.ts:30-111](), [source/types/options.ts:31-33]()

## Hook Lifecycle Flow

The following diagram illustrates the execution order of hooks during a standard request lifecycle, including the retry loop.

```mermaid
flowchart TD
    Start["ky.get/post()"]
    Init["init hooks<br/>(InitHook[])"]
    Inst["Ky Instance Created"]
    BR["beforeRequest hooks<br/>(BeforeRequestHook[])"]
    BRShortCircuit{"Returns<br/>Response?"}
    Fetch["#fetch()"]
    AR["afterResponse hooks<br/>(AfterResponseHook[])"]
    ARCheck{"Returns<br/>Response or<br/>RetryMarker?"}
    Success["Return Response"]
    Error{"Error<br/>Occurred?"}
    BE["beforeError hooks<br/>(BeforeErrorHook[])"]
    ShouldRetry{"#shouldRetry<br/>check"}
    BRT["beforeRetry hooks<br/>(BeforeRetryHook[])"]
    BRTCheck{"Returns stop,<br/>Response, Request,<br/>or BeforeRetryUpdate?"}
    Throw["Throw Error"]
    
    Start --> Init
    Init --> Inst
    Inst --> BR
    BR --> BRShortCircuit
    BRShortCircuit -->|Yes| Success
    BRShortCircuit -->|No| Fetch
    Fetch --> AR
    AR --> ARCheck
    ARCheck -->|Response| Success
    ARCheck -->|RetryMarker| BRT
    ARCheck -->|void| Error
    Error -->|No| Success
    Error -->|Yes| BE
    BE --> ShouldRetry
    ShouldRetry -->|No| Throw
    ShouldRetry -->|Yes| BRT
    BRT --> BRTCheck
    BRTCheck -->|stop| Success
    BRTCheck -->|Response| Success
    BRTCheck -->|Request, Update, or void| BR
```

Sources: [source/index.ts:17-31](), [source/types/hooks.ts:30-111]()

## Code Entity Mapping

The following diagram maps the logical hook stages to the internal types and structures within the codebase.

```mermaid
classDiagram
    class Ky {
        +create(input, options)
    }
    class Hooks {
        +init: InitHook[]
        +beforeRequest: BeforeRequestHook[]
        +afterResponse: AfterResponseHook[]
        +beforeRetry: BeforeRetryHook[]
        +beforeError: BeforeErrorHook[]
    }
    class BeforeRequestState {
        +request: KyRequest
        +options: NormalizedOptions
        +retryCount: 0
    }
    class AfterResponseState {
        +request: KyRequest
        +options: NormalizedOptions
        +response: KyResponse
        +retryCount: number
    }
    class BeforeRetryState {
        +request: KyRequest
        +options: NormalizedOptions
        +error: Error
        +retryCount: number
    }
    class BeforeErrorState {
        +request: KyRequest
        +options: NormalizedOptions
        +error: Error
        +retryCount: number
    }
    class BeforeRetryUpdate {
        +options: Options
    }
    Ky --> Hooks : uses
    Hooks ..> InitHook : contains
    Hooks ..> BeforeRequestHook : contains
    Hooks ..> AfterResponseHook : contains
    Hooks ..> BeforeRetryHook : contains
    Hooks ..> BeforeErrorHook : contains
    BeforeRetryHook ..> BeforeRetryUpdate : returns optionally
```

Sources: [source/index.ts:17-31](), [source/types/hooks.ts:30-111]()

## init Hook

The `init` hook is the only synchronous hook. It enables modification of the options before they are used to construct the `Ky` instance (`[source/types/hooks.ts:5-10]()`).

### Signature
`type InitHook = (options: InitOptions) => void;` [source/types/hooks.ts:30-30]()

### Behavior
- Executes during request preparation before options are fully frozen/normalized (`[source/types/hooks.ts:5-10]()`).
- Receives a cloned `options` object to prevent mutations from leaking across requests (`[source/types/hooks.ts:8-8]()`).
- Errors thrown here reject the returned promise directly and are **not** passed to `beforeError` hooks (`[source/types/hooks.ts:10-10]()`).

Sources: [source/types/hooks.ts:5-30]()

## beforeRequest Hook

Executes immediately before the request is sent. It can be used to modify headers or short-circuit the request by returning a `Response` (`[source/types/hooks.ts:32-42]()`).

### Signature
`type BeforeRequestHook = (state: BeforeRequestState) => Request | Response | void | Promise<Request | Response | void>;` [source/types/hooks.ts:42-42]()

### Behavior
- **Return Request**: Replaces the outgoing request (`[source/types/hooks.ts:32-43]()`). Remaining `beforeRequest` hooks still run.
- **Return Response**: Short-circuits the flow. Native `fetch()` is skipped, and remaining `beforeRequest` hooks are skipped (`[source/types/hooks.ts:42-43]()`).
- **retryCount**: Always `0` in this hook, as it runs before the retry loop begins (`[source/types/hooks.ts:37-39]()`).

Sources: [source/types/hooks.ts:32-43]()

## afterResponse Hook

Executes after a response is received. It is useful for global response transformation, logging, or handling authentication expiration (`[source/types/hooks.ts:97-111]()`).

### Signature
`type AfterResponseHook = (state: AfterResponseState) => Response | RetryMarker | void | Promise<Response | RetryMarker | void>;` [source/types/hooks.ts:110-110]()

### Behavior
- Receives a response state containing the response and normalized options (`[source/types/hooks.ts:97-108]()`).
- **Return Response**: Replaces the response passed to the user (`[source/types/hooks.ts:110-110]`).
- **Return RetryMarker**: Created via `ky.retry()`. Forces a retry regardless of the response status (`[source/index.ts:53-53](), [source/types/hooks.ts:1-1]()`).

Sources: [source/index.ts:53-53](), [source/types/hooks.ts:97-111]()

## beforeRetry Hook

Executes before a retry attempt. It can modify the request, update retry configuration via `BeforeRetryUpdate`, or stop the retry process entirely (`[source/types/hooks.ts:44-78]()`).

### Signature
`type BeforeRetryHook = (state: BeforeRetryState) => Request | Response | BeforeRetryUpdate | typeof stop | void | Promise<Request | Response | BeforeRetryUpdate | typeof stop | void>;` [source/types/hooks.ts:77-77]()

### Behavior
- **Return Request**: Replaces the request for the retry (`[source/types/hooks.ts:77-77]()`).
- **Return Response**: Skips the retry and uses the provided response (`[source/types/hooks.ts:77-77]()`).
- **Return `BeforeRetryUpdate`**: Allows updating specific options (such as `throwHttpErrors`, `timeout`, `onUploadProgress`, `fetch`) for subsequent retry attempts (`[source/types/hooks.ts:73-77]`, `[test/retry-options.ts:21-47]()`).
- **Return `stop`**: Stops the retry loop without throwing an error (`[source/types/hooks.ts:77-77]()`).

Sources: [source/types/hooks.ts:44-78](), [test/retry-options.ts:21-47]()

## beforeError Hook

Executes before an error (such as `HTTPError`) is thrown. This is the primary place to transform error messages or attach parsed error bodies (`[source/types/hooks.ts:79-96]()`).

### Signature
`type BeforeErrorHook = (state: BeforeErrorState) => Error | Promise<Error>;` [source/types/hooks.ts:95-95]()

### Behavior
- Receives the error and a state object including `retryCount` (`[source/types/hooks.ts:79-92]()`).
- Must return an `Error` (either the original one modified or a new custom error type) (`[source/types/hooks.ts:94-95]()`).
- Useful for extracting error payloads from server responses (`[test/http-error.ts:111-120]()`).

Sources: [source/types/hooks.ts:79-96](), [test/http-error.ts:111-120]()

## Hook Data Structures

The hooks receive state objects that provide context about the current request attempt.

| Interface | Properties |
|-----------|------------|
| `BeforeRequestState` | `request`, `options`, `retryCount` (always `0`) |
| `AfterResponseState` | `request`, `options`, `response`, `retryCount` |
| `BeforeRetryState` | `request`, `options`, `error`, `retryCount` |
| `BeforeErrorState` | `request`, `options`, `error`, `retryCount` |

Sources: [source/types/hooks.ts:32-108]()

## Implementation Details

### Option Merging and Frozen Lists
When extending a Ky instance, hooks are merged by concatenating arrays from parent and child configurations (`[source/index.ts:43-50]()`). Hook lists can be frozen (e.g., using `Object.freeze`), and Ky correctly processes them across instance extensions and retries (`[test/hooks.ts:166-200]()`).

### Context Propagation
The `context` option is passed through to all hook types, allowing sharing of request-scoped metadata across initial requests, retries, and error handlers (`[test/context.ts:5-61]()`).

Sources: [source/index.ts:43-50](), [test/hooks.ts:166-200](), [test/context.ts:5-61]()

---

# Page: Timeout and Cancellation

# Timeout and Cancellation

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/core/Ky.ts](source/core/Ky.ts)
- [source/utils/timeout.ts](source/utils/timeout.ts)
- [test-d/fetch-request.ts](test-d/fetch-request.ts)
- [test-d/timeout-options.ts](test-d/timeout-options.ts)
- [test/fetch.ts](test/fetch.ts)

</details>



This page explains how Ky handles request timeouts and manual request cancellation using `AbortController`. It covers the `timeout` option for automatic request cancellation, the `signal` option for manual cancellation, and how these mechanisms interact with Ky's retry system.

For information about retry behavior after timeouts, see [5.1. Retry Mechanism](). For signal merging during instance extension, see [4.3. Options Merging Strategy]().

## Overview

Ky provides two complementary mechanisms for terminating HTTP requests:

- **Timeout**: Automatic cancellation after a specified duration using the `timeout` option.
- **Manual Cancellation**: User-controlled cancellation using the `signal` option with `AbortController`.

Both mechanisms use the standard Web API `AbortController` and `AbortSignal` interfaces, ensuring compatibility with the native Fetch API.

Sources: [source/core/Ky.ts:37-42](), [source/core/Ky.ts:464-470](), [source/utils/timeout.ts:9-14]()

## Timeout Configuration

### Basic Timeout Option

The `timeout` option specifies the maximum time in milliseconds to wait for a response. Unlike the native Fetch API which lacks a built-in timeout, Ky implements this by wrapping the fetch call in a race condition against a timer.

Diagram: Timeout Validation and Execution Flow
```mermaid
graph TB
    Request["ky(url, {timeout: 5000})"]
    Create["Ky.create()"]
    Validate["Validate Timeout"]
    
    Request --> Create
    Create --> Validate
    
    Validate -->|"timeout > maxSafeTimeout"| RangeError["throw RangeError"]
    Validate -->|"valid"| FetchInternal["#fetch()"]
    
    FetchInternal -->|"timeout === false"| DirectFetch["options.fetch(request)"]
    FetchInternal -->|"timeout is number"| TimeoutWrap["timeout(request, init, abortController, options)"]
    
    TimeoutWrap --> SetTimer["setTimeout(timeout ms)"]
    TimeoutWrap --> FetchCall["options.fetch(request)"]
    
    SetTimer -->|"timer expires"| Abort["abortController.abort()"]
    FetchCall -->|"completes"| ClearTimer["clearTimeout()"]
    
    Abort --> TimeoutError["throw TimeoutError"]
    ClearTimer --> Response["return Response"]
```
Sources: [source/core/Ky.ts:154-160](), [source/core/Ky.ts:496-501](), [source/utils/timeout.ts:9-32]()

### Setting Timeout

```typescript
// Default timeout (10 seconds)
await ky('https://example.com').json();

// Custom timeout (5 seconds)
await ky('https://example.com', {timeout: 5000}).json();

// Disable timeout
await ky('https://example.com', {timeout: false}).json();

// Timeout at instance level
const api = ky.create({timeout: 30000});
await api.get('https://example.com').json();
```
Sources: [source/core/Ky.ts:154-156](), [source/core/Ky.ts:496-500]()

### Timeout Limits

The `timeout` value has a maximum limit defined by `maxSafeTimeout` (2,147,483,647 milliseconds, approximately 24.8 days). Attempting to set a timeout greater than this limit throws a `RangeError` before the request is initiated.

| Timeout Value | Behavior |
|---------------|----------|
| `number` (0 to maxSafeTimeout) | Request times out after specified milliseconds |
| `false` | No timeout - request waits indefinitely |
| Greater than maxSafeTimeout | Throws `RangeError` immediately |

Sources: [source/core/Ky.ts:154-160](), [source/core/constants.ts:33]()

## Request Cancellation

### Using AbortController

Manual request cancellation uses the standard `AbortController` API. Create an `AbortController`, pass its `signal` to Ky, and call `abort()` to cancel the request.

```typescript
const controller = new AbortController();

const request = ky('https://example.com', {
    signal: controller.signal
});

// Cancel the request
controller.abort();

try {
    await request;
} catch (error) {
    // Native AbortError
}
```
Sources: [source/core/Ky.ts:242-245](), [source/core/Ky.ts:464-470]()

### AbortSignal Lifecycle

Ky manages signals by merging user-provided signals with its own internal timeout signal.

Diagram: Signal Merging and Abort Handling
```mermaid
graph TB
    UserSignal["User AbortSignal"]
    InternalController["Internal AbortController"]
    
    UserSignal --> CheckSupport{"supportsAbortSignal?"}
    InternalController --> CheckSupport
    
    CheckSupport -->|"Yes"| MergeSignals["AbortSignal.any([userSignal, internalSignal])"]
    CheckSupport -->|"No"| SingleSignal["Use single signal"]
    
    MergeSignals --> RequestInit["new Request(url, {signal})"]
    SingleSignal --> RequestInit
    
    RequestInit --> FetchCall["fetch(request)"]
    
    subgraph "AbortScenarios"
        UserAbort["User calls abort()"]
        TimeoutAbort["Timeout expires"]
    end
    
    UserAbort --> SignalAborted["signal.aborted = true"]
    TimeoutAbort --> InternalAbort["abortController.abort()"]
    InternalAbort --> SignalAborted
    
    SignalAborted --> FetchFails["fetch() throws"]
    FetchFails -->|"User abort"| AbortError["AbortError"]
    FetchFails -->|"Timeout abort"| TimeoutError["TimeoutError"]
```
Sources: [source/core/Ky.ts:241-245](), [source/core/Ky.ts:464-470](), [source/utils/timeout.ts:16-21]()

### Signal Merging Strategy

When creating or extending Ky instances, signals are merged to ensure that an abort triggered at any level (instance or request) cancels the operation.

1. **Instance Merging**: When `ky.extend()` is called, the new signal is merged with the existing one using `AbortSignal.any()`.
2. **Request Merging**: The merged signal from the instance is then merged with the request-specific signal.
3. **Internal Merging**: Finally, Ky merges this composite signal with the internal `AbortController` used for the `timeout` option.

Sources: [source/utils/merge.ts:103-106](), [source/utils/merge.ts:161-172]()

## Implementation Details

### Timeout Implementation

The timeout mechanism is implemented in `source/utils/timeout.ts`. It wraps the `fetch` call with a manual `Promise` that races between the fetch completion and a `setTimeout` timer.

Diagram: Timeout Wrapper Execution
```mermaid
graph LR
    subgraph "timeout() Function"
        Promise["new Promise"]
        SetTimeout["setTimeout(timeout ms)"]
        FetchCall["fetch(request, init)"]
        
        Promise --> SetTimeout
        Promise --> FetchCall
        
        SetTimeout -->|"Timer expires"| Abort["abortController.abort()"]
        Abort --> Reject["reject(new TimeoutError)"]
        
        FetchCall -->|"Success"| Resolve["resolve(response)"]
        FetchCall -->|"Error"| Reject2["reject(error)"]
        
        Resolve --> Clear["clearTimeout()"]
        Reject2 --> Clear
    end
```

Key implementation details:
- **Cleanup**: `clearTimeout` is called regardless of whether the request succeeded or failed to prevent memory leaks [source/utils/timeout.ts:28-30]().
- **Error Identification**: If the timer expires, a specific `TimeoutError` instance is thrown [source/utils/timeout.ts:21]().

Sources: [source/utils/timeout.ts:9-32]()

### AbortController Lifecycle in Retries

During retries, Ky must manage the `AbortController` state carefully. If a request is retried, a fresh `AbortController` is created for the internal timeout of that specific attempt, while still respecting the original user-provided signal.

Diagram: Retry Abort Sequence
```mermaid
sequenceDiagram
    participant Retry as "#retry()"
    participant Fetch as "#fetch()"
    participant Controller as "AbortController"
    participant Timer as "Timeout Timer"
    
    Retry->>Fetch: "Attempt 1"
    Fetch->>Controller: "Create new AbortController"
    Fetch->>Timer: "Start timeout timer"
    
    alt "Timeout occurs"
        Timer->>Controller: "abort()"
        Controller-->>Fetch: "signal.aborted = true"
        Fetch-->>Retry: "TimeoutError"
        
        Retry->>Retry: "Calculate retry delay"
        Retry->>Fetch: "Attempt 2"
        
        Fetch->>Fetch: "Check if signal.aborted"
        Fetch->>Controller: "Create NEW AbortController"
        Fetch->>Fetch: "Merge with user signal"
        Fetch->>Fetch: "Recreate Request with new signal"
        Fetch->>Timer: "Start new timeout timer"
        
        Timer-->>Fetch: "Completes successfully"
        Fetch-->>Retry: "Response"
    end
```
Sources: [source/core/Ky.ts:464-470](), [source/core/Ky.ts:165-168]()

### Signal Propagation During Retry Delays

During the delay period between retries, Ky monitors the user-provided signal. If the user aborts the request during this waiting period, the delay is interrupted immediately.

Sources: [source/core/Ky.ts:422](), [source/utils/delay.ts:1-10]()

## Error Handling

### TimeoutError vs AbortError

Ky distinguishes between a request that was cancelled by the user and one that timed out automatically.

| Error Type | Trigger | Type Guard |
|------------|---------|------------|
| `TimeoutError` | `timeout` duration exceeded | `isTimeoutError(error)` |
| `AbortError` | `signal.abort()` called by user | Native check (`error.name === 'AbortError'`) |

Sources: [source/errors/TimeoutError.ts:6](), [source/utils/type-guards.ts:31]()

### Timeout Behavior with throwHttpErrors

The `throwHttpErrors` option does not affect `TimeoutError`. Even if `throwHttpErrors` is set to `false`, a timeout will still result in a thrown `TimeoutError` because no response was ever received to return.

Sources: [source/core/Ky.ts:496-501](), [source/utils/timeout.ts:21]()

---

# Page: Progress Tracking

# Progress Tracking

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/utils/body.ts](source/utils/body.ts)
- [test/response-size.ts](test/response-size.ts)
- [test/stream.ts](test/stream.ts)

</details>



This document covers the upload and download progress tracking capabilities in the Ky HTTP client. Progress tracking allows applications to monitor the progress of data transfer, enabling developers to create responsive user interfaces with progress indicators and real-time feedback.

## Overview

Ky provides a built-in mechanism to track both upload and download progress through callback functions defined in `Options` [source/utils/body.ts:78-80](). These callbacks receive progress information during the request lifecycle by wrapping the request or response body in a `ReadableStream` processed via `withProgress()` [source/utils/body.ts:78-110]().

Title: Progress Tracking Data Flow (`withProgress` and `Options`)
```mermaid
flowchart TD
    A["Client Code"] --> |"Options"| B["Ky Instance"]
    B --> C["Request Body Stream"]
    B --> D["Response Body Stream"]
    C --> |"Progress Events"| E["Options['onUploadProgress']"]
    D --> |"Progress Events"| F["Options['onDownloadProgress']"]
    
    subgraph source/utils/body.ts
    C --> G["withProgress()"]
    D --> G
    end
    
    G --> E
    G --> F
```

Sources: [source/utils/body.ts:78-110](), [source/utils/body.ts:1-2]()

## The Progress Object

Both `onUploadProgress` and `onDownloadProgress` callbacks receive a `Progress` object alongside a `Uint8Array` chunk representing the data segment currently processed [source/utils/body.ts:78-110]().

| Property | Type | Description |
|----------|------|-------------|
| `percent` | `number` | A value between `0` and `1` representing the percentage of completion, capped at `1 - Number.EPSILON` until completion [source/utils/body.ts:89-95](). |
| `transferredBytes` | `number` | The number of bytes transferred so far [source/utils/body.ts:87](). |
| `totalBytes` | `number` | The total number of bytes to be transferred. May be `0` if unknown [source/utils/body.ts:98](). |

Sources: [source/utils/body.ts:78-110]()

## Upload Progress Tracking

Upload progress tracking monitors the sending of data to the server, utilizing estimated or computed body sizes via `getBodySize()` [source/utils/body.ts:29-76]() combined with stream transformations in `withProgress()` [source/utils/body.ts:78-110]().

Title: Upload Progress Sequence (`getBodySize` to `withProgress`)
```mermaid
sequenceDiagram
    participant C as "Client Code"
    participant K as "Ky Class"
    participant BS as "getBodySize()"
    participant WP as "withProgress()"
    participant S as "Server"

    C->>K: ky.post(url, { onUploadProgress, body })
    K->>BS: getBodySize(body)
    BS-->>K: totalBytes
    K->>WP: withProgress(stream, totalBytes, onUploadProgress)
    
    loop For each chunk
        WP->>C: onUploadProgress(progress, previousChunk)
        WP->>S: Send chunk to network
    end
    
    WP->>C: onUploadProgress({ percent: 1 }, finalChunk)
```

Sources: [source/utils/body.ts:29-110](), [test/stream.ts:25-46]()

### Implementation Details
1. **Size Calculation**: Ky invokes `getBodySize()` to compute `totalBytes` for various body types (`FormData`, `Blob`, `ArrayBuffer`, `URLSearchParams`, and strings) [source/utils/body.ts:29-76]().
2. **Empty Bodies**: Empty request bodies properly trigger a completion upload progress event [test/stream.ts:25-46]().
3. **Hook Preservation**: Upload progress is designed to work correctly even when `beforeRequest` hooks modify or replace `Request` headers or objects [test/stream.ts:167-202]().

Sources: [source/utils/body.ts:29-110](), [test/stream.ts:25-46](), [test/stream.ts:167-202]()

## Download Progress Tracking

Download progress tracking monitors data received from the server by wrapping the response body stream [source/utils/body.ts:78-110]() using content-length headers extracted via `getContentLength()` [source/utils/body.ts:22]().

Title: Download Progress Sequence (`getContentLength` and `withProgress`)
```mermaid
sequenceDiagram
    participant C as "Client Code"
    participant K as "Ky Class"
    participant S as "Server"
    participant GC as "getContentLength()"
    participant WP as "withProgress()"

    C->>K: ky.get(url, { onDownloadProgress })
    K->>S: fetch(request)
    S-->>K: Response
    K->>GC: getContentLength(response.headers)
    GC-->>K: totalBytes
    K->>WP: withProgress(response.body, totalBytes, onDownloadProgress)
    
    loop For each chunk received
        WP->>C: onDownloadProgress(progress, previousChunk)
    end
    
    WP->>C: onDownloadProgress({ percent: 1 }, finalChunk)
```

Sources: [source/utils/body.ts:22](), [source/utils/body.ts:78-110]()

### Implementation Details
1. **Content-Length Extraction**: `getContentLength()` parses the `content-length` header from response headers, falling back gracefully to `0` if absent or invalid [source/utils/body.ts:22]().
2. **Null Body Statuses**: Responses with status codes in `nullBodyStatuses` (e.g., `204`, `205`, `304`) are left unlimited and do not trigger progress events [source/utils/body.ts:8-9]().
3. **Accuracy Safeguard**: To prevent `percent` from reaching `1` prematurely due to inaccurate length headers, progress is capped at `1 - Number.EPSILON` until the stream `flush()` handler executes [source/utils/body.ts:89-108]().

Sources: [source/utils/body.ts:8-22](), [source/utils/body.ts:78-110]()

## Body Size Calculation

The `getBodySize()` utility evaluates request body sizes to supply `totalBytes` for upload progress events [source/utils/body.ts:29-76]().

| Entity / Type | Implementation Logic in `getBodySize` |
|--------------|--------------------------------------|
| `FormData` | Approximated by iterating entries, adding `usualFormBoundarySize`, content-disposition headers, normalized line breaks, and value byte lengths [source/utils/body.ts:34-57](). |
| `Blob` / `File` | Uses `body.size` [source/utils/body.ts:59-61](). |
| `ArrayBuffer` / Views | Uses `body.byteLength` [source/utils/body.ts:63-65](). |
| `string` | Encoded via `TextEncoder` (`encoder.encode(body)`) to calculate `byteLength` [source/utils/body.ts:67-69](). |
| `URLSearchParams` | Stringified and encoded via `TextEncoder` [source/utils/body.ts:71-73](). |

Sources: [source/utils/body.ts:29-76]()

## Integration with Hooks and Retries

Progress tracking maintains reliability across advanced Ky features:
- **Hooks**: Multiple `beforeRequest` hooks or header modifications do not duplicate upload progress events [test/stream.ts:167-202]().
- **Retries**: When requests are retried, progress state restarts cleanly for each new attempt [test/stream.ts:48-76]().
- **Disabled Progress**: Extending instances with `undefined` progress callbacks correctly disables inherited tracking [test/stream.ts:7-23]().

Sources: [test/stream.ts:7-23](), [test/stream.ts:48-76](), [test/stream.ts:167-202]()

---

# Page: Error Handling

# Error Handling

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/errors/HTTPError.ts](source/errors/HTTPError.ts)
- [source/errors/KyError.ts](source/errors/KyError.ts)
- [source/errors/NetworkError.ts](source/errors/NetworkError.ts)
- [source/errors/NonError.ts](source/errors/NonError.ts)
- [source/errors/SchemaValidationError.ts](source/errors/SchemaValidationError.ts)
- [source/errors/TimeoutError.ts](source/errors/TimeoutError.ts)
- [source/utils/type-guards.ts](source/utils/type-guards.ts)
- [test-d/error-names.ts](test-d/error-names.ts)
- [test/error-data.ts](test/error-data.ts)
- [test/errors.ts](test/errors.ts)
- [test/network-error.ts](test/network-error.ts)
- [test/type-guards.ts](test/type-guards.ts)

</details>



This page documents Ky's error handling system, including error types, type guards, error throwing behavior, error data parsing limits, and error transformation hooks. It covers how to catch and identify different error types, customize error throwing behavior with the `throwHttpErrors` option, handle response size errors via `ResponseSizeError`, and use `NonError` to normalize thrown non-error values.

For information about retry behavior after errors occur, see [Retry Mechanism](). For information about the `beforeRetry` hook that runs before retrying after an error, see [Hook System]().

## Error Type Hierarchy

Ky defines a hierarchy of specialized error types to represent different failure scenarios. All errors inherit from `KyError`, which extends the standard JavaScript `Error` class (except for `SchemaValidationError` and `NonError` where noted).

### Code Entity Mapping

```mermaid
graph TB
    Error["Error<br/>(JavaScript Built-in)"]
    
    KyError["KyError<br/>source/errors/KyError.ts<br/>Base class for Ky errors"]
    HTTPError["HTTPError<br/>source/errors/HTTPError.ts<br/>Non-2xx status codes"]
    TimeoutError["TimeoutError<br/>source/errors/TimeoutError.ts<br/>Request timeout"]
    NetworkError["NetworkError<br/>source/errors/NetworkError.ts<br/>Connection/DNS failures"]
    ResponseSizeError["ResponseSizeError<br/>source/errors/ResponseSizeError.ts<br/>Max response size exceeded"]
    ForceRetryError["ForceRetryError<br/>source/errors/ForceRetryError.ts<br/>Forced retry signal"]
    SchemaValidationError["SchemaValidationError<br/>source/errors/SchemaValidationError.ts<br/>Validation failure"]
    NonError["NonError<br/>source/errors/NonError.ts<br/>Non-error values wrapper"]
    
    Error --> KyError
    Error --> SchemaValidationError
    Error --> NonError
    
    KyError --> HTTPError
    KyError --> TimeoutError
    KyError --> NetworkError
    KyError --> ResponseSizeError
    KyError --> ForceRetryError
    
    HTTPError --> |"has property"| response["response: KyResponse"]
    HTTPError --> |"has property"| data["data: T | string | undefined"]
    
    TimeoutError --> |"has property"| request1["request: KyRequest"]
    NetworkError --> |"has property"| request2["request: KyRequest"]
    ResponseSizeError --> |"has property"| request3["request: KyRequest"]
    ResponseSizeError --> |"has property"| maxResponseSize["maxResponseSize: number"]
    
    ForceRetryError --> |"has property"| code["code: string | undefined"]
    NonError --> |"has property"| value["value: unknown"]
```

**Sources:** [source/errors/KyError.ts:8-14](), [source/errors/HTTPError.ts:15-20](), [source/errors/TimeoutError.ts:7-15](), [source/errors/NetworkError.ts:11-19](), [source/errors/ForceRetryError.ts:10-32](), [source/errors/SchemaValidationError.ts:25-33](), [source/errors/NonError.ts:8-37]()

## HTTPError

`HTTPError` is thrown when a response has a non-2xx status code and `throwHttpErrors` is enabled [source/errors/HTTPError.ts:7-9]().

### Properties

| Property | Type | Description |
|----------|------|-------------|
| `response` | `KyResponse<T>` | The `Response` object. Note: body methods like `.json()` won't work if `data` is populated [source/errors/HTTPError.ts:11]() |
| `request` | `KyRequest` | The `Request` object [source/errors/HTTPError.ts:18]() |
| `options` | `Readonly<NormalizedOptions>` | The normalized options used for the request [source/errors/HTTPError.ts:19]() |
| `data` | `T \| string \| undefined` | Pre-parsed response body (JSON or text) [source/errors/HTTPError.ts:20]() |

**Sources:** [source/errors/HTTPError.ts:15-20]()

### Response Body Auto-Parsing (`data`)

Ky automatically attempts to populate `error.data` before throwing `HTTPError` [source/errors/HTTPError.ts:9-11]().
- **JSON**: For JSON responses (based on `Content-Type`), the body is parsed using the `parseJson` option if set, or `JSON.parse` by default [source/errors/HTTPError.ts:9-11]().
- **Text**: For other content types, it is set as plain text [source/errors/HTTPError.ts:9-11]().
- **Limits & Safeguards**: To avoid hanging or excessive buffering, `error.data` body reads and async JSON parsing are bounded by the request timeout (or 10 seconds when `timeout` is disabled), any remaining `totalTimeout` budget, and a 10 MiB response body size limit [source/errors/HTTPError.ts:9-11]().
- **Alternative Errors**: If `maxResponseSize` is exceeded while populating `error.data`, Ky throws `ResponseSizeError` instead of `HTTPError`. If `totalTimeout` expires while populating `error.data`, Ky throws `TimeoutError` instead of `HTTPError` [source/errors/HTTPError.ts:9-11]().
- **Availability**: The `data` property is populated before `beforeError` hooks run, ensuring hooks can access it [source/errors/HTTPError.ts:9-11]().
- **Consumption**: The response body is automatically consumed when populating `error.data`, so `error.response.json()` and other body methods will not work (use `error.data` instead) [source/errors/HTTPError.ts:11]().

**Sources:** [source/errors/HTTPError.ts:6-14](), [test/error-data.ts:60-119]()

## TimeoutError

`TimeoutError` is thrown when a request times out (either via `timeout` or `totalTimeout`). It has a `request` property containing the `Request` object [source/errors/TimeoutError.ts:5-15]().

**Sources:** [source/errors/TimeoutError.ts:4-15]()

## NetworkError

`NetworkError` is thrown when a network error occurs during the request (e.g., DNS failure, connection refused, offline) [source/errors/NetworkError.ts:5-9]().
- **Properties**: It has a `request` property with the `Request` object, and the original error is available via the standard `cause` property [source/errors/NetworkError.ts:5]().
- **Retry Semantics**: Network errors are automatically retried (for retriable methods). A connection that drops while a Ky shortcut method like `.json()` is reading the response body is also wrapped in `NetworkError`, but it is not retried because the response has already been received [source/errors/NetworkError.ts:7]().
- **Heuristics**: Network errors are detected using runtime-specific heuristics [source/errors/NetworkError.ts:9]().

**Sources:** [source/errors/NetworkError.ts:4-19]()

## ResponseSizeError

`ResponseSizeError` is thrown when a response body exceeds the configured `maxResponseSize` limit [source/error-data.ts:131-138](). It has a `request` property and a `maxResponseSize` property indicating the byte limit that was breached [source/error-data.ts:131-138]().

**Sources:** [test/error-data.ts:131-138]()

## ForceRetryError

Internal error used when an `afterResponse` hook returns `ky.retry()`. It carries instructions for the retry mechanism, such as custom delays or custom requests [source/errors/ForceRetryError.ts:6-14]().

**Sources:** [source/errors/ForceRetryError.ts:10-32]()

## NonError

`NonError` is a wrapper class for non-Error values that were thrown in JavaScript (e.g., throwing a string or plain object) [source/errors/NonError.ts:3-7](). 
- **`NonError.wrap(value)`**: Returns any `Error` as-is (including cross-realm errors and `DOMException`), and wraps non-error values into a `NonError` instance [source/errors/NonError.ts:12-14]().

**Sources:** [source/errors/NonError.ts:1-37]()

## Type Guards

Ky provides robust type guards to safely narrow error types across realms and execution contexts [source/utils/type-guards.ts:8-10]().

### Data Flow for Type Checking

```mermaid
graph LR
    input["unknown error"]
    isKyError["isKyError()"]
    isHTTPError["isHTTPError()"]
    isNetworkError["isNetworkError()"]
    isTimeoutError["isTimeoutError()"]
    isResponseSizeError["isResponseSizeError()"]
    isForceRetryError["isForceRetryError()"]
    
    input --> isKyError
    isKyError --> |"Checks"| isHTTPError
    isKyError --> |"Checks"| isNetworkError
    isKyError --> |"Checks"| isTimeoutError
    isKyError --> |"Checks"| isResponseSizeError
    isKyError --> |"Checks"| isForceRetryError
```

| Guard | Checks for... | Source |
|-------|---------------|--------|
| `isKyError` | Any error in Ky's HTTP lifecycle (`HTTPError`, `NetworkError`, `TimeoutError`, `ResponseSizeError`, `ForceRetryError`) | [source/utils/type-guards.ts:36-39]() |
| `isHTTPError` | Non-2xx status codes (`HTTPError`) | [source/utils/type-guards.ts:59-61]() |
| `isNetworkError` | DNS/Connection failures (`NetworkError`) | [source/utils/type-guards.ts:81-83]() |
| `isTimeoutError` | Request timeouts (`TimeoutError`) | [source/utils/type-guards.ts:103-105]() |
| `isResponseSizeError` | Response size limit exceedance (`ResponseSizeError`) | [source/utils/type-guards.ts:153-155]() |
| `isForceRetryError` | Retries triggered by hooks (`ForceRetryError`) | [source/utils/type-guards.ts:130-132]() |

**Note**: `SchemaValidationError` is intentionally **not** considered a Ky error (`isKyError` returns `false` for it), as it originates from user-provided schema validation rather than Ky's HTTP lifecycle [source/utils/type-guards.ts:14-15]().

**Sources:** [source/utils/type-guards.ts:1-155]()

## throwHttpErrors Option

The `throwHttpErrors` option determines if non-2xx responses should result in a rejected promise.

- **`true` (default)**: Throws `HTTPError`.
- **`false`**: Returns the `Response` object even for 4xx/5xx codes.
- **Predicate function**: Can take a `(status: number)` function returning a boolean to conditionally throw based on status codes.

**Note**: Shortcut methods on `ResponsePromise` (like `.json()`) will still throw `HTTPError` on non-2xx status even if `throwHttpErrors` is `false`.

**Sources:** [test/error-data.ts:152-188](), [source/errors/HTTPError.ts:7-9]()

---

# Page: Response Size Limits

# Response Size Limits

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/errors/ResponseSizeError.ts](source/errors/ResponseSizeError.ts)
- [test-d/response-size.ts](test-d/response-size.ts)
- [test/body-size.ts](test/body-size.ts)
- [test/response-consumption.ts](test/response-consumption.ts)
- [test/response-size.ts](test/response-size.ts)
- [test/stream.ts](test/stream.ts)
- [test/validation.ts](test/validation.ts)

</details>



## Purpose and Scope

The response size limits subsystem in Ky provides protective controls against denial-of-service vectors, memory exhaustion, and runaway resource consumption caused by unexpectedly large payloads. Controlled via the `maxResponseSize` configuration option, Ky monitors incoming response bodies chunk-by-chunk, independently of HTTP `Content-Length` headers, and terminates streams immediately when limits are breached [test/response-size.ts:33-90](). This subsystem encompasses request-level validation, byte accounting, stream destruction via cancellation reasons, the `ResponseSizeError` exception type [source/errors/ResponseSizeError.ts:20-30](), and integrations with lifecycle hooks and error pipelines.

Sources: `source/errors/ResponseSizeError.ts`, `test/response-size.ts`

---

## Configuration and Validation

The `maxResponseSize` option accepts a non-negative number representing the maximum allowed size of a response body in bytes. Passing `Number.POSITIVE_INFINITY` disables the size cap, while invalid values (such as negative numbers, non-integers, strings, or nullish inputs outside expected bounds) immediately trigger a `TypeError` during setup before any network request or fetch invocation occurs [test/response-size.ts:21-31]().

Unlike traditional HTTP clients that rely on the `Content-Length` header—which can be missing, spoofed, or mismatched with chunked transfer encodings—Ky evaluates the *actual* raw byte length of incoming chunks. Consequently, an incorrect or exaggerated `Content-Length` header does not cause premature rejection of valid responses, nor does a missing header bypass size enforcement [test/response-size.ts:33-55]().

```
+-------------------------------------------------------------+
|                  "Client Request Option"                    |
|                "maxResponseSize: number"                    |
+------------------------------+------------------------------+
                               |
                               v
+------------------------------+------------------------------+
|         "Validation Logic" (test/response-size.ts)          |
|    - Check Type (number)                                    |
|    - Check Range (>= 0)                                     |
+------------------------------+------------------------------+
                               |
             Valid             |             Invalid
      +------------------------+------------------------+
      |                                                 |
      v                                                 v
+-----+----------------------+           +--------------+--------------+
| "Fetch Dispatch"           |           | "TypeError Generation"      |
| "fetch(request)"           |           | "Rejects Promise Setup"     |
+----------------------------+           +-----------------------------+
```

Sources: `test/response-size.ts`

---

## `ResponseSizeError` Class

When the cumulative transferred body bytes exceed `maxResponseSize`, Ky aborts data consumption and throws a `ResponseSizeError`. This error class extends the base `KyError` and carries structured metadata regarding the failing transaction [source/errors/ResponseSizeError.ts:20-30]().

### Class Properties and Interface

- `name`: Set explicitly to `'ResponseSizeError'` [source/errors/ResponseSizeError.ts:21]().
- `request`: The underlying `KyRequest` instance associated with the oversized transaction [source/errors/ResponseSizeError.ts:22]().
- `maxResponseSize`: The configured byte threshold that was breached [source/errors/ResponseSizeError.ts:23]().

Developers can identify size limit failures safely using type guards or standard `instanceof` checks tested in the type-level and unit test suites [test-d/response-size.ts:9-17]() [test/response-size.ts:33-46]():

```typescript
import ky, {isResponseSizeError} from 'ky';

try {
	await ky('https://example.com/data', {maxResponseSize: 1024}).json();
} catch (error) {
	if (isResponseSizeError(error)) {
		console.log(`Response exceeded ${error.maxResponseSize} bytes for ${error.request.url}`);
	}
}
```

Sources: `source/errors/ResponseSizeError.ts`, `test-d/response-size.ts`, `test/response-size.ts`

---

## Stream Accounting and Cancellation Architecture

When a response body is delivered via a `ReadableStream`, Ky intercepts chunk reads, maintaining an accumulator of total bytes processed. If the accumulated total crosses `maxResponseSize`, Ky immediately invokes the underlying stream's cancel handler, supplying the `ResponseSizeError` instance as the cancellation reason [test/response-size.ts:64-90]().

This mechanism prevents sockets from lingering in downloading states and garbage-collects memory buffers immediately.

```
+-----------------------------------------------------------------+
|                      "Code Entity Space"                        |
+-----------------------------------------------------------------+
|                                                                 |
|  +--------------------+       +------------------------------+  |
|  | "Response"         |------>| "ReadableStream<Uint8Array>" |  |
|  +--------------------+       +--------------+---------------+  |
|                                              |                  |
|                                              v                  |
|                              +---------------+---------------+  |
|                              | "pull(controller)" / reader   |  |
|                              +---------------+---------------+  |
|                                              |                  |
|                                              v                  |
|                              +---------------+---------------+  |
|                              | "Bytes Accumulator"           |  |
|                              | Check: sum > maxResponseSize  |  |
|                              +---------------+---------------+  |
|                                              |                  |
|                        +---------------------+----------------+ |
|                        |                                      | |
|                 [Bytes <= Limit]                       [Bytes > Limit]
|                        |                                      | |
|                        v                                      v |
|              +--------------------+                 +---------+-------+ |
|              | "Stream Continues" |                 | "controller.  " | |
|              |                    |                 | "cancel(error)" | |
|              +--------------------+                 +---------+-------+ |
|                                                               | |
|                                                               v |
|                                                     +---------+-------+ |
|                                                     | "Throw          " |
|                                                     | "ResponseSize-  " |
|                                                     | "Error"         |
|                                                     +-----------------+ |
+-----------------------------------------------------------------+
```

Sources: `test/response-size.ts`

---

## Hook and Retry Interoperability

Size limits apply universally across response sources, including standard fetch requests, shortcut helper methods (`.json()`, `.text()`, `.arrayBlob()`, etc.), and bodies returned or modified inside lifecycle hooks (`beforeRequest`, `beforeRetry`, `afterResponse`) [test/response-size.ts:92-182]().

### Key Lifecycle Rules

1. **Single Error Emission**: When a response body violates `maxResponseSize` during primary consumption, `beforeError` hooks are invoked exactly once [test/response-size.ts:98-119]().
2. **Non-Retryable Faults**: Response size errors represent client-configured policy violations on payload dimensions. Consequently, they bypass standard HTTP error retry logic and immediately reject the request promise without triggering retry loops [test/response-size.ts:184-204]().
3. **Hook Isolation**: Reading response bodies inside `afterResponse` hooks that exceed `maxResponseSize` will appropriately trigger a `ResponseSizeError` and short-circuit subsequent hook execution [test/response-size.ts:138-182]().

Sources: `test/response-size.ts`

---

# Page: Request Configuration

# Request Configuration

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/types/options.ts](source/types/options.ts)

</details>



This page serves as a high-level parent guide for request configuration in Ky. It outlines how configuration options are structured, validated, and merged across instances and requests. For detailed implementations and advanced specifics, refer to the child sections linked below.

- [Headers](#6.1) — Header configuration, case-insensitive merging, removal via undefined, and special header handling.
- [Request Body](#6.2) — Body options including json, FormData, streams, serialization, body size, and automatic content-type handling.
- [URL, Base URL, and Search Parameters](#6.3) — baseUrl, prefix, URL resolution rules, and searchParams construction/merging semantics.
- [Context](#6.4) — The context option for passing user data to hooks, shallow merge semantics, and persistence across retries.

Sources: [source/types/options.ts:1-153]()

---

## Configuration Architecture and Merging

Ky processes configuration options through a pipeline that merges user-supplied objects with instance-level defaults. The options bridge public user inputs to internal execution parameters via `validateAndMerge` [source/utils/merge.ts:6-14]() and `deepMerge` [source/utils/merge.ts:86-175]().

Title: "ConfigurationProcessingPipeline"
```mermaid
sequenceDiagram
    participant User as "User Options"
    participant validateAndMerge as "validateAndMerge()"
    participant deepMerge as "deepMerge()"
    participant Ky as "Ky Constructor"
    
    User->>validateAndMerge: "Pass options object(s)"
    validateAndMerge->>deepMerge: "Merge validated sources"
    deepMerge-->>validateAndMerge: "Combined internal options"
    validateAndMerge-->>Ky: "Instantiate with NormalizedOptions"
```
Sources: [source/utils/merge.ts:6-175]()

---

## 6.1. Headers

Headers in Ky can be provided as a plain object, `Headers` instance, or array of pairs via `KyHeadersInit` [source/types/options.ts:39-39](). Merging behavior is case-insensitive, and setting a header value to `undefined` removes it entirely.

For details, see [Headers](#6.1).

Sources: [source/types/options.ts:39-39](), [source/utils/merge.ts:16-30]()

---

## 6.2. Request Body

Ky supports standard body types as well as convenience options such as `json`, which automatically serializes plain objects and sets `Content-Type: application/json` unless overridden.

For details, see [Request Body](#6.2).

Sources: [source/types/options.ts:45-53]()

---

## 6.3. URL, Base URL, and Search Parameters

URL configuration handles resolution against `baseUrl` [source/types/options.ts:151-151]() and `prefix`, while `searchParams` accepts string, record, or array representations which are merged safely or deleted when assigned `undefined` [source/types/options.ts:6-15](), [source/types/options.ts:119-127]().

Title: "URLResolutionAndSearchParamsEntityMapping"
```mermaid
graph TB
    subgraph "Natural Language Space"
        InputURL["Input URL"]
        BaseURL["Base URL"]
        QueryParameters["Query Parameters"]
    end
    
    subgraph "Code Entity Space"
        InputType["Input: source/types/options.ts:19"]
        BaseUrlOption["baseUrl: source/types/options.ts:151"]
        SearchParamsOption["searchParams: source/types/options.ts:10"]
    end
    
    InputURL --> InputType
    BaseURL --> BaseUrlOption
    QueryParameters --> SearchParamsOption
```
Sources: [source/types/options.ts:6-19](), [source/types/options.ts:10-15](), [source/types/options.ts:151-151]()

For details, see [URL, Base URL, and Search Parameters](#6.3).

---

## 6.4. Context

The `context` option provides a mechanism for passing arbitrary user data through to lifecycle hooks. It employs shallow merge semantics during configuration extension and persists across retry attempts.

Title: "ContextHandlingEntityMapping"
```mermaid
graph TB
    subgraph "Natural Language Space"
        UserData["User Hook Data"]
        ShallowMerge["Shallow Merge Strategy"]
        RetryPersistence["Retry Persistence"]
    end
    
    subgraph "Code Entity Space"
        InternalOptions["InternalOptions: source/types/options.ts"]
        DeepMerge["deepMerge: source/utils/merge.ts:108"]
        KyRetry["Ky Retry Loop: source/core/ky.ts"]
    end
    
    UserData --> InternalOptions
    ShallowMerge --> DeepMerge
    RetryPersistence --> KyRetry
```
Sources: [source/types/options.ts:358-368](), [source/utils/merge.ts:108-122]()

For details, see [Context](#6.4).

---

# Page: Headers

# Headers

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/utils/merge.ts](source/utils/merge.ts)
- [test-d/fetch-options.ts](test-d/fetch-options.ts)
- [test-d/forced-retry.ts](test-d/forced-retry.ts)
- [test-d/headers.ts](test-d/headers.ts)
- [test/headers.ts](test/headers.ts)
- [test/methods.ts](test/methods.ts)

</details>



This page documents HTTP header configuration in `ky`, covering input formats (`KyHeadersInit`), instance header merging via `mergeHeaders()`, `toHeaderObject()`, deletion mechanics via `undefined`, and automatic header management.

---

## Header Configuration Formats

`ky` accepts headers via the `KyHeadersInit` type, which supports plain JavaScript objects and native `Headers` instances.

### Plain Object Format

```typescript
await ky('https://example.com', {
	headers: {
		'Authorization': 'Bearer token123',
		'X-Custom-Header': 'value'
	}
});
```

### Headers Instance Format

```typescript
await ky('https://example.com', {
	headers: new Headers({
		'Authorization': 'Bearer token123',
		'X-Custom-Header': 'value'
	})
});
```

Both formats are normalized into `Headers` instances during request processing [source/utils/merge.ts:73-86]().

Sources: [source/utils/merge.ts:73-86](), [test/headers.ts:19-30]()

---

## Header Merging Strategy

When creating or extending instances (`ky.create()` or `ky.extend()`), headers are combined additively. The `mergeHeaders()` function handles merging two `KyHeadersInit` sources by wrapping the base source in a `Headers` object and applying updates from the second source [source/utils/merge.ts:73-86]().

### Diagram: `mergeHeaders` and `toHeaderObject` Execution Flow

```mermaid
graph TD
    subgraph "Natural Language Space"
        UserExtension["Extend Ky Instance with New Headers"] --> CallMerge["Merge Parent and Child Headers"]
    end

    subgraph "Code Entity Space"
        CallMerge --> MergeHeadersFunc["mergeHeaders(source1, source2)"]
        MergeHeadersFunc --> InitResult["const result = new globalThis.Headers(source1)"]
        MergeHeadersFunc --> CallToHeaderObj["toHeaderObject(source2)"]
        CallToHeaderObj --> LoopEntries["Object.entries(source2)"]
        LoopEntries --> CheckUndefined{"value === undefined?"}
        CheckUndefined -- "Yes" --> DeleteHeader["result.delete(key)"]
        CheckUndefined -- "No" --> SetHeader["result.set(key, value)"]
        DeleteHeader --> ReturnResult["return result"]
        SetHeader --> ReturnResult
    end
```

Sources: [source/utils/merge.ts:73-86](), [source/utils/merge.ts:170-177]()

---

## Header Removal via Undefined

Headers from parent instances can be removed in child instances by passing `undefined` (or the string `'undefined'` if passing a native `Headers` instance, which stringifies values) [source/utils/merge.ts:73-86]().

### Diagram: Deletion and Removal Logic in `mergeHeaders`

```mermaid
graph TD
    subgraph "Code Entity Space"
        EntryNode["for (const [key, value] of Object.entries(toHeaderObject(source2)))"] --> EvalValue{"value === undefined?"}
        EvalValue -- "Yes" --> DeleteAction["result.delete(key)"]
        EvalValue -- "No" --> SetAction["result.set(key, value)"]
    end
```

Sources: [source/utils/merge.ts:73-86]()

---

## Automatic Headers and Special Handling

`ky` automatically populates standard headers based on environment and request options, while allowing user overrides [test/headers.ts:57-105]().

| Header | Default / Automatic Value | Context / Condition |
|--------|---------------------------|---------------------|
| `accept` | `'application/json'` | Default request accept header |
| `user-agent` | `'node'` | Node.js runtime environment |
| `accept-encoding` | `'gzip, deflate'` | Default encoding in Node.js |
| `content-type` | `'application/json'` | Automatically set when using the `json` option |
| `content-type` | `'multipart/form-data'` | Automatically set when passing a `FormData` body |
| `content-length` | `'0'` | Automatically set on `PUT` requests with empty bodies |

Sources: [test/headers.ts:57-105](), [test/headers.ts:163-170]()

---

## Header Name Normalization

Header keys are processed and normalized to lowercase to ensure consistency across requests [test/headers.ts:132-142]().

Sources: [test/headers.ts:132-142]()

---

# Page: Request Body

# Request Body

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/utils/body.ts](source/utils/body.ts)
- [test/body-size.ts](test/body-size.ts)
- [test/request-body-serialization.ts](test/request-body-serialization.ts)
- [test/request-stream-support-runtimes.ts](test/request-stream-support-runtimes.ts)
- [test/request-stream-support.ts](test/request-stream-support.ts)
- [test/response-consumption.ts](test/response-consumption.ts)
- [test/validation.ts](test/validation.ts)

</details>



This page documents how to configure and send request bodies in `ky`. It covers the `json` and `body` options, automatic content-type handling, body size calculation via `getBodySize()`, streaming, progress tracking, serialization behavior, and method restrictions.

---

## Body Configuration Options

`ky` provides two primary configuration properties for supplying request payloads:

| Option | Purpose | Typical Use Case |
|--------|---------|------------------|
| `json` | Send JSON-serializable data with automatic serialization and `application/json` headers | REST API interactions with structured objects |
| `body` | Send raw body content (`BodyInit`) directly through the underlying fetch interface | File uploads, binary payloads, form submissions, custom encodings |

**Precedence**: The `json` option takes precedence over `body` if both are supplied concurrently.

Sources: [test/validation.ts:91-100](), [source/utils/body.ts:29-76]()

---

## JSON Serialization and Customization

When utilizing the `json` option, `ky` serializes the provided data and automatically assigns the `Content-Type` header to `application/json`, unless explicitly overridden by custom headers. Custom serialization can be injected via the `stringifyJson` configuration option.

```mermaid
graph LR
    InputData["User json payload"] --> CheckStringify{"stringifyJson configured?"}
    CheckStringify -->|No| DefaultStringify["JSON.stringify()"]
    CheckStringify -->|Yes| CustomStringify["stringifyJson() callback"]
    DefaultStringify --> ContentType["Set Content-Type: application/json"]
    CustomStringify --> ContentType
```

**Diagram: JSON Body Serialization Pipeline**

Sources: [test/request-body-serialization.ts:44-66]()

---

## Raw Body Content and Serialization

The `body` option accepts any standard fetch `BodyInit` type. `ky` and the underlying fetch implementation handle various standard types with specific serialization rules:

- **Strings**: Encodes string bodies to UTF-8 and sets `text/plain;charset=UTF-8` [test/request-body-serialization.ts:31-42]().
- **Binary Data (`ArrayBuffer`, `TypedArray`, `DataView`)**: Copies binary bytes, respecting view byte offsets and byte lengths without injecting an automatic media type [test/request-body-serialization.ts:68-86]().
- **`Blob` / `File`**: Preserves raw binary contents, slice ranges, and explicit or default media types [test/request-body-serialization.ts:104-121]().
- **`URLSearchParams`**: Serializes ordered query pairs using standard URL-encoded rules and sets `application/x-www-form-urlencoded;charset=UTF-8` [test/request-body-serialization.ts:88-102]().
- **`FormData`**: Serializes multipart entry lists with boundary parameters and normalized line endings [test/request-body-serialization.ts:133-153]().

Sources: [test/request-body-serialization.ts:31-153]()

---

## Body Size Calculation (`getBodySize`)

To support accurate progress tracking (`onUploadProgress`), `ky` inspects request bodies via `getBodySize()` in `source/utils/body.ts`.

```mermaid
graph TD
    subgraph "Code Entity Space"
        getBodySize["getBodySize() in source/utils/body.ts"]
    end
    
    Input["BodyInit payload"] --> getBodySize
    getBodySize -->|FormData| FormDataBranch["Approximate multipart size with usualFormBoundarySize"]
    getBodySize -->|Blob/File| BlobBranch["Return blob.size"]
    getBodySize -->|ArrayBuffer / TypedArray / DataView| BufferBranch["Return byteLength"]
    getBodySize -->|String / URLSearchParams| StringBranch["Encode to UTF-8 & measure byteLength"]
    getBodySize -->|ReadableStream / null / undefined| StreamBranch["Return 0"]
```

**Diagram: Body Size Calculation Routing in `getBodySize`**

Sources: [source/utils/body.ts:29-76](), [test/body-size.ts:6-98]()

The `getBodySize()` function evaluates the type of `body` and returns an exact byte length or an upper-bound approximation (such as for `FormData` containing nested blobs and files).

Sources: [source/utils/body.ts:29-76](), [test/body-size.ts:100-162]()

---

## Automatic Content-Type Handling

`ky` automatically sets appropriate `Content-Type` headers depending on the payload type:

| Input Property / Type | Automatic Header Value |
|-----------------------|------------------------|
| `json` | `application/json` [test/request-body-serialization.ts:44-49]() |
| `FormData` | `multipart/form-data; boundary=...` [test/request-body-serialization.ts:133-153]() |
| `URLSearchParams` | `application/x-www-form-urlencoded;charset=UTF-8` [test/request-body-serialization.ts:88-102]() |
| `string` | `text/plain;charset=UTF-8` [test/request-body-serialization.ts:31-42]() |

Explicit headers provided by the user via the `headers` option take precedence over these automatic defaults.

Sources: [test/request-body-serialization.ts:31-131]()

---

## Streaming, Progress Tracking, and Cancellation

Streaming request bodies and tracking upload/download progress involve helper functions implemented in `source/utils/body.ts`:

```mermaid
graph LR
    subgraph "Code Entity Space"
        withProg["withProgress() in source/utils/body.ts"]
        cancelBody["cancelBody() in source/utils/body.ts"]
    end
    
    Stream["ReadableStream"] -->|Pipe through TransformStream| withProg
    withProg -->|Invoke onProgress callback| ProgressMetrics["Progress Object:<br/>percent, totalBytes, transferredBytes"]
    UnusedStream["Unused Request/Response"] -->|Call body.cancel()| cancelBody
```

**Diagram: Stream Transformation and Cancellation Routines**

Sources: [source/utils/body.ts:15-20](), [source/utils/body.ts:78-110]()

- **`withProgress()`**: Wraps a `ReadableStream<Uint8Array>` in a `TransformStream` to calculate transferred chunks, estimate percentages, and invoke progress callbacks safely [source/utils/body.ts:78-110]().
- **`cancelBody()`**: Automatically cancels unconsumed request or response body streams to reclaim network and memory resources [source/utils/body.ts:15-20]().

Sources: [source/utils/body.ts:15-20](), [source/utils/body.ts:78-110]()

---

## Method Restrictions

HTTP methods such as `GET` and `HEAD` are defined by specifications as non-streaming/non-payload methods. Attempting to pass a `body` or `json` option alongside `GET` or `HEAD` requests triggers validation failures.

Sources: [test/validation.ts:91-100]()

---

# Page: URL, Base URL, and Search Parameters

# URL, Base URL, and Search Parameters

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [test-d/search-params.ts](test-d/search-params.ts)
- [test-d/url-options.ts](test-d/url-options.ts)
- [test/base-url.ts](test/base-url.ts)
- [test/formdata-searchparams.ts](test/formdata-searchparams.ts)
- [test/prefix.ts](test/prefix.ts)

</details>



This page covers how Ky constructs request URLs using the `prefix`, `baseUrl`, and `searchParams` options. These options enable flexible URL composition, root-relative or absolute path resolution, and query parameter management when making HTTP requests.

For information about other request configuration aspects, see:
- Headers: [6.1]()
- Request Body: [6.2]()
- Context: [6.4]()

## Overview

Ky provides three primary mechanisms for URL construction:

1.  **`baseUrl`**: A standard-compliant base URL used to resolve the input URL following standard URL parsing rules.
2.  **`prefix`**: A string or `URL` object prepended to the input string before any URL resolution occurs, with special slash normalization semantics (historically known as `prefixUrl` in v1).
3.  **`searchParams`**: A mechanism to add, append, or modify query parameters across options merging boundaries.

These options work together to build the final request URL and support sophisticated merging behaviors when using `ky.create()` and `ky.extend()`.

Sources: [test/base-url.ts:5-48](), [test/prefix.ts:5-48](), [test-d/search-params.ts:1-7]()

## The baseUrl Option

The `baseUrl` option is the recommended way to handle base paths as it follows standard web URL resolution rules.

**Type**: `URL | string` [source/types/options.ts:142]()

### Behavior and Resolution

If the `input` (after applying `prefix`) is a relative URL (e.g., `'users'`, `'/users'`), it is resolved against the `baseUrl`. If the `input` is absolute (e.g., `'https://example.com'`), it bypasses the `baseUrl` [source/types/options.ts:121-122]().

| Input | baseUrl | Result |
| :--- | :--- | :--- |
| `'users'` | `'https://example.com/api/'` | `'https://example.com/api/users'` |
| `'/users'` | `'https://example.com/api/'` | `'https://example.com/users'` |
| `'https://other.com'` | `'https://example.com/api/'` | `'https://other.com'` |

**Tip**: Always include a trailing slash in `baseUrl` (e.g., `'/api/'`) to ensure that relative inputs like `'users'` extend the path rather than replacing the last segment [source/types/options.ts:127-128](). Furthermore, `baseUrl` explicitly guards against slashless HTTP/HTTPS URLs (like `http:example.com`) to prevent open redirect or protocol-relative vulnerabilities [test/base-url.ts:63-113]().

Sources: [test/base-url.ts:5-160]()

## The prefix Option

The `prefix` option (formerly `prefixUrl` in v1) is prepended to the `input` string before URL resolution.

**Type**: `URL | string` [source/types/options.ts:168]()

### Normalization Rules

Ky automatically normalizes slashes at the join boundary between `prefix` and `input` by trimming trailing slashes from the prefix and leading slashes from the input, then joining them with a single `/` [source/types/options.ts:152]().

```typescript
// All these result in 'https://example.com/api/users'
await ky('users', {prefix: 'https://example.com/api/'});
await ky('/users', {prefix: 'https://example.com/api/'});
await ky('users', {prefix: 'https://example.com/api'});
```

### Differences from baseUrl

Unlike `baseUrl`, the `prefix` option treats leading slashes in the `input` as relative to the prefix itself, essentially ignoring the "root-relative" nature of the leading slash [source/types/options.ts:149-150](). Using the deprecated `prefixUrl` option throws an explicit descriptive migration error [test/prefix.ts:62-88]().

Sources: [test/prefix.ts:5-88]()

## The searchParams Option

The `searchParams` option accepts multiple formats and merges them into the request URL.

**Type**: `SearchParamsOption` [test-d/search-params.ts:2]() (which accepts strings, record objects, arrays of key-value tuples, or `URLSearchParams`)

### Data Entity Mapping

The following diagram maps the high-level `searchParams` input to the internal code processing entities.

```mermaid
graph TD
    subgraph "Natural Language Space"
        Input["User searchParams Option"]
        MergeRule["Merging Logic & Appending"]
    end

    subgraph "Code Entity Space"
        SearchParamsOption["type SearchParamsOption"]
        SearchParamsInit["type SearchParamsInit"]
        AppendFunc["function appendSearchParameters"]
        USP["class URLSearchParams"]
    end

    Input --> SearchParamsOption
    SearchParamsOption --> SearchParamsInit
    MergeRule --> AppendFunc
    AppendFunc --> USP
```

Sources: [test-d/search-params.ts:1-7](), [test/formdata-searchparams.ts:34-46]()

### Value Handling Rules

When passing an object or records to `searchParams`:
*   **`undefined`**: The key is deleted/omitted from the URL.
*   **`null`**: The value is converted to the string `'null'`.
*   **`number` / `boolean`**: Converted to their string representations (e.g., `2` becomes `'2'`, `true` becomes `'true'`).

### Merging Strategy

When extending instances via `ky.extend()` or providing `searchParams` in a request, Ky appends parameters rather than blindly overwriting them, allowing for multiple query parameters with identical keys.

```mermaid
graph LR
    Parent["Parent searchParams"]
    Request["Request searchParams"]
    
    subgraph "appendSearchParameters()"
        Target["New URLSearchParams"]
        Parent -->|"append all"| Target
        Request -->|"append all"| Target
    end
    
    Target --> Result["Final Query String"]
```

Sources: [test/formdata-searchparams.ts:34-46](), [test-d/search-params.ts:4-7]()

## URL Construction Flow

This sequence diagram illustrates the sequence of operations from instance execution to final `Request` formation with base URLs, prefixes, and query parameters.

```mermaid
sequenceDiagram
    participant K as "ky()"
    participant M as "mergeOptions()"
    participant U as "URL & Prefix Resolution"
    participant R as "fetch / Request"

    K->>M: Merge instance defaults with request options
    Note over M: Uses appendSearchParameters() for query strings
    M-->>K: Merged KyOptions
    
    K->>U: Apply prefix to input string
    U->>U: Resolve against baseUrl rules
    U->>U: Attach merged searchParams
    
    U-->>K: Final URL String
    K->>R: new Request(finalUrl, init)
```

Sources: [test/base-url.ts:18-61](), [test/prefix.ts:18-61]()

## Interaction with Body Types

Using `searchParams` alongside complex request bodies such as `FormData` is fully supported and preserves multipart boundary formatting during execution and retries.

```typescript
const formData = new FormData();
formData.append('file', blob);

await ky.post(url, {
    body: formData,
    searchParams: { upload_id: '123' }
});
// Request: POST /?upload_id=123 with multipart/form-data body
```

Sources: [test/formdata-searchparams.ts:5-55]()

## Constraints and Errors

*   **`prefixUrl` Deprecation**: The `prefixUrl` option was renamed to `prefix` in v2. Using the old name throws a descriptive error message [test/prefix.ts:62-88]().
*   **Input Type**: `prefix` and `baseUrl` operate correctly when `input` is a relative or absolute string, `URL` object, or `Request` instance [test/base-url.ts:43-46]().
*   **Slashless URL Rejection**: Providing a `baseUrl` alongside a malformed slashless protocol (e.g., `http:example.com`) throws a `TypeError` [test/base-url.ts:63-113]().

Sources: [test/base-url.ts:63-113](), [test/prefix.ts:62-88]()

---
Sources: [test/base-url.ts:1-160](), [test/prefix.ts:1-88](), [test/formdata-searchparams.ts:1-185](), [test-d/search-params.ts:1-7]()

---

# Page: Context

# Context

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/index.ts](source/index.ts)
- [source/types/hooks.ts](source/types/hooks.ts)
- [source/utils/merge.ts](source/utils/merge.ts)
- [test/context.ts](test/context.ts)

</details>



The `context` option provides a side-channel mechanism for passing arbitrary user-defined data to lifecycle hooks without polluting the request headers or body. Context is available in all lifecycle hooks and is guaranteed to always be an object (never `undefined`), enabling safe property access across the request lifecycle.

For details on lifecycle hooks that consume context, see [Hook System](#5.2). For details on instance creation and options inheritance, see [Creating Instances](#4.1) and [Extending Instances](#4.2).

Sources: [source/types/hooks.ts:5-30](), [test/context.ts:5-61]()

## Purpose and Design

Context serves as a decoupled metadata channel flowing through the request lifecycle. Unlike request headers, search parameters, or body contents, context values are never sent over the network. They exist entirely within JavaScript execution memory to coordinate behaviors between application code and hooks, such as request tracing, authentication metadata, or session identifiers.

Sources: [test/context.ts:5-61]()

## Context Flow Through Request Lifecycle

Context integrates into the request pipeline managed by the `Ky` class. When a request is initiated via `ky()`, `ky.get()`, or an extended instance, options (including `context`) are normalized and passed down to each hook.

### Data Flow Diagram

Title: "Context Flow Across Ky Lifecycle Hooks and Request Dispatch"
```mermaid
graph TB
    subgraph "Natural Language Space"
        User["User Application Code"]
        Network["HTTP Server / Network Endpoint"]
    end

    subgraph "Code Entity Space"
        Input["ky.get(url, {context})"]
        Merge["validateAndMerge() in source/utils/merge.ts"]
        Norm["NormalizedOptions.context"]
        BR["beforeRequest hook in source/types/hooks.ts"]
        Fetch["native fetch() dispatch"]
        AR["afterResponse hook"]
        BE["beforeError hook"]
        BRT["beforeRetry hook"]
    end

    User --> Input
    Input --> Merge
    Merge --> Norm
    Norm --> BR
    BR --> Fetch
    Fetch --> Network
    Fetch --> AR
    Fetch -. "on error" .-> BE
    BE -. "on retry" .-> BRT
    BRT --> BR

    Note1["Context remains in memory<br/>never transmitted to Network"]
    Fetch -.-> Note1
```

Sources: [source/index.ts:17-31](), [source/types/hooks.ts:32-111](), [test/context.ts:5-61]()

| Property | Behavior |
|----------|----------|
| Runtime Type | Always `Record<string, unknown>` |
| Default Value | `{}` (empty object) when omitted or when initialized via `init` hooks |
| Merge Strategy | Shallow merge at top-level keys |
| Hook Availability | Available in `init`, `beforeRequest`, `afterResponse`, `beforeRetry`, and `beforeError` |
| Network Inclusion | Stripped out; never sent in HTTP headers or body |

Sources: [source/types/hooks.ts:5-111](), [test/context.ts:136-174]()

## Basic Usage

### Passing Context to Hooks

Application code passes `context` alongside standard request configuration. Hooks access this data via the state argument:

```typescript
const api = ky.create({
	hooks: {
		beforeRequest: [
			({request, options}) => {
				const {token} = options.context;
				if (typeof token === 'string') {
					request.headers.set('Authorization', `Bearer ${token}`);
				}
			}
		]
	}
});

await api('https://example.com', {
	context: {
		token: 'secret123'
	}
}).json();
```

Sources: [test/context.ts:5-61]()

### Context Access Across Hook Types

Context is available across all hook phases, either directly on `options.context` or nested inside `error.options.context` during error handling:

| Hook Type | Context Access Path |
|---|---|
| `init` | `options.context` [source/types/hooks.ts:30]() |
| `beforeRequest` | `options.context` [source/types/hooks.ts:34]() |
| `afterResponse` | `options.context` [source/types/hooks.ts:100]() |
| `beforeRetry` | `options.context` [source/types/hooks.ts:46]() |
| `beforeError` | `error.options.context` [test/context.ts:39]() |

Sources: [source/types/hooks.ts:30-108](), [test/context.ts:5-61]()

### Context Persistence Across Retries

When a request encounters a failure and triggers the retry mechanism, the exact same `context` object reference persists across all retry attempts, ensuring state stability throughout re-dispatches.

Sources: [test/context.ts:97-134]()

## Context Merging Behavior

When utilizing `ky.create()` or `ky.extend()`, context options follow a **shallow merge** strategy where top-level keys from child configurations overwrite parent configurations.

### Merge Architecture Diagram

Title: "Context Shallow Merge Strategy in Instance Extension"
```mermaid
graph TD
    subgraph "Code Entity Space"
        Parent["Parent Instance Defaults<br/>context: {auth: {apiKey: 'base'}, settings: {timeout: 5000}}"]
        Child["Child Extension Options<br/>context: {auth: {apiKey: 'extended'}, newField: 'added'}"]
        MergeFn["validateAndMerge() / deepMerge() in source/utils/merge.ts"]
    end

    subgraph "Resolved Runtime State"
        Result["NormalizedOptions.context<br/>{auth: {apiKey: 'extended'}, newField: 'added'}"]
    end

    Parent --> MergeFn
    Child --> MergeFn
    MergeFn --> Result

    Note["Top-level keys are merged shallowly.<br/>'settings' from parent is overwritten/omitted<br/>if not present in child context."]
    Result -.-> Note
```

Sources: [source/index.ts:33-56](), [test/context.ts:204-240]()

## Code Entity Reference

### Key Classes and Interfaces

| Entity | Location | Role |
|---|---|---|
| `InitOptions` | [source/types/options.ts]() | Defines mutable options interface supplied to synchronous `init` hooks. |
| `NormalizedOptions` | [source/types/options.ts]() | Internal normalized configuration container holding the resolved `context` object. |
| `validateAndMerge` | [source/utils/merge.ts:63-71]() | Utility function combining default and request-specific options. |
| `replaceOption` | [source/utils/merge.ts:53-61]() | Explicit helper for overriding inherited options instead of merging. |

Sources: [source/types/options.ts](), [source/utils/merge.ts:53-71]()

---

# Page: Customization

# Customization

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/types/options.ts](source/types/options.ts)

</details>



This page documents advanced customization options for specialized use cases where Ky's default behavior needs to be modified. These options allow you to replace core functionality like the `fetch` implementation, JSON processing functions, and integrate schema validation.

For general request configuration options, see [Request Options](#3.2). For instance-level defaults, see [Instance Management](#4).

## Overview

Ky provides primary customization points that allow you to replace core functionality via options defined in `KyOptions` [source/types/options.ts:45-153]().

| Customization Point | Option | Default | Purpose |
|---------------------|--------|---------|---------|
| Fetch Implementation | `fetch` | `globalThis.fetch` | Replace the underlying fetch function for SSR or testing [source/types/options.ts:257-275]() |
| JSON Parsing | `parseJson` | `JSON.parse` | Custom JSON deserialization with context [source/types/options.ts:90]() |
| JSON Stringification | `stringifyJson` | `JSON.stringify` | Custom JSON serialization for request bodies [source/types/options.ts:116]() |

These customization options can be set at instance creation or per-request:

```typescript
// Instance-level customization
const api = ky.create({
  parseJson: (text, context) => customParser(text),
  stringifyJson: customStringifier
});

// Per-request customization
await ky('https://example.com', {
  parseJson: text => bourne(text)
}).json();
```

**Sources:** [source/types/options.ts:45-153]()

## Customization in Request Lifecycle

The following diagram shows how custom functions intercept the standard flow of data between the user and the network, mapping abstract components to code entities in `source/types/options.ts`.

```mermaid
graph TB
    subgraph "RequestPhase"
        UserInput["UserInput"]
        stringifyJson["stringifyJson()"]
        RequestBody["RequestBody"]
        
        UserInput --> stringifyJson
        stringifyJson --> RequestBody
    end
    
    subgraph "FetchPhase"
        RequestBody --> fetch["fetch()"]
        fetch --> RawResponse["RawResponse"]
    end
    
    subgraph "ResponsePhase"
        RawResponse --> ResponseBody["ResponseBody"]
        ResponseBody --> parseJson["parseJson()"]
        parseJson --> Output["ParsedJSON"]
    end
    
    subgraph "CustomizationEntities"
        CustomFetch["options.fetch"]
        CustomParse["options.parseJson"]
        CustomStringify["options.stringifyJson"]
    end
    
    CustomFetch -.-> fetch
    CustomParse -.-> parseJson
    CustomStringify -.-> stringifyJson
```

**Sources:** [source/types/options.ts:45-153]()

## Option Type Definitions

Ky maps customization options to specific function signatures within the `KyOptions` type [source/types/options.ts:45]().

```mermaid
graph LR
    subgraph "KyOptionsInterface [source/types/options.ts]"
        KyOpts["KyOptions"]
        
        FetchOpt["fetch"]
        ParseOpt["parseJson"]
        StringifyOpt["stringifyJson"]
        
        KyOpts --> FetchOpt
        KyOpts --> ParseOpt
        KyOpts --> StringifyOpt
    end
    
    subgraph "DefaultImplementations"
        GlobalFetch["globalThis.fetch"]
        JSONParse["JSON.parse"]
        JSONStringify["JSON.stringify"]
    end
    
    FetchOpt -.-> GlobalFetch
    ParseOpt -.-> JSONParse
    StringifyOpt -.-> JSONStringify
```

**Sources:** [source/types/options.ts:45-153]()

## Custom Fetch Implementation

The `fetch` option allows you to replace Ky's underlying fetch implementation. This is critical for environments where a global `fetch` is unavailable or requires specialized behavior, such as Server-Side Rendering (SSR), testing with mocks, or advanced dispatchers.

For details, see [Custom Fetch Implementation](#7.1).

**Sources:** [source/types/options.ts:45-153]()

## JSON Parsing and Stringification

Ky allows fine-grained control over how JSON data is handled during both the request and response phases via `parseJson` and `stringifyJson` [source/types/options.ts:90-116]().

* **parseJson**: Receives the response text and a context object containing the original `request` and `response` [source/types/options.ts:90]().
* **stringifyJson**: Transforms the `json` body option into a string [source/types/options.ts:116]().

For details, see [JSON Parsing and Stringification](#7.2).

**Sources:** [source/types/options.ts:90-116]()

## Schema Validation

Ky supports Standard Schema integration directly on the response handling layer through `.json(schema)`, enabling runtime type validation and automatic type inference alongside `SchemaValidationError`.

For details, see [Schema Validation](#7.3).

**Sources:** [source/types/options.ts:45-153]()

## Integration with Instance Management

Customization options are fully compatible with Ky's instance inheritance model. When you use `ky.create()` or `ky.extend()`, the custom functions are passed down to child instances.

```typescript
import ky from 'ky';
import bourne from '@hapijs/bourne';

// Create a base instance with a custom parser
const base = ky.create({
	parseJson: text => bourne(text)
});

// The extended instance inherits the parser
const api = base.extend({
	baseUrl: 'https://api.example.com'
});
```

**Sources:** [source/types/options.ts:45-153]()

## Customization Options Reference

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `fetch` | `typeof fetch` | `globalThis.fetch` | Custom fetch implementation [source/types/options.ts:45-153](). |
| `parseJson` | `(text: string, context: {request: Request; response: Response}) => unknown` | `JSON.parse` | Custom JSON parsing with access to request/response metadata [source/types/options.ts:90](). |
| `stringifyJson` | `(data: unknown) => string` | `JSON.stringify` | Custom JSON stringification for the `json` body option [source/types/options.ts:116](). |

**Sources:** [source/types/options.ts:45-153]()

---

# Page: Custom Fetch Implementation

# Custom Fetch Implementation

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/utils/timeout.ts](source/utils/timeout.ts)
- [test-d/fetch-extensions.ts](test-d/fetch-extensions.ts)
- [test-d/fetch-request.ts](test-d/fetch-request.ts)
- [test/fetch.ts](test/fetch.ts)
- [test/request-construction.ts](test/request-construction.ts)
- [test/resilience.ts](test/resilience.ts)

</details>



This page explains how to provide a custom `fetch` function to Ky for specialized environments or requirements (such as Server-Side Rendering, custom agents/dispatchers, or testing mocks). This allows you to replace the default `fetch` implementation while maintaining all of Ky's features like retries, hooks, and error handling.

For details about how the custom fetch function integrates with timeout handling and request execution, see `source/utils/timeout.ts` [source/utils/timeout.ts:1-46](). For testing patterns and custom transport mocks, see `test/fetch.ts` [test/fetch.ts:1-225]() and `test/resilience.ts` [test/resilience.ts:1-211]().

## Overview

The `fetch` option allows you to provide a user-defined fetch function that Ky will use for all HTTP requests. This custom implementation must be fully compatible with the Fetch API standard while enabling non-standard environments, custom dispatchers (such as Undici agents in Node.js), or framework-specific extensions.

Sources: [source/utils/timeout.ts:5-8](), [test/fetch.ts:10-28]()

## Function Signature and Contract

Title: "CustomFetchContract" bridging natural language space to code entity space
```mermaid
graph TB
    subgraph "CustomFetchContract"
        Input["RequestInfo | URL<br/>(Request | string | URL)"]
        Init["RequestInit<br/>(Options & RequestInit)"]
        CustomFetch["fetch<br/>(input, init) => Promise&lt;Response&gt;"]
        ResponsePromise["Promise&lt;Response&gt;"]
        
        Input --> CustomFetch
        Init --> CustomFetch
        CustomFetch --> ResponsePromise
    end
    
    subgraph "ExecutionEnvironment"
        Timeout["timeout()<br/>source/utils/timeout.ts"]
        CancelBody["cancelBody()<br/>source/utils/body.js"]
    end
    
    Timeout -->|"Invokes unbound"| CustomFetch
    CustomFetch -->|"Returns Response"| Timeout
    Timeout -->|"If timed out, discards via"| CancelBody
```

The custom fetch function must conform to the standard fetch signature:

| Parameter | Type | Description |
|-----------|------|-------------|
| `input` | `Request | string | URL` | The normalized request URL or `Request` object [test/fetch.ts:10-18]() |
| `init` | `RequestInit` (optional) | Request initialization and extension options |
| **Returns** | `Promise<Response>` | Must return a standard `Response` object [test/fetch.ts:23]() |

Sources: [source/utils/timeout.ts:11-46](), [test/fetch.ts:10-28]()

## Integration with Ky's Timeout and Request Lifecycle

Title: "TimeoutLifecycleFlow" mapping execution flow to `source/utils/timeout.ts`
```mermaid
sequenceDiagram
    participant KyCore as "Ky Core"
    participant TimeoutFn as "timeout()<br/>source/utils/timeout.ts"
    participant Timer as "setTimeout()"
    participant CustomFetch as "options.fetch()"
    participant Resp as "Response"

    KyCore->>TimeoutFn: "Call timeout(request, init, abortController, options)"
    TimeoutFn->>Timer: "Initialize timeout timer"
    TimeoutFn->>CustomFetch: "Execute fetch(request, init) unbound"
    
    alt Fetch succeeds before timeout
        CustomFetch-->>TimeoutFn: "Resolve Response"
        TimeoutFn->>Timer: "clearTimeout(timeoutId)"
        TimeoutFn-->>KyCore: "Return Response"
    else Timeout wins race
        Timer->>TimeoutFn: "Trigger timeout callback"
        TimeoutFn->>CustomFetch: "AbortController.abort()"
        TimeoutFn-->>KyCore: "Reject TimeoutError"
        CustomFetch-->>Resp: "Late Response arrives"
        Note over TimeoutFn,Resp: "cancelBody(response) discards unused body"
    end
```

Ky wraps the invocation of `options.fetch` inside `timeout()` [source/utils/timeout.ts:11-46](). Key integration behaviors include:
1. **Unbound Invocation**: `fetch` is invoked unbound so that native fetch implementations do not throw "Illegal invocation" errors [source/utils/timeout.ts:30]().
2. **Timeout & Abort Handling**: Ky manages the race between the request promise and the `timeout` timer, aborting the associated `AbortController` on timeout [source/utils/timeout.ts:22-28]().
3. **Late Response Cleanup**: If a timeout wins the race, any response arriving subsequently is automatically discarded and its body canceled via `cancelBody(response)` [source/utils/timeout.ts:34-37]().

Sources: [source/utils/timeout.ts:11-46](), [test/fetch.ts:10-28]()

## Fetch Extensions and Ambient Types (Dispatcher / Undici / Next.js)

Environments and frameworks often extend `RequestInit` with environment-specific configuration options (such as Node.js `dispatcher` for Undici agents or Next.js `next` revalidation rules). Ky supports these extensions seamlessly via TypeScript ambient augmentations and pass-through behavior.

```typescript
declare global {
	interface RequestInit {
		next?: NextFetchRequestConfig;
	}
}
```

When supplying custom fetch implementations in Node.js, you can attach Undici agents or dispatchers via standard `RequestInit` properties, which Ky preserves and forwards to the underlying fetch call.

Sources: [test-d/fetch-extensions.ts:1-21](), [test/resilience.ts:31-78]()

## Common Use Cases and Examples

### 1. Custom Mock Fetch for Testing
In unit tests or isolated environments, you can supply a custom fetch function that inspects the incoming `Request` object, parses JSON bodies, or simulates transport behavior without hitting a live network.

```typescript
const customFetch: typeof fetch = async (input) => {
	if (!(input instanceof Request)) {
		throw new TypeError('Expected Request object');
	}
	return new Response(input.url);
};

await ky('https://example.com', {fetch: customFetch}).text();
```
Sources: [test/fetch.ts:75-86]()

### 2. Restoring Native Fetch in Child Instances
You can reset or override a parent instance's custom fetch by explicitly passing `fetch: undefined` in `ky.extend()` or per-request options.

```typescript
const parent = ky.create({fetch: async () => new Response('custom fetch')});
const child = parent.extend({fetch: undefined}); // Restores native fetch
```
Sources: [test/fetch.ts:31-46]()

### 3. Scripted Transport for Resilience Testing
Advanced test scenarios (such as those adapted from fetchkit in `test/resilience.ts`) use scripted fetch transports to simulate multi-attempt failure recovery, status codes, network errors, and signal abort states.

```typescript
function scriptedFetch(steps: Step[]) {
	return {
		async fetch(input: RequestInfo | URL): Promise<Response> {
			// Simulates custom transport logic across retries
		}
	};
}
```
Sources: [test/resilience.ts:30-78]()

Sources: [test/fetch.ts:31-86](), [test/resilience.ts:30-78]()

---

# Page: JSON Parsing and Stringification

# JSON Parsing and Stringification

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/types/options.ts](source/types/options.ts)
- [test/main.ts](test/main.ts)

</details>



This page documents the `parseJson` and `stringifyJson` options in Ky, which allow customization of JSON serialization and deserialization behavior. These options enable advanced use cases such as protection from prototype pollution, custom date handling, and specialized JSON parsing logic using external libraries.

## Overview

Ky provides two complementary options for customizing JSON handling within the `KyOptions` type:

| Option | Type | Default | Purpose |
|--------|------|---------|---------|
| `parseJson` | `(text: string, context: {request: Request; response: Response}) => unknown` | `JSON.parse()` | Customize how response bodies are parsed from JSON strings. Includes request/response context. |
| `stringifyJson` | `(data: unknown) => string` | `JSON.stringify()` | Customize how request bodies are converted to JSON strings when using the `json` option. |

Sources: [source/types/options.ts:45-117]()

## JSON Parsing Flow

The `parseJson` option is integrated into the `ResponsePromise` and `Response` decoration logic. When a user calls `.json()` on a Ky response, the library retrieves the body as text and passes it to the configured parser.

```mermaid
graph TB
    subgraph "Response Processing"
        Response["Response"]
        ResponseBody["response.text()"]
        ParseDecision{"Body method<br/>called?"}
        ParseJson["options.parseJson(text, context)"]
        ValidateSchema["validateJsonWithSchema()"]
        ReturnData["Return parsed data"]
    end
    
    subgraph "Triggers"
        DirectJson["Response.json() decoration"]
        ShortcutJson["ResponsePromise.json()"]
    end
    
    subgraph "Code Entities"
        KyInstance["Ky Class"]
        InternalOptions["NormalizedOptions"]
    end
    
    Response --> ParseDecision
    ParseDecision -->|".json()"| ResponseBody
    ResponseBody --> ParseJson
    ParseJson --> ValidateSchema
    ValidateSchema --> ReturnData
    
    DirectJson -.-> ParseDecision
    ShortcutJson -.-> ParseDecision
    
    KyInstance -.-> InternalOptions
    InternalOptions -.-> ParseJson
```

**Diagram: Response JSON Parsing Flow**

Sources: [source/core/Ky.ts:112-140](), [source/core/Ky.ts:500-512](), [source/types/options.ts:90]()

## The `parseJson` Option

### Purpose and Usage

The `parseJson` option replaces the default `JSON.parse()` call. Unlike basic implementations, Ky's `parseJson` provides a second argument containing the `request` and `response` objects, allowing for context-aware parsing or logging.

```typescript
const json = await ky('https://example.com', {
    parseJson: (text, {request, response}) => {
        console.log(`Parsing JSON from ${request.url} (status: ${response.status})`);
        return JSON.parse(text);
    }
}).json();
```

Sources: [source/types/options.ts:55-90]()

### Integration with Standard Schema

Ky performs JSON validation *after* the `parseJson` function has executed. If a `schema` is provided in the options, the output of `parseJson` is passed to validation handlers.

1. **Input**: Raw response text.
2. **Step 1**: `parseJson(text, context)` transforms text to an object.
3. **Step 2**: Schema validation validates the resulting object.
4. **Output**: Validated data or `SchemaValidationError`.

Sources: [source/core/Ky.ts:112-140](), [source/core/Ky.ts:507-511]()

## JSON Stringification Flow

The `stringifyJson` option is utilized during the request initialization phase when the `json` option is present.

```mermaid
graph TB
    subgraph "Request Preparation"
        JsonInput["options.json data"]
        Stringify["options.stringifyJson(data)"]
        BodyResult["Request Body (String)"]
        HeaderSet["Set 'content-type': 'application/json'"]
    end
    
    subgraph "Code Entities"
        Ky["Ky Class"]
        Normalize["normalize() / constructor"]
    end
    
    JsonInput --> Stringify
    Stringify --> BodyResult
    BodyResult --> HeaderSet
    HeaderSet --> Ky
    
    Ky -.-> Normalize
```

**Diagram: Request JSON Stringification Flow**

Sources: [source/core/Ky.ts:297-304](), [source/types/options.ts:91-117]()

## The `stringifyJson` Option

### Purpose and Usage

The `stringifyJson` option is used to transform the `json` request option into a string. This is particularly useful for handling types that `JSON.stringify` does not support by default (like `BigInt`) or for applying a custom `replacer`.

```typescript
const json = await ky.post('https://example.com', {
    stringifyJson: data => JSON.stringify(data, (key, value) => {
        if (key.endsWith('_at')) {
            return new Date(value).getTime();
        }
        return value;
    }),
    json: { created_at: '2023-01-01' }
});
```

Sources: [source/types/options.ts:91-117]()

### Implementation Details

In the `Ky` constructor, if `options.json` is defined, the library automatically:
1. Calls `options.stringifyJson(options.json)` (defaulting to `JSON.stringify`).
2. Sets the `body` of the request to the resulting string.
3. Adds the `content-type: application/json` header if not already present.

Sources: [source/core/Ky.ts:297-304]()

## Configuration and Inheritance

### Merging Strategy

JSON options follow the standard Ky options merging strategy. When using `ky.create()` or `ky.extend()`, the `parseJson` and `stringifyJson` functions are overwritten by newer definitions. They are not composed or chained.

Sources: [source/utils/merge.ts:86-175]()

### Instance vs Request Level

Options can be defined globally for an instance or overridden for a single request:

```typescript
const api = ky.create({
    parseJson: text => customParser(text)
});

// Uses customParser
await api.get('data').json();

// Overrides customParser for this specific call
await api.get('data', {
    parseJson: text => JSON.parse(text)
}).json();
```

Sources: [source/core/Ky.ts:143-151]()

## Error Handling

### Parse Errors

If `parseJson` throws an error, it is propagated through the `ResponsePromise`. This usually results in a `SyntaxError` (from `JSON.parse`) or a custom error if a user-provided function fails.

### Validation Errors

If the parsed JSON fails validation against a provided `schema`, Ky throws a `SchemaValidationError`. This error contains the `issues` reported by the schema validator.

Sources: [source/core/Ky.ts:135-137](), [source/errors/SchemaValidationError.ts:1-12]()

## Testing Custom Handlers

The Ky test suite verifies that custom parsers and stringifiers are called correctly and that they receive the appropriate arguments.

| Test Case | Description | Source |
|-----------|-------------|--------|
| `parseJson` | Verifies custom parser receives text and context | [test/main.ts:19-29]() |
| `stringifyJson` | Verifies custom stringifier is used for request bodies | [test/main.ts:188-204]() |

Sources: [test/main.ts:19-29](), [test/main.ts:188-204]()

---

# Page: Schema Validation

# Schema Validation

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/errors/HTTPError.ts](source/errors/HTTPError.ts)
- [source/errors/NetworkError.ts](source/errors/NetworkError.ts)
- [source/errors/SchemaValidationError.ts](source/errors/SchemaValidationError.ts)
- [source/errors/TimeoutError.ts](source/errors/TimeoutError.ts)
- [source/types/standard-schema.ts](source/types/standard-schema.ts)
- [test-d/error-names.ts](test-d/error-names.ts)
- [test-d/json-undefined-schema.ts](test-d/json-undefined-schema.ts)
- [test/body-size.ts](test/body-size.ts)
- [test/response-consumption.ts](test/response-consumption.ts)
- [test/validation.ts](test/validation.ts)

</details>



This page documents the Standard Schema integration in `ky`, covering the `.json(schema)` method, supported validation libraries (such as Zod, Valibot, ArkType), the `SchemaValidationError` class, and the parse-then-validate execution pipeline.

## Overview and Standard Schema Spec

`ky` supports runtime type validation of JSON response bodies through the [Standard Schema](https://github.com/standard-schema/standard-schema) v1 specification. By passing a schema object to the `.json(schema)` response method, callers ensure that parsed JSON data conforms to expected shapes before it is returned to application logic.

The type definitions for Standard Schema compliance are located in `source/types/standard-schema.ts`. A compliant schema exposes a `~standard` property containing version metadata, a vendor identifier, and a `validate` function:

- `source/types/standard-schema.ts:27-37` — Defines the `StandardSchemaV1` interface and its internal `~standard` validation contract.
- `source/types/standard-schema.ts:39-48` — Defines `StandardSchemaV1InferOutput` to automatically extract the TypeScript output type from a given schema.

```mermaid
graph TD
    A["ClientRequest"] --> B["ResponseReceived"]
    B --> C["ResponsePromise.json(schema)"]
    C --> D["ParseJsonFunction"]
    D --> E["StandardSchemaV1.validate()"]
    E --> F{"Is Success?"}
    F -->|Yes| G["Return OutputType"]
    F -->|No| H["Throw SchemaValidationError"]

    style A fill:none,stroke:#000,stroke-width:2px
    style B fill:none,stroke:#000,stroke-width:2px
    style C fill:none,stroke:#000,stroke-width:2px
    style D fill:none,stroke:#000,stroke-width:2px
    style E fill:none,stroke:#000,stroke-width:2px
    style F fill:none,stroke:#000,stroke-width:2px
    style G fill:none,stroke:#000,stroke-width:2px
    style H fill:none,stroke:#000,stroke-width:2px
```

Sources:
- `source/types/standard-schema.ts:1-48`
- `test-d/json-undefined-schema.ts:8-16`

---

## The Parse-Then-Validate Pipeline

When a user calls `.json(schema)` on a `ResponsePromise`, `ky` executes a sequential parse-then-validate workflow:

1. **Body Parsing**: The response body is read and parsed as JSON using the configured `parseJson` function (or standard `JSON.parse` by default).
2. **Schema Validation**: The resulting JavaScript object is passed into the schema's validation engine via `schema['~standard'].validate(parsedBody)`. This supports both synchronous validation results and asynchronous promises returned by validators.
3. **Result Handling**: 
   - If the result contains a `value` property and no `issues`, the validated and potentially transformed output is returned.
   - If the result contains `issues`, validation fails and `ky` throws a `SchemaValidationError`.

Passing `undefined` as the schema bypasses validation and behaves like the standard `.json()` method [test-d/json-undefined-schema.ts:4-6](). Non-schema objects passed to `.json()` are rejected by TypeScript overloads [test-d/json-undefined-schema.ts:18-19]().

Sources:
- `source/types/standard-schema.ts:27-37`
- `test-d/json-undefined-schema.ts:1-20`

---

## SchemaValidationError

When validation fails, `ky` throws a `SchemaValidationError` populated with the issues returned by the schema validator.

Unlike HTTP-level errors or network failures, `SchemaValidationError` **does not** extend `KyError` [source/errors/SchemaValidationError.ts:6](). This design choice reflects the fact that a validation failure is not an HTTP or transport failure; the request completed successfully, but the payload violated the application's domain contract. Consequently, `isKyError()` helpers return `false` for schema validation failures.

```mermaid
graph TD
    A["Error"] --> B["KyError"]
    A --> C["SchemaValidationError"]
    B --> D["HTTPError"]
    B --> E["NetworkError"]
    B --> F["TimeoutError"]

    style A fill:none,stroke:#000,stroke-width:2px
    style B fill:none,stroke:#000,stroke-width:2px
    style C fill:none,stroke:#000,stroke-width:2px
    style D fill:none,stroke:#000,stroke-width:2px
    style E fill:none,stroke:#000,stroke-width:2px
    style F fill:none,stroke:#000,stroke-width:2px
```

The error exposes an `issues` array containing structured failure details:
- `source/errors/SchemaValidationError.ts:25-33` — Defines the `SchemaValidationError` class implementation, accepting `readonly StandardSchemaV1Issue[]` and setting the error name to `'SchemaValidationError'`.
- `source/types/standard-schema.ts:1-4` — Defines `StandardSchemaV1Issue` with `message` and optional `path` properties.

Sources:
- `source/errors/SchemaValidationError.ts:1-34`
- `source/types/standard-schema.ts:1-4`
- `test-d/error-names.ts:33-34`

---

## Supported Validators

Any validation library that implements the Standard Schema v1 specification works natively with `ky`. Supported libraries include:
- **Zod** (via `zod`)
- **Valibot** (via `valibot`)
- **ArkType** (via `arktype`)

Because `ky` relies solely on the `~standard` interface contract (`source/types/standard-schema.ts:27-37`), no library-specific adapter code is required within `ky`.

Sources:
- `source/types/standard-schema.ts:27-37`

---

# Page: Development Guide

# Development Guide

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [.github/workflows/main.yml](.github/workflows/main.yml)
- [AGENTS.md](AGENTS.md)
- [package.json](package.json)
- [test/helpers/with-page.ts](test/helpers/with-page.ts)

</details>



This document provides information for contributors and developers working on the `ky` library itself. It covers the development environment setup, toolchain, testing practices, build process, and code quality standards.

For information about using `ky` in your projects, see [Overview](#1). For details about specific development subsystems, see [Project Structure](#8.1), [Testing Infrastructure](#8.2), [Build and CI/CD](#8.3), [Memory Management and Resource Cleanup](#8.4), and [Browser Support and Browser Tests](#8.5).

## Prerequisites

The `ky` library requires specific tooling and runtime environments:

- **Node.js**: Version 22 or higher ([package.json:21-23]())
- **Package Manager**: `npm` (project uses `npm` for scripts and dependency management)
- **TypeScript**: Used for both source code and tests ([package.json:70]())
- **ES Modules**: Project uses ES module format exclusively ([package.json:13]())

## Getting Started

### Initial Setup

Clone the repository and install dependencies:

```bash
git clone https://github.com/sindresorhus/ky
cd ky
npm install
```

The `install` command will automatically trigger the `prepare` script ([package.json:29]()), which runs the build process to compile TypeScript to JavaScript in the `distribution` folder.

### Repository Structure

```mermaid
graph TB
    Root["Repository Root"]
    Source["source/<br/>(TypeScript source code)"]
    Test["test/<br/>(Test files)"]
    Dist["distribution/<br/>(Compiled output)"]
    Config["Configuration Files"]
    
    Root --> Source
    Root --> Test
    Root --> Dist
    Root --> Config
    
    Source --> Index["index.ts<br/>(Public API)"]
    
    Test --> TestUtils["helpers/<br/>(Test utilities)"]
    Test --> TestFiles["*.ts<br/>(Test suites)"]
    
    Config --> Package["package.json<br/>(Project config)"]
    Config --> TSConfig["tsconfig.json<br/>(TypeScript config)"]
    Config --> GitHub[".github/<br/>(CI workflows)"]
```

**Sources**: [package.json:31-33](), repository file structure

## Development Workflow

### Available Scripts

The project provides several npm scripts for common development tasks:

| Script | Command | Purpose |
|--------|---------|---------|
| `npm test` | `xo && npm run build && tsc --project tsconfig.test.json && ava` | Run linter, build, type check tests, and run test suites ([package.json:25]()) |
| `npm run debug` | `PWDEBUG=1 ava --timeout=2m` | Run tests with Playwright debugger ([package.json:26]()) |
| `npm run build` | `del-cli distribution && tsc --project tsconfig.dist.json` | Compile TypeScript to JavaScript ([package.json:28]()) |
| `npm run prepare` | `npm run build` | Automatically run on install ([package.json:29]()) |
| `npm run release` | `np` | Publish new version to npm ([package.json:27]()) |

### Development Cycle

```mermaid
flowchart LR
    Edit["Edit Source Code<br/>source/**/*.ts"]
    Lint["Linting<br/>xo"]
    Build["Build<br/>tsc"]
    Test["Testing<br/>ava"]
    Debug["Debug Tests<br/>PWDEBUG=1 ava"]
    
    Edit --> Lint
    Lint -->|"Pass"| Build
    Lint -->|"Fail"| Edit
    Build -->|"Success"| Test
    Build -->|"Errors"| Edit
    Test -->|"Pass"| Commit["Commit Changes"]
    Test -->|"Fail"| Debug
    Debug --> Edit
```

**Sources**: [package.json:24-30]()

## Code Quality Tools

### TypeScript Configuration

The project uses TypeScript with strict type checking. 

- **Main Config**: `tsconfig.json` - Used for IDE and development, includes the source directory.
- **Distribution**: `tsconfig.dist.json` - Used for building the published package ([package.json:28]()).
- **Test Config**: `tsconfig.test.json` - Used for validating tests ([package.json:25]()).

The compiled output is placed in the `distribution` folder, which is the only directory included in the published npm package ([package.json:31-33]()).

### Linting with XO

The project uses `xo` for code linting, configured in [package.json:73-92](). The linting configuration explicitly disables several rules (such as `unicorn/filename-case` and various `@typescript-eslint/no-unsafe-*` rules) to accommodate specific implementation patterns and testing requirements [package.json:77-91]().

**Sources**: [package.json:25, 28, 31-33, 73-92]()

## Testing Overview

### Test Framework

Tests use **AVA** as the test runner, configured in [package.json:93-101]():

- **Module System**: ES modules with TypeScript support via `tsx/esm` ([package.json:97-99]())
- **Worker Threads**: Disabled to ensure proper test isolation ([package.json:100]())
- **File Extensions**: `.ts` files treated as modules ([package.json:94-96]())

### Browser Testing

Tests use **Playwright** for browser automation ([package.json:68]()). The test harness manages browser launches, page creation, and cleanup using timeouts [test/helpers/with-page.ts:15-78]().

For detailed testing information, see [Testing Infrastructure](#8.2) and [Browser Support and Browser Tests](#8.5).

**Sources**: [package.json:68, 93-101](), [test/helpers/with-page.ts:15-78]()

## Build Process

### TypeScript Compilation

The build process consists of:

1. **Clean**: Remove existing `distribution` folder using `del-cli` ([package.json:28]())
2. **Compile**: Run TypeScript compiler with distribution config ([package.json:28]())
3. **Output**: Generate `.js` and `.d.ts` files in `distribution/` ([package.json:14-19]())

### Package Exports

The compiled package exports are defined in [package.json:14-19]():

- **Types**: `./distribution/index.d.ts`
- **Default**: `./distribution/index.js`

For detailed build information, see [Build and CI/CD](#8.3).

**Sources**: [package.json:14-19, 28]()

## Continuous Integration

### CI Workflow

Tests run automatically on every push and pull request via GitHub Actions on `macos-latest` ([.github/workflows/main.yml:1-8]()).

```mermaid
flowchart TB
    Trigger["Trigger<br/>push or pull_request"]
    Matrix["Matrix Strategy<br/>Node.js versions:<br/>latest, 24, 22"]
    Checkout["Checkout Code<br/>actions/checkout@v6"]
    NodeSetup["Setup Node.js<br/>actions/setup-node@v6"]
    Install["npm install"]
    Playwright["Install Playwright Browsers<br/>npx playwright install --with-deps"]
    Test["npm test<br/>(ava test files)"]
    
    Trigger --> Matrix
    Matrix --> Checkout
    Checkout --> NodeSetup
    NodeSetup --> Install
    Install --> Playwright
    Playwright --> Test
```

### Test Matrix

The CI runs across three Node.js versions: `latest`, `24`, and `22` ([.github/workflows/main.yml:12-15]()). The `fail-fast: false` configuration ensures all versions are tested even if one fails ([.github/workflows/main.yml:10]()).

**Sources**: [.github/workflows/main.yml:1-25]()

## Memory Safety

### Memory Leak Testing

The project includes `jest-leak-detector` as a dev dependency to ensure resources are properly released ([package.json:67]()).

For detailed memory management information, see [Memory Management and Resource Cleanup](#8.4).

**Sources**: [package.json:67]()

## Development Dependencies

### Core Tooling

| Category | Package | Purpose |
|----------|---------|---------|
| **Build** | `typescript`, `del-cli`, `tsx` | TS compilation, cleaning artifacts, and running TS files ([package.json:70, 64, 69]()) |
| **Testing** | `ava`, `playwright`, `jest-leak-detector` | Test runner, browser automation, and leak detection ([package.json:62, 68, 67]()) |
| **Linting** | `xo` | Code style enforcement ([package.json:71]()) |
| **Test Server** | `express`, `busboy` | Mock server and multipart parsing ([package.json:66, 63]()) |

**Sources**: [package.json:56-72]()

---

# Page: Project Structure

# Project Structure

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [.github/workflows/main.yml](.github/workflows/main.yml)
- [.gitignore](.gitignore)
- [AGENTS.md](AGENTS.md)
- [media/logo.svg](media/logo.svg)
- [package.json](package.json)
- [test/helpers/with-page.ts](test/helpers/with-page.ts)
- [tsconfig.json](tsconfig.json)

</details>



This document provides a comprehensive overview of the Ky codebase organization, file structure, build process, and relationships between key components. It maps the filesystem structure to the functional architecture of the library.

## Directory Organization

Ky uses a structured multi-directory layout separating source code, build output, tests, type-level tests, and media assets.

**Directory Structure**

```mermaid
graph TD
    Root["Root"] --> Source["source/"]
    Root --> Distribution["distribution/"]
    Root --> Test["test/"]
    Root --> TestD["test-d/"]
    Root --> Media["media/"]
    
    Source --> Core["core/"]
    Source --> Types["types/"]
    Source --> Utils["utils/"]
    Source --> Errors["errors/"]
    Source --> Index["index.ts"]
    
    Distribution --> JS["*.js"]
    Distribution --> DTS["*.d.ts"]
    
    Test --> TestFiles["*.ts"]
    Test --> TestHelpers["helpers/"]
```
Sources: [package.json:14-19](), [package.json:31-33]()

| Directory | Purpose | Contents |
|-----------|---------|----------|
| `source/` | TypeScript source code | Core implementation, types, utilities, and errors. |
| `distribution/` | Build output | Compiled JavaScript modules and TypeScript declaration files. This is the only directory included in the npm package. [package.json:31-33]() |
| `test/` | Test suite | Unit tests, browser tests using Playwright, and test helpers (`test/helpers/with-page.ts`). |
| `test-d/` | Type-level test suite | Compile-time type assertions verifying public typings using `expect-type`. |
| `media/` | Media assets | Logos, banners, and diagrams used in documentation (e.g., `media/logo.svg`). |

The `source/` directory is organized into subdirectories by functional purpose:
- `core/`: Core implementation logic including the main `Ky` class, request execution loops, retry timing logic, and shared constants.
- `types/`: TypeScript type definitions for options, hooks, response wrappers, and interfaces.
- `utils/`: Internal utility functions for options validation and merging, body handling, timeouts, and type guards.
- `errors/`: Custom error classes (`KyError`, `HTTPError`, `TimeoutError`, `NetworkError`, `ResponseSizeError`, `SchemaValidationError`) used for specific failure states.

Sources: [package.json:31-33](), [tsconfig.json:1-9]()

## Source Code Organization

The source code is organized into functional layers, transitioning from public entry points to core internal engine logic.

**Source File Architecture Mapping**

```mermaid
graph TD
    subgraph PublicAPI["Public API Layer"]
        IndexTS["source/index.ts"] --> CreateInstance["createInstance()"]
        IndexTS --> KyInstance["KyInstance"]
    end
    
    subgraph CoreEngine["Core Engine"]
        KyTs["source/core/Ky.ts"] --> KyClass["Ky class"]
        KyTs --> FetchMethod["#fetch()"]
        
        ConstantsTs["source/core/constants.ts"] --> RequestMethods["requestMethods"]
        ConstantsTs --> StopSymbol["stop symbol"]
    end
    
    subgraph TypeSystem["Type System"]
        OptionsTs["source/types/options.ts"] --> Options["Options"]
        HooksTs["source/types/hooks.ts"] --> Hooks["Hooks"]
        KyTypes["source/types/ky.ts"] --> KyInstanceInterface["KyInstance interface"]
    end
    
    subgraph Utilities["Utilities"]
        MergeTs["source/utils/merge.ts"] --> ValidateAndMerge["validateAndMerge()"]
        TypeGuardsTs["source/utils/type-guards.ts"] --> IsHTTPError["isHTTPError()"]
    end
    
    subgraph ErrorSystem["Error System"]
        HTTPErrorTs["source/errors/HTTPError.ts"] --> HTTPErrorClass["HTTPError"]
        TimeoutErrorTs["source/errors/TimeoutError.ts"] --> TimeoutErrorClass["TimeoutError"]
    end
    
    IndexTS --> KyTs
    KyTs --> MergeTs
    KyTs --> HTTPErrorTs
```
Sources: [package.json:14-19](), [tsconfig.json:1-9]()

### Key Source Files

| File Path | Primary Exports | Purpose |
|-----------|-----------------|---------|
| `source/index.ts` | `ky` (default), `KyError`, `HTTPError`, type guards | Entry point; creates the default `ky` instance and exports public types and errors. |
| `source/core/Ky.ts` | `Ky` class | Core request lifecycle manager; handles the private `#fetch` loop, retries, and hook execution. |
| `source/core/constants.ts` | `requestMethods`, `stop`, `retry` | Shared constants and symbols used for control flow (e.g., stopping retries). |
| `source/types/options.ts` | `Options`, `RetryOptions` | Definitions for request configuration and retry behavior. |
| `source/types/hooks.ts` | `Hooks`, `BeforeRequestHook`, etc. | Interface definitions for the lifecycle hook system. |
| `source/utils/merge.ts` | `validateAndMerge()`, `replaceOption` | Logic for combining default options with per-request overrides. |
| `source/utils/type-guards.ts` | `isKyError()`, `isHTTPError()` | Runtime checks to identify specific Ky error types. |

Sources: [package.json:14-19]()

## Build System and Output

Ky uses TypeScript for development and compiles to modern ECMAScript modules for distribution.

**Build Process Flow**

```mermaid
flowchart LR
    SourceFiles["source/**/*.ts"] --> Clean["del-cli distribution/"]
    Clean --> Compile["tsc --project tsconfig.dist.json"]
    Compile --> DistJS["distribution/*.js"]
    Compile --> DistDTS["distribution/*.d.ts"]
    
    BuildScript["npm run build"] --> Clean
    TestScript["npm test"] --> Lint["xo (linting)"]
    Lint --> BuildScript
    BuildScript --> TestRun["ava (tests)"]
```
Sources: [package.json:24-30]()

### Build Commands

| Command | Steps | Purpose |
|---------|-------|---------|
| `npm run build` | `del-cli distribution && tsc --project tsconfig.dist.json` | Cleans the output directory and compiles source files. |
| `npm test` | `xo && npm run build && tsc --project tsconfig.test.json && ava` | Lints code with XO, builds distribution artifacts, compiles test configs, and runs the AVA test suite. |
| `npm run prepare` | `npm run build` | Ensures the project is built before publication or local installation. |

Sources: [package.json:24-30]()

### Build Configuration

The project is built as a pure ECMAScript module environment:
- **Module Type**: `"type": "module"` [package.json:13-13]()
- **Exports**: Maps types to `./distribution/index.d.ts` and runtime code to `./distribution/index.js` [package.json:14-17]()
- **Engines**: Requires Node.js version 22 or higher (`">=22"`) [package.json:21-23]()
- **Side Effects**: Explicitly marked as `false` to enable aggressive tree-shaking across bundlers [package.json:20-20]()

Sources: [package.json:13-23]()

## Module Dependencies

The following diagram illustrates the import and dependency flow between internal modules.

**Module Import Graph**

```mermaid
graph TD
    IndexTS["source/index.ts"] --> KyTs["source/core/Ky.ts"]
    IndexTS --> MergeTs["source/utils/merge.ts"]
    IndexTS --> ConstantsTs["source/core/constants.ts"]
    
    KyTs --> OptionsTypes["source/types/options.ts"]
    KyTs --> HooksTypes["source/types/hooks.ts"]
    KyTs --> HTTPErrorTs["source/errors/HTTPError.ts"]
    KyTs --> TimeoutErrorTs["source/errors/TimeoutError.ts"]
    
    MergeTs --> OptionsTypes
    TypeGuardsTs["source/utils/type-guards.ts"] --> KyErrorTs["source/errors/KyError.ts"]
```
Sources: [package.json:14-19]()

## Development Tooling and Test Infrastructure

Ky utilizes a tightly integrated toolchain to maintain high code quality, performance, and runtime resilience across browser and server environments.

| Tool | Purpose | Configuration / Files |
|------|---------|-----------------------|
| **XO** | Opinionated linter enforcing code style. | `package.json:73-92` [package.json:73-92]() |
| **AVA** | Concurrent test runner for Node.js modules. | `package.json:93-101` [package.json:93-101]() |
| **Playwright** | Browser automation harness for cross-browser integration testing. | `test/helpers/with-page.ts:1-83` [test/helpers/with-page.ts:1-82]() |
| **TSX** | Direct TypeScript execution loader for tests. | `package.json:98` [package.json:98]() |
| **Expect-Type** | Type-level assertion library used in `test-d/`. | `package.json:65` [package.json:65]() |

Sources: [package.json:56-101](), [test/helpers/with-page.ts:1-82]()

## CI/CD Workflow

Ky uses GitHub Actions for continuous integration, validating PRs and pushes across multiple Node.js runtimes and browser matrix runners.

**CI Pipeline**

```mermaid
flowchart TD
    Trigger["Push / PR"] --> Matrix["Node.js Matrix (latest, 24, 22)"]
    Matrix --> Install["npm install"]
    Install --> PlaywrightInstall["Install Playwright Browsers"]
    PlaywrightInstall --> RunTests["npm test"]
    RunTests --> LintStep["XO Linting"]
    LintStep --> BuildStep["Build Distribution"]
    BuildStep --> AvaStep["AVA Node Unit Tests"]
    
    Trigger --> BrowserJob["Browsers and Static Checks Job"]
    BrowserJob --> InstallBrowser["npm install"]
    InstallBrowser --> PlaywrightSetup["npx playwright install --with-deps"]
    PlaywrightSetup --> BrowserTest["npm test -- test/browser.ts"]
```
Sources: [.github/workflows/main.yml:1-36]()

---

# Page: Testing Infrastructure

# Testing Infrastructure

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [test/helpers/create-http-test-server.ts](test/helpers/create-http-test-server.ts)
- [test/helpers/create-large-file.ts](test/helpers/create-large-file.ts)
- [test/helpers/index.ts](test/helpers/index.ts)
- [test/helpers/parse-body.ts](test/helpers/parse-body.ts)
- [test/helpers/with-performance.ts](test/helpers/with-performance.ts)
- [test/normalize.ts](test/normalize.ts)

</details>



This page documents the testing infrastructure for the Ky HTTP client library. It covers the AVA test runner setup, custom test helpers (`create-http-test-server`, `with-performance`, `parse-body`, `create-large-file`), and execution instructions, while linking to child pages for specialized test suites like type-level tests.

For details on type-level validation, see [Type-Level Tests (test-d)](#8.2.1).

## Overview

Ky's testing suite verifies correctness, performance stability, and browser compatibility. The infrastructure comprises unit tests using AVA, custom Express-based test servers, performance timing wrappers, memory leak detection, and browser integration via Playwright.

```mermaid
flowchart TD
    subgraph "Test Suites"
        Unit["Unit Tests<br/>test/main.ts"]
        Browser["Browser Tests<br/>test/browser.ts"]
        Memory["Memory Leak Tests<br/>test/memory-leak.ts"]
    end
    
    subgraph "Test Helpers"
        Server["createHttpTestServer<br/>test/helpers/create-http-test-server.ts"]
        Perf["withPerformance<br/>test/helpers/with-performance.ts"]
        Parser["parseJsonBody / parseRawBody<br/>test/helpers/parse-body.ts"]
        LargeFile["createLargeBlob<br/>test/helpers/create-large-file.ts"]
        
        Server --> Unit
        Server --> Browser
        Perf --> Unit
        Parser --> Unit
        LargeFile --> Unit
    end
    
    subgraph "Execution"
        AVA["AVA Test Runner"] --> Unit
        AVA --> Browser
        AVA --> Memory
    end
```

Sources: [test/helpers/index.ts:1-4](), [test/helpers/create-http-test-server.ts:1-59](), [test/helpers/with-performance.ts:1-30]()

## Test Framework and Configuration

Ky uses AVA as its primary test runner, configured in `package.json` with ESM TypeScript execution support via `tsx`.

### AVA Setup

Key configuration properties for AVA in `package.json`:
- **TypeScript & ESM**: Uses `--import=tsx/esm` to transpile and load TypeScript test files natively.
- **Worker Threads**: Explicitly disabled (`workerThreads: false`) to prevent race conditions and connection reuse issues with the local test servers.

Sources: [package.json:90-98]()

### Test Execution Commands

| Command | Description |
|---------|-------------|
| `npm test` | Runs linter (`xo`), builds distribution, and executes AVA tests [package.json:25]() |
| `npm run debug` | Runs tests with Playwright debugger (`PWDEBUG=1`) and extended timeout [package.json:26]() |
| `npm run build` | Compiles the package distribution [package.json:28]() |

Sources: [package.json:24-30]()

## Test Helpers

Ky provides a set of reusable test helpers located in `test/helpers/` to simplify test authoring, mock HTTP servers, validate performance, and generate payloads.

### HTTP Test Server (`create-http-test-server`)

`createHttpTestServer` instantiates an Express-based HTTP server configured with standard body parsers for JSON, text, URL-encoded forms, and raw streams (`express.json`, `express.text`, `express.urlencoded`, `express.raw`) [test/helpers/create-http-test-server.ts:36-41](). It automatically registers cleanup handlers via AVA's `t.teardown()` when an execution context is provided [test/helpers/create-http-test-server.ts:54-56]().

```typescript
export async function createHttpTestServer(t: ExecutionContext, options?: HttpServerOptions): Promise<ExtendedHttpTestServer>;
```

Sources: [test/helpers/create-http-test-server.ts:1-59]()

### Performance Assertions (`with-performance`)

The `withPerformance` utility measures the execution duration of an asynchronous test block and asserts that it aligns with an expected duration within a tolerance window [test/helpers/with-performance.ts:16-30](). The tolerance offset adapts dynamically to CI environments and Node.js version overheads (such as Node.js 22+ metrics) [test/helpers/with-performance.ts:11-15]().

Sources: [test/helpers/with-performance.ts:1-30]()

### Body Parsing Utilities (`parse-body`)

Helpers in `test/helpers/parse-body.ts` read request streams from Express route handlers during tests, providing convenient methods to extract JSON payloads or raw text strings [test/helpers/parse-body.ts:1-9]().
- `parseJsonBody(request)`: Reads the request stream using node stream consumers and parses it as JSON [test/helpers/parse-body.ts:4-7]().
- `parseRawBody(request)`: Returns the raw request body string [test/helpers/parse-body.ts:9]().

Sources: [test/helpers/parse-body.ts:1-9]()

### Large File Generation (`create-large-file`)

The `createLargeBlob` helper generates large binary payloads (e.g., `Blob` instances of configurable size in megabytes) populated with repeated chunks to test streaming, progress tracking, and size limits [test/helpers/create-large-file.ts:1-7]().

Sources: [test/helpers/create-large-file.ts:1-7]()

## Type-Level Tests (test-d)

Ky verifies public type definitions and prevents regression in typings using `tsd` under the `test-d/` directory. 

For complete details on type-level testing files, assertions, and check targets, see [Type-Level Tests (test-d)](#8.2.1).

Sources: [package.json:50-75]()

---

# Page: Type-Level Tests (test-d)

# Type-Level Tests (test-d)

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/types/retry.ts](source/types/retry.ts)
- [source/utils/normalize.ts](source/utils/normalize.ts)
- [source/utils/options.ts](source/utils/options.ts)
- [test-d/hooks.ts](test-d/hooks.ts)
- [test-d/init-search-params.ts](test-d/init-search-params.ts)
- [test-d/method-options.ts](test-d/method-options.ts)
- [test-d/network-error-cause.ts](test-d/network-error-cause.ts)
- [test-d/normalized-options.ts](test-d/normalized-options.ts)
- [test-d/request-options.ts](test-d/request-options.ts)
- [test-d/retry.ts](test-d/retry.ts)
- [test/retry-options.ts](test/retry-options.ts)

</details>



This page details the type-level testing infrastructure located in the `test-d/` directory of Ky. Ky uses compile-time type assertions (via packages like `expect-type` / `tsd`) to verify that its public type surface remains correct, strictly typed, and free of regressions. Type-level tests ensure that incorrect user configurations, illegal hook return values, and mutable violations are caught during compilation rather than at runtime.

Sources: [`test-d/normalized-options.ts:1-118`](), [`test-d/hooks.ts:1-63`](), [`test-d/retry.ts:1-43`]().

---

## Architecture of Type-Level Verification

Type-level testing in Ky operates entirely within the TypeScript type checker. Unlike runtime tests executed by AVA [test/retry-options.ts:1](), type tests do not execute JavaScript code. Instead, they leverage tools such as `expectTypeOf` to assert type equality, structural compatibility, and compilation failures (`@ts-expect-error`).

The following diagram illustrates how type-level test files interact with type declarations across the codebase during compilation.

```mermaid
graph TD
    subgraph "NaturalLanguageSpace"
        A["TypeVerificationSuite"] --> B["OptionImmutabilityChecks"]
        A --> C["HookValidationRules"]
        A --> D["RetryConfigurationTypes"]
    end

    subgraph "CodeEntitySpace"
        B --> E["test-d/normalized-options.ts"]
        C --> F["test-d/hooks.ts"]
        D --> G["test-d/retry.ts"]
        E --> H["expectTypeOf"]
        F --> H
        G --> H
        H --> I["TypeScriptCompiler"]
    end

    Sources: ["test-d/normalized-options.ts:1-20", "test-d/hooks.ts:1-17", "test-d/retry.ts:1-16"]
```

Sources: [`test-d/normalized-options.ts:1-20`](), [`test-d/hooks.ts:1-17`](), [`test-d/retry.ts:1-16`]().

---

## Map of `test-d/` Files and Responsibilities

The `test-d/` directory is organized into focused modules that target specific subsystems of Ky's type definitions.

| File Path | Primary Responsibility | Key Types / Assertions Covered |
| :--- | :--- | :--- |
| `test-d/normalized-options.ts` | Validates internal normalized option types, declaration merging, and compile-time immutability. | `NormalizedOptions`, `Options`, `RetryOptions`, `expectTypeOf` |
| `test-d/hooks.ts` | Verifies lifecycle hook signatures, async hooks, and disallowed return properties. | `Hooks`, `InitHook`, `BeforeRetryHook`, `BeforeRetryUpdate` |
| `test-d/init-search-params.ts` | Ensures initialization hooks can correctly manipulate search parameter structures. | `InitHook`, `SearchParamsOption` |
| `test-d/method-options.ts` | Tests HTTP method configuration flexibility and `undefined` resets. | `Options`, `ky` |
| `test-d/network-error-cause.ts` | Validates error cause typing on network failure constructors. | `NetworkError` |
| `test-d/request-options.ts` | Asserts that standard `RequestInit` properties can be explicitly reset to `undefined`. | `Options` |
| `test-d/retry.ts` | Checks readonly vs mutable retry configurations and fallback options. | `RetryOptions`, `InitHook` |

Sources: [`test-d/normalized-options.ts:1-118`](), [`test-d/hooks.ts:1-63`](), [`test-d/init-search-params.ts:1-13`](), [`test-d/method-options.ts:1-12`](), [`test-d/network-error-cause.ts:1-14`](), [`test-d/request-options.ts:1-35`](), [`test-d/retry.ts:1-43`]().

---

## Deep Dive: Normalized Options and Immutability

`test-d/normalized-options.ts` ensures that `NormalizedOptions` correctly enforces structural constraints, such as frozen properties passed to hooks and error objects. Declaration merging is also tested to ensure custom module augmentations propagate into `NormalizedOptions` and `Options` [test-d/normalized-options.ts:12-20]().

It asserts that modifying a normalized option property directly or assigning invalid shapes triggers compilation errors using `@ts-expect-error`:

```mermaid
graph TD
    subgraph "NaturalLanguageSpace"
        K["NormalizedOptionsValidation"] --> L["CheckFrozenProperties"]
        K --> M["VerifyOptionalResets"]
    end

    subgraph "CodeEntitySpace"
        L --> N["test-d/normalized-options.ts"]
        M --> N
        N --> O["NormalizedOptions"]
        N --> P["BeforeRequestState"]
        N --> Q["HTTPError"]
    end

    Sources: ["test-d/normalized-options.ts:39-70"]
```

Sources: [`test-d/normalized-options.ts:1-118`]().

---

## Deep Dive: Hook Signatures and Restricted Updates

`test-d/hooks.ts` verifies that lifecycle hooks like `InitHook` [test-d/hooks.ts:19-24]() and `BeforeRetryHook` [test-d/hooks.ts:28-42]() accept valid structures and reject prohibited updates. For instance, returning a `body` or `retry` modification inside a `BeforeRetryUpdate` is explicitly disallowed at compile time [test-d/hooks.ts:47-54]().

```mermaid
graph TD
    subgraph "NaturalLanguageSpace"
        R["HookTypeChecking"] --> S["ValidateBeforeRetryUpdate"]
        R --> T["RejectDisallowedOptions"]
    end

    subgraph "CodeEntitySpace"
        S --> U["test-d/hooks.ts"]
        T --> U
        U --> V["BeforeRetryHook"]
        U --> W["BeforeRetryUpdate"]
        U --> X["Hooks"]
    end

    Sources: ["test-d/hooks.ts:28-62"]
```

Sources: [`test-d/hooks.ts:1-63`]().

---

# Page: Build and CI/CD

# Build and CI/CD

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [.editorconfig](.editorconfig)
- [.github/security.md](.github/security.md)
- [.github/workflows/main.yml](.github/workflows/main.yml)
- [.gitignore](.gitignore)
- [.npmrc](.npmrc)
- [package.json](package.json)
- [test/helpers/with-page.ts](test/helpers/with-page.ts)
- [tsconfig.dist.json](tsconfig.dist.json)
- [tsconfig.json](tsconfig.json)
- [tsconfig.test.json](tsconfig.test.json)

</details>



This document covers the build system, TypeScript compilation process, continuous integration workflow, and release procedures for the Ky library. For information about the project structure and source organization, see [Project Structure](). For details about the testing infrastructure, see [Testing Infrastructure]().

## Purpose and Scope

The Ky library uses a straightforward build pipeline that compiles TypeScript source files to JavaScript with type declarations, validates code quality through linting, and runs automated tests across multiple Node.js versions and browsers. The build output is optimized for distribution as an npm package with ESM (ECMAScript Module) format.

---

## Build System Architecture

### Build Pipeline Flow
The build system cleans the output directory, then compiles TypeScript source files to the `distribution/` directory using project-specific TypeScript configuration.

```mermaid
graph TB
    subgraph "Source Files"
        SourceTS["source/**/*.ts<br/>TypeScript source files"]
        TSConfig["tsconfig.dist.json<br/>Build configuration"]
    end
    
    subgraph "Build Process"
        DelCli["del-cli<br/>Clean distribution/"]
        TSC["tsc --project tsconfig.dist.json<br/>TypeScript compiler"]
    end
    
    subgraph "Build Output"
        DistJS["distribution/**/*.js<br/>Compiled JavaScript"]
        DistDTS["distribution/**/*.d.ts<br/>Type declarations"]
        DistIndex["distribution/index.js<br/>Main entry point"]
        DistTypes["distribution/index.d.ts<br/>Type entry point"]
    end
    
    subgraph "Package Configuration"
        PkgExports["exports.default: ./distribution/index.js"]
        PkgTypes["exports.types: ./distribution/index.d.ts"]
        PkgMain["main: ./distribution/index.js"]
    end
    
    SourceTS --> TSC
    TSConfig --> TSC
    DelCli --> TSC
    
    TSC --> DistJS
    TSC --> DistDTS
    DistJS --> DistIndex
    DistDTS --> DistTypes
    
    DistIndex --> PkgExports
    DistTypes --> PkgTypes
    DistIndex --> PkgMain
```

Sources: [package.json:28](), [package.json:14-19]()

---

## TypeScript Compilation

The build process uses the TypeScript compiler (`tsc`) with a dedicated build configuration.

### Build Configuration

The compilation is controlled by `tsconfig.dist.json`, which extends the base `tsconfig.json` [tsconfig.dist.json:2](). It configures the following:
- **Root Directory**: `./source` [tsconfig.dist.json:6]()
- **Output Directory**: `./distribution` [tsconfig.dist.json:7]()
- **Source Maps**: Enabled with inline sources [tsconfig.dist.json:4-5]()

### Build Script

The build script is defined in [package.json:28]():

```json
"build": "del-cli distribution && tsc --project tsconfig.dist.json"
```

This script:
1. Removes the existing `distribution/` directory using `del-cli` [package.json:64]()
2. Compiles TypeScript using the `tsconfig.dist.json` configuration file [package.json:28]()

Sources: [package.json:28](), [tsconfig.dist.json:1-12](), [tsconfig.json:1-9]()

---

## npm Scripts Overview

The package defines several scripts for development and release workflows:

| Script | Command | Purpose |
|--------|---------|---------|
| `build` | `del-cli distribution && tsc --project tsconfig.dist.json` | Clean and compile TypeScript to JavaScript |
| `prepare` | `npm run build` | Automatically runs before package is published or installed from git |
| `test` | `xo && npm run build && tsc --project tsconfig.test.json && ava` | Lint code, build, check test types, then run tests |
| `debug` | `PWDEBUG=1 ava --timeout=2m` | Run tests in Playwright debug mode |
| `release` | `np` | Interactive release workflow using `np` package |

Sources: [package.json:24-30]()

### Prepare Hook

The `prepare` script [package.json:29]() is an npm lifecycle hook that automatically executes during:
- `npm install` (when installing from a git repository)
- `npm publish`
- Local `npm install` (without arguments)

This ensures the package is always built before use, even when installed directly from the GitHub repository rather than npm.

Sources: [package.json:29]()

---

## Package Distribution Structure

### Package Configuration
The package uses modern Node.js package configuration with the `exports` field for precise control over entry points.

```mermaid
graph TB
    subgraph "Package Exports (package.json)"
        ExportsField["exports field (line 14-17)"]
        TypesExport["types: ./distribution/index.d.ts"]
        DefaultExport["default: ./distribution/index.js"]
        MainField["main: ./distribution/index.js (line 18)"]
        TypesField["types: ./distribution/index.d.ts (line 19)"]
    end
    
    subgraph "Published Files"
        FilesField["files: ['distribution'] (line 31-33)"]
        DistFolder["distribution/ directory only"]
    end
    
    subgraph "Module System"
        TypeModule["type: 'module' (line 13)"]
        ESMOnly["ESM-only package"]
        SideEffects["sideEffects: false (line 20)"]
    end
    
    ExportsField --> TypesExport
    ExportsField --> DefaultExport
    
    TypesExport -.provides.- TypesField
    DefaultExport -.provides.- MainField
    
    FilesField --> DistFolder
    TypeModule --> ESMOnly
    SideEffects --> ESMOnly
```

### Key Configuration Settings

- **Module Type**: [package.json:13]() declares `"type": "module"`, making this a pure ESM package.
- **Exports Field**: [package.json:14-17]() defines conditional exports:
  - `types`: Points to TypeScript declarations in `./distribution/index.d.ts`.
  - `default`: Points to compiled JavaScript in `./distribution/index.js`.
- **Files Whitelist**: [package.json:31-33]() ensures only the `distribution/` directory is published to npm.
- **Side Effects**: [package.json:20]() declares `"sideEffects": false`, enabling tree-shaking optimizations in bundlers.
- **Engines**: Requires Node.js >= 22 [package.json:21-23]().

Sources: [package.json:13-23](), [package.json:31-33]()

---

## Continuous Integration Workflow

### CI Pipeline
GitHub Actions workflow runs tests on every push and pull request across multiple Node.js versions.

```mermaid
graph TB
    subgraph "Trigger Events"
        Push["push event"]
        PR["pull_request event"]
    end
    
    subgraph "CI Workflow (.github/workflows/main.yml)"
        Job["test job<br/>runs-on: macos-latest"]
        Matrix["Matrix Strategy<br/>Node versions: latest, 24, 22"]
    end
    
    subgraph "Job Steps"
        Checkout["actions/checkout@v6<br/>Clone repository"]
        SetupNode["actions/setup-node@v6<br/>Install Node.js"]
        NPMInstall["npm install<br/>Install dependencies"]
        Playwright["npx playwright install --with-deps<br/>Install browsers"]
        Test["npm test<br/>xo + build + tsc + ava"]
    end
    
    subgraph "Test Execution"
        XO["xo<br/>ESLint wrapper"]
        Build["npm run build<br/>TypeScript compilation"]
        TSC["tsc --project tsconfig.test.json<br/>Type-level tests check"]
        AVA["ava<br/>Test runner"]
    end
    
    Push --> Job
    PR --> Job
    Job --> Matrix
    
    Matrix --> Checkout
    Checkout --> SetupNode
    SetupNode --> NPMInstall
    NPMInstall --> Playwright
    Playwright --> Test
    
    Test --> XO
    XO --> Build
    Build --> TSC
    TSC --> AVA
```

Sources: [.github/workflows/main.yml:1-36]()

### Workflow Configuration

The CI workflow is defined in [.github/workflows/main.yml:1-36]():

**Name**: `CI` [.github/workflows/main.yml:1]()

**Triggers**:
- Push events [.github/workflows/main.yml:3]()
- Pull request events [.github/workflows/main.yml:4]()

**Job Configuration (`test`)**:
- **Runner**: `macos-latest` [.github/workflows/main.yml:8]()
- **Strategy**: Matrix testing across Node.js versions `latest`, `24`, and `22` [.github/workflows/main.yml:9-15]()
- **Fail-fast**: Disabled to run all versions even if one fails [.github/workflows/main.yml:10]()

**Job Configuration (`browser`)**:
- **Runner**: `macos-latest` [.github/workflows/main.yml:26]()
- **Steps**: Checks out, sets up Node, installs dependencies, installs Playwright browsers, and runs `npm test -- test/browser.ts` [.github/workflows/main.yml:27-36]()

Sources: [.github/workflows/main.yml:1-36]()

### CI Execution Sequence

```mermaid
sequenceDiagram
    participant GH as GitHub Actions
    participant Repo as Repository
    participant Node as Node.js
    participant Playwright as Playwright
    participant Test as Test Suite
    
    GH->>Repo: actions/checkout@v6
    GH->>Node: actions/setup-node@v6
    Node->>Node: npm install
    Note over Node: Prepare hook runs build automatically
    Node->>Playwright: npx playwright install --with-deps
    Playwright-->>Playwright: Install browsers with dependencies
    Node->>Test: npm test
    Test->>Test: xo (lint)
    Test->>Test: npm run build
    Test->>Test: tsc --project tsconfig.test.json
    Test->>Test: ava (test runner)
```

The workflow steps [.github/workflows/main.yml:17-36]():

1. **Checkout**: `actions/checkout@v6` clones the repository.
2. **Setup Node**: `actions/setup-node@v6` installs the specified Node.js version.
3. **Install Dependencies**: `npm install` installs all dependencies and runs the `prepare` hook (which builds the project).
4. **Install Browsers**: `npx playwright install --with-deps` installs Playwright browsers with system dependencies.
5. **Run Tests**: `npm test` executes the full test suite (lint + build + type-level tests + unit/integration tests).

Sources: [.github/workflows/main.yml:17-36]()

---

## Code Quality Enforcement

### ESLint via XO

The project uses `xo` (an ESLint wrapper) for code quality enforcement. Configuration is located in [package.json:73-92]().

**Disabled Rules**: Several rules are disabled to accommodate the project's patterns:
- `@typescript-eslint/ban-ts-comment` [package.json:79]()
- `@typescript-eslint/no-unsafe-*` rules [package.json:80-83]()
- `@typescript-eslint/naming-convention` [package.json:84]()
- `unicorn/no-invalid-fetch-options` [package.json:88]()

The linter runs as the first step in `npm test`, ensuring code quality before build and test execution [package.json:25]().

Sources: [package.json:73-92](), [package.json:25]()

---

## Test Runner Configuration

### AVA Configuration

The test runner is configured in [package.json:93-102]():

**Extensions**: TypeScript files (`.ts`) are treated as ES modules [package.json:94-96]().

**Node Arguments**: 
- `--import=tsx/esm` - Uses `tsx` for TypeScript execution [package.json:97-99]().

**Worker Threads**: Disabled (`false`) to ensure tests run in a stable environment [package.json:100-101]().

This configuration allows tests written in TypeScript to execute directly using `tsx` for on-the-fly transpilation [package.json:69]().

Sources: [package.json:93-102]()

---

## Release Process

### Release Workflow
The `np` package provides an interactive release process that handles versioning, testing, and publication.

```mermaid
graph LR
    subgraph "Release Command"
        NPRelease["npm run release<br/>(uses 'np' package)"]
    end
    
    subgraph "Pre-release Validation"
        Lint["Run xo (linting)"]
        Build["Run build script"]
        Tests["Run ava tests"]
    end
    
    subgraph "Version Management"
        BumpVersion["Bump version in package.json"]
        GitTag["Create git tag"]
        Commit["Commit changes"]
    end
    
    subgraph "Publication"
        PrepareHook["prepare hook runs<br/>(builds package)"]
        Publish["npm publish"]
        GitPush["Push to GitHub"]
    end
    
    NPRelease --> Lint
    Lint --> Build
    Build --> Tests
    Tests --> BumpVersion
    BumpVersion --> Commit
    Commit --> GitTag
    GitTag --> PrepareHook
    PrepareHook --> Publish
    Publish --> GitPush
```

### Release Script

The release is managed by the `np` package [package.json:27]():

```json
"release": "np"
```

The `np` tool provides an interactive CLI that validates the git directory, runs tests, prompts for versioning, creates tags, and publishes to the npm registry.

Sources: [package.json:27]()

---

## Development Scripts

### Debug Mode

The `debug` script [package.json:26]() enables Playwright's debug mode:

```json
"debug": "PWDEBUG=1 ava --timeout=2m"
```

**Features**:
- Sets `PWDEBUG=1` to enable Playwright Inspector.
- Extends test timeout to 2 minutes for manual debugging.

### Test Script

The main test script [package.json:25]() runs a complete validation pipeline:

```json
"test": "xo && npm run build && tsc --project tsconfig.test.json && ava"
```

**Execution order**:
1. `xo` - Lint all source files.
2. `npm run build` - Compile TypeScript to ensure no build errors.
3. `tsc --project tsconfig.test.json` - Type-check the `test-d` type declarations and assertions.
4. `ava` - Execute all test files.

Sources: [package.json:25-26]()

---

Sources: [package.json:1-102](), [.github/workflows/main.yml:1-36](), [tsconfig.json:1-9](), [tsconfig.dist.json:1-12](), [tsconfig.test.json:1-10]()

---

# Page: Memory Management and Resource Cleanup

# Memory Management and Resource Cleanup

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [source/core/Ky.ts](source/core/Ky.ts)
- [test-d/fetch-extensions.ts](test-d/fetch-extensions.ts)
- [test/memory-leak.ts](test/memory-leak.ts)
- [test/request-construction.ts](test/request-construction.ts)
- [test/resilience.ts](test/resilience.ts)

</details>



This page documents Ky's memory management strategies, focusing on preventing memory leaks from `ReadableStream` resources in Request and Response bodies, timer cleanup, and resource resilience. The library implements careful stream lifecycle management, timeout handling, and cleanup around cloning operations, hook execution, and retry logic.

For information about request lifecycle hooks, see [Hook System](#5.2). For details about retry behavior, see [Retry Mechanism](#5.1).

---

## Overview of Memory Concerns

Ky's memory management primarily addresses three areas:

1.  **Stream Cloning**: Request and response cloning creates new `ReadableStream` instances that must be explicitly canceled when not used.
2.  **Hook Execution**: Hooks receive cloned responses and may throw errors or return alternative responses, leaving unused streams.
3.  **Retry Logic and Timers**: Each retry attempt clones the original request, requiring cleanup of previous attempts and associated race-with-timeout timers (`source/core/Ky.ts:70-80`()).

The library uses a "fire-and-forget" cancellation pattern due to the Streams specification behavior where cloned streams (tee branches) can block cancellation promises indefinitely.

Sources: `[source/core/Ky.ts:68-94]()`, `[test/memory-leak.ts:7-52]()`

---

## Stream Cloning and Cancellation

### Why Cloning Creates Memory Pressure

The Fetch API's `Request` and `Response` objects contain `ReadableStream` bodies that can only be consumed once. Ky clones these objects in several scenarios:

| Scenario | Location | Purpose |
| :--- | :--- | :--- |
| Retry preparation | `[source/core/Ky.ts:1-200]()` | Clone request before fetch to preserve original for retries |
| Hook execution | `[source/core/Ky.ts:1-200]()` | Clone response before passing to hooks |
| Progress tracking | `[source/core/Ky.ts:1-200]()` | Clone response before consuming body for download progress |

Each clone operation creates a new stream that shares the underlying data source. If not properly canceled, these streams hold references that prevent garbage collection.

Title: "RequestAndResponseCloningFlow"
```mermaid
graph TB
    OriginalRequest["Request \"this.#originalRequest\""]
    ClonedRequest["Request \"this.request\""]
    FetchCall["fetch() call"]
    
    OriginalRequest -->|"clone()"| ClonedRequest
    ClonedRequest --> FetchCall
    
    OriginalResponse["Response from fetch"]
    ClonedForHook["Response clone for hook"]
    UnusedClone["Unused clone if hook returns new Response"]
    
    OriginalResponse -->|"clone()"| ClonedForHook
    ClonedForHook -.->|"Must cancel if unused"| UnusedClone
```

Sources: `[source/core/Ky.ts:1-200]()`

---

## Response Body Cancellation and Timers

### Timer Cleanup and `raceWithTimeout`

Timeouts use `setTimeout` via `raceWithTimeout` (`[source/core/Ky.ts:70-80]()`), which ensures that timers are explicitly cleared using `clearTimeout` as soon as the underlying operation settles or rejects. This prevents dangling timers from keeping the event loop alive or retaining closures in memory.

Title: "RaceWithTimeoutTimerCleanup"
```mermaid
graph LR
    Race["raceWithTimeout()"] --> Promise["promise"]
    Race --> Timer["setTimeout()"]
    Promise -->|"settles / fails"| Clear["clearTimeout(timeoutId)"]
    Timer -->|"triggers first"| TimeoutSymbol["Returns timedOut"]
```

Sources: `[source/core/Ky.ts:68-80]()`

### Body Cancellation Helpers

The core cancellation logic is implemented via helper functions like `cancelReturnedBody` and `releaseWhenSettled` (`[source/core/Ky.ts:83-94]()`), which ensure that unconsumed response bodies returned by handlers or hooks are released once operations settle.

Title: "BodyCancellationImplementation"
```mermaid
graph LR
    cancelReturnedBody["cancelReturnedBody(value)"]
    releaseWhenSettled["releaseWhenSettled(operationPromise)"]
    cancelBody["cancelBody(value)"]
    
    releaseWhenSettled -->|"on settlement"| cancelReturnedBody
    cancelReturnedBody -->|"isResponse / isRequest"| cancelBody
    cancelBody -->|"ReadableStream.cancel()"| StreamCancel["Stream Cleanup"]
```

Sources: `[source/core/Ky.ts:82-94]()`

---

## Request Body Cleanup and Resilience Testing

### Memory Leak Test Suites

The test suite in `[test/memory-leak.ts:7-52]()` verifies that resources are properly garbage-collected using `jest-leak-detector`.

Title: "MemoryLeakTestPattern"
```mermaid
graph TB
    TestSetup["Test Setup"]
    CreateDetector["Create LeakDetector \"detector\""]
    ExecuteOperation["Execute api.get() or ky.post()"]
    ClearReference["Clear reference \"url = undefined\""]
    CheckLeak["detector.isLeaking()"]
    
    TestSetup --> CreateDetector
    CreateDetector --> ExecuteOperation
    ExecuteOperation --> ClearReference
    ClearReference --> CheckLeak
    
    CheckLeak -->|"false"| NoLeak["Garbage collected"]
    CheckLeak -->|"true"| HasLeak["Memory leak detected"]
```

Sources: `[test/memory-leak.ts:7-52]()`

### Resilience and Scripted Fetch Test Suites

The resilience test harness in `[test/resilience.ts:30-79]()` uses `scriptedFetch` to track active attempts, requests, bodies, and abort states across retries. This ensures that timed-out or cancelled attempts do not leak active transport references or leave stale requests hanging on an instance.

Title: "ScriptedFetchResilienceFlow"
```mermaid
graph TB
    ScriptedFetch["scriptedFetch(steps)"]
    Transport["transport object \"attempts, active, aborted\""]
    Client["ky.create() with test fetch"]
    Scenario["Run test assertion"]
    
    ScriptedFetch --> Transport
    Transport --> Client
    Client --> Scenario
    Scenario -->|"Verify no stray dispatches"| CheckActive["Assert transport.active === 0"]
```

Sources: `[test/resilience.ts:30-114]()`

---

## Fire-and-Forget Cancellation Pattern

### Why Not Await Cancellation?

The code comments in `[source/core/Ky.ts:1-200]()` explain that cancellation promises should not be awaited when hooks or internal logic clone responses, as extra tee branches can keep cancel promises pending per the Streams specification.

Title: "StreamSpecificationBlockingLogic"
```mermaid
graph TB
    OriginalStream["Original ReadableStream"]
    Tee1["Tee Branch 1 (used by Ky)"]
    Tee2["Tee Branch 2 (cloned by hook/consumer)"]
    
    OriginalStream -->|"response.clone()"| Tee1
    OriginalStream --> Tee2
    
    CancelCall["stream.cancel() called"]
    Tee1 --> CancelCall
    
    CancelCall -.->|"Promise remains pending while Tee2 exists"| Blocked["Cancellation blocked by other tee branch"]
```

**Implementation Pattern:**

```typescript
// Fire-and-forget: Use void to ignore the Promise
void reader.cancel().catch(() => undefined);
```

Sources: `[source/core/Ky.ts:171]`, `[source/core/Ky.ts:191]`

---

## Best Practices for Users

### Avoid Cloning in Hooks

When implementing hooks, avoid unnecessary cloning of requests or responses unless the body is fully consumed:

```typescript
// ❌ Creates extra stream that won't be cleaned up automatically if unused
hooks: {
  afterResponse: [
    (request, options, response) => {
      const clonedResponse = response.clone();
      return response;
    }
  ]
}

// ✅ Only clone if you consume the body
hooks: {
  afterResponse: [
    async (request, options, response) => {
      const data = await response.json(); // Consumes the stream
      return response;
    }
  ]
}
```

Sources: `[source/core/Ky.ts:136-195]()`

### Provide AbortSignal for Long-Running Operations

For operations that may need cancellation, provide an `AbortSignal`:

```typescript
const controller = new AbortController();

const promise = ky.get(url, { signal: controller.signal });

controller.abort();
```

Ky properly integrates user signals and manages timer cleanup and internal controllers without accumulating references across retries.

Sources: `[test/memory-leak.ts:24-31]()`

---

# Page: Browser Support and Browser Tests

# Browser Support and Browser Tests

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [.github/workflows/main.yml](.github/workflows/main.yml)
- [package.json](package.json)
- [test/browser.ts](test/browser.ts)
- [test/helpers/with-page.ts](test/helpers/with-page.ts)
- [test/with-page.ts](test/with-page.ts)

</details>



This page documents browser compatibility requirements, testing infrastructure, and browser-specific features of the Ky HTTP client library. Ky is specifically designed for modern browsers, building on the Fetch API with zero dependencies.

## Supported Browsers

Ky officially supports the latest versions of modern browsers. It is built as an ES module and targets environments that support modern JavaScript features.

| Browser | Version | Notes |
|---------|---------|-------|
| Chrome | Latest | Full feature support |
| Firefox | Latest | Full feature support |
| Safari | Latest | Full feature support |

**Minimum Requirements:**
- Fetch API support
- ES2017+ JavaScript features
- Module (ESM) support (Ky is `type: "module"`) [package.json:13-17]()
- Node.js >= 22 (for server-side usage) [package.json:21-23]()

Ky does not support legacy browsers like Internet Explorer.

Sources: [package.json:1-23]()

## Browser Testing Infrastructure

The Ky project uses Playwright for automated browser testing across multiple browser engines (`chromium`, `firefox`, and `webkit`). The test suite is orchestrated via the AVA test runner [package.json:62]() and executed against compiled distribution files.

In CI environments, browser tests run as a dedicated job (`browser`) on macOS runners via GitHub Actions, installing required Playwright binaries before invoking the test suite [.github/workflows/main.yml:24-36]().

### Natural Language to Code Entity Mapping: Test Harness

```mermaid
graph TB
    subgraph "Execution Pipeline"
        Workflow[".github/workflows/main.yml"] --> AVA["AVA Test Runner (package.json:62)"]
        AVA --> BrowserTestScript["test/browser.ts"]
    end
    
    subgraph "Harness & Servers"
        BrowserTestScript --> WithPage["browserTest / defaultBrowsersTest (test/helpers/with-page.ts)"]
        BrowserTestScript --> TestServer["createEsmTestServer (test/browser.ts)"]
    end
    
    subgraph "Playwright Engines"
        WithPage --> Chromium["chromium"]
        WithPage --> Firefox["firefox"]
        WithPage --> WebKit["webkit"]
    end
```

**Test Helper Functions:**

| Function | File | Purpose |
|----------|------|---------|
| `browserTest()` | [test/helpers/with-page.ts:39-78]() | Runs tests on specific browser arrays with automated launch/teardown and timeout wrapping |
| `defaultBrowsersTest()` | [test/helpers/with-page.ts:80-82]() | Convenience wrapper targeting all default browsers (`chromium`, `firefox`, `webkit`) |
| `promiseWithTimeout()` | [test/helpers/with-page.ts:19-37]() | Enforces strict timeout boundaries on browser launch, page creation, and page cleanup |
| `createEsmTestServer()` | [test/browser.ts:23-31]() | Spins up an Express-backed test server serving distribution files |
| `addKyScriptToPage()` | [test/browser.ts:40-43]() | Injects `ky` as an ES module script into a Playwright `Page` instance |

Sources: [.github/workflows/main.yml:1-36](), [test/browser.ts:1-44](), [test/helpers/with-page.ts:1-82]()

## Required Browser APIs and Feature Detection

Ky depends on several modern browser APIs. The library includes runtime feature detection in `source/core/constants.ts` to handle environments where some features are unavailable or broken.

### Natural Language to Code Entity Mapping: Feature Detection

```mermaid
graph LR
    subgraph "Global APIs Checked"
        RS["globalThis.ReadableStream"]
        AC["globalThis.AbortController"]
        AS["globalThis.AbortSignal"]
        FD["globalThis.FormData"]
        REQ["globalThis.Request"]
    end
    
    subgraph "Ky Constants (source/core/constants.ts)"
        S_RS["supportsResponseStreams"]
        S_AC["supportsAbortController"]
        S_AS["supportsAbortSignal"]
        S_FD["supportsFormData"]
        S_REQ_STR["supportsRequestStreams"]
    end
    
    RS --> S_RS
    RS --> S_REQ_STR
    AC --> S_AC
    AS --> S_AS
    FD --> S_FD
    REQ --> S_REQ_STR
```

**Feature Detection Constants:**

| Constant | Implementation Detail | Purpose |
|----------|-----------------------|---------|
| `supportsAbortController` | `typeof globalThis.AbortController === 'function'` | Request cancellation [source/core/constants.ts:34]() |
| `supportsAbortSignal` | Checks for `AbortSignal.any` | Advanced signal merging [source/core/constants.ts:35]() |
| `supportsRequestStreams` | Checks for `duplex` support and `ReadableStream` | Streaming request bodies [source/core/constants.ts:4-32]() |
| `supportsResponseStreams` | `typeof globalThis.ReadableStream === 'function'` | Progress tracking [source/core/constants.ts:36]() |
| `supportsFormData` | `typeof globalThis.FormData === 'function'` | Multipart form uploads [source/core/constants.ts:37]() |

Sources: [source/core/constants.ts:4-38]()

## Browser Testing Patterns

### Test Server Setup

Browser tests use an Express-based test server that serves the Ky distribution files as static assets.

**Server Creation Pattern:**
```javascript
// test/browser.ts:23-31
const createEsmTestServer = async (options?: HttpServerOptions) => {
	const server = await createHttpTestServer(options);
	server.use('/distribution', express.static(DIST_DIR.replace(/^file:\/\//, '')));
	server.use((_, response, next) => {
		response.set('Connection', 'close');
		next();
	});
	return server;
};
```

**Ky Script Injection:**
```javascript
// test/browser.ts:33-43
const KY_SCRIPT = {
	type: 'module',
	content: `
		import ky from '/distribution/index.js';
		globalThis.ky = ky;
	`,
};
const addKyScriptToPage = async (page: Page) => {
	await page.addScriptTag(KY_SCRIPT);
	await page.waitForFunction(() => typeof globalThis.ky === 'function');
};
```

Sources: [test/browser.ts:23-43]()

### Test Categories

#### 1. URL and Path Handling
Tests verify that `baseUrl` (and prefix options) correctly resolve relative and absolute paths across different browser environments [test/browser.ts:197-216]().

#### 2. Response Size Limits (`maxResponseSize`)
Verifies that response size caps correctly throw `ResponseSizeError` across native body methods (`text`, `json`, `arrayBuffer`, `blob`, `formData`, `bytes`), handling engine-specific status discrepancies like 204 No Content and 205 Reset Content [test/browser.ts:54-195]().

#### 3. Progress Tracking
Tests verify that `onDownloadProgress` correctly tracks transferred bytes and that response metadata (status, headers) is preserved when the body is wrapped in a stream.

Sources: [test/browser.ts:54-195](), [test/browser.ts:197-216]()

## Browser-Specific Behavior

### QQBrowser on iOS
Ky includes a specific workaround for QQBrowser on iOS, which throws an "unsupported BodyInit type" error when attempting to use a `ReadableStream` as a request body. The feature detection for `supportsRequestStreams` catches this specific error and returns `false` [source/core/constants.ts:21-25]().

### 32-bit Integer Limit
Ky caps timeout values at the maximum value of a 32-bit signed integer (`2,147,483,647`) to prevent issues with browser `setTimeout` implementations that overflow for larger values [source/core/constants.ts:57-58]().

### Content-Type and Duplex
For modern browsers (and Node.js) that support request streams, Ky detects if the `duplex` property must be set to `half` and ensures that the `Content-Type` header is not automatically added in a way that breaks streaming [source/core/constants.ts:4-31]().

### Form Boundary Estimation
When calculating upload progress for `FormData`, Ky uses a constant `usualFormBoundarySize` of 40 bytes to estimate the size of the WebKit/Blink form boundaries [source/core/constants.ts:60-61]().

Sources: [source/core/constants.ts:4-61]()

---

# Page: Glossary

# Glossary

<details>
<summary>Relevant source files</summary>

The following files were used as context for generating this wiki page:

- [readme.md](readme.md)
- [source/core/Ky.ts](source/core/Ky.ts)
- [source/core/constants.ts](source/core/constants.ts)
- [source/utils/merge.ts](source/utils/merge.ts)

</details>



This glossary defines technical terms, internal abstractions, and domain-specific jargon used within the Ky codebase. It serves as a comprehensive reference for understanding the implementation details, error hierarchies, configuration markers, and data structures that drive Ky's extended Fetch functionality.

Sources: [readme.md:1-44](), [source/core/Ky.ts:1-61]()

---

## Core Abstractions & Symbols

### Ky Class
The central engine of the library. It is not exported for public instantiation but is used internally to manage the state of a single request lifecycle, including hooks, retries, and timeouts [source/core/Ky.ts:142-200](). It contains the private `#fetch` method which wraps the native `fetch` call [source/core/Ky.ts:513-550]().

### ResponsePromise
A specialized type that extends the standard `Promise<Response>`. It allows users to chain body-parsing methods (like `.json()`, `.text()`, `.bytes()`) directly onto the call to `ky()`, rather than awaiting the `Response` first [source/types/ResponsePromise.ts:7-69](). Ky delays the actual `fetch` execution by one microtask (`await Promise.resolve()`) to allow these shortcut methods to set the appropriate `Accept` header [source/core/Ky.ts:163-165]().

### NormalizedOptions
A version of the `KyOptions` where defaults have been applied and internal properties are strictly typed. This is the primary options object used within the `Ky` class methods and passed to most hooks [source/types/options.ts:1-50]().

### `stop` (ky.stop)
A unique symbol registered globally (`Symbol.for('ky.stop')`) that can be returned from a `beforeRetry` hook. It signals Ky to stop retrying and return `undefined` (or the last response) without throwing an error [source/core/constants.ts:66-73]().

### `replaceOption`
A utility wrapper function (`replaceOption`) that marks configuration options (such as hooks, headers, or search parameters) so that `.extend()` will fully replace the parent property instead of deep-merging or accumulating values [source/utils/merge.ts:7-61]().

### `RetryMarker`
An internal class instance returned by the `ky.retry()` function. When an `afterResponse` hook returns this marker, the `Ky` class catches it and converts it into a `ForceRetryError` to trigger the retry loop [source/core/constants.ts:153-162](), [source/core/Ky.ts:181-194]().

Sources: [source/core/Ky.ts:142-200](), [source/types/ResponsePromise.ts:7-69](), [source/types/options.ts:1-50](), [source/core/constants.ts:66-73](), [source/utils/merge.ts:7-61]()

---

## Error Types

Ky uses a hierarchy of custom errors to provide granular feedback and control retry logic.

| Error Class | Trigger Condition | Key Code References |
| :--- | :--- | :--- |
| `KyError` | Base class for all Ky-specific lifecycle errors. | [source/errors/KyError.ts:8-14]() |
| `HTTPError` | Response status is non-2xx (and `throwHttpErrors` is true). | [source/errors/HTTPError.ts:15-34]() |
| `NetworkError` | DNS failure, connection refused, or offline status. | [source/errors/NetworkError.ts:11-19]() |
| `TimeoutError` | Request duration exceeds `timeout` or `totalTimeout`. | [source/errors/TimeoutError.ts:7-15]() |
| `ForceRetryError` | Internal signal thrown when `ky.retry()` is called in an `afterResponse` hook. | [source/errors/ForceRetryError.ts:10-32]() |
| `SchemaValidationError` | Response JSON fails validation against a Standard Schema. | [source/errors/SchemaValidationError.ts:1-12]() |
| `ResponseSizeError` | Response body exceeds `maxResponseSize`. | [source/utils/body.ts:1-40]() |

Sources: [source/errors/KyError.ts:8-14](), [source/errors/HTTPError.ts:15-34](), [source/errors/NetworkError.ts:11-19](), [source/errors/TimeoutError.ts:7-15](), [source/errors/ForceRetryError.ts:10-32](), [source/errors/SchemaValidationError.ts:1-12](), [source/utils/body.ts:1-40]()

---

## Advanced Timing, Retry & Timeout Terms

*   **Jitter:** Randomized variance applied to retry delay calculations to prevent thundering herd problems. Handled via helper functions in retry timing modules [source/core/retry-timing.ts:1-50]().
*   **backoffLimit:** The maximum delay limit in milliseconds allowed between retry attempts when using exponential backoff strategies [source/core/retry-timing.ts:20-60]().
*   **totalTimeout:** A hard deadline spanning across all retry attempts, unlike `timeout` which applies to a single request attempt [source/core/Ky.ts:150-180]().
*   **Managed Signal:** An internal combination of user-provided `AbortController` signals and Ky's timeout signals, managed via `AbortSignal.any()` to coordinate cancellation across retries [source/core/constants.ts:33-35](), [source/core/Ky.ts:200-250]().

Sources: [source/core/retry-timing.ts:1-60](), [source/core/Ky.ts:150-250](), [source/core/constants.ts:33-35]()

---

## System Flow Diagrams

### Natural Language to Code Entity Mapping: Request Initiation & Options Merging
This diagram bridges the gap between user calls, option merging (`validateAndMerge`, `replaceOption`), and internal instantiation.

```mermaid
graph TD
    UserCall["User calls ky.post(input, options)"] 
    KyStatic["ky shortcut function (source/core/Ky.ts)"]
    ValidateMerge["validateAndMerge & deepMerge (source/utils/merge.ts)"]
    ReplaceOption["replaceOption wrapper (source/utils/merge.ts)"]
    KyInstance["Ky class instance (source/core/Ky.ts)"]
    ResponsePromise["ResponsePromise (source/types/ResponsePromise.ts)"]

    UserCall --> KyStatic
    KyStatic -->|passes options| ValidateMerge
    ValidateMerge -->|processes| ReplaceOption
    ValidateMerge -->|returns NormalizedOptions| KyInstance
    KyStatic -->|returns| ResponsePromise
    KyInstance -->|initializes #fetch loop| RequestLifecycle["Request execution"]
```
Sources: [source/core/Ky.ts:143-165](), [source/utils/merge.ts:7-71](), [source/types/ResponsePromise.ts:7-69]()

### Error Handling & Retry Logic Flow
Mapping the relationship between caught errors, retry evaluation (`shouldRetry`), and the `Ky` retry engine.

```mermaid
graph TD
    FetchCall["Internal #fetch() (source/core/Ky.ts)"]
    ErrorCatch["catch(error) (source/core/Ky.ts)"]
    IsNetwork{"isNetworkError? (source/utils/type-guards.ts)"}
    IsHTTP{"isHTTPError? (source/utils/type-guards.ts)"}
    ShouldRetry{"shouldRetry() check"}
    RetryLoop["Retry Execution & Delay (source/core/retry-timing.ts)"]
    HTTPErrorClass["HTTPError (source/errors/HTTPError.ts)"]
    NetworkErrorClass["NetworkError (source/errors/NetworkError.ts)"]

    FetchCall -->|throws| ErrorCatch
    ErrorCatch --> IsNetwork
    IsNetwork -->|Yes| NetworkErrorClass
    IsNetwork -->|No| IsHTTP
    IsHTTP -->|Yes| HTTPErrorClass
    
    NetworkErrorClass --> ShouldRetry
    HTTPErrorClass --> ShouldRetry
    
    ShouldRetry -->|True| RetryLoop
    RetryLoop -->|recurse| FetchCall
```
Sources: [source/core/Ky.ts:400-450](), [source/utils/type-guards.ts:35-37](), [source/errors/HTTPError.ts:15-34](), [source/errors/NetworkError.ts:11-19](), [source/core/retry-timing.ts:1-50]()

---

## Jargon & Abbreviations

*   **Standard Schema:** A common interface specification for TypeScript validation libraries (such as Zod or Valibot). Ky uses this to provide type-safe JSON parsing via `.json(schema)` [source/types/standard-schema.ts:1-20]().
*   **Dispatcher:** A custom agent interface (such as Undici agents in Node.js) passed via fetch options to control connection pooling, TLS configurations, and proxy settings [readme.md:1-44](), [source/core/Ky.ts:1-61]().
*   **Hooks:** Functions that tap into specific phases of the request lifecycle:
    *   `init`: Runs before instance creation or request normalization [source/types/hooks.ts:25-35]().
    *   `beforeRequest`: Runs immediately before the native `fetch` call is dispatched [source/types/hooks.ts:160-175]().
    *   `afterResponse`: Runs after a response is received but before it is returned or checked for HTTP errors [source/types/hooks.ts:80-95]().
    *   `beforeRetry`: Runs after a failure occurs, determining if and how a retry should proceed [source/types/hooks.ts:50-60]().
    *   `beforeError`: Runs right before an error is thrown to the caller, allowing error transformation [source/types/hooks.ts:65-75]().
*   **Input:** The first argument to `ky()`, which can be a `string`, `URL`, or `Request` object [source/types/options.ts:10-20]().

Sources: [source/types/standard-schema.ts:1-20](), [source/types/hooks.ts:25-175](), [source/types/options.ts:10-20]()