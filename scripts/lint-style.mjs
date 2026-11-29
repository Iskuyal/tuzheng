#!/usr/bin/env node
/**
 * 零依赖风格门禁：仓库当前没有 ESLint/Prettier（W2-F 尚未交付），
 * 因此这里只检查「不用装包也能确定判错」的几类问题，作为 commit 前的兜底。
 * 有 ESLint 之后把这条脚本换成 eslint 即可，其余 npm 脚本无需改动。
 *
 * 换行不检查：本仓库索引是 LF，工作区因 core.autocrlf=true 检出为 CRLF，
 * 且 `.gitattributes` 有意不强制 eol（冻结哈希按字节计算）。查 CRLF 会全量误报。
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const ROOTS = ["server", "shared", "web", "tests", "scripts", "mcp", "e2e"];
const EXTENSIONS = new Set([".ts", ".mjs", ".vue", ".css"]);
const SKIP_DIRS = new Set(["node_modules", "dist", ".cache", ".git", "test-results"]);

/** 每条规则都给出可操作的位置，不做模糊的“风格建议”。 */
const RULES = [
  {
    id: "trailing-whitespace",
    test: (line) => /[ \t]+$/.test(line),
    message: "行尾有多余空白",
  },
  {
    id: "tab-indent",
    test: (line) => /^\t/.test(line),
    message: "使用 2 空格缩进，不要用制表符",
  },
  {
    id: "todo-marker",
    test: (line) => /\b(TODO|FIXME|XXX)\b/.test(line),
    message: "未完成的标记不能留在提交里",
  },
];

async function* walk(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (EXTENSIONS.has(path.extname(entry.name))) yield full;
  }
}

const problems = [];
for (const root of ROOTS) {
  for await (const file of walk(root)) {
    const text = await readFile(file, "utf8");
    const lines = text.split("\n");
    lines.forEach((line, index) => {
      for (const rule of RULES) {
        if (!rule.test(line)) continue;
        // 本脚本自身的规则表里会出现这些字面量，跳过它自己。
        if (file === path.join("scripts", "lint-style.mjs")) return;
        problems.push({ file, line: index + 1, id: rule.id, message: rule.message });
      }
    });
  }
}

if (problems.length === 0) {
  console.log("风格门禁通过：0 处问题。");
  process.exit(0);
}

for (const problem of problems.slice(0, 50)) {
  console.error(`${problem.file}:${problem.line}  [${problem.id}] ${problem.message}`);
}
if (problems.length > 50) console.error(`……另有 ${problems.length - 50} 处同类问题。`);
console.error(`风格门禁失败：${problems.length} 处问题。`);
process.exit(1);
