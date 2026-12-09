import type { UiLanguage } from "../i18n";
import { translateMessage, type UiMessageKey } from "../i18n/core";

function errorText(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object") {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message) return message;
  }
  return String(error);
}

const errorPatterns: Array<[RegExp, UiMessageKey]> = [
  [/os error 5\b|access is denied|permission denied|请求的操作需要提升|拒绝访问/i, "errorPermissionDenied"],
  [/os error 112\b|not enough space|disk full|空间不足|磁盘已满/i, "errorDiskFull"],
  [/os error 206\b|filename or extension is too long|路径过长|文件名.*太长/i, "errorPathTooLong"],
  [/os error 32\b|os error 33\b|being used by another process|另一个程序正在使用|共享冲突/i, "errorFileInUse"],
  [/快照路径.*(不安全|越界|非法|为空)|unsafe path|path traversal/i, "errorUnsafePath"],
  [/os error 123\b|syntax for filename|文件名、目录名或卷标语法不正确|非法字符/i, "errorInvalidPath"],
  [/无法建立 ssh 连接|connection refused|connection reset|unreachable|network path|网络路径|凭据无效|authentication failed/i, "errorNetworkUnavailable"],
  [/timed out|timeout|超时/i, "errorTimeout"],
  [/快照标识不匹配|快照标识与清单不一致|snapshot.*(id|identifier).*mismatch/i, "errorSnapshotMismatch"],
  [/恢复目标不能位于快照目录内|恢复目标不能是备份快照组目录|destination.*inside.*snapshot/i, "errorDestinationInsideSnapshot"],
  [/快照路径.*(不安全|越界|非法|为空)|unsafe path|path traversal/i, "errorUnsafePath"],
  [/指纹.*不一致|哈希.*不一致|内容.*不一致|hash mismatch|checksum mismatch|文件大小与清单不一致/i, "errorIntegrityMismatch"],
  [/清单.*(无效|格式|版本|不受支持|损坏)|manifest.*(invalid|unsupported|corrupt)/i, "errorManifestInvalid"],
  [/清单.*(不存在|未找到|找不到|缺少)|manifest.*(missing|not found)/i, "errorManifestMissing"],
  [/会话已失效|session.*(expired|invalid)/i, "errorSessionExpired"],
  [/凭据库|credential manager|凭据管理器/i, "errorCredentialStore"],
  [/os error 2\b|os error 3\b|system cannot find|could not find|can't find|找不到|不存在/i, "errorPathNotFound"]
];

/** Localizes a backend or OS error into the current UI language when it is a known case. */
export function humanizeError(error: unknown, language: UiLanguage): string {
  const raw = errorText(error);
  for (const [pattern, key] of errorPatterns) {
    if (pattern.test(raw)) return translateMessage(language, key);
  }
  return raw;
}

/** Localized message plus the raw technical text for a tooltip, when they differ. */
export function toastError(
  error: unknown,
  language: UiLanguage
): { message: string; detail?: string } {
  const raw = errorText(error);
  const message = humanizeError(error, language);
  return message === raw ? { message } : { message, detail: raw };
}
