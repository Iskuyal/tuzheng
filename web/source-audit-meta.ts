import type { ToolTraceEvent } from "../shared/source-audit.js";

/**
 * 工具类别只在前端按工具名归类：共享类型被冻结包以哈希锁定，不新增字段、不改 shared 映射。
 * 未知工具名统一回退「未识别」，不让新工具静默混进已知类别。
 */
export const TOOL_CATEGORY_BY_TOOL: Record<string, string> = {
  search_source_library: "检索",
  compare_values: "计算",
  request_clarification: "请求确认",
  report_source_finding: "汇总",
};

export const TOOL_CATEGORY_ORDER = ["检索", "计算", "请求确认", "汇总", "未识别"];

export function toolCategoryLabel(tool: string): string {
  return TOOL_CATEGORY_BY_TOOL[tool] ?? "未识别";
}

export function traceStatusLabel(status: ToolTraceEvent["status"]): string {
  return status === "ok" ? "已执行" : status === "rejected" ? "未执行" : "失败";
}

/** 未执行／失败的具体原因取自 resultSummary；空值也给一句话，不留空框。 */
export function traceReason(event: ToolTraceEvent): string {
  const reason = (event.resultSummary ?? "").trim();
  return reason || "程序没有记录具体原因，请对照停止原因与相邻条目。";
}

export interface ErrorGuide {
  tone: "setup" | "timeout" | "upstream" | "changed" | "expired" | "generic";
  title: string;
  hint: string;
  action: string;
}

/**
 * 失败态按错误码分别解释：超时、上游失败、输入变化、会话过期、未配置各有自己的原因与恢复动作，
 * 不再所有错误共用一行红字。未知错误码回退一条中性说明并保留原始错误码。
 */
export const ERROR_GUIDES: Record<string, ErrorGuide> = {
  MODEL_NOT_CONFIGURED: {
    tone: "setup",
    title: "模型还没有配置好",
    hint: "来源核验要调用模型来选择工具；当前没有可用的 API Key，或设置不完整（503）。",
    action: "到模型设置页填写地址、模型名与 API Key，测试连接成功后再回来运行核验。",
  },
  SOURCE_INVESTIGATION_TIMEOUT: {
    tone: "timeout",
    title: "模型调用超时（504）",
    hint: "模型在规定时间内没有返回结果，这次调查在停止前没有形成任何结论。",
    action: "可以重试一次；如果图片较大，先裁剪到图表主体再运行。",
  },
  SOURCE_INVESTIGATION_FAILED: {
    tone: "upstream",
    title: "上游模型或网络失败（502）",
    hint: "请求没有拿到可用结果：可能是上游服务不可用，或返回内容格式不合法。",
    action: "稍后重试一次；连续失败时到设置页测试连接，确认地址、模型名与协议可用。",
  },
  SOURCE_INVESTIGATION_INVALID: {
    tone: "upstream",
    title: "模型返回的结果不可用",
    hint: "模型返回的调查结果没有通过程序校验，本次结果被丢弃，没有用来顶替上一份结论。",
    action: "重试一次；若反复出现，换用支持工具调用的模型。",
  },
  INPUT_CHANGED: {
    tone: "changed",
    title: "输入已改变（409）",
    hint: "图片或配文与发起这次调查时不一致，依赖旧输入的结论已失效。",
    action: "请重新核验：按当前图片与配文重新发起调查。",
  },
  NO_PENDING_CLARIFICATION: {
    tone: "changed",
    title: "没有待回答的追问（409）",
    hint: "这次调查当前没有需要补充的口径问题，补充回答无处可接。",
    action: "查看结果里的未解决项；需要补充时重新运行一次核验。",
  },
  SESSION_BUSY: {
    tone: "changed",
    title: "这次调查正在处理另一份补充（409）",
    hint: "同一份调查同一时间只处理一份补充回答。",
    action: "等当前补充处理完成，再提交这次回答。",
  },
  SESSION_EXPIRED: {
    tone: "expired",
    title: "这次调查已过期（410）",
    hint: "服务端已找不到这次调查的记录，补充回答不能复活一次失效的调查。",
    action: "请重新上传图片，运行一次新的核验。",
  },
  SETTINGS_READ_ONLY: {
    tone: "setup",
    title: "模型设置当前只读（409）",
    hint: "模型配置由环境变量提供，页面不能改写。",
    action: "由部署者修改环境变量并重启服务，或改用设置页保存的配置。",
  },
  INVALID_ENV_SETTINGS: {
    tone: "setup",
    title: "环境变量里的模型配置不完整（503）",
    hint: "显式启用环境配置时必须一次给全协议、地址、模型与密钥。",
    action: "补齐环境变量后重启服务；或改回设置页保存的配置。",
  },
  INVALID_STORED_SETTINGS: {
    tone: "setup",
    title: "已保存的模型配置不可用（503）",
    hint: "保存的地址、模型或密钥没有通过校验。",
    action: "到设置页重新填写并测试连接。",
  },
  IMAGE_REQUIRED: {
    tone: "changed",
    title: "请求里没有图片（400）",
    hint: "服务端没有收到图片文件，这次请求没有开始调查。",
    action: "重新选择图片后运行；若仍失败，刷新页面再试。",
  },
  UNSUPPORTED_IMAGE: {
    tone: "changed",
    title: "图片格式无法识别（415）",
    hint: "文件内容不是可用的 PNG、JPG 或 WebP。",
    action: "另存为 PNG 或 JPG 后重新上传。",
  },
  RATE_LIMIT_EXCEEDED: {
    tone: "timeout",
    title: "当前体验请求过于频繁（429）",
    hint: "公网在线演示对同一来源的调用频率做了保护，刚才的输入仍保留在页面上。",
    action: "请稍等几分钟后再试，或点击下方按钮改看免费的历史真实核验回放。",
  },
  DEMO_QUOTA_EXCEEDED: {
    tone: "timeout",
    title: "今日在线体验额度已用完（429）",
    hint: "公网演示当日调用额度已达上限，系统已为您保留免费的历史真实核验回放与本地图内确定性核验。",
    action: "可直接点击下方按钮查看完整回放结果，或切换到图内工作台做免费算术与口径检查。",
  },
};

/** 调查在服务端侧失败、没有返回任何工具事件时用这句说明；配置类错误不套用。 */
export const INVESTIGATION_FAILURE_CODES = [
  "SOURCE_INVESTIGATION_TIMEOUT",
  "SOURCE_INVESTIGATION_FAILED",
  "SOURCE_INVESTIGATION_INVALID",
];

export function resolveErrorGuide(code: string): ErrorGuide | null {
  if (!code) return null;
  return ERROR_GUIDES[code] ?? {
    tone: "generic",
    title: "这次核验没有完成",
    hint: "服务端返回了一个页面还没有专门说明的错误。",
    action: "可以先重试一次；仍然失败时把下面的错误码一起反馈。",
  };
}
