export type Page =
  | "overview"
  | "backup"
  | "restore"
  | "verify"
  | "history"
  | "tasks"
  | "remote"
  | "settings";
export type DuplicatePolicy = "skip" | "keep";
export type HashAlgorithm = "md5" | "sha1" | "sha256" | "xxh3";
export type VideoFrameCount = 1 | 5 | 10;
export type ReportLanguage =
  | "zh-CN"
  | "en-US"
  | "fr-FR"
  | "ru-RU"
  | "ko-KR"
  | "ar-SA";

export interface DuplicatePath {
  path: string;
  source: string;
  size: number;
}

export interface DuplicateGroup {
  hash: string;
  size: number;
  keptPath: string;
  duplicates: DuplicatePath[];
  reclaimableBytes: number;
}

export interface ScanSummary {
  sessionId: string;
  roots: string[];
  fileCount: number;
  totalBytes: number;
  uniqueBytes: number;
  duplicateCount: number;
  duplicateBytes: number;
  mediaCount: number;
  videoCount: number;
  audioCount: number;
  imageCount: number;
  warningCount: number;
  elapsedMs: number;
  hashAlgorithm: string;
  scannedAt: string;
  duplicateGroups: DuplicateGroup[];
  warnings: string[];
}

export interface ScanProgress {
  phase: string;
  processedFiles: number;
  totalFiles: number;
  processedBytes: number;
  totalBytes: number;
  currentFile: string;
  message: string;
}

export interface DestinationProfile {
  path: string;
  label: string;
  transport: "local" | "removable" | "network";
  transportLabel: string;
  recommendedWorkers: number;
  recommendedBufferBytes: number;
  availableBytes: number | null;
  optimizationNote: string;
}

export interface FileTargetResult {
  targetRoot: string;
  targetPath: string;
  status:
    | "copiedVerified"
    | "verifiedExisting"
    | "copied"
    | "copiedUnverified"
    | "reusedHardLink"
    | "reusedResumedVerified"
    | "reusedResumedUnverified"
    | "reusedCopyFallbackVerified"
    | "reusedCopyFallbackUnverified"
    | "reusedSourceCopyVerified"
    | "reusedSourceCopyUnverified"
    | "deletedCandidate"
    | "existing"
    | "existingUnverified"
    | "conflict"
    | "failed";
  changeKind: "added" | "modified" | "reused" | "deletedCandidate";
  reuseMethod:
    | "hardLink"
    | "copyFallback"
    | "sourceCopy"
    | "resumedExisting"
    | null;
  verifiedHash: string | null;
  error: string | null;
  attempts: number;
  resumedBytes: number;
}

export interface FileOutcome {
  sourceRoot: string;
  sourcePath: string;
  relativePath: string;
  size: number;
  sourceHash: string;
  changeKind: "added" | "modified" | "reused" | "deletedCandidate";
  reuseMethod:
    | "hardLink"
    | "copyFallback"
    | "sourceCopy"
    | "resumedExisting"
    | null;
  targets: FileTargetResult[];
}

export interface DestinationSummary {
  root: string;
  jobRoot: string;
  snapshotId: string;
  snapshotManifestPath: string;
  previousSnapshotId: string | null;
  transport: string;
  workers: number;
  bufferBytes: number;
  copiedFiles: number;
  skippedFiles: number;
  addedFiles: number;
  modifiedFiles: number;
  reusedFiles: number;
  hardlinkFiles: number;
  copyFallbackFiles: number;
  deletedCandidates: number;
  retentionDeletedSnapshots: string[];
  warnings: string[];
  conflictFiles: number;
  failedFiles: number;
  verifiedFiles: number;
  copiedBytes: number;
  elapsedMs: number;
  averageSpeedBytesPerSecond: number;
}

export interface ReportArtifact {
  destination: string;
  jsonPath: string;
  htmlPath: string;
  csvPath: string;
  xlsxPath: string;
  pdfPath: string;
}

export interface BackupSummary {
  reportId: string;
  startedAt: string;
  finishedAt: string;
  status: "completed" | "completedWithWarnings";
  sourceCount: number;
  selectedFiles: number;
  selectedBytes: number;
  duplicateFiles: number;
  duplicateBytes: number;
  destinationCount: number;
  elapsedMs: number;
  hashAlgorithm: string;
  verifyAfterCopy: boolean;
  destinations: DestinationSummary[];
  artifacts: ReportArtifact[];
  warnings: string[];
}

export interface BackupProgress {
  phase: string;
  processedFiles: number;
  totalFiles: number;
  copiedBytes: number;
  verifiedBytes: number;
  totalBytes: number;
  speedBytesPerSecond: number;
  elapsedMs: number;
  currentFile: string;
  activeTarget: string;
  message: string;
}

export interface JobProgressSnapshot {
  scan: ScanProgress | null;
  backup: BackupProgress | null;
  backupPaused: boolean;
  restore: RestoreProgress | null;
  restorePaused: boolean;
  verify: VerifyProgress | null;
  verifyPaused: boolean;
}

export interface JobSettings {
  includeHidden: boolean;
  skipEmpty: boolean;
  duplicatePolicy: DuplicatePolicy;
  hashAlgorithm: HashAlgorithm;
  verifyAfterCopy: boolean;
  preserveTimestamps: boolean;
  mediaFrameCount: VideoFrameCount;
  reportLanguage: ReportLanguage;
  reportLogoPath: string;
  folderName: string;
  retentionEnabled: boolean;
  retentionKeepSnapshots: number;
  notificationsEnabled: boolean;
  closeToTray: boolean;
  excludeGlobs: string[];
  skipSystemDirs: boolean;
  maxFileSizeMb: number;
  autoStartBackupAfterScan: boolean;
}

export type TaskScheduleFrequency = "manual" | "daily" | "weekly";

export interface TaskSchedule {
  enabled: boolean;
  frequency: TaskScheduleFrequency;
  time: string;
  weekday: number;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastStatus: "completed" | "completedWithWarnings" | "failed" | null;
  lastError: string | null;
}

export interface BackupTaskTemplate {
  id: string;
  name: string;
  sources: string[];
  targets: string[];
  settings: JobSettings;
  schedule: TaskSchedule;
  createdAt: string;
  updatedAt: string;
}

export type RemoteProtocol = "sftp" | "ftpsExplicit" | "ftpsImplicit" | "ftp";

export interface RemoteProfile {
  id: string;
  name: string;
  protocol: RemoteProtocol;
  host: string;
  port: number;
  username: string;
  remoteRoot: string;
  acceptInvalidCertificates: boolean;
  hostKeyFingerprint: string | null;
}

export interface RemoteConnectionInfo {
  protocol: string;
  security: string;
  host: string;
  port: number;
  remoteRoot: string;
  hostKeyFingerprint: string | null;
  message: string;
}

export interface RemoteFileResult {
  sourcePath: string;
  remotePath: string;
  relativePath: string;
  size: number;
  hash: string;
  status: "uploaded" | "resumed" | "reused" | "failed";
  resumedBytes: number;
  verified: boolean;
  error: string | null;
}

export interface RemoteTransferProgress {
  jobId: string;
  phase: string;
  processedFiles: number;
  totalFiles: number;
  transferredBytes: number;
  totalBytes: number;
  speedBytesPerSecond: number;
  elapsedMs: number;
  currentFile: string;
  remotePath: string;
  message: string;
}

export interface RemoteTransferSummary {
  jobId: string;
  profileName: string;
  protocol: string;
  host: string;
  remoteJobRoot: string;
  startedAt: string;
  finishedAt: string;
  elapsedMs: number;
  totalFiles: number;
  totalBytes: number;
  uploadedFiles: number;
  reusedFiles: number;
  resumedFiles: number;
  verifiedFiles: number;
  failedFiles: number;
  files: RemoteFileResult[];
  warnings: string[];
}

export interface RestoreFileListRequest {
  manifestPath: string;
  offset: number;
  limit: number;
  query: string;
}

export interface RestoreFileEntry {
  backupPath: string;
  sourcePath: string;
  sourceLabel: string;
  size: number;
  modifiedUnixMs: number | null;
}

export interface RestoreFilePage {
  total: number;
  offset: number;
  limit: number;
  files: RestoreFileEntry[];
}

export interface RestoreProgress {
  jobId: string;
  phase: "preparing" | "copying" | "complete" | "cancelled";
  processedFiles: number;
  totalFiles: number;
  copiedBytes: number;
  verifiedBytes: number;
  totalBytes: number;
  skippedFiles: number;
  failedFiles: number;
  speedBytesPerSecond: number;
  elapsedMs: number;
  currentFile: string;
  message: string;
}

export interface RestoreItemResult {
  backupPath: string;
  destinationPath: string;
  size: number;
  status: "skippedExisting" | "failed";
  verified: boolean;
  error: string | null;
}

export interface RestoreSummary {
  jobId: string;
  status: "completed" | "completedWithWarnings" | "cancelled";
  snapshotId: string;
  manifestPath: string;
  destination: string;
  startedAt: string;
  finishedAt: string;
  elapsedMs: number;
  totalFiles: number;
  totalBytes: number;
  restoredFiles: number;
  restoredBytes: number;
  verifiedFiles: number;
  skippedFiles: number;
  failedFiles: number;
  verifyAfterCopy: boolean;
  preserveTimestamps: boolean;
  issues: RestoreItemResult[];
  issuesTruncated: boolean;
  warnings: string[];
}

export interface RestoreRootInfo {
  path: string;
  label: string;
}

export interface RestoreSnapshotDescriptor {
  baseRoot: string;
  snapshotDir: string;
  snapshotId: string;
  reportId: string;
  scopeId: string;
  createdAt: string;
  manifestPath: string;
  fileCount: number;
  totalBytes: number;
  sourceRoots: RestoreRootInfo[];
}

export interface RestoreDiscovery {
  scannedPath: string;
  snapshots: RestoreSnapshotDescriptor[];
  warnings: string[];
}

export interface SnapshotDiffEntry {
  backupPath: string;
  sourcePath: string;
  size: number;
  previousSize: number | null;
}

export interface SnapshotDiffSummary {
  baseSnapshotId: string;
  compareSnapshotId: string;
  baseCreatedAt: string;
  compareCreatedAt: string;
  baseManifestPath: string;
  compareManifestPath: string;
  addedCount: number;
  modifiedCount: number;
  removedCount: number;
  unchangedCount: number;
  addedBytes: number;
  modifiedBytes: number;
  removedBytes: number;
  added: SnapshotDiffEntry[];
  modified: SnapshotDiffEntry[];
  removed: SnapshotDiffEntry[];
  truncated: boolean;
  warnings: string[];
}

export interface VerifyRequest {
  jobId: string;
  manifestPath: string;
  snapshotId: string;
  backupPaths: string[] | null;
}

export interface VerifyProgress {
  jobId: string;
  phase: "preparing" | "hashing" | "verifying" | "complete" | "cancelled";
  processedFiles: number;
  totalFiles: number;
  hashedBytes: number;
  totalBytes: number;
  verifiedFiles: number;
  failedFiles: number;
  speedBytesPerSecond: number;
  elapsedMs: number;
  currentFile: string;
  message: string;
}

export interface VerifyIssue {
  backupPath: string;
  kind:
    | "missing"
    | "sizeMismatch"
    | "hashMismatch"
    | "unreadable"
    | "unsafePath"
    | "unsupportedHash"
    | "unknownPath"
    | "contentMismatch"
    | "structureMismatch";
  detail: string;
}

export interface VerifySummary {
  jobId: string;
  status: "completed" | "completedWithWarnings" | "cancelled";
  snapshotId: string;
  manifestPath: string;
  startedAt: string;
  finishedAt: string;
  elapsedMs: number;
  totalFiles: number;
  totalBytes: number;
  checkedFiles: number;
  checkedBytes: number;
  verifiedFiles: number;
  failedFiles: number;
  hashAlgorithm: string;
  issues: VerifyIssue[];
  issuesTruncated: boolean;
  warnings: string[];
}

export interface MhlExportResult {
  mhlPath: string;
  chainPath: string;
  snapshotId: string;
  sequence: number;
  fileCount: number;
  totalBytes: number;
  algorithms: string[];
  rehashedFiles: number;
  rehashedBytes: number;
  verifiedActions: number;
  failedActions: number;
  elapsedMs: number;
  warnings: string[];
}

export interface MhlVerifySummary {
  jobId: string;
  status: "completed" | "completedWithWarnings" | "cancelled";
  mhlPath: string;
  rootPath: string;
  startedAt: string;
  finishedAt: string;
  elapsedMs: number;
  totalFiles: number;
  totalBytes: number;
  checkedFiles: number;
  checkedBytes: number;
  verifiedFiles: number;
  failedFiles: number;
  algorithms: string[];
  directoryHashesChecked: number;
  directoryHashesFailed: number;
  issues: VerifyIssue[];
  issuesTruncated: boolean;
  warnings: string[];
}
