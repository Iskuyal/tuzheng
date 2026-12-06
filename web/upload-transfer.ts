export interface SourceUpgradePayload {
  file: File;
  caption: string;
  note?: string;
}

const pendingLandingUploads = new Map<string, File>();
let pendingSourceUpgrade: SourceUpgradePayload | null = null;
let sourceSampleRequested = false;

/** 首页明确选择样例的意图，与从设置页返回或浏览器后退区分。 */
export function requestLandingSourceSample(): void { sourceSampleRequested = true; }
export function takeLandingSourceSampleRequest(): boolean {
  const requested = sourceSampleRequested;
  sourceSampleRequested = false;
  return requested;
}

export function queueLandingUpload(file: File, destination: "audit" | "source-audit" = "audit"): void {
  pendingLandingUploads.set(destination, file);
}

export function takeLandingUpload(destination: "audit" | "source-audit" = "audit"): File | null {
  const file = pendingLandingUploads.get(destination) ?? null;
  pendingLandingUploads.delete(destination);
  return file;
}

/** 从图内工作台逐级升级到来源核验：在应用内存里传递图表与预填配文，不自动触发模型请求。 */
export function queueSourceUpgrade(payload: SourceUpgradePayload): void {
  pendingSourceUpgrade = payload;
}

export function takeSourceUpgrade(): SourceUpgradePayload | null {
  const payload = pendingSourceUpgrade;
  pendingSourceUpgrade = null;
  return payload;
}
