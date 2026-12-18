import type { Response } from "express";

// 仅公网入口安装额度校验。请求解析和配置读取可能并发，在真正开始工作前同步复核余量。
const admissions = new WeakMap<Response, () => boolean>();

export function registerModelAdmission(response: Response, admit: () => boolean): void {
  admissions.set(response, admit);
}

export function beginModelWork(response: Response): boolean {
  const admit = admissions.get(response);
  if (!admit) return true;
  if (!admit()) return false;
  admissions.delete(response);
  return true;
}
