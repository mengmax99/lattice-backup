import { translateMessage, translateUiText, type UiLanguage } from "../i18n";
import type { BackupProgress, RemoteTransferProgress, ScanProgress } from "../types";

export function localizedScanProgressMessage(
  progress: ScanProgress,
  language: UiLanguage
): string {
  const count = progress.totalFiles || progress.processedFiles;
  switch (progress.phase) {
    case "enumerating":
      return translateMessage(language, "progressScanEnumerating");
    case "hashing":
      return translateMessage(language, "progressScanHashing", { count });
    case "media":
      return translateMessage(language, "progressScanMedia", { count });
    case "grouping":
      return translateMessage(language, "progressScanGrouping");
    case "complete":
      return translateMessage(language, "progressScanComplete");
    default:
      return translateUiText(progress.message, language);
  }
}

export function localizedBackupProgressMessage(
  progress: BackupProgress,
  language: UiLanguage
): string {
  switch (progress.phase) {
    case "preparing":
      return translateMessage(language, "progressBackupPreparing");
    case "copying":
      return translateMessage(language, "progressBackupCopying");
    case "complete":
      return translateMessage(language, "progressBackupComplete");
    default:
      return translateUiText(progress.message, language);
  }
}

export function localizedRemoteProgressMessage(
  progress: RemoteTransferProgress,
  language: UiLanguage
): string {
  switch (progress.phase) {
    case "preparing":
      return translateMessage(language, "progressRemotePreparing");
    case "transferring":
      return translateMessage(language, "progressRemoteTransferring");
    case "complete":
      return translateMessage(language, "progressRemoteComplete");
    default:
      return translateUiText(progress.message, language);
  }
}
