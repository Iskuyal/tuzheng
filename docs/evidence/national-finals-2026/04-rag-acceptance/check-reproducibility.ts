/**
 * RAG 验收：把「同提交重跑」与「冻结产物」的差异算成可复核的字段路径清单。
 *
 * 只读：读取本目录的原始重跑输出与 04-rag／04-rag-v2 的冻结产物，写出 reproducibility.json。
 * 不联网、不调用模型、不改写任何冻结文件；重跑命令写在 README.md，原始输出随目录一起入库。
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const HERE = "docs/evidence/national-finals-2026/04-rag-acceptance";
const V1 = "docs/evidence/national-finals-2026/04-rag";
const V2 = "docs/evidence/national-finals-2026/04-rag-v2";

const sha = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");
const shaBytes = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const read = (path: string) => readFileSync(path, "utf8");

/** 逐字段比较，返回叶子差异路径（数组下标写成 [i]），不做模糊匹配。 */
function diffPaths(a: unknown, b: unknown, path = "$"): string[] {
  if (a === b) return [];
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return [path];
  if (Array.isArray(a) !== Array.isArray(b)) return [path];
  const aObj = a as Record<string, unknown>;
  const bObj = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(aObj), ...Object.keys(bObj)]);
  const out: string[] = [];
  for (const key of [...keys].sort()) {
    const next = Array.isArray(a) ? path + "[" + key + "]" : path + "." + key;
    const inA = key in aObj;
    const inB = key in bObj;
    if (!inA || !inB) { out.push(next); continue; }
    out.push(...diffPaths(aObj[key], bObj[key], next));
  }
  return out;
}

const casesSha256 = (path: string) => {
  const bytes = readFileSync(path);
  const text = bytes.toString("utf8");
  const parsed = JSON.parse(text);
  return {
    rawBytes: shaBytes(bytes),
    rawBytesLength: bytes.length,
    crlfCount: (text.match(/\r\n/g) ?? []).length,
    lfNormalized: sha(text.replace(/\r\n/g, "\n")),
    lfNormalizedLength: Buffer.byteLength(text.replace(/\r\n/g, "\n"), "utf8"),
    stringifyAll: sha(JSON.stringify(parsed)),
    stringifyCases: sha(JSON.stringify(parsed.cases ?? parsed)),
    caseCount: (parsed.cases ?? parsed).length,
  };
};

const v1FrozenText = read(V1 + "/retrieval-comparison.json");
const v2FrozenText = read(V2 + "/retrieval-comparison-v2.json");
const v1Frozen = JSON.parse(v1FrozenText);
const v2Frozen = JSON.parse(v2FrozenText);

const v1A = read(HERE + "/rerun-v1-a.json");
const v1B = read(HERE + "/rerun-v1-b.json");
const v1Run = JSON.parse(v1A);
const v2A = read(HERE + "/rerun-v2-artifact-a.json");
const v2B = read(HERE + "/rerun-v2-artifact-b.json");

/** 只比较三臂计数，分数漂移单独列，避免把「指标可复现」说成「字节可复现」。 */
const armCounts = (arm: any) => {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(arm)) if (key !== "cases") out[key] = value;
  return out;
};
/** 只比三臂的聚合计数；hits.score 属于逐题明细，单独由 scoreDriftPaths 呈现。 */
const summaryCounts = (report: any) => ({
  noRetrieval: armCounts(report.summary.noRetrieval),
  legacy: armCounts(report.summary.legacy),
  hybrid: armCounts(report.summary.hybrid),
});

const v1Diff = diffPaths(v1Frozen, v1Run);
const v2Diff = diffPaths(v2Frozen, JSON.parse(v2A));
const scorePaths = (paths: string[]) => paths.filter((path) => path.endsWith(".score"));

const report = {
  schema: "tuzheng.rag-acceptance-reproducibility.v1",
  generatedBy: HERE + "/check-reproducibility.ts",
  modelCalls: 0,
  execution: "offline: 固定题库＋固定资料库＋本地快照，无网络、无模型调用",
  frozen: {
    v1Comparison: { path: V1 + "/retrieval-comparison.json", sha256: sha(v1FrozenText), bytes: Buffer.byteLength(v1FrozenText, "utf8") },
    v2Comparison: { path: V2 + "/retrieval-comparison-v2.json", sha256: sha(v2FrozenText), bytes: Buffer.byteLength(v2FrozenText, "utf8") },
  },
  reruns: {
    v1: {
      command: "npx tsx scripts/evaluate-retrieval.ts",
      kind: "stdout",
      files: [
        { path: HERE + "/rerun-v1-a.json", sha256: sha(v1A), bytes: Buffer.byteLength(v1A, "utf8") },
        { path: HERE + "/rerun-v1-b.json", sha256: sha(v1B), bytes: Buffer.byteLength(v1B, "utf8") },
      ],
      twoRunsIdentical: sha(v1A) === sha(v1B),
    },
    v2: {
      command: "npx tsx scripts/evaluate-retrieval-v2.ts",
      kind: "written-artifact",
      files: [
        { path: HERE + "/rerun-v2-artifact-a.json", sha256: sha(v2A), bytes: Buffer.byteLength(v2A, "utf8") },
        { path: HERE + "/rerun-v2-artifact-b.json", sha256: sha(v2B), bytes: Buffer.byteLength(v2B, "utf8") },
      ],
      twoRunsIdentical: sha(v2A) === sha(v2B),
    },
  },
  comparison: {
    v1: {
      frozenVsRerunDiffPaths: v1Diff,
      diffCount: v1Diff.length,
      scoreDriftPaths: scorePaths(v1Diff),
      scoreDriftCount: scorePaths(v1Diff).length,
      summaryCountsIdentical: JSON.stringify(summaryCounts(v1Frozen)) === JSON.stringify(summaryCounts(v1Run)),
      artifactByteIdentical: false,
      reason: "冻结产物生成于 08a1889；7692663「修复混合检索余弦归一化」既不在 08a1889 也不在初版复验用的 8728cbb 里，所以 hybrid 的命中分数按新归一化重算。",
    },
    v2: {
      frozenVsRerunDiffPaths: v2Diff,
      diffCount: v2Diff.length,
      scoreDriftPaths: scorePaths(v2Diff),
      scoreDriftCount: scorePaths(v2Diff).length,
      summaryCountsIdentical: JSON.stringify(summaryCounts(v2Frozen)) === JSON.stringify(summaryCounts(JSON.parse(v2A))),
      artifactByteIdentical: sha(v2A) === sha(v2FrozenText),
    },
  },
  casesSha256: {
    v1: { path: V1 + "/retrieval-cases.json", ...casesSha256(V1 + "/retrieval-cases.json") },
    v2: { path: V2 + "/cases-v2.json", ...casesSha256(V2 + "/cases-v2.json") },
  },
  librarySha256: {
    base: v1Frozen.inputs.librarySha256,
    extended: v2Frozen.inputs.librarySha256,
    v1ArtifactCases: v1Frozen.inputs.casesSha256,
    v2ArtifactCases: v2Frozen.inputs.casesSha256,
  },
  note: "casesSha256 三种口径并列：rawBytes 是磁盘原始字节（core.autocrlf=true 检出为 CRLF），lfNormalized 等同 git blob 的哈希，stringify* 是 JSON 规范化后的哈希。评测脚本用 rawBytes，所以产物 inputs.casesSha256 记的是 rawBytes 值。",
};

writeFileSync(HERE + "/reproducibility.json", JSON.stringify(report, null, 2) + "\n", "utf8");
console.log("diffCount v1=" + report.comparison.v1.diffCount + " scoreDrift=" + report.comparison.v1.scoreDriftCount);
console.log("diffCount v2=" + report.comparison.v2.diffCount + " byteIdentical=" + report.comparison.v2.artifactByteIdentical);
console.log("v1 twoRunsIdentical=" + report.reruns.v1.twoRunsIdentical + " v2 twoRunsIdentical=" + report.reruns.v2.twoRunsIdentical);
