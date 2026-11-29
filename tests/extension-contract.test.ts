import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

/**
 * 扩展契约测试：只读文件、只比对文本与结构，不启动浏览器、不联网。
 *
 * 这里守住三条容易悄悄破掉的约定：
 * 1. manifest 的最小权限集合——多一个 <all_urls> 或多一个泛域名 host 都是隐私回退。
 * 2. background.js 与 content.js 的消息名必须逐字相同，否则右键点了没反应还不报错。
 * 3. 服务端每个错误码都有中文文案，且 400/415/502/503/504 全覆盖，不允许静默失败。
 */

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, "..");
const EXTENSION_DIR = resolve(REPO_ROOT, "extension");

function readExtensionFile(name: string): string {
  return readFileSync(resolve(EXTENSION_DIR, name), "utf8");
}

/** 取两个标记之间的文本块；标记缺失时返回空串，让断言给出可读的失败原因。 */
function section(source: string, name: string): string {
  const start = source.indexOf("<tuzheng-contract:" + name + ">");
  const end = source.indexOf("</tuzheng-contract:" + name + ">");
  if (start < 0 || end < 0 || end <= start) return "";
  return source.slice(start, end);
}

interface ManifestShape {
  manifest_version: number;
  name: string;
  version: string;
  permissions: string[];
  host_permissions: string[];
  background: { service_worker: string };
  content_scripts: { matches: string[]; js: string[]; run_at?: string }[];
}

const manifest = JSON.parse(readExtensionFile("manifest.json")) as ManifestShape;
const background = readExtensionFile("background.js");
const content = readExtensionFile("content.js");

describe("扩展清单契约", () => {
  it("是 Manifest V3，service worker 指向真实存在的背景脚本", () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.background.service_worker).toBe("background.js");
    expect(existsSync(resolve(EXTENSION_DIR, manifest.background.service_worker))).toBe(true);
    expect(existsSync(resolve(EXTENSION_DIR, "content.js"))).toBe(true);
  });

  it("权限是精确的四项集合，不多不少", () => {
    expect([...manifest.permissions].sort()).toEqual([
      "activeTab",
      "contextMenus",
      "scripting",
      "storage",
    ]);
  });

  it("host 权限只限本机两个端口，不含泛域名", () => {
    expect(manifest.host_permissions.length).toBeGreaterThan(0);
    for (const host of manifest.host_permissions) {
      expect(host).not.toContain("*://");
      expect(host.startsWith("http://127.0.0.1:")).toBe(true);
    }
    // 关键的隐私回归：绝不能整个 <all_urls> 或任意 https 站点都进 host_permissions。
    expect(manifest.host_permissions).not.toContain("<all_urls>");
    const hosts = manifest.host_permissions.join(" ");
    expect(hosts).not.toContain("*://*");
    expect(hosts).not.toContain("https://");
  });

  it("content script 只在所有页面注入唯一一个脚本，且不注入子框架", () => {
    expect(manifest.content_scripts).toHaveLength(1);
    expect(manifest.content_scripts[0]?.matches).toEqual(["<all_urls>"]);
    expect(manifest.content_scripts[0]?.js).toEqual(["content.js"]);
  });
});

describe("消息名常量一致性", () => {
  const backgroundMessages = section(background, "messages");
  const contentMessages = section(content, "messages");

  it("两端都声明了消息块", () => {
    expect(backgroundMessages.length).toBeGreaterThan(0);
    expect(contentMessages.length).toBeGreaterThan(0);
  });

  it("两端消息名逐字相同", () => {
    const normalize = (block: string): string[] =>
      [...block.matchAll(/([A-Za-z]+):\s*"([^"]+)"/g)]
        .map((match) => match[1] + "=" + match[2])
        .sort();
    expect(normalize(backgroundMessages)).toEqual(normalize(contentMessages));
  });

  it("消息名带命名空间前缀，避免和宿主页面撞名", () => {
    const names = [...backgroundMessages.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      expect(name.startsWith("tuzheng:")).toBe(true);
    }
  });
});

describe("服务端错误码到中文文案的映射", () => {
  const errors = section(background, "server-errors");

  const expected: { code: string; status: number; text: string }[] = [
    { code: "IMAGE_REQUIRED", status: 400, text: "没有取到图片内容" },
    { code: "UNSUPPORTED_IMAGE", status: 415, text: "不是 PNG、JPG 或 WebP" },
    {
      code: "MODEL_NOT_CONFIGURED",
      status: 503,
      text: "服务端未配置模型密钥：请先在设置页填写，或改用内置样例。",
    },
    { code: "VISION_TIMEOUT", status: 504, text: "服务端读图超时" },
    { code: "INVALID_MODEL_OUTPUT", status: 502, text: "模型返回的内容无法安全使用" },
    { code: "VISION_REQUEST_FAILED", status: 502, text: "服务端暂时无法读图" },
  ];

  it("每个服务端错误码都绑定了状态码与中文文案", () => {
    for (const item of expected) {
      const codeIndex = errors.indexOf(item.code + ":");
      expect(codeIndex, "缺少错误码 " + item.code).toBeGreaterThan(-1);
      const block = errors.slice(codeIndex, codeIndex + 400);
      expect(block).toContain("status: " + item.status);
      expect(block).toContain(item.text);
    }
  });

  it("400 / 415 / 502 / 503 / 504 全部覆盖，且没有任何英文兜底文案", () => {
    const statuses = new Set(
      [...errors.matchAll(/status:\s*(\d{3})/g)].map((match) => Number(match[1])),
    );
    for (const code of [400, 415, 502, 503, 504]) {
      expect(statuses.has(code), "缺少 HTTP " + code + " 的映射").toBe(true);
    }
    expect(errors).not.toMatch(/Something went wrong|unknown error|Unexpected error/i);
  });

  it("模型未配置时给设置页入口，不静默失败", () => {
    expect(background).toContain('showSettingsLink: code === "MODEL_NOT_CONFIGURED"');
    expect(content).toContain("打开图证设置页");
    expect(content).toContain("/settings");
  });
});

describe("提交与渲染契约", () => {
  it("POST 到 /api/audit/image，表单字段名是 image", () => {
    expect(background).toContain('"/api/audit/image"');
    expect(background).toContain("upload.single");
    expect(background).toContain('form.append("image"');
    expect(background).toContain("FormData");
  });

  it("5 MB 上限与三种受支持格式在前后端都写死", () => {
    expect(background).toContain("MAX_IMAGE_BYTES = 5 * 1024 * 1024");
    expect(content).toContain("MAX_IN_PAGE_BYTES = 5 * 1024 * 1024");
    expect(background).toContain("IMAGE_TOO_LARGE");
    expect(background).toContain("image/png");
    expect(background).toContain("image/jpeg");
    expect(background).toContain("image/webp");
  });

  it("跨域取图失败给出「另存再上传」的可执行出路", () => {
    // 文案在 background 里判定（它才知道是 CORS 拒绝还是 404），content 只负责原样显示。
    expect(background).toContain("该图来自受限站点，可先另存再上传。");
    expect(background).toContain("IMAGE_FETCH_BLOCKED");
    expect(content).toContain("info.text");
  });

  it("卡片用 shadow DOM，右下角固定，支持 Esc 关闭与 aria-live", () => {
    expect(content).toContain("attachShadow({ mode: \"closed\" })");
    expect(content).toContain("position: fixed");
    expect(content).toContain('event.key !== "Escape"');
    expect(content).toContain('setAttribute("aria-live", "polite")');
    expect(content).toContain("在图证工作台打开");
  });

  it("状态标签与 web/audit-record-rows.ts 的 auditStatusLabel 文案一致", () => {
    const labels = section(content, "status-labels");
    expect(labels).toContain('consistent: "图内一致"');
    expect(labels).toContain('contradictory: "图内矛盾"');
    expect(labels).toContain('"needs-confirmation": "需要确认"');
    // 服务端只返回读数不返回结论，因此默认落在「需要确认」，而不是假装已判定。
    expect(content).toContain('return { key: "needs-confirmation"');
  });

  it("不引入任何 npm 依赖：扩展目录只有原生 API 脚本", () => {
    expect(existsSync(resolve(EXTENSION_DIR, "package.json"))).toBe(false);
    expect(background).not.toMatch(/^\s*import\s.+from\s/m);
    expect(content).not.toMatch(/^\s*import\s.+from\s/m);
    expect(background).not.toContain("require(");
    expect(content).not.toContain("require(");
  });
});
