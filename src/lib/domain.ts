import type {
  BackupSummary,
  BackupTaskTemplate,
  DestinationProfile,
  HashAlgorithm,
  JobSettings,
  RemoteProfile,
  TaskSchedule
} from "../types";

export const defaultSettings: JobSettings = {
  includeHidden: false,
  skipEmpty: true,
  duplicatePolicy: "skip",
  hashAlgorithm: "sha256",
  verifyAfterCopy: true,
  preserveTimestamps: true,
  mediaFrameCount: 1,
  reportLanguage: "zh-CN",
  reportLogoPath: "",
  folderName: "",
  retentionEnabled: false,
  retentionKeepSnapshots: 5,
  notificationsEnabled: true,
  closeToTray: true,
  excludeGlobs: [],
  skipSystemDirs: true,
  maxFileSizeMb: 0,
  autoStartBackupAfterScan: false
};

export const defaultTaskSchedule: TaskSchedule = {
  enabled: false,
  frequency: "manual",
  time: "02:00",
  weekday: 1,
  nextRunAt: null,
  lastRunAt: null,
  lastStatus: null,
  lastError: null
};

export const hashAlgorithmLabels: Record<HashAlgorithm, string> = {
  md5: "MD5",
  sha1: "SHA-1",
  sha256: "SHA-256",
  xxh3: "XXH3-64"
};

export const reportLanguageLabels: Record<JobSettings["reportLanguage"], string> = {
  "zh-CN": "中文",
  "en-US": "English",
  "fr-FR": "Français",
  "ru-RU": "Русский",
  "ko-KR": "한국어",
  "ar-SA": "العربية"
};

export const AUTHOR_NAME = "Max-Zzz";
export const AUTHOR_HOMEPAGE = "https://github.com/mengmax99";
export const AUTHOR_GITEE = "https://gitee.com/max-zzz99/lattice-backup";

export interface BackupTimeEstimate {
  copyMs: number;
  verifyMs: number;
  lowerTotalMs: number;
  upperTotalMs: number;
  targetCount: number;
  usedHistory: boolean;
}

export function defaultFolderName(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `Lattice Backup ${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )} ${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
}

export function nextTaskRunAt(schedule: TaskSchedule, afterMs = Date.now()): string | null {
  if (!schedule.enabled || schedule.frequency === "manual") return null;
  const [hours, minutes] = schedule.time
    .split(":")
    .map((value) => Number.parseInt(value, 10));
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  const candidate = new Date(afterMs);
  candidate.setSeconds(0, 0);
  candidate.setHours(hours, minutes, 0, 0);
  if (schedule.frequency === "daily") {
    if (candidate.getTime() <= afterMs) candidate.setDate(candidate.getDate() + 1);
    return candidate.toISOString();
  }
  const desiredDay = schedule.weekday === 7 ? 0 : schedule.weekday;
  let delta = (desiredDay - candidate.getDay() + 7) % 7;
  if (delta === 0 && candidate.getTime() <= afterMs) delta = 7;
  candidate.setDate(candidate.getDate() + delta);
  return candidate.toISOString();
}

export function normalizeTaskTemplate(template: BackupTaskTemplate): BackupTaskTemplate {
  const schedule = {
    ...defaultTaskSchedule,
    ...template.schedule
  };
  return {
    ...template,
    settings: {
      ...defaultSettings,
      ...template.settings
    },
    schedule:
      schedule.enabled && schedule.frequency !== "manual"
        ? {
            ...schedule,
            nextRunAt:
              schedule.nextRunAt ??
              nextTaskRunAt(schedule, Date.parse(template.updatedAt) || Date.now())
          }
        : schedule
  };
}

export function normalizeBackupSummary(item: BackupSummary): BackupSummary {
  return {
    ...item,
    destinations: (item.destinations ?? []).map((destination) => ({
      ...destination,
      snapshotId: destination.snapshotId ?? "legacy",
      snapshotManifestPath: destination.snapshotManifestPath ?? "",
      previousSnapshotId: destination.previousSnapshotId ?? null,
      addedFiles: destination.addedFiles ?? destination.copiedFiles ?? 0,
      modifiedFiles: destination.modifiedFiles ?? 0,
      reusedFiles: destination.reusedFiles ?? 0,
      hardlinkFiles: destination.hardlinkFiles ?? 0,
      copyFallbackFiles: destination.copyFallbackFiles ?? 0,
      deletedCandidates: destination.deletedCandidates ?? 0,
      retentionDeletedSnapshots: destination.retentionDeletedSnapshots ?? [],
      warnings: destination.warnings ?? []
    }))
  };
}

export function estimateBackupTime(
  bytes: number,
  profiles: DestinationProfile[],
  verifyAfterCopy: boolean,
  hashAlgorithm: HashAlgorithm,
  historyItems: BackupSummary[]
): BackupTimeEstimate | null {
  if (bytes <= 0 || profiles.length === 0) return null;

  const mb = 1024 * 1024;
  const defaultSpeeds: Record<DestinationProfile["transport"], number> = {
    local: 360 * mb,
    removable: 120 * mb,
    network: 60 * mb
  };
  const hashRates: Record<HashAlgorithm, number> = {
    md5: 960 * mb,
    sha1: 720 * mb,
    sha256: 520 * mb,
    xxh3: 1600 * mb
  };
  const measuredSpeeds = new Map<string, number>();
  for (const item of historyItems) {
    for (const destination of item.destinations) {
      if (
        destination.averageSpeedBytesPerSecond > 5 * mb &&
        !measuredSpeeds.has(destination.root)
      ) {
        measuredSpeeds.set(destination.root, destination.averageSpeedBytesPerSecond);
      }
    }
  }

  let usedHistory = false;
  const targetSeconds = profiles.map((profile) => {
    const measured = measuredSpeeds.get(profile.path);
    const copySpeed = measured ?? defaultSpeeds[profile.transport];
    if (measured) usedHistory = true;
    const verifySpeed = Math.min(copySpeed * 1.25, hashRates[hashAlgorithm]);
    const copySeconds = bytes / Math.max(copySpeed, mb);
    const verifySeconds = verifyAfterCopy ? bytes / Math.max(verifySpeed, mb) : 0;
    return { copySeconds, verifySeconds, totalSeconds: copySeconds + verifySeconds };
  });
  const parallelPenalty = 1 + Math.max(0, profiles.length - 1) * 0.06;
  const copySeconds =
    Math.max(...targetSeconds.map((target) => target.copySeconds)) * parallelPenalty;
  const totalSeconds =
    Math.max(...targetSeconds.map((target) => target.totalSeconds)) *
      parallelPenalty +
    1.5;

  return {
    copyMs: Math.max(500, copySeconds * 1000),
    verifyMs: Math.max(
      0,
      (Math.max(...targetSeconds.map((target) => target.totalSeconds)) -
        Math.max(...targetSeconds.map((target) => target.copySeconds))) *
        1000
    ),
    lowerTotalMs: Math.max(1000, totalSeconds * 0.82 * 1000),
    upperTotalMs: Math.max(1500, totalSeconds * 1.38 * 1000),
    targetCount: profiles.length,
    usedHistory
  };
}

export function normalizeRemoteProfile(profile: RemoteProfile): RemoteProfile {
  const defaultPort =
    profile.protocol === "sftp"
      ? 22
      : profile.protocol === "ftpsImplicit"
        ? 990
        : 21;
  return {
    ...profile,
    port: profile.port || defaultPort,
    remoteRoot: profile.remoteRoot || "/",
    acceptInvalidCertificates: profile.acceptInvalidCertificates ?? false,
    hostKeyFingerprint: profile.hostKeyFingerprint ?? null
  };
}

export function uniquePaths(paths: string[]): string[] {
  const seen = new Set<string>();
  return paths.filter((path) => {
    const key = path.toLocaleLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
