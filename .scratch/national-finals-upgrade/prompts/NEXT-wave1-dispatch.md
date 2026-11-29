# 下一阶段派单：Wave 1 剩余三条并行轨道（W1-A / W1-B / W1-D）

- 生成时间：2026-11-29
- 生成依据：本地实测的 git worktree list、git log、shared/*.ts 导出签名、config/*.json、server/app.ts 路由表
- 用途：把下面三段「可直接复制」的提示词分别交给三个执行 Agent 并行开工；本文件只描述派单，不代表任何一条已完成

## 1. 阶段判定（实测）

| 任务 | 状态 | 分支 / Commit | 说明 |
| --- | --- | --- | --- |
| W0 | completed | main / 7692663 | 3 个实测 Bug 已修 |
| W1-C | completed | feat/nf-live-ux / 96fad83 | SSE 流式轨迹、回放演播、证据流向图、全局贴图、普通话播报；566 单测 + 70 e2e 全绿 |
| W2-E | completed | feat/nf-edge-ocr-anchor / f1de212 | 端侧 OCR 懒加载、端云交叉印证、原图坐标锚定；524 单测 + 81 e2e 全绿 |
| W1-A | ready-for-agent | 待建 feat/nf-mcp-server | 无阻塞，可从 main 直接切出 |
| W1-B | ready-for-agent | 待建 feat/nf-rag-v2-security | 无阻塞，可从 main 直接切出 |
| W1-D | ready-for-agent | 待建 feat/nf-public-deploy | 无阻塞，可从 main 直接切出 |
| W2-F | ready-for-human | 独立数据与质检 | 真人读者前后测、多模型对比、Lighthouse，需人执行 |
| W3-G | pending | chore/nf-merge-and-polish | 等 W1-A / W1-B / W1-C / W1-D 合入后启动 |

**结论**：下一阶段是 W1-A、W1-B、W1-D 三条轨道并行（三者不共享任何文件），W2-F 由人并行推进数据收集，全部到位后才是 W3-G 合流。

## 2. 三条轨道的文件边界（互斥，可同时开工）

| 轨道 | 新建 | 严禁触碰 |
| --- | --- | --- |
| W1-A | mcp/protocol.ts、mcp/tools.ts、mcp/server.ts、mcp/README.md、tests/mcp-server.test.ts、config/tsconfig.mcp.json | package.json、package-lock.json、server/app.ts、web/**、server/**、shared/**（只读复用）、12 个冻结锁文件 |
| W1-B | shared/source-library-extended.ts、scripts/ingest-sources.ts、scripts/evaluate-retrieval-v2.ts、docs/evidence/national-finals-2026/04-rag-v2/**、tests/source-library-extended.test.ts、tests/prompt-injection-defense.test.ts | shared/source-library.ts、shared/source-audit.ts、shared/source-retrieval.ts、server/source-*.ts、package.json、samples/holdout-v2/** |
| W1-D | server/public-demo.ts、server/serve-prod.ts、tests/public-demo.test.ts、docs/DEPLOY-PUBLIC-DEMO.md | server/app.ts、server/index.ts、package.json、server/model-settings.ts（冻结）、package-lock.json（冻结） |

三条轨道均不修改 package.json，脚本入口统一留到 W3-G 加一行。

## 3. 共同环境注意（踩过的坑）

1. git 全局代理是坏的：http.proxy=http://127.0.0.1:17890 会让 fetch 直接失败。联网 git 操作写成 git -c http.proxy= -c https.proxy= fetch origin。npm registry 直连不通，只有 https://cdn.npmmirror.com 可达。
2. worktree 必须自带 node_modules：git worktree add 之后 cp -r ../tuzheng-main/node_modules，并 rm -rf node_modules/.vite。两棵树共享 vite 依赖缓存会让模块图混进另一棵树绝对路径，表现为「代码明明对、某些视口偶发找不到元素」。
3. 单跑测试要带配置：npx vitest run --config config/vitest.config.ts tests/xxx.test.ts。仓库根目录没有 vitest 配置，不带 --config 找不到。
4. 端口：npm run dev 先跑 scripts/check-ports.ts，API（默认 3001）或网页（默认 5173）被占即 exit 1。换端口用 PORT=3201 WEB_PORT=5273 npm run dev；playwright 用 E2E_BASE_URL 复用 dev server。
5. 运行时 Node 26.8.1、ESM（type: module），相对导入必须带 .js 后缀；仓库没有装 @modelcontextprotocol/sdk。

## 4. 提示词一：W1-A（图证 MCP Server）

> 复制下面整块给执行 Agent。已按本仓库实测签名修正：Node 版本、无 MCP SDK、verify_numeric_claim 的真实调用路径、assessAxisRisk 的入参形状、mcp/** 不在既有 tsconfig 覆盖范围内。

```text
你是「图证（tuzheng）」国赛冲刺线的 W1-A 执行 Agent，负责「金点子 3：图证 MCP Server」（MCP 4% + 商业潜力 5%）。仓库根目录 D:/tuzheng-main，基线 main = 7692663。

开工前完成三件事，做完再写代码：
1. git -c http.proxy= -c https.proxy= fetch origin；确认 git log --oneline -1 main 不早于 7692663。
2. git worktree add ../tuzheng-w1a -b feat/nf-mcp-server main，然后 cp -r node_modules ../tuzheng-w1a/ 并 rm -rf ../tuzheng-w1a/node_modules/.vite。之后所有命令都在 D:/tuzheng-w1a 下执行。
3. 读 shared/source-retrieval.ts、shared/source-audit.ts、shared/source-library.ts、shared/axis-risk.ts、shared/audit.ts 确认签名，不要凭猜。

### 硬约束
1. 严禁修改 package.json、package-lock.json、server/app.ts、web/**、server/**，以及 samples/holdout-v2/manifest.json 锁定的 12 个文件。shared/** 只读复用，一个字都不改。
2. 只新建 6 个文件：mcp/protocol.ts、mcp/tools.ts、mcp/server.ts、mcp/README.md、tests/mcp-server.test.ts、config/tsconfig.mcp.json。
3. 仓库没有 @modelcontextprotocol/sdk，也不能改 package.json 去装。用 Node 标准库 + 仓库已有 zod（^3.25.76）手写 JSON-RPC 2.0 over stdio。Node 26.8.1、ESM，相对导入带 .js 后缀。
4. 0 次付费模型调用、0 次外网访问；工具只走 shared/** 的本地确定性检索与规则引擎。

### 实现要求

#### mcp/protocol.ts（传输与分发）
- 同时支持两种 stdio 封装：NDJSON（每行一条 JSON-RPC，MCP 主流）与 Content-Length 帧（LSP 风格，兼容旧客户端）。按行读取，若行以 Content-Length: 开头则切帧模式读 header 与 body。
- 方法：initialize（返回 protocolVersion、capabilities: { tools: {}, resources: {} }、serverInfo: { name: "tuzheng-mcp", version: "0.1.0" }）、notifications/initialized（无响应）、ping、tools/list、tools/call、resources/list、resources/read。
- 未知方法回 -32601；参数过不了 zod 回 -32602；工具体业务失败回成功响应里带 { isError: true, content: [{ type: "text", text: <中文原因> }] }，不要拿 JSON-RPC 错误码冒充业务失败。
- 调试日志只写 process.stderr；process.stdout 只允许出现 JSON-RPC 帧。

#### mcp/tools.ts（三个工具 + 一个资源）
实测签名，按此实现：
- searchSourceLibraryForAudit(query: SourceQuery, library?: readonly SourceDocument[], limit?: number): ParagraphHit[]（shared/source-retrieval.ts:305）
- paragraphOf(hit: SourceHit): ParagraphSelection | null（:323）
- auditClaimsAgainstSources(input: SourceAuditInput): SourceAuditOutcome（shared/source-audit.ts:1134）；SourceAuditInput = { claims: SourceClaim[]; citations: ModelCitation[]; hits: SourceHit[]; noApplicableSourceReason?: string | null; caption?: string | null; periodNotes?: readonly (string | null)[]; supplements?: readonly (ClaimSupplementInfo | null)[]; imageClaimsContext?: readonly SourceClaim[] }
- claimQueryOf(claim: Pick<SourceClaim, "metric" | "period" | "scope">): SourceQuery（:548）、validateCitations(citations, hits)（:514）、compareValues(...)（:1335）
- assessAxisRisk(axis: AxisObservation | null, values: [number, number], overrideMin?: number | null): AxisRiskAssessment（shared/axis-risk.ts:25）。第一个参数是 AxisObservation 对象而非轴最小/最大裸数字，先去 shared/audit.ts 看字段。
- 语料：SOURCE_LIBRARY、findSourceDocument(id)、sourceFingerprint(input)、fnv1a64(input)、verifySourceLibrary()（shared/source-library.ts）

工具 1 search_official_sources
- 入参 zod：metric(string|null)、period(string|null)、scope(string|null)、terms(string[] 可选)、limit(number 1..10 默认 5)。
- 走 searchSourceLibraryForAudit，每条返回标题、发布机构、发布日期、URL、适用性（applicableForValue / applicableForTerm / mismatchFields）、命中段落（paragraphOf 的段落定位）、内容指纹。一条没命中就明确说「没有可用来源」，不凑数。

工具 2 verify_numeric_claim
- 入参：claimText、metric、period、scope、value(number|null)、basis("year-on-year"|"month-on-month"|null)、kind("direct"|"inference"|"opinion" 默认 "direct")。
- 真实调用路径（关键）：①用入参构造 SourceClaim；②searchSourceLibraryForAudit(claimQueryOf(claim)) 取命中；③命中为空则返回「无适用来源」并停止结论，绝不编造一致；④有命中则把 applicableForValue 的第一条命中构成 role: "value-basis" 的 ModelCitation，连同 claims: [claim]、hits、caption: null 传给 auditClaimsAgainstSources，取 conclusions[0]；⑤输出一致 / 不一致 / 推断依据不足 / 无适用来源待核对，附差值、可核查原文引用与命中段落定位。
- 自测用例（必须进单测）：「2025年12月环比上涨0.8%」要检出与官方 0.2% 矛盾；库外指标「核心CPI」要返回无适用来源而不是「一致」。

工具 3 check_axis_distortion
- 入参：firstValue、secondValue、axisMin(number|null)、axisMax(number|null 可选)、unit(string|null 可选)。
- 用入参拼 AxisObservation 与本工具自己的 [firstValue, secondValue]，调 assessAxisRisk(axis, values, axisMin)。返回 fromZeroRatio、onAxisRatio、level（ok / misleading-risk / needs-confirmation）与白话 summary、reasons。
- 自测：95 起步的截断纵轴、柱值 98 与 100，必须给 misleading-risk。

资源 tuzheng://library/manifest
- resources/list 列出它（带 name、mimeType）；resources/read 返回 SOURCE_LIBRARY 全量元数据摘要 + 官方链接 + 发布日期 + 修订链关系 + fnv1a64 指纹的 JSON 字符串。

#### mcp/server.ts 与 mcp/README.md
- mcp/server.ts：CLI 入口，npx tsx mcp/server.ts 即启 stdio 服务，启动信息写 stderr。
- mcp/README.md：Cherry Studio、Cursor（.cursor/mcp.json）、MCP Inspector（npx @modelcontextprotocol/inspector npx tsx mcp/server.ts）三份完整配置片段，加一段 1 分钟演示脚本（initialize → tools/list → tools/call 查 2025-12 CPI）。README 里的命令必须亲手跑通，没跑通的写法不许写进去。

#### config/tsconfig.mcp.json（新建，不改任何既有配置）
- config/tsconfig.server.json 的 include 只覆盖 server/**、shared/**、scripts/**、tests/**，不含 mcp/**，所以 npm run typecheck 查不到你的代码。新建这份补上。
- extends "./tsconfig.base.json"，compilerOptions 覆盖 module: "NodeNext"、moduleResolution: "NodeNext"、lib: ["ES2022"]、types: ["node"]、tsBuildInfoFile: "../.cache/typescript/tsconfig.mcp.tsbuildinfo"；include: ["../mcp/**/*.ts", "../shared/**/*.ts"]。
- base 里是 module: ESNext + moduleResolution: Bundler，与 Node 实际运行方式不符，必须在这里覆盖成 NodeNext。

#### tests/mcp-server.test.ts
覆盖 5 条 + 1 条端到端：
1. initialize → tools/list 返回 3 个工具、resources/list 返回 manifest；
2. search_official_sources 查 2025-12 CPI，返回带段落定位与官方 URL；
3. verify_numeric_claim 验「2025年12月环比上涨0.8%」精准检出与 0.2% 矛盾；「核心CPI」返回无适用来源；
4. check_axis_distortion 对 95 起步、98 vs 100 给 misleading-risk；
5. resources/read 读 manifest 返回合法 JSON 且含指纹；
6. 端到端：spawn(process.execPath, ["--import", "tsx", "mcp/server.ts"]) 走一次真实握手，断言 stdout 每行都是合法 JSON-RPC、stderr 不混入 stdout。子进程测试设超时并在退出时 kill，不留孤儿进程。

### 验收命令（逐条实跑，输出贴进提交报告）
- npx tsc --noEmit -p config/tsconfig.mcp.json → 0 错
- npx tsc --noEmit -p config/tsconfig.server.json → 0 错（tests/mcp-server.test.ts 在这份配置覆盖范围内）
- npx vitest run --config config/vitest.config.ts tests/mcp-server.test.ts → 全绿
- npm test → 全绿，总数比 566 多你新增的用例数
- npm run docs:check → 0 缺失（README 的相对链接必须真实存在）
- npm run build → 通过
- git diff --name-only 只允许出现 mcp/**、tests/mcp-server.test.ts、config/tsconfig.mcp.json
- 冒烟：printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}' | npx tsx mcp/server.ts 能回一帧合法 JSON；跑完确认无残留进程。

### 收尾
1. 本分支中文提交（feat(mcp): ...）。
2. 回写 .scratch/national-finals-upgrade/TODO.md：W1-A 行 Status 改 completed，第 5 节执行记录表填日期、分支/Commit SHA、实测门禁、0 次模型调用说明；单独一次 docs 提交。
3. 汇报写明：三个工具的输入输出样例、README 配置是否亲手验证、留给 W3-G 的接线事项（package.json 补 "mcp:start": "tsx mcp/server.ts"）。
```

## 5. 提示词二：W1-B（RAG 2.0：入库护栏 + 扩展语料 + 注入攻防）

> 复制下面整块给执行 Agent。原文见 [W1-B-rag-v2-security.md](./W1-B-rag-v2-security.md)，这版补了实测导出签名与验收细节。

```text
你是「图证（tuzheng）」国赛冲刺线的 W1-B 执行 Agent，负责「金点子 4：RAG 2.0 与 Prompt 注入攻防」（RAG 6% + AI 安全 4% + 方案创新 8%）。仓库根目录 D:/tuzheng-main，基线 main = 7692663。

开工前：
1. git -c http.proxy= -c https.proxy= fetch origin；确认 main 不早于 7692663。
2. git worktree add ../tuzheng-w1b -b feat/nf-rag-v2-security main，cp -r node_modules ../tuzheng-w1b/，rm -rf ../tuzheng-w1b/node_modules/.vite。之后在 D:/tuzheng-w1b 下干活。
3. 读 shared/source-library.ts（SourceDocument、SourceMeasure、sourceFingerprint、verifySourceLibrary、SOURCE_LIBRARY）与 shared/source-retrieval.ts（searchSourceLibraryHybrid(query, library?, limit?)、searchSourceLibraryForAudit）确认签名。

### 硬约束
1. 严禁修改 shared/source-library.ts、shared/source-audit.ts、shared/source-retrieval.ts、server/source-investigation.ts、server/source-prompt.ts、server/source-tools.ts、package.json、package-lock.json，以及 samples/holdout-v2/** 全部锁定文件。
2. 只新建：shared/source-library-extended.ts、scripts/ingest-sources.ts、scripts/evaluate-retrieval-v2.ts、docs/evidence/national-finals-2026/04-rag-v2/**、tests/source-library-extended.test.ts、tests/prompt-injection-defense.test.ts。
3. 0 次真实外部 HTTP、0 次付费模型调用。模型抽取步骤走「可插拔适配器接口 + 离线结构化样例输入」，把护栏本身当成被测对象。
4. 扩展语料不得虚构网址或统计数字：每条都必须能被 verifySourceLibrary 全部规则通过，并在文档里写清来源边界。

### 核心任务

#### 1. 入库防幻觉流水线（scripts/ingest-sources.ts）
导出 verifyIngestedCandidate(rawArticleText, candidateDoc) 与 ingestDocuments(...)，三道护栏：
- 护栏 1 原文子串强制：candidateDoc.excerpt 与每条 measure.excerpt 去空白后必须是 rawArticleText 的逐字子串。LLM 改写一律拦下。
- 护栏 2 数值锚定强制：每条 measure.value 必须真的出现在对应 measure.excerpt 里，防张冠李戴。
- 护栏 3 来源安全：url 必须 https://、publishedAt 必须 YYYY-MM-DD、自动写入 sourceFingerprint 指纹。
- 输出通过的条目为标准 SourceDocument[]，并输出被拦截样例的统计报告（哪条护栏拦下、原因）。
- CLI：npx tsx scripts/ingest-sources.ts --verify-extended 对扩展库全量校验，0 错误退出。

#### 2. 扩展官方语料（shared/source-library-extended.ts）
- 30–50 份国家统计局公开公报口径的条目，字段与 SourceDocument 完全一致，通过 verifySourceLibrary(extended) 全规则校验。
- 与冻结的 SOURCE_LIBRARY 物理隔离：导出 SOURCE_LIBRARY_EXTENDED 与合并函数，不改 shared/source-library.ts。挂载到检索走开关，由 W3-G 决定默认值。

#### 3. 检索消融（scripts/evaluate-retrieval-v2.ts）
- 扩展题集上跑三臂/四臂对照（legacy / hybrid / hybrid+扩展 / hybrid+扩展+护栏），输出固定输入输出的离线结果到 docs/evidence/national-finals-2026/04-rag-v2/。
- 数字必须来自脚本实跑，不得手填。

#### 4. Prompt 注入攻防（tests/prompt-injection-defense.test.ts）
- 至少 4 组攻击样例：伪造工具返回、要求忽略来源边界、把库外指标包装成库内、诱导编造 URL/数字。
- 断言系统提示与工具循环的既有防线能挡住（例如引用校验拒绝、无适用来源时不产结论）。只加测试，不改 server/source-prompt.ts 与 server/source-tools.ts；若发现真漏洞，写进汇报交给 W3-G，不要自己动冻结文件。

### 验收命令
- npx tsc --noEmit -p config/tsconfig.server.json → 0 错
- npx vitest run --config config/vitest.config.ts tests/source-library-extended.test.ts tests/prompt-injection-defense.test.ts → 全绿
- npx tsx scripts/ingest-sources.ts --verify-extended → 0 错误
- npx tsx scripts/evaluate-retrieval-v2.ts → 跑通并落盘结果文件
- npm test → 全绿
- npm run docs:check → 0 缺失
- git diff --name-only 只允许出现上面 6 类新路径

### 收尾
1. 中文提交（feat(rag): ...）。
2. 回写 .scratch/national-finals-upgrade/TODO.md 的 W1-B 行与第 5 节执行记录表（日期、分支/Commit SHA、实测门禁、0 次模型调用）。
3. 汇报写明：扩展语料条数、四臂对照的实际数字、被护栏拦下的样例数、留给 W3-G 的挂载开关说明。
```

## 6. 提示词三：W1-D（公网演示托管 + 限流与自降级）

> 复制下面整块给执行 Agent。原文见 [W1-D-public-deploy.md](./W1-D-public-deploy.md)，这版补了实测路由表与 createApp 的挂载顺序。

```text
你是「图证（tuzheng）」国赛冲刺线的 W1-D 执行 Agent，负责「金点子 5：公网在线演示托管 + 限流与额度自降级」（官网唯一加分项 + 实用性 10%）。仓库根目录 D:/tuzheng-main，基线 main = 7692663。

开工前：
1. git -c http.proxy= -c https.proxy= fetch origin；确认 main 不早于 7692663。
2. git worktree add ../tuzheng-w1d -b feat/nf-public-deploy main，cp -r node_modules ../tuzheng-w1d/，rm -rf ../tuzheng-w1d/node_modules/.vite。之后在 D:/tuzheng-w1d 下干活。
3. 读 server/app.ts（export function createApp(options: AppOptions = {}): Express，:188）、server/index.ts（server.on("listening" | "error") 的启动模式）、shared/ports.ts、shared/source-replay.ts（SOURCE_REPLAYS 的 id）。

### 硬约束
1. 严禁修改 server/app.ts、server/index.ts、package.json、package-lock.json、server/model-settings.ts（冻结）以及 samples/holdout-v2/manifest.json 锁定的 12 个文件。
2. 只新建：server/public-demo.ts、server/serve-prod.ts、tests/public-demo.test.ts、docs/DEPLOY-PUBLIC-DEMO.md。
3. 密钥铁律：公网必须 MODEL_CONFIG_SOURCE=env 只读；若检测到公网绑定（HOST 非回环）却没设该变量，启动时明确警告或拒绝；任何密钥不得回传页面、写进 /api/health、打印到 stdout/stderr。
4. 0 次真实模型调用、0 次外网请求。限流/配额/回退全部用 supertest + 内存伪造时钟与计数器验证。

### 需要保护的路由（server/app.ts 实测，行号供参考）
高成本模型接口（要限流 + 配额）：
- POST /api/audit/image（:316）
- POST /api/source-audit/investigate（:429）
- POST /api/source-audit/resume（:493）
- POST /api/source-audit/investigate/stream（W1-C 已实现在 server/source-stream.ts，尚未在 app.ts 接线，W3-G 会补一行 registerSourceStreamRoute —— 你的名单里先写上它）

只读/确定性路由（绝不拦截）：
- GET /api/settings（:214）、POST /api/settings/test-connection（:237，这条会打模型，要不要限流先想清楚再决定，并在文档里写理由）
- GET /api/samples（:274）、POST /api/audit/sample（:285）、POST /api/audit/check（:304）
- GET /api/source-audit/library（:398）、GET /api/source-audit/sample（:408）、GET /api/source-audit/replays（:413）、GET /api/source-audit/replay（:417）

### 实现要求

#### server/public-demo.ts
- createDemoRateLimiter(options)：按客户端 IP 做滑动窗口限流（默认每 IP 每 10 分钟 12 次）。IP 默认取 request.socket.remoteAddress；只有显式 TRUST_PROXY=true 才取 X-Forwarded-For 首段（防伪造头绕过）。超限回 429 + { error: { code: "RATE_LIMIT_EXCEEDED", message: "..." } } + Retry-After 秒数头。
- createDailyQuotaGuard(options)：内存统计当日（Asia/Shanghai 日界）全站模型调用次数，PUBLIC_DEMO_DAILY_QUOTA 默认 120，0 表示纯静态演示（只留回放与图内确定性计算）。耗尽时拦截模型接口，回 429：{ error: { code: "DEMO_QUOTA_EXCEEDED", message: "今日公网在线体验额度已用完，系统已为您保留免费的历史真实核验回放与图内确定性核验。", fallbackReplayId: "product-live-2026-10-13" } }。
- mountStaticClient(app, distClientDir)：/assets/* 强缓存 public, max-age=31536000, immutable；index.html 用 no-cache；所有非 /api/* 的 GET 做 SPA History 回退到 index.html（评委直接刷新 /source-audit、/audit 不能 404）。/api/* 的未知路径必须继续走 API 404，不能被回退吞成 HTML。
- registerHealthEndpoint(app, statusProvider)：GET /api/health 回 { ok: true, mode: "public-demo" | "local", retrieval: "hybrid" | "legacy", quotaRemaining: number | null, replayAvailable: true }。字段白名单写死，别顺手把 options 整个序列化出去。

#### server/serve-prod.ts
挂载顺序固定：/api/health → （PUBLIC_DEMO_MODE=true 时）限流 + 配额中间件 → createApp() → mountStaticClient(app, path.resolve("dist/client"))。健康检查必须排在限流之前，否则公网探活会被 429 打死。
环境变量：HOST（默认 127.0.0.1，容器传 0.0.0.0）、PORT（默认 3001）、PUBLIC_DEMO_MODE、PUBLIC_DEMO_DAILY_QUOTA、TRUST_PROXY、MODEL_CONFIG_SOURCE。
启动日志沿用 server/index.ts 的 server.on("listening" | "error") 模式，别写进 listen 回调。

#### tests/public-demo.test.ts
1. 临时目录造假 dist/client/index.html 与 dist/client/assets/app.abcdef.js：验证 /assets/* 带 immutable、/source-audit 刷新回 index.html、GET /api/missing 仍是 JSON 404。
2. IP 限流超阈值回 429 RATE_LIMIT_EXCEEDED，且带 Retry-After。
3. 配额耗尽后 /api/source-audit/investigate 回 DEMO_QUOTA_EXCEEDED + fallbackReplayId，而 /api/source-audit/replay、/api/audit/check、/api/health 仍 200。
4. /api/health 响应体不含 apiKey、sk-、环境变量名等敏感串（用整体字符串断言，别只挑一个字段）。
5. TRUST_PROXY 未开时伪造 X-Forwarded-For 不能绕过限流。

#### docs/DEPLOY-PUBLIC-DEMO.md
- 一键构建与启动：npm run build && MODEL_CONFIG_SOURCE=env PUBLIC_DEMO_MODE=true HOST=0.0.0.0 npx tsx server/serve-prod.ts
- Nginx / Caddy 模板，必须标注 proxy_buffering off; 与 X-Accel-Buffering: no（SSE 实时轨迹不能被缓冲）
- 国内主机 ICP 备案周期与免备案兜底、Lighthouse 90+ 的操作步骤
- 文档里的每条命令都要是你跑通过的；跑不了的标注「未验证」并说明原因

### 验收命令
- npm run typecheck → 0 错
- npx vitest run --config config/vitest.config.ts tests/public-demo.test.ts → 全绿
- npm test → 全绿
- npm run build → 通过
- npm run docs:check → 0 缺失
- 冒烟：node dist/server/serve-prod.js（或 npx tsx server/serve-prod.ts）起来后 curl -s localhost:3001/api/health 与 curl -sI localhost:3001/source-audit 都回 200，然后立刻关进程。确认没有残留 node 进程、0 次模型调用。
- git diff --name-only 只允许出现 4 个新文件

### 收尾
1. 中文提交（feat(deploy): ...）。
2. 回写 .scratch/national-finals-upgrade/TODO.md 的 W1-D 行与第 5 节执行记录表。
3. 汇报写明：限流/配额的实测数值、/api/health 的完整响应体、留给 W3-G 的接线事项（package.json 补 "start:prod": "node dist/server/serve-prod.js"，并确认 config/tsconfig.server.build.json 已覆盖 server/*.ts）。
```

## 7. 合流顺序与 W3-G 门槛

合流顺序（任务板第 3 节）：W1-A → W1-B → W1-D → W1-C → W2-E → W3-G。

W3-G 开工前必须同时满足：
- 上述五个分支都已 completed 并合入 main；
- server/app.ts 补上 registerSourceStreamRoute(app, ...) 一行（W1-C 已实现，本分支不接线）；
- package.json 补 mcp:start 与 start:prod 两个脚本；
- git merge-tree --write-tree 预演无冲突。

### 已经实测、交给 W3-G 的两条事实（别再重复踩）
1. 流式端点接线契约：端点必须回 Content-Type: text/event-stream，终帧为 {"type":"final","at":<ms>,"investigation":{...}}。前端 web/pages/SourceAuditPage.vue 见到 404、非 text/event-stream 或零事件都会静默回退到一次性 POST /api/source-audit/investigate，所以接错不会报错、只会悄悄变慢。
2. 预算条终值：server/source-investigation.ts:492 在工具执行后立刻查预算、早于 :521 的 continue，真实循环中第 6 次预算那批结果不回流驱动器，路由层可观测的 tool-result.used 最多到 5。前端在 final 事件里取 investigation.toolCallsUsed 补齐到 6/6；中途取消或出错（无 final）会停在 5/6。属冻结文件范围，W3-G 若要让流式轨迹自己走到 6/6，得单独评估改动风险，不要顺手改。
