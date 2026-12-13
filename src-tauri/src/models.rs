use serde::{Deserialize, Serialize};
use std::path::PathBuf;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanRequest {
    pub sources: Vec<String>,
    pub include_hidden: bool,
    pub skip_empty: bool,
    pub duplicate_policy: DuplicatePolicy,
    #[serde(default)]
    pub hash_algorithm: HashAlgorithm,
    #[serde(default)]
    pub exclude_globs: Vec<String>,
    #[serde(default = "default_true")]
    pub skip_system_dirs: bool,
    #[serde(default)]
    pub max_file_size_bytes: Option<u64>,
}

#[derive(Debug, Clone, Copy, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum DuplicatePolicy {
    Skip,
    Keep,
}

#[derive(Debug, Clone, Copy, Deserialize, Serialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum HashAlgorithm {
    Md5,
    Sha1,
    #[default]
    Sha256,
    Xxh3,
}

impl HashAlgorithm {
    pub fn label(self) -> &'static str {
        match self {
            Self::Md5 => "MD5",
            Self::Sha1 => "SHA-1",
            Self::Sha256 => "SHA-256",
            Self::Xxh3 => "XXH3-64",
        }
    }

    pub fn from_digest(digest: &str) -> Option<Self> {
        if digest.is_empty() || !digest.bytes().all(|byte| byte.is_ascii_hexdigit()) {
            return None;
        }
        match digest.len() {
            16 => Some(Self::Xxh3),
            32 => Some(Self::Md5),
            40 => Some(Self::Sha1),
            64 => Some(Self::Sha256),
            _ => None,
        }
    }
}

#[derive(Debug, Clone)]
pub struct FileRecord {
    pub source_root: PathBuf,
    pub source_label: String,
    pub absolute_path: PathBuf,
    pub relative_path: PathBuf,
    pub size: u64,
    pub modified_unix_ms: Option<u128>,
    pub hash: String,
    pub selected: bool,
    pub duplicate_of: Option<PathBuf>,
    pub media: Option<MediaInfo>,
}

#[derive(Debug, Clone)]
pub struct RootRecord {
    pub path: PathBuf,
    pub label: String,
}

#[derive(Debug, Clone)]
pub struct ScanManifest {
    pub roots: Vec<RootRecord>,
    pub files: Vec<FileRecord>,
    pub hash_algorithm: HashAlgorithm,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DuplicatePath {
    pub path: String,
    pub source: String,
    pub size: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateGroup {
    pub hash: String,
    pub size: u64,
    pub kept_path: String,
    pub duplicates: Vec<DuplicatePath>,
    pub reclaimable_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanSummary {
    pub session_id: String,
    pub roots: Vec<String>,
    pub file_count: usize,
    pub total_bytes: u64,
    pub unique_bytes: u64,
    pub duplicate_count: usize,
    pub duplicate_bytes: u64,
    pub media_count: usize,
    pub video_count: usize,
    pub audio_count: usize,
    pub image_count: usize,
    pub warning_count: usize,
    pub elapsed_ms: u128,
    pub hash_algorithm: String,
    pub scanned_at: String,
    pub duplicate_groups: Vec<DuplicateGroup>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanProgress {
    pub phase: String,
    pub processed_files: usize,
    pub total_files: usize,
    pub processed_bytes: u64,
    pub total_bytes: u64,
    pub current_file: String,
    pub message: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupRequest {
    pub session_id: String,
    pub targets: Vec<String>,
    pub folder_name: String,
    pub verify_after_copy: bool,
    pub preserve_timestamps: bool,
    #[serde(default = "default_media_frame_count")]
    pub media_frame_count: usize,
    #[serde(default)]
    pub report_language: ReportLanguage,
    #[serde(default)]
    pub report_logo_path: Option<String>,
    #[serde(default)]
    pub retention_enabled: bool,
    #[serde(default = "default_retention_keep_snapshots")]
    pub retention_keep_snapshots: usize,
}

fn default_media_frame_count() -> usize {
    1
}

fn default_retention_keep_snapshots() -> usize {
    5
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
pub enum ReportLanguage {
    #[default]
    #[serde(rename = "zh-CN")]
    ZhCn,
    #[serde(rename = "en-US")]
    EnUs,
    #[serde(rename = "fr-FR")]
    FrFr,
    #[serde(rename = "ru-RU")]
    RuRu,
    #[serde(rename = "ko-KR")]
    KoKr,
    #[serde(rename = "ar-SA")]
    ArSa,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupProgress {
    pub phase: String,
    pub processed_files: u64,
    pub total_files: u64,
    pub copied_bytes: u64,
    pub verified_bytes: u64,
    pub total_bytes: u64,
    pub speed_bytes_per_second: f64,
    pub elapsed_ms: u128,
    pub current_file: String,
    pub active_target: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JobProgressSnapshot {
    pub scan: Option<ScanProgress>,
    pub backup: Option<BackupProgress>,
    pub backup_paused: bool,
    pub restore: Option<RestoreProgress>,
    pub restore_paused: bool,
    pub verify: Option<VerifyProgress>,
    pub verify_paused: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileTargetResult {
    pub target_root: String,
    pub target_path: String,
    pub status: String,
    pub change_kind: String,
    pub reuse_method: Option<String>,
    pub verified_hash: Option<String>,
    pub error: Option<String>,
    pub attempts: u32,
    pub resumed_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileOutcome {
    pub source_root: String,
    pub source_path: String,
    pub relative_path: String,
    pub size: u64,
    pub source_hash: String,
    pub change_kind: String,
    pub reuse_method: Option<String>,
    pub targets: Vec<FileTargetResult>,
    pub media: Option<MediaInfo>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DestinationSummary {
    pub root: String,
    pub job_root: String,
    pub snapshot_id: String,
    pub snapshot_manifest_path: String,
    pub previous_snapshot_id: Option<String>,
    pub transport: String,
    pub workers: usize,
    pub buffer_bytes: u64,
    pub copied_files: u64,
    pub skipped_files: u64,
    pub added_files: u64,
    pub modified_files: u64,
    pub reused_files: u64,
    pub hardlink_files: u64,
    pub copy_fallback_files: u64,
    pub deleted_candidates: u64,
    pub retention_deleted_snapshots: Vec<String>,
    pub warnings: Vec<String>,
    pub conflict_files: u64,
    pub failed_files: u64,
    pub verified_files: u64,
    pub copied_bytes: u64,
    pub elapsed_ms: u128,
    pub average_speed_bytes_per_second: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReportArtifact {
    pub destination: String,
    pub json_path: String,
    pub html_path: String,
    pub csv_path: String,
    pub xlsx_path: String,
    pub pdf_path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupSummary {
    pub report_id: String,
    pub started_at: String,
    pub finished_at: String,
    pub status: String,
    pub source_count: usize,
    pub selected_files: usize,
    pub selected_bytes: u64,
    pub duplicate_files: usize,
    pub duplicate_bytes: u64,
    pub destination_count: usize,
    pub elapsed_ms: u128,
    pub hash_algorithm: String,
    pub verify_after_copy: bool,
    pub destinations: Vec<DestinationSummary>,
    pub artifacts: Vec<ReportArtifact>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DestinationProfile {
    pub path: String,
    pub label: String,
    pub transport: String,
    pub transport_label: String,
    pub recommended_workers: usize,
    pub recommended_buffer_bytes: u64,
    pub available_bytes: Option<u64>,
    pub optimization_note: String,
}

#[derive(Debug, Clone, Copy, Deserialize, Serialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum RemoteProtocol {
    #[default]
    Sftp,
    FtpsExplicit,
    FtpsImplicit,
    Ftp,
}

impl RemoteProtocol {
    pub fn label(self) -> &'static str {
        match self {
            Self::Sftp => "SFTP",
            Self::FtpsExplicit => "FTPS (explicit TLS)",
            Self::FtpsImplicit => "FTPS (implicit TLS)",
            Self::Ftp => "FTP (insecure)",
        }
    }

    pub fn default_port(self) -> u16 {
        match self {
            Self::Sftp => 22,
            Self::FtpsExplicit | Self::Ftp => 21,
            Self::FtpsImplicit => 990,
        }
    }

    pub fn is_insecure(self) -> bool {
        matches!(self, Self::Ftp)
    }
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteProfile {
    pub id: String,
    pub name: String,
    pub protocol: RemoteProtocol,
    pub host: String,
    #[serde(default)]
    pub port: u16,
    pub username: String,
    pub remote_root: String,
    #[serde(default)]
    pub accept_invalid_certificates: bool,
    #[serde(default)]
    pub host_key_fingerprint: Option<String>,
}

impl RemoteProfile {
    pub fn effective_port(&self) -> u16 {
        if self.port == 0 {
            self.protocol.default_port()
        } else {
            self.port
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteTransferRequest {
    pub job_id: String,
    pub profile: RemoteProfile,
    pub sources: Vec<String>,
    pub remote_folder: String,
    #[serde(default)]
    pub hash_algorithm: HashAlgorithm,
    #[serde(default = "default_true")]
    pub verify_after_upload: bool,
    #[serde(default)]
    pub overwrite: bool,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteConnectionInfo {
    pub protocol: String,
    pub security: String,
    pub host: String,
    pub port: u16,
    pub remote_root: String,
    pub host_key_fingerprint: Option<String>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteFileResult {
    pub source_path: String,
    pub remote_path: String,
    pub relative_path: String,
    pub size: u64,
    pub hash: String,
    pub status: String,
    pub resumed_bytes: u64,
    pub verified: bool,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteTransferProgress {
    pub job_id: String,
    pub phase: String,
    pub processed_files: usize,
    pub total_files: usize,
    pub transferred_bytes: u64,
    pub total_bytes: u64,
    pub speed_bytes_per_second: f64,
    pub elapsed_ms: u128,
    pub current_file: String,
    pub remote_path: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteTransferSummary {
    pub job_id: String,
    pub profile_name: String,
    pub protocol: String,
    pub host: String,
    pub remote_job_root: String,
    pub started_at: String,
    pub finished_at: String,
    pub elapsed_ms: u128,
    pub total_files: usize,
    pub total_bytes: u64,
    pub uploaded_files: usize,
    pub reused_files: usize,
    pub resumed_files: usize,
    pub verified_files: usize,
    pub failed_files: usize,
    pub files: Vec<RemoteFileResult>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReportDocument<'a> {
    pub report_id: &'a str,
    pub started_at: &'a str,
    pub finished_at: &'a str,
    pub status: &'a str,
    pub scan: &'a ScanSummary,
    pub destinations: &'a [DestinationSummary],
    pub files: &'a [FileOutcome],
    pub warnings: &'a [String],
    pub verify_after_copy: bool,
    pub media_frame_count: usize,
    pub report_language: ReportLanguage,
    #[serde(skip)]
    pub report_logo_path: Option<&'a str>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaInfo {
    pub kind: String,
    pub format_name: Option<String>,
    pub duration_seconds: Option<f64>,
    pub bit_rate: Option<u64>,
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub album_artist: Option<String>,
    pub creation_time: Option<String>,
    pub encoder: Option<String>,
    pub video: Option<VideoInfo>,
    pub audio: Option<AudioInfo>,
    pub streams: Vec<MediaStreamInfo>,
    pub has_thumbnail: bool,
    pub thumbnail_file: Option<String>,
    #[serde(default)]
    pub thumbnail_files: Vec<String>,
    pub thumbnail_error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoInfo {
    pub codec: Option<String>,
    pub codec_long_name: Option<String>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub frame_rate: Option<f64>,
    pub bit_rate: Option<u64>,
    pub pixel_format: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioInfo {
    pub codec: Option<String>,
    pub codec_long_name: Option<String>,
    pub sample_rate: Option<u32>,
    pub channels: Option<u32>,
    pub channel_layout: Option<String>,
    pub bit_rate: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaStreamInfo {
    pub index: Option<u32>,
    pub stream_type: Option<String>,
    pub codec: Option<String>,
    pub duration_seconds: Option<f64>,
    pub language: Option<String>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub sample_rate: Option<u32>,
    pub channels: Option<u32>,
    pub channel_layout: Option<String>,
    pub bit_rate: Option<u64>,
}

fn default_restore_page_limit() -> usize {
    100
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoreFileListRequest {
    pub manifest_path: String,
    #[serde(default)]
    pub offset: usize,
    #[serde(default = "default_restore_page_limit")]
    pub limit: usize,
    #[serde(default)]
    pub query: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoreFileEntry {
    pub backup_path: String,
    pub source_path: String,
    pub source_label: String,
    pub size: u64,
    pub modified_unix_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoreFilePage {
    pub total: usize,
    pub offset: usize,
    pub limit: usize,
    pub files: Vec<RestoreFileEntry>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoreRequest {
    pub job_id: String,
    pub manifest_path: String,
    pub snapshot_id: String,
    pub destination: String,
    #[serde(default)]
    pub backup_paths: Option<Vec<String>>,
    #[serde(default = "default_true")]
    pub verify_after_copy: bool,
    #[serde(default = "default_true")]
    pub preserve_timestamps: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoreProgress {
    pub job_id: String,
    pub phase: String,
    pub processed_files: u64,
    pub total_files: u64,
    pub copied_bytes: u64,
    pub verified_bytes: u64,
    pub total_bytes: u64,
    pub skipped_files: u64,
    pub failed_files: u64,
    pub speed_bytes_per_second: f64,
    pub elapsed_ms: u128,
    pub current_file: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoreItemResult {
    pub backup_path: String,
    pub destination_path: String,
    pub size: u64,
    pub status: String,
    pub verified: bool,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoreSummary {
    pub job_id: String,
    pub status: String,
    pub snapshot_id: String,
    pub manifest_path: String,
    pub destination: String,
    pub started_at: String,
    pub finished_at: String,
    pub elapsed_ms: u128,
    pub total_files: u64,
    pub total_bytes: u64,
    pub restored_files: u64,
    pub restored_bytes: u64,
    pub verified_files: u64,
    pub skipped_files: u64,
    pub failed_files: u64,
    pub verify_after_copy: bool,
    pub preserve_timestamps: bool,
    pub issues: Vec<RestoreItemResult>,
    pub issues_truncated: bool,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoreRootInfo {
    pub path: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoreSnapshotDescriptor {
    pub base_root: String,
    pub snapshot_dir: String,
    pub snapshot_id: String,
    pub report_id: String,
    pub scope_id: String,
    pub created_at: String,
    pub manifest_path: String,
    pub file_count: usize,
    pub total_bytes: u64,
    pub source_roots: Vec<RestoreRootInfo>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoreDiscovery {
    pub scanned_path: String,
    pub snapshots: Vec<RestoreSnapshotDescriptor>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VerifyRequest {
    pub job_id: String,
    pub manifest_path: String,
    pub snapshot_id: String,
    #[serde(default)]
    pub backup_paths: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VerifyProgress {
    pub job_id: String,
    pub phase: String,
    pub processed_files: u64,
    pub total_files: u64,
    pub hashed_bytes: u64,
    pub total_bytes: u64,
    pub verified_files: u64,
    pub failed_files: u64,
    pub speed_bytes_per_second: f64,
    pub elapsed_ms: u128,
    pub current_file: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VerifyIssue {
    pub backup_path: String,
    pub kind: String,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VerifySummary {
    pub job_id: String,
    pub status: String,
    pub snapshot_id: String,
    pub manifest_path: String,
    pub started_at: String,
    pub finished_at: String,
    pub elapsed_ms: u128,
    pub total_files: u64,
    pub total_bytes: u64,
    pub checked_files: u64,
    pub checked_bytes: u64,
    pub verified_files: u64,
    pub failed_files: u64,
    pub hash_algorithm: String,
    pub issues: Vec<VerifyIssue>,
    pub issues_truncated: bool,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotDiffEntry {
    pub backup_path: String,
    pub source_path: String,
    pub size: u64,
    pub previous_size: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotDiffSummary {
    pub base_snapshot_id: String,
    pub compare_snapshot_id: String,
    pub base_created_at: String,
    pub compare_created_at: String,
    pub base_manifest_path: String,
    pub compare_manifest_path: String,
    pub added_count: usize,
    pub modified_count: usize,
    pub removed_count: usize,
    pub unchanged_count: usize,
    pub added_bytes: u64,
    pub modified_bytes: u64,
    pub removed_bytes: u64,
    pub added: Vec<SnapshotDiffEntry>,
    pub modified: Vec<SnapshotDiffEntry>,
    pub removed: Vec<SnapshotDiffEntry>,
    pub truncated: bool,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MhlExportRequest {
    pub job_id: String,
    pub snapshot_manifest_path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MhlExportResult {
    pub mhl_path: String,
    pub chain_path: String,
    pub snapshot_id: String,
    pub sequence: u64,
    pub file_count: usize,
    pub total_bytes: u64,
    pub algorithms: Vec<String>,
    pub rehashed_files: usize,
    pub rehashed_bytes: u64,
    pub verified_actions: u64,
    pub failed_actions: u64,
    pub elapsed_ms: u128,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MhlVerifyRequest {
    pub job_id: String,
    pub mhl_path: String,
    #[serde(default)]
    pub root_path: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MhlVerifySummary {
    pub job_id: String,
    pub status: String,
    pub mhl_path: String,
    pub root_path: String,
    pub started_at: String,
    pub finished_at: String,
    pub elapsed_ms: u128,
    pub total_files: u64,
    pub total_bytes: u64,
    pub checked_files: u64,
    pub checked_bytes: u64,
    pub verified_files: u64,
    pub failed_files: u64,
    pub algorithms: Vec<String>,
    pub directory_hashes_checked: u64,
    pub directory_hashes_failed: u64,
    pub issues: Vec<VerifyIssue>,
    pub issues_truncated: bool,
    pub warnings: Vec<String>,
}
