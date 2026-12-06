import type { SourceInvestigationResult } from "./source-audit.js";

/** 历史回放的来源说明：记录日期、归档提交与边界，页面据此醒目标注“不是本次调用”。 */
export interface SourceReplayMeta {
  id: string;
  title?: string;
  focus?: string;
  recordedAt: string;
  source: string;
  provider: string;
  model: string;
  baseCommit: string;
  requestCount: number;
  imageUrl: string;
  imageSha256: string;
  resultSha256: string;
  boundary: string;
}

/** 一份可直接回放的历史核验记录。 */
export interface SourceReplayRecord {
  meta: SourceReplayMeta;
  caption: string;
  result: SourceInvestigationResult;
}
