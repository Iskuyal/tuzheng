import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, test } from "vitest";

test("源码包无需 Git 也能检查文档，忽略依赖并报告失效链接", () => {
  const cwd = mkdtempSync(join(tmpdir(), "tuzheng-docs-"));
  const check = () => spawnSync(process.execPath, [resolve("scripts/check-docs.mjs")], {
    cwd, encoding: "utf8", env: { ...process.env, PATH: "" },
  });
  try {
    for (const dir of ["docs", ".scratch", "node_modules", "dist"]) mkdirSync(join(cwd, dir));
    writeFileSync(join(cwd, ".scratch/spec.md"), "[说明](../docs/index.html)");
    writeFileSync(join(cwd, "docs/index.html"), '<a href="../.scratch/spec.md">规格</a>');
    for (const dir of ["node_modules", "dist"]) writeFileSync(join(cwd, dir, "README.md"), "[无关](missing)");
    const ok = check();
    expect(ok.status).toBe(0);
    expect(ok.stdout).toContain("2 份文档，2 条本地链接，0 缺失");
    writeFileSync(join(cwd, "docs/index.html"), '<img src="missing.png">');
    const broken = check();
    expect(broken.status).toBe(1);
    expect(broken.stderr).toContain("docs/index.html: missing.png");
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
