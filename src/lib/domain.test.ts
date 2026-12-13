import { describe, expect, it } from "vitest";
import {
  defaultSettings,
  defaultTaskSchedule,
  defaultFolderName,
  estimateBackupTime,
  hashAlgorithmLabels,
  nextTaskRunAt,
  normalizeBackupSummary,
  normalizeTaskTemplate,
  uniquePaths
} from "./domain";
import type {
  BackupSummary,
  BackupTaskTemplate,
  DestinationProfile,
  JobSettings,
  TaskSchedule
} from "../types";

function localTime(iso: string) {
  const date = new Date(iso);
  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
    hours: date.getHours(),
    minutes: date.getMinutes()
  };
}

function schedule(overrides: Partial<TaskSchedule>): TaskSchedule {
  return { ...defaultTaskSchedule, enabled: true, ...overrides };
}

function profile(
  path: string,
  transport: DestinationProfile["transport"] = "local"
): DestinationProfile {
  return {
    path,
    label: path,
    transport,
    transportLabel: transport,
    recommendedWorkers: 1,
    recommendedBufferBytes: 1024,
    availableBytes: null,
    optimizationNote: ""
  };
}

const MB = 1024 * 1024;

describe("defaultSettings", () => {
  it("keeps the documented defaults", () => {
    expect(defaultSettings.hashAlgorithm).toBe("sha256");
    expect(defaultSettings.verifyAfterCopy).toBe(true);
    expect(defaultSettings.reportLogoPath).toBe("");
    expect(defaultSettings.autoStartBackupAfterScan).toBe(false);
    expect(defaultSettings.maxFileSizeMb).toBe(0);
    expect(hashAlgorithmLabels.xxh3).toBe("XXH3-64");
  });
});

describe("defaultFolderName", () => {
  it("formats the local date and time", () => {
    expect(defaultFolderName(new Date(2026, 0, 5, 7, 8, 9))).toBe(
      "Lattice Backup 2026-01-05 07-08-09"
    );
  });
});

describe("nextTaskRunAt", () => {
  // 2026-12-10 is a Thursday.
  const thursdayMorning = new Date(2026, 11, 10, 8, 0, 0, 0).getTime();

  it("returns null for disabled or manual schedules", () => {
    expect(nextTaskRunAt(schedule({ enabled: false, frequency: "daily" }))).toBeNull();
    expect(nextTaskRunAt(schedule({ frequency: "manual" }))).toBeNull();
  });

  it("returns null for invalid times", () => {
    expect(nextTaskRunAt(schedule({ frequency: "daily", time: "abc" }))).toBeNull();
  });

  it("schedules a daily run later the same day", () => {
    const next = nextTaskRunAt(schedule({ frequency: "daily", time: "09:30" }), thursdayMorning);
    expect(next).not.toBeNull();
    expect(localTime(next as string)).toEqual({
      year: 2026,
      month: 12,
      day: 10,
      hours: 9,
      minutes: 30
    });
  });

  it("moves a daily run to the next day once the time has passed", () => {
    const next = nextTaskRunAt(schedule({ frequency: "daily", time: "07:00" }), thursdayMorning);
    expect(localTime(next as string).day).toBe(11);
  });

  it("keeps a weekly run on the same day when it is still ahead", () => {
    const next = nextTaskRunAt(
      schedule({ frequency: "weekly", weekday: 4, time: "09:00" }),
      thursdayMorning
    );
    expect(localTime(next as string).day).toBe(10);
  });

  it("pushes a weekly run a full week forward once the time has passed", () => {
    const next = nextTaskRunAt(
      schedule({ frequency: "weekly", weekday: 4, time: "07:00" }),
      thursdayMorning
    );
    expect(localTime(next as string).day).toBe(17);
  });

  it("maps weekday 7 to Sunday", () => {
    const next = nextTaskRunAt(
      schedule({ frequency: "weekly", weekday: 7, time: "09:00" }),
      thursdayMorning
    );
    expect(localTime(next as string)).toEqual({
      year: 2026,
      month: 12,
      day: 13,
      hours: 9,
      minutes: 0
    });
  });
});

describe("normalizeTaskTemplate", () => {
  it("fills settings missing from older templates and schedules the next run", () => {
    const legacy = {
      id: "task-1",
      name: "Legacy",
      sources: ["C:\\src"],
      targets: ["D:\\dst"],
      settings: { includeHidden: true } as JobSettings,
      schedule: {
        ...defaultTaskSchedule,
        enabled: true,
        frequency: "daily",
        time: "09:00",
        nextRunAt: null
      },
      createdAt: "2026-12-10T00:00:00Z",
      updatedAt: "2026-12-10T08:00:00Z"
    } as unknown as BackupTaskTemplate;
    const normalized = normalizeTaskTemplate(legacy);
    expect(normalized.settings.includeHidden).toBe(true);
    expect(normalized.settings.verifyAfterCopy).toBe(defaultSettings.verifyAfterCopy);
    expect(normalized.settings.autoStartBackupAfterScan).toBe(false);
    expect(normalized.settings.reportLogoPath).toBe("");
    expect(normalized.schedule.nextRunAt).not.toBeNull();
  });
});

describe("normalizeBackupSummary", () => {
  it("restores fields missing from legacy history entries", () => {
    const legacy = {
      reportId: "r-1",
      startedAt: "2026-12-01T00:00:00Z",
      finishedAt: "2026-12-01T00:01:00Z",
      status: "completed",
      sourceCount: 1,
      selectedFiles: 3,
      selectedBytes: 30,
      duplicateFiles: 0,
      duplicateBytes: 0,
      destinationCount: 1,
      elapsedMs: 1000,
      hashAlgorithm: "SHA-256",
      verifyAfterCopy: true,
      destinations: [
        {
          root: "D:\\dst",
          jobRoot: "D:\\dst",
          transport: "local",
          workers: 1,
          bufferBytes: 1024,
          copiedFiles: 3,
          skippedFiles: 0,
          conflictFiles: 0,
          failedFiles: 0,
          verifiedFiles: 3,
          copiedBytes: 30,
          elapsedMs: 1000,
          averageSpeedBytesPerSecond: 30
        }
      ],
      artifacts: []
    } as unknown as BackupSummary;
    const normalized = normalizeBackupSummary(legacy);
    const destination = normalized.destinations[0];
    expect(destination.snapshotId).toBe("legacy");
    expect(destination.snapshotManifestPath).toBe("");
    expect(destination.previousSnapshotId).toBeNull();
    expect(destination.addedFiles).toBe(3);
    expect(destination.modifiedFiles).toBe(0);
    expect(destination.retentionDeletedSnapshots).toEqual([]);
    expect(destination.warnings).toEqual([]);
  });
});

describe("estimateBackupTime", () => {
  it("returns null without data or targets", () => {
    expect(estimateBackupTime(0, [profile("D:\\dst")], true, "sha256", [])).toBeNull();
    expect(estimateBackupTime(10 * MB, [], true, "sha256", [])).toBeNull();
  });

  it("produces an ordered estimate and counts verification time", () => {
    const estimate = estimateBackupTime(
      100 * MB,
      [profile("D:\\dst")],
      true,
      "sha256",
      []
    );
    expect(estimate).not.toBeNull();
    const result = estimate!;
    expect(result.targetCount).toBe(1);
    expect(result.usedHistory).toBe(false);
    expect(result.copyMs).toBeGreaterThan(0);
    expect(result.verifyMs).toBeGreaterThan(0);
    expect(result.lowerTotalMs).toBeLessThan(result.upperTotalMs);
    expect(result.lowerTotalMs).toBeGreaterThanOrEqual(1000);
  });

  it("skips verification time when read-back verification is off", () => {
    const estimate = estimateBackupTime(
      100 * MB,
      [profile("D:\\dst")],
      false,
      "sha256",
      []
    );
    expect(estimate!.verifyMs).toBe(0);
  });

  it("prefers measured history speeds for known targets", () => {
    const history = [
      {
        destinations: [
          {
            root: "D:\\dst",
            averageSpeedBytesPerSecond: 200 * MB
          }
        ]
      }
    ] as unknown as BackupSummary[];
    const estimate = estimateBackupTime(
      100 * MB,
      [profile("D:\\dst")],
      true,
      "sha256",
      history
    );
    expect(estimate!.usedHistory).toBe(true);
  });

  it("estimates a shorter verify phase with XXH3 than with SHA-256 on fast targets", () => {
    const history = [
      {
        destinations: [
          {
            root: "D:\\fast",
            averageSpeedBytesPerSecond: 2000 * MB
          }
        ]
      }
    ] as unknown as BackupSummary[];
    const bytes = 800 * MB;
    const sha = estimateBackupTime(bytes, [profile("D:\\fast")], true, "sha256", history);
    const xxh = estimateBackupTime(bytes, [profile("D:\\fast")], true, "xxh3", history);
    expect(xxh!.verifyMs).toBeLessThan(sha!.verifyMs);
  });
});

describe("uniquePaths", () => {
  it("deduplicates case-insensitively while keeping the first spelling", () => {
    expect(uniquePaths(["C:\\Data", "c:\\data", "C:\\Other"])).toEqual([
      "C:\\Data",
      "C:\\Other"
    ]);
  });
});
