import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

// 检查已跟踪与新建文档的本地链接；不把文件存在当作网络可达或内容已验收。
// git archive 不含仓库元数据。只遍历源码，不跟随链接或读取安装、构建产物。
const generated = new Set([".git", "node_modules", ".cache", "dist", "dist-server", "coverage",
  "outputs", "test-results", "playwright-report", "blob-report"]);
function* archiveFiles(prefix = "") {
  for (const entry of readdirSync(prefix || ".", { withFileTypes: true })) {
    const file = prefix + entry.name;
    if (entry.isFile()) yield file;
    else if (entry.isDirectory() && !generated.has(entry.name)) yield* archiveFiles(file + "/");
  }
}
const paths = existsSync(".git")
  ? execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], {
    encoding: "utf8",
  }).split("\0")
  : [...archiveFiles()];
const files = paths.filter((file) => (/\.md$/.test(file) || file.startsWith("docs/") && file.endsWith(".html")) && existsSync(file));
const missing = [];
let checked = 0;
for (const file of files) {
  const source = readFileSync(file, "utf8").replace(/```[^\n]*\n[\s\S]*?```/g, "");
  const links = file.endsWith(".md")
    ? [...source.matchAll(/!?\[[^\]\n]*\]\((<[^>]+>|[^\s)]+)(?:\s+"[^"]*")?\)/g)].map((match) => match[1].replace(/^<|>$/g, ""))
    : [...source.matchAll(/(?:href|src)="([^"]+)"/g)].map((match) => match[1]);
  for (const link of links) {
    if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(link)) continue;
    const pathname = decodeURIComponent(link.split(/[?#]/)[0]);
    if (!pathname) continue;
    checked += 1;
    if (!existsSync(resolve(dirname(file), pathname))) missing.push(`${file}: ${link}`);
  }
}
if (missing.length) {
  console.error(`本地文档链接缺失 ${missing.length} 处：\n${missing.join("\n")}`);
  process.exitCode = 1;
} else {
  console.log(`${files.length} 份文档，${checked} 条本地链接，0 缺失（不检查网络与锚点）。`);
}
