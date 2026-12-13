//! Native SFTP, FTPS, and FTP transfers with resume and read-back verification.

use crate::models::{
    HashAlgorithm, RemoteConnectionInfo, RemoteFileResult, RemoteProfile, RemoteProtocol,
    RemoteTransferProgress, RemoteTransferRequest, RemoteTransferSummary,
};
use crate::scanner::hash_file_with;
use crate::sync_ext::MutexRecover;
use keyring::Entry;
use russh::client::{self, Handle};
use russh::keys::HashAlg;
use russh_sftp::client::SftpSession;
use russh_sftp::protocol::OpenFlags;
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::net::{SocketAddr, TcpStream, ToSocketAddrs};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use suppaftp::native_tls::TlsConnector;
use suppaftp::{FtpStream, ImplFtpStream, NativeTlsConnector, NativeTlsFtpStream, TlsStream};
use tokio::io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt};
use walkdir::WalkDir;

const CREDENTIAL_SERVICE: &str = "com.lattice.backup.remote";
const TRANSFER_BUFFER_SIZE: usize = 1024 * 1024;

#[derive(Debug, Clone)]
struct LocalTransferFile {
    path: PathBuf,
    relative_path: PathBuf,
}

struct RemoteProgressTracker {
    job_id: String,
    total_files: usize,
    total_bytes: u64,
    processed_files: AtomicU64,
    transferred_bytes: AtomicU64,
    started: Instant,
    last_emit: Mutex<Instant>,
    current_file: Mutex<String>,
    remote_path: Mutex<String>,
    emit: Arc<dyn Fn(RemoteTransferProgress) + Send + Sync>,
}

impl RemoteProgressTracker {
    fn new(
        job_id: &str,
        total_files: usize,
        total_bytes: u64,
        emit: Arc<dyn Fn(RemoteTransferProgress) + Send + Sync>,
    ) -> Self {
        Self {
            job_id: job_id.to_string(),
            total_files,
            total_bytes,
            processed_files: AtomicU64::new(0),
            transferred_bytes: AtomicU64::new(0),
            started: Instant::now(),
            last_emit: Mutex::new(Instant::now() - Duration::from_secs(1)),
            current_file: Mutex::new(String::new()),
            remote_path: Mutex::new(String::new()),
            emit,
        }
    }

    fn set_current(&self, local: &str, remote: &str, phase: &str) {
        *self.current_file.lock_recover() = local.to_string();
        *self.remote_path.lock_recover() = remote.to_string();
        self.emit(phase, "正在传输远程文件", true);
    }

    fn add_bytes(&self, bytes: u64) {
        self.transferred_bytes.fetch_add(bytes, Ordering::Relaxed);
        self.emit("transferring", "正在上传并写入远端", false);
    }

    fn finish_file(&self) {
        self.processed_files.fetch_add(1, Ordering::Relaxed);
        self.emit("transferring", "远程文件处理完成", true);
    }

    fn emit(&self, phase: &str, message: &str, force: bool) {
        let now = Instant::now();
        let should_emit = {
            let mut last = self.last_emit.lock_recover();
            if force || now.duration_since(*last) >= Duration::from_millis(150) {
                *last = now;
                true
            } else {
                false
            }
        };
        if !should_emit {
            return;
        }
        let elapsed_ms = self.started.elapsed().as_millis();
        let transferred = self.transferred_bytes.load(Ordering::Relaxed);
        (self.emit)(RemoteTransferProgress {
            job_id: self.job_id.clone(),
            phase: phase.into(),
            processed_files: self.processed_files.load(Ordering::Relaxed) as usize,
            total_files: self.total_files,
            transferred_bytes: transferred,
            total_bytes: self.total_bytes,
            speed_bytes_per_second: if elapsed_ms == 0 {
                0.0
            } else {
                transferred as f64 * 1000.0 / elapsed_ms as f64
            },
            elapsed_ms,
            current_file: self.current_file.lock_recover().clone(),
            remote_path: self.remote_path.lock_recover().clone(),
            message: message.into(),
        });
    }
}

struct SftpClientHandler {
    expected_fingerprint: Option<String>,
    observed_fingerprint: Arc<Mutex<Option<String>>>,
}

impl client::Handler for SftpClientHandler {
    type Error = anyhow::Error;

    async fn check_server_key(
        &mut self,
        server_public_key: &russh::keys::PublicKeyOrCertificate,
    ) -> Result<bool, Self::Error> {
        let fingerprint = server_public_key
            .public_key()
            .fingerprint(HashAlg::Sha256)
            .to_string();
        *self.observed_fingerprint.lock_recover() = Some(fingerprint.clone());
        Ok(match self.expected_fingerprint.as_deref() {
            Some(expected) => {
                normalized_fingerprint(expected) == normalized_fingerprint(&fingerprint)
            }
            None => true,
        })
    }
}

struct ProgressReader<'a, R> {
    inner: R,
    tracker: &'a RemoteProgressTracker,
    cancel: &'a AtomicBool,
}

impl<R: Read> Read for ProgressReader<'_, R> {
    fn read(&mut self, buffer: &mut [u8]) -> std::io::Result<usize> {
        if self.cancel.load(Ordering::Relaxed) {
            return Err(std::io::Error::new(
                std::io::ErrorKind::Interrupted,
                "remote transfer cancelled",
            ));
        }
        let read = self.inner.read(buffer)?;
        if read > 0 {
            self.tracker.add_bytes(read as u64);
        }
        Ok(read)
    }
}

pub fn save_remote_password(profile_id: &str, password: &str) -> Result<(), String> {
    if password.is_empty() {
        return Err("密码不能为空".into());
    }
    credential_entry(profile_id)?
        .set_password(password)
        .map_err(|error| format!("无法把凭据写入系统凭据库：{error}"))
}

pub fn delete_remote_password(profile_id: &str) -> Result<(), String> {
    match credential_entry(profile_id)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(format!("无法从系统凭据库删除凭据：{error}")),
    }
}

pub fn has_remote_password(profile_id: &str) -> bool {
    credential_entry(profile_id)
        .and_then(|entry| entry.get_password().map_err(|error| error.to_string()))
        .is_ok()
}

fn get_remote_password(profile_id: &str) -> Result<String, String> {
    credential_entry(profile_id)?
        .get_password()
        .map_err(|error| format!("系统凭据库中没有可用密码：{error}"))
}

fn credential_entry(profile_id: &str) -> Result<Entry, String> {
    let profile_id = profile_id.trim();
    if profile_id.is_empty() {
        return Err("远程配置 ID 不能为空".into());
    }
    Entry::new(CREDENTIAL_SERVICE, &format!("profile:{profile_id}"))
        .map_err(|error| format!("无法访问系统凭据库：{error}"))
}

pub async fn test_saved_remote_connection(
    profile: &RemoteProfile,
) -> Result<RemoteConnectionInfo, String> {
    let profile_id = profile.id.clone();
    let password = tokio::task::spawn_blocking(move || get_remote_password(&profile_id))
        .await
        .map_err(|error| format!("凭据读取线程异常：{error}"))??;
    test_remote_connection(profile, &password).await
}

pub async fn test_remote_connection(
    profile: &RemoteProfile,
    password: &str,
) -> Result<RemoteConnectionInfo, String> {
    validate_profile(profile)?;
    match profile.protocol {
        RemoteProtocol::Sftp => test_sftp_connection(profile, password).await,
        RemoteProtocol::Ftp | RemoteProtocol::FtpsExplicit | RemoteProtocol::FtpsImplicit => {
            let profile = profile.clone();
            let password = password.to_string();
            tokio::task::spawn_blocking(move || test_ftp_connection_blocking(&profile, &password))
                .await
                .map_err(|error| format!("FTP 连接测试线程异常：{error}"))?
        }
    }
}

pub async fn run_saved_remote_transfer(
    request: RemoteTransferRequest,
    cancel: Arc<AtomicBool>,
    emit: Arc<dyn Fn(RemoteTransferProgress) + Send + Sync>,
) -> Result<RemoteTransferSummary, String> {
    let profile_id = request.profile.id.clone();
    let password = tokio::task::spawn_blocking(move || get_remote_password(&profile_id))
        .await
        .map_err(|error| format!("凭据读取线程异常：{error}"))??;
    run_remote_transfer(request, &password, cancel, emit).await
}

pub async fn run_remote_transfer(
    request: RemoteTransferRequest,
    password: &str,
    cancel: Arc<AtomicBool>,
    emit: Arc<dyn Fn(RemoteTransferProgress) + Send + Sync>,
) -> Result<RemoteTransferSummary, String> {
    validate_profile(&request.profile)?;
    if request.sources.is_empty() {
        return Err("请选择至少一个本地文件或目录".into());
    }
    let files = collect_local_files(&request.sources)?;
    if files.is_empty() {
        return Err("所选路径中没有可上传文件".into());
    }
    let total_bytes = files
        .iter()
        .filter_map(|file| fs::metadata(&file.path).ok())
        .map(|metadata| metadata.len())
        .sum::<u64>();
    let mut folder = sanitize_remote_folder(&request.remote_folder);
    if folder.is_empty() {
        folder = format!(
            "Lattice Remote {}",
            chrono::Local::now().format("%Y-%m-%d %H-%M-%S")
        );
    }
    let remote_job_root = join_remote_path(&request.profile.remote_root, &folder);
    let started_at = chrono::Utc::now().to_rfc3339();
    let started = Instant::now();
    let tracker = Arc::new(RemoteProgressTracker::new(
        &request.job_id,
        files.len(),
        total_bytes,
        Arc::clone(&emit),
    ));
    tracker.emit("preparing", "正在建立远程连接", true);

    let mut results = Vec::with_capacity(files.len());
    for file in files {
        if cancel.load(Ordering::Relaxed) {
            return Err("远程传输已取消".into());
        }
        let metadata = match fs::metadata(&file.path) {
            Ok(metadata) => metadata,
            Err(error) => {
                results.push(RemoteFileResult {
                    source_path: file.path.display().to_string(),
                    remote_path: String::new(),
                    relative_path: file.relative_path.display().to_string(),
                    size: 0,
                    hash: String::new(),
                    status: "failed".into(),
                    resumed_bytes: 0,
                    verified: false,
                    error: Some(format!("无法读取本地文件信息：{error}")),
                });
                tracker.finish_file();
                continue;
            }
        };
        let remote_path = join_remote_path(
            &remote_job_root,
            &file.relative_path.to_string_lossy().replace('\\', "/"),
        );
        tracker.set_current(
            &file.path.display().to_string(),
            &remote_path,
            "transferring",
        );
        let hash_path = file.path.clone();
        let algorithm = request.hash_algorithm;
        let hash_cancel = Arc::clone(&cancel);
        let local_hash = match tokio::task::spawn_blocking(move || {
            hash_file_with(&hash_path, algorithm, Some(hash_cancel.as_ref()))
        })
        .await
        {
            Ok(Ok(hash)) => hash,
            Ok(Err(error)) => {
                results.push(RemoteFileResult {
                    source_path: file.path.display().to_string(),
                    remote_path: remote_path.clone(),
                    relative_path: file.relative_path.display().to_string(),
                    size: metadata.len(),
                    hash: String::new(),
                    status: "failed".into(),
                    resumed_bytes: 0,
                    verified: false,
                    error: Some(format!("无法计算本地内容指纹：{error}")),
                });
                tracker.finish_file();
                continue;
            }
            Err(error) => {
                results.push(RemoteFileResult {
                    source_path: file.path.display().to_string(),
                    remote_path: remote_path.clone(),
                    relative_path: file.relative_path.display().to_string(),
                    size: metadata.len(),
                    hash: String::new(),
                    status: "failed".into(),
                    resumed_bytes: 0,
                    verified: false,
                    error: Some(format!("本地指纹线程异常：{error}")),
                });
                tracker.finish_file();
                continue;
            }
        };

        let result = transfer_file_with_retries(
            &request,
            password,
            &file,
            &remote_path,
            &local_hash,
            metadata.len(),
            &tracker,
            &cancel,
        )
        .await;
        results.push(result);
        tracker.finish_file();
    }

    let elapsed_ms = started.elapsed().as_millis();
    tracker.emit("complete", "远程传输完成", true);
    let uploaded_files = results
        .iter()
        .filter(|result| matches!(result.status.as_str(), "uploaded" | "resumed"))
        .count();
    let reused_files = results
        .iter()
        .filter(|result| result.status == "reused")
        .count();
    let resumed_files = results
        .iter()
        .filter(|result| result.resumed_bytes > 0)
        .count();
    let verified_files = results.iter().filter(|result| result.verified).count();
    let failed_files = results
        .iter()
        .filter(|result| result.status == "failed")
        .count();
    let mut warnings = Vec::new();
    if request.profile.protocol.is_insecure() {
        warnings
            .push("普通 FTP 不加密用户名、密码和文件内容，仅建议用于受控本地网络。".to_string());
    }
    let host = format!(
        "{}:{}",
        request.profile.host,
        request.profile.effective_port()
    );
    Ok(RemoteTransferSummary {
        job_id: request.job_id,
        profile_name: request.profile.name.clone(),
        protocol: request.profile.protocol.label().into(),
        host,
        remote_job_root,
        started_at,
        finished_at: chrono::Utc::now().to_rfc3339(),
        elapsed_ms,
        total_files: results.len(),
        total_bytes,
        uploaded_files,
        reused_files,
        resumed_files,
        verified_files,
        failed_files,
        files: results,
        warnings,
    })
}

#[allow(clippy::too_many_arguments)]
async fn transfer_file_with_retries(
    request: &RemoteTransferRequest,
    password: &str,
    file: &LocalTransferFile,
    remote_path: &str,
    local_hash: &str,
    size: u64,
    tracker: &Arc<RemoteProgressTracker>,
    cancel: &Arc<AtomicBool>,
) -> RemoteFileResult {
    let mut last_error = None;
    for attempt in 0..3 {
        if cancel.load(Ordering::Relaxed) {
            last_error = Some("远程传输已取消".to_string());
            break;
        }
        let result = match request.profile.protocol {
            RemoteProtocol::Sftp => {
                transfer_sftp_file(
                    &request.profile,
                    password,
                    file,
                    remote_path,
                    local_hash,
                    size,
                    request.hash_algorithm,
                    request.verify_after_upload,
                    request.overwrite,
                    tracker,
                    cancel,
                )
                .await
            }
            RemoteProtocol::Ftp | RemoteProtocol::FtpsExplicit | RemoteProtocol::FtpsImplicit => {
                let profile = request.profile.clone();
                let password = password.to_string();
                let file = file.clone();
                let remote_path = remote_path.to_string();
                let local_hash = local_hash.to_string();
                let tracker = Arc::clone(tracker);
                let cancel = Arc::clone(cancel);
                let verify = request.verify_after_upload;
                let overwrite = request.overwrite;
                let algorithm = request.hash_algorithm;
                tokio::task::spawn_blocking(move || {
                    transfer_ftp_file_blocking(
                        &profile,
                        &password,
                        &file,
                        &remote_path,
                        &local_hash,
                        size,
                        algorithm,
                        verify,
                        overwrite,
                        &tracker,
                        &cancel,
                    )
                })
                .await
                .unwrap_or_else(|error| Err(format!("FTP 传输线程异常：{error}")))
            }
        };
        match result {
            Ok(result) => return result,
            Err(error) => {
                last_error = Some(error);
                if attempt < 2 {
                    tokio::time::sleep(Duration::from_millis(500 * (attempt + 1) as u64)).await;
                }
            }
        }
    }
    RemoteFileResult {
        source_path: file.path.display().to_string(),
        remote_path: remote_path.into(),
        relative_path: file.relative_path.display().to_string(),
        size,
        hash: local_hash.into(),
        status: "failed".into(),
        resumed_bytes: 0,
        verified: false,
        error: last_error,
    }
}

async fn test_sftp_connection(
    profile: &RemoteProfile,
    password: &str,
) -> Result<RemoteConnectionInfo, String> {
    let observed = Arc::new(Mutex::new(None));
    let session = connect_sftp(profile, password, Arc::clone(&observed)).await?;
    if !profile.remote_root.trim().is_empty() {
        sftp_mkdir_all(&session, &normalize_remote_root(&profile.remote_root)).await?;
    }
    let _ = session.close().await;
    let host_key_fingerprint = observed.lock_recover().clone();
    Ok(RemoteConnectionInfo {
        protocol: profile.protocol.label().into(),
        security: "SSH encrypted".into(),
        host: profile.host.clone(),
        port: profile.effective_port(),
        remote_root: profile.remote_root.clone(),
        host_key_fingerprint,
        message: "SFTP 连接、认证和远程目录检查成功".into(),
    })
}

async fn connect_sftp(
    profile: &RemoteProfile,
    password: &str,
    observed: Arc<Mutex<Option<String>>>,
) -> Result<SftpSession, String> {
    let config = Arc::new(client::Config {
        inactivity_timeout: Some(Duration::from_secs(60)),
        ..Default::default()
    });
    let handler = SftpClientHandler {
        expected_fingerprint: profile.host_key_fingerprint.clone(),
        observed_fingerprint: observed,
    };
    let mut session: Handle<SftpClientHandler> = client::connect(
        config,
        (profile.host.as_str(), profile.effective_port()),
        handler,
    )
    .await
    .map_err(|error| format!("无法建立 SSH 连接：{error}"))?;
    let auth = session
        .authenticate_password(&profile.username, password)
        .await
        .map_err(|error| format!("SFTP 认证失败：{error}"))?;
    if !auth.success() {
        return Err("SFTP 用户名或密码无效".into());
    }
    let channel = session
        .channel_open_session()
        .await
        .map_err(|error| format!("无法打开 SFTP 会话：{error}"))?;
    channel
        .request_subsystem(true, "sftp")
        .await
        .map_err(|error| format!("服务器未接受 SFTP 子系统：{error}"))?;
    SftpSession::new(channel.into_stream())
        .await
        .map_err(|error| format!("无法初始化 SFTP 客户端：{error}"))
}

#[allow(clippy::too_many_arguments)]
async fn transfer_sftp_file(
    profile: &RemoteProfile,
    password: &str,
    file: &LocalTransferFile,
    remote_path: &str,
    local_hash: &str,
    size: u64,
    algorithm: HashAlgorithm,
    verify: bool,
    overwrite: bool,
    tracker: &RemoteProgressTracker,
    cancel: &AtomicBool,
) -> Result<RemoteFileResult, String> {
    let session = connect_sftp(profile, password, Arc::new(Mutex::new(None))).await?;
    let remote_path = normalize_remote_root(remote_path);
    let parent = remote_parent(&remote_path);
    sftp_mkdir_all(&session, &parent).await?;
    if sftp_exists(&session, &remote_path).await && !overwrite {
        if !verify {
            return Err("远端已存在同名文件；请启用回读校验或显式允许覆盖".into());
        }
        let existing = sftp_remote_hash(&session, &remote_path, algorithm).await?;
        if existing != local_hash {
            return Err("远端已存在同名但内容不同的文件".into());
        }
        let _ = session.close().await;
        return Ok(RemoteFileResult {
            source_path: file.path.display().to_string(),
            remote_path,
            relative_path: file.relative_path.display().to_string(),
            size,
            hash: local_hash.into(),
            status: "reused".into(),
            resumed_bytes: 0,
            verified: true,
            error: None,
        });
    }

    let temp_path = remote_temporary_path(&remote_path);
    let mut offset = sftp_file_size(&session, &temp_path).await.unwrap_or(0);
    if offset > size {
        let _ = session.remove_file(&temp_path).await;
        offset = 0;
    }
    if offset < size {
        let flags = if offset == 0 {
            OpenFlags::CREATE | OpenFlags::WRITE | OpenFlags::READ | OpenFlags::TRUNCATE
        } else {
            OpenFlags::CREATE | OpenFlags::WRITE | OpenFlags::READ
        };
        let mut remote = session
            .open_with_flags(&temp_path, flags)
            .await
            .map_err(|error| format!("无法创建远端临时文件：{error}"))?;
        remote
            .seek(SeekFrom::Start(offset))
            .await
            .map_err(|error| format!("无法定位远端断点：{error}"))?;
        let mut local =
            File::open(&file.path).map_err(|error| format!("无法打开本地文件：{error}"))?;
        local
            .seek(SeekFrom::Start(offset))
            .map_err(|error| format!("无法定位本地断点：{error}"))?;
        let mut buffer = vec![0_u8; TRANSFER_BUFFER_SIZE];
        loop {
            if cancel.load(Ordering::Relaxed) {
                let _ = remote.shutdown().await;
                return Err("远程传输已取消".into());
            }
            let read = local
                .read(&mut buffer)
                .map_err(|error| format!("读取本地文件失败：{error}"))?;
            if read == 0 {
                break;
            }
            remote
                .write_all(&buffer[..read])
                .await
                .map_err(|error| format!("写入远端临时文件失败：{error}"))?;
            tracker.add_bytes(read as u64);
        }
        remote
            .sync_all()
            .await
            .map_err(|error| format!("同步远端临时文件失败：{error}"))?;
        remote
            .shutdown()
            .await
            .map_err(|error| format!("关闭远端临时文件失败：{error}"))?;
    }

    let remote_hash = if verify {
        let hash = sftp_remote_hash(&session, &temp_path, algorithm).await?;
        if hash != local_hash {
            let _ = session.remove_file(&temp_path).await;
            return Err("远端回读校验失败，已删除不一致的临时文件".into());
        }
        Some(hash)
    } else {
        None
    };
    if sftp_exists(&session, &remote_path).await {
        session
            .remove_file(&remote_path)
            .await
            .map_err(|error| format!("无法替换远端旧文件：{error}"))?;
    }
    session
        .rename(&temp_path, &remote_path)
        .await
        .map_err(|error| format!("无法把远端临时文件重命名为正式文件：{error}"))?;
    let _ = session.close().await;
    Ok(RemoteFileResult {
        source_path: file.path.display().to_string(),
        remote_path,
        relative_path: file.relative_path.display().to_string(),
        size,
        hash: remote_hash.unwrap_or_else(|| local_hash.into()),
        status: if offset > 0 { "resumed" } else { "uploaded" }.into(),
        resumed_bytes: offset,
        verified: verify,
        error: None,
    })
}

async fn sftp_mkdir_all(session: &SftpSession, path: &str) -> Result<(), String> {
    let normalized = normalize_remote_root(path);
    if normalized == "/" {
        return Ok(());
    }
    let mut current = String::new();
    for segment in normalized.split('/').filter(|segment| !segment.is_empty()) {
        current.push('/');
        current.push_str(segment);
        if sftp_exists(session, &current).await {
            continue;
        }
        session
            .create_dir(&current)
            .await
            .map_err(|error| format!("无法创建远端目录 {current}：{error}"))?;
    }
    Ok(())
}

async fn sftp_exists(session: &SftpSession, path: &str) -> bool {
    session.metadata(path).await.is_ok()
}

async fn sftp_file_size(session: &SftpSession, path: &str) -> Result<u64, String> {
    let metadata = session
        .metadata(path)
        .await
        .map_err(|error| format!("无法读取远端文件信息：{error}"))?;
    Ok(metadata.size.unwrap_or(0))
}

async fn sftp_remote_hash(
    session: &SftpSession,
    path: &str,
    algorithm: HashAlgorithm,
) -> Result<String, String> {
    let mut remote = session
        .open(path)
        .await
        .map_err(|error| format!("无法打开远端文件进行回读校验：{error}"))?;
    let mut buffer = vec![0_u8; TRANSFER_BUFFER_SIZE];
    let mut digest = RemoteDigest::new(algorithm);
    loop {
        let read = remote
            .read(&mut buffer)
            .await
            .map_err(|error| format!("读取远端文件失败：{error}"))?;
        if read == 0 {
            break;
        }
        digest.update(&buffer[..read]);
    }
    remote
        .shutdown()
        .await
        .map_err(|error| format!("关闭远端回读文件失败：{error}"))?;
    Ok(digest.finish())
}

#[allow(clippy::too_many_arguments)]
fn transfer_ftp_file_blocking(
    profile: &RemoteProfile,
    password: &str,
    file: &LocalTransferFile,
    remote_path: &str,
    local_hash: &str,
    size: u64,
    algorithm: HashAlgorithm,
    verify: bool,
    overwrite: bool,
    tracker: &RemoteProgressTracker,
    cancel: &AtomicBool,
) -> Result<RemoteFileResult, String> {
    let address = resolve_address(&profile.host, profile.effective_port())?;
    match profile.protocol {
        RemoteProtocol::Ftp => {
            let ftp = FtpStream::connect_timeout(address, Duration::from_secs(30))
                .map_err(|error| format!("无法连接 FTP：{error}"))?;
            transfer_ftp_session(
                ftp,
                profile,
                password,
                file,
                remote_path,
                local_hash,
                size,
                algorithm,
                verify,
                overwrite,
                tracker,
                cancel,
            )
        }
        RemoteProtocol::FtpsExplicit => {
            let connector = ftp_tls_connector(profile.accept_invalid_certificates)?;
            let ftp = NativeTlsFtpStream::connect_timeout(address, Duration::from_secs(30))
                .map_err(|error| format!("无法连接 FTPS：{error}"))?
                .into_secure(NativeTlsConnector::from(connector), profile.host.as_str())
                .map_err(|error| format!("显式 FTPS 握手失败：{error}"))?;
            transfer_ftp_session(
                ftp,
                profile,
                password,
                file,
                remote_path,
                local_hash,
                size,
                algorithm,
                verify,
                overwrite,
                tracker,
                cancel,
            )
        }
        RemoteProtocol::FtpsImplicit => {
            let connector = ftp_tls_connector(profile.accept_invalid_certificates)?;
            let stream = TcpStream::connect_timeout(&address, Duration::from_secs(30))
                .map_err(|error| format!("无法连接隐式 FTPS：{error}"))?;
            let ftp = NativeTlsFtpStream::connect_secure_implicit_with_stream(
                stream,
                NativeTlsConnector::from(connector),
                profile.host.as_str(),
            )
            .map_err(|error| format!("隐式 FTPS 握手失败：{error}"))?;
            transfer_ftp_session(
                ftp,
                profile,
                password,
                file,
                remote_path,
                local_hash,
                size,
                algorithm,
                verify,
                overwrite,
                tracker,
                cancel,
            )
        }
        RemoteProtocol::Sftp => unreachable!("SFTP handled asynchronously"),
    }
}

#[allow(clippy::too_many_arguments)]
fn transfer_ftp_session<T: TlsStream>(
    mut ftp: ImplFtpStream<T>,
    profile: &RemoteProfile,
    password: &str,
    file: &LocalTransferFile,
    remote_path: &str,
    local_hash: &str,
    size: u64,
    algorithm: HashAlgorithm,
    verify: bool,
    overwrite: bool,
    tracker: &RemoteProgressTracker,
    cancel: &AtomicBool,
) -> Result<RemoteFileResult, String> {
    ftp.login(profile.username.as_str(), password)
        .map_err(|error| format!("FTP/FTPS 登录失败：{error}"))?;
    ftp.transfer_type(suppaftp::types::FileType::Binary)
        .map_err(|error| format!("无法切换 FTP 二进制模式：{error}"))?;
    let remote_path = normalize_remote_root(remote_path);
    let parent = remote_parent(&remote_path);
    ftp_mkdir_all(&mut ftp, &parent)?;
    if ftp.size(&remote_path).is_ok() && !overwrite {
        if !verify {
            return Err("远端已存在同名文件；请启用回读校验或显式允许覆盖".into());
        }
        if ftp_remote_hash(&mut ftp, &remote_path, algorithm)? != local_hash {
            return Err("远端已存在同名但内容不同的文件".into());
        }
        let _ = ftp.quit();
        return Ok(RemoteFileResult {
            source_path: file.path.display().to_string(),
            remote_path,
            relative_path: file.relative_path.display().to_string(),
            size,
            hash: local_hash.into(),
            status: "reused".into(),
            resumed_bytes: 0,
            verified: true,
            error: None,
        });
    }
    let temp_path = remote_temporary_path(&remote_path);
    let mut offset = ftp.size(&temp_path).unwrap_or(0) as u64;
    if offset > size {
        let _ = ftp.rm(&temp_path);
        offset = 0;
    }
    if offset < size {
        let mut local =
            File::open(&file.path).map_err(|error| format!("无法打开本地文件：{error}"))?;
        local
            .seek(SeekFrom::Start(offset))
            .map_err(|error| format!("无法定位本地断点：{error}"))?;
        ftp.resume_transfer(offset as usize)
            .map_err(|error| format!("服务器不接受 FTP 断点续传：{error}"))?;
        let mut reader = ProgressReader {
            inner: local,
            tracker,
            cancel,
        };
        ftp.put_file(&temp_path, &mut reader)
            .map_err(|error| format!("FTP 上传失败：{error}"))?;
    }
    if verify && ftp_remote_hash(&mut ftp, &temp_path, algorithm)? != local_hash {
        let _ = ftp.rm(&temp_path);
        return Err("远端回读校验失败，已删除不一致的临时文件".into());
    }
    if ftp.size(&remote_path).is_ok() {
        ftp.rm(&remote_path)
            .map_err(|error| format!("无法替换远端旧文件：{error}"))?;
    }
    ftp.rename(&temp_path, &remote_path)
        .map_err(|error| format!("无法把远端临时文件重命名为正式文件：{error}"))?;
    let _ = ftp.quit();
    Ok(RemoteFileResult {
        source_path: file.path.display().to_string(),
        remote_path,
        relative_path: file.relative_path.display().to_string(),
        size,
        hash: local_hash.into(),
        status: if offset > 0 { "resumed" } else { "uploaded" }.into(),
        resumed_bytes: offset,
        verified: verify,
        error: None,
    })
}

fn test_ftp_connection_blocking(
    profile: &RemoteProfile,
    password: &str,
) -> Result<RemoteConnectionInfo, String> {
    let address = resolve_address(&profile.host, profile.effective_port())?;
    let remote_root = normalize_remote_root(&profile.remote_root);
    match profile.protocol {
        RemoteProtocol::Ftp => {
            let mut ftp = FtpStream::connect_timeout(address, Duration::from_secs(30))
                .map_err(|error| format!("无法连接 FTP：{error}"))?;
            ftp.login(profile.username.as_str(), password)
                .map_err(|error| format!("FTP 登录失败：{error}"))?;
            ftp_mkdir_all(&mut ftp, &remote_root)?;
            let _ = ftp.quit();
        }
        RemoteProtocol::FtpsExplicit => {
            let connector = ftp_tls_connector(profile.accept_invalid_certificates)?;
            let mut ftp = NativeTlsFtpStream::connect_timeout(address, Duration::from_secs(30))
                .map_err(|error| format!("无法连接 FTPS：{error}"))?
                .into_secure(NativeTlsConnector::from(connector), profile.host.as_str())
                .map_err(|error| format!("显式 FTPS 握手失败：{error}"))?;
            ftp.login(profile.username.as_str(), password)
                .map_err(|error| format!("FTPS 登录失败：{error}"))?;
            ftp_mkdir_all(&mut ftp, &remote_root)?;
            let _ = ftp.quit();
        }
        RemoteProtocol::FtpsImplicit => {
            let connector = ftp_tls_connector(profile.accept_invalid_certificates)?;
            let stream = TcpStream::connect_timeout(&address, Duration::from_secs(30))
                .map_err(|error| format!("无法连接隐式 FTPS：{error}"))?;
            let mut ftp = NativeTlsFtpStream::connect_secure_implicit_with_stream(
                stream,
                NativeTlsConnector::from(connector),
                profile.host.as_str(),
            )
            .map_err(|error| format!("隐式 FTPS 握手失败：{error}"))?;
            ftp.login(profile.username.as_str(), password)
                .map_err(|error| format!("FTPS 登录失败：{error}"))?;
            ftp_mkdir_all(&mut ftp, &remote_root)?;
            let _ = ftp.quit();
        }
        RemoteProtocol::Sftp => unreachable!("SFTP handled asynchronously"),
    }
    Ok(RemoteConnectionInfo {
        protocol: profile.protocol.label().into(),
        security: if profile.protocol.is_insecure() {
            "Unencrypted - insecure".into()
        } else {
            "TLS encrypted".into()
        },
        host: profile.host.clone(),
        port: profile.effective_port(),
        remote_root: profile.remote_root.clone(),
        host_key_fingerprint: None,
        message: format!("{} 连接和远程目录检查成功", profile.protocol.label()),
    })
}

fn ftp_tls_connector(accept_invalid: bool) -> Result<TlsConnector, String> {
    let mut builder = TlsConnector::builder();
    if accept_invalid {
        builder.danger_accept_invalid_certs(true);
        builder.danger_accept_invalid_hostnames(true);
    }
    builder
        .build()
        .map_err(|error| format!("无法初始化 TLS：{error}"))
}

fn ftp_mkdir_all<T: TlsStream>(ftp: &mut ImplFtpStream<T>, path: &str) -> Result<(), String> {
    let normalized = normalize_remote_root(path);
    if normalized == "/" {
        return Ok(());
    }
    let mut current = String::new();
    for segment in normalized.split('/').filter(|segment| !segment.is_empty()) {
        current.push('/');
        current.push_str(segment);
        let _ = ftp.mkdir(&current);
        ftp.cwd(&current)
            .map_err(|error| format!("无法确认远端目录 {current}：{error}"))?;
    }
    ftp.cwd("/")
        .map_err(|error| format!("无法返回远端根目录：{error}"))
}

fn ftp_remote_hash<T: TlsStream>(
    ftp: &mut ImplFtpStream<T>,
    path: &str,
    algorithm: HashAlgorithm,
) -> Result<String, String> {
    let mut stream = ftp
        .retr_as_stream(path)
        .map_err(|error| format!("无法打开远端文件进行回读校验：{error}"))?;
    let mut digest = RemoteDigest::new(algorithm);
    let mut buffer = vec![0_u8; TRANSFER_BUFFER_SIZE];
    loop {
        let read = stream
            .read(&mut buffer)
            .map_err(|error| format!("读取远端文件失败：{error}"))?;
        if read == 0 {
            break;
        }
        digest.update(&buffer[..read]);
    }
    stream
        .finish()
        .map_err(|error| format!("完成远端回读失败：{error}"))?;
    Ok(digest.finish())
}

enum RemoteDigest {
    Md5(md5::Md5),
    Sha1(sha1::Sha1),
    Sha256(Sha256),
    Xxh3(Box<xxhash_rust::xxh3::Xxh3>),
}

impl RemoteDigest {
    fn new(algorithm: HashAlgorithm) -> Self {
        match algorithm {
            HashAlgorithm::Md5 => Self::Md5(md5::Md5::new()),
            HashAlgorithm::Sha1 => Self::Sha1(sha1::Sha1::new()),
            HashAlgorithm::Sha256 => Self::Sha256(Sha256::new()),
            HashAlgorithm::Xxh3 => Self::Xxh3(Box::new(xxhash_rust::xxh3::Xxh3::new())),
        }
    }

    fn update(&mut self, bytes: &[u8]) {
        match self {
            Self::Md5(hasher) => hasher.update(bytes),
            Self::Sha1(hasher) => hasher.update(bytes),
            Self::Sha256(hasher) => hasher.update(bytes),
            Self::Xxh3(hasher) => hasher.update(bytes),
        }
    }

    fn finish(self) -> String {
        match self {
            Self::Md5(hasher) => format!("{:x}", hasher.finalize()),
            Self::Sha1(hasher) => format!("{:x}", hasher.finalize()),
            Self::Sha256(hasher) => format!("{:x}", hasher.finalize()),
            Self::Xxh3(hasher) => format!("{:016x}", hasher.digest()),
        }
    }
}

fn collect_local_files(sources: &[String]) -> Result<Vec<LocalTransferFile>, String> {
    let mut roots = Vec::<(PathBuf, String)>::new();
    let mut labels = std::collections::HashSet::new();
    for source in sources {
        let source = PathBuf::from(source);
        let canonical = fs::canonicalize(&source)
            .map_err(|error| format!("无法访问本地路径 {}：{error}", source.display()))?;
        let base = canonical
            .file_name()
            .and_then(|value| value.to_str())
            .filter(|value| !value.is_empty())
            .unwrap_or("Files")
            .to_string();
        let mut label = sanitize_path_segment(&base);
        let mut suffix = 2;
        while !labels.insert(label.to_lowercase()) {
            label = format!("{}-{suffix}", sanitize_path_segment(&base));
            suffix += 1;
        }
        roots.push((canonical, label));
    }
    let mut files = Vec::new();
    for (root, label) in roots {
        if root.is_file() {
            files.push(LocalTransferFile {
                path: root,
                relative_path: PathBuf::from(label),
            });
            continue;
        }
        for entry in WalkDir::new(&root).follow_links(false) {
            let entry = entry.map_err(|error| format!("读取本地目录失败：{error}"))?;
            if !entry.file_type().is_file() {
                continue;
            }
            let relative = entry
                .path()
                .strip_prefix(&root)
                .map_err(|_| "无法建立本地相对路径".to_string())?;
            files.push(LocalTransferFile {
                path: entry.path().to_path_buf(),
                relative_path: Path::new(&label).join(relative),
            });
        }
    }
    files.sort_by(|left, right| left.relative_path.cmp(&right.relative_path));
    Ok(files)
}

fn validate_profile(profile: &RemoteProfile) -> Result<(), String> {
    if profile.id.trim().is_empty() {
        return Err("远程配置 ID 不能为空".into());
    }
    if profile.host.trim().is_empty() {
        return Err("服务器地址不能为空".into());
    }
    if profile.username.trim().is_empty() {
        return Err("用户名不能为空".into());
    }
    if profile.effective_port() == 0 {
        return Err("端口不能为 0".into());
    }
    if matches!(
        profile.protocol,
        RemoteProtocol::FtpsExplicit | RemoteProtocol::FtpsImplicit
    ) && profile.accept_invalid_certificates
    {
        // Explicit opt-in is supported, but the UI and reports clearly mark it as insecure.
    }
    Ok(())
}

fn resolve_address(host: &str, port: u16) -> Result<SocketAddr, String> {
    (host, port)
        .to_socket_addrs()
        .map_err(|error| format!("无法解析服务器地址：{error}"))?
        .next()
        .ok_or_else(|| "服务器地址没有可用 IP".to_string())
}

fn normalized_fingerprint(value: &str) -> String {
    value
        .trim()
        .trim_start_matches("SHA256:")
        .trim_start_matches("sha256:")
        .to_string()
}

fn normalize_remote_root(value: &str) -> String {
    let mut segments = Vec::new();
    let normalized = value.trim().replace('\\', "/");
    for segment in normalized
        .split('/')
        .filter(|segment| !segment.is_empty() && *segment != ".")
    {
        if segment != ".." {
            segments.push(segment);
        }
    }
    format!("/{}", segments.join("/"))
}

fn join_remote_path(base: &str, child: &str) -> String {
    let base = normalize_remote_root(base);
    let child = child.trim().replace('\\', "/");
    if child.is_empty() {
        base
    } else if base == "/" {
        format!("/{child}")
    } else {
        format!("{base}/{child}")
    }
}

fn remote_parent(path: &str) -> String {
    path.rsplit_once('/')
        .map(|(parent, _)| {
            if parent.is_empty() {
                "/".to_string()
            } else {
                parent.to_string()
            }
        })
        .unwrap_or_else(|| "/".into())
}

fn remote_temporary_path(path: &str) -> String {
    let (parent, filename) = path.rsplit_once('/').unwrap_or(("", path));
    let temporary = format!(".{filename}.lattice-part");
    if parent.is_empty() {
        format!("/{temporary}")
    } else {
        format!("{parent}/{temporary}")
    }
}

fn sanitize_remote_folder(value: &str) -> String {
    value
        .replace('\\', "/")
        .split('/')
        .filter(|segment| !segment.is_empty() && *segment != "." && *segment != "..")
        .map(sanitize_path_segment)
        .collect::<Vec<_>>()
        .join("/")
}

fn sanitize_path_segment(value: &str) -> String {
    let sanitized: String = value
        .chars()
        .map(|character| match character {
            '<' | '>' | ':' | '"' | '|' | '?' | '*' | '\0' => '_',
            control if control.is_control() => '_',
            other => other,
        })
        .collect();
    let trimmed = sanitized.trim().trim_matches('.');
    if trimmed.is_empty() {
        "Files".into()
    } else {
        trimmed.chars().take(120).collect()
    }
}

#[cfg(test)]
mod tests {
    #[cfg(windows)]
    use super::{delete_remote_password, has_remote_password, save_remote_password};
    use super::{run_remote_transfer, test_ftp_connection_blocking};
    use crate::models::{HashAlgorithm, RemoteProfile, RemoteProtocol, RemoteTransferRequest};
    use libunftp::ServerBuilder;
    use russh::keys::{Algorithm, HashAlg, PrivateKey};
    use russh::server::{Auth, ChannelOpenHandle, Msg, Server as _, Session};
    use russh::{Channel, ChannelId};
    use russh_sftp::protocol::{
        Attrs, Data, File, FileAttributes, Handle, Name, OpenFlags, SftpHandle, SftpString, Status,
        StatusCode,
    };
    use std::collections::HashMap;
    use std::fs::{self, File as StdFile, OpenOptions};
    use std::io::{Read, Seek, SeekFrom, Write};
    use std::net::{SocketAddr, TcpListener};
    use std::path::{Path, PathBuf};
    use std::sync::atomic::AtomicBool;
    use std::sync::Arc;
    use std::time::Duration;
    use tempfile::TempDir;
    use tokio::io::AsyncWriteExt;
    use tokio::net::TcpStream as TokioTcpStream;
    use unftp_sbe_fs::Filesystem;

    fn free_port() -> u16 {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        listener.local_addr().unwrap().port()
    }

    fn request(
        root: &Path,
        protocol: RemoteProtocol,
        port: u16,
        fingerprint: Option<String>,
    ) -> RemoteTransferRequest {
        RemoteTransferRequest {
            job_id: format!("test-{}", uuid::Uuid::new_v4()),
            profile: RemoteProfile {
                id: format!("profile-{}", uuid::Uuid::new_v4()),
                name: "Local test server".into(),
                protocol,
                host: "127.0.0.1".into(),
                port,
                username: "test".into(),
                remote_root: "/remote".into(),
                accept_invalid_certificates: true,
                host_key_fingerprint: fingerprint,
            },
            sources: vec![root.display().to_string()],
            remote_folder: "batch".into(),
            hash_algorithm: HashAlgorithm::Sha256,
            verify_after_upload: true,
            overwrite: false,
        }
    }

    fn prepare_resume(root: &Path) -> Vec<u8> {
        fs::create_dir_all(root).unwrap();
        let content = (0..128 * 1024)
            .map(|index| (index % 251) as u8)
            .collect::<Vec<_>>();
        fs::write(root.join("file.bin"), &content).unwrap();
        content
    }

    #[cfg(windows)]
    #[test]
    fn system_credential_store_round_trip_does_not_use_settings_files() {
        let profile_id = format!("credential-test-{}", uuid::Uuid::new_v4());
        save_remote_password(&profile_id, "test-secret").unwrap();
        assert!(has_remote_password(&profile_id));
        delete_remote_password(&profile_id).unwrap();
        assert!(!has_remote_password(&profile_id));
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn sftp_uploads_resumes_verifies_and_renames_remote_temp_file() {
        let workspace = TempDir::new().unwrap();
        let source_root = workspace.path().join("source");
        let remote_root = workspace.path().join("remote-root");
        let content = prepare_resume(&source_root);
        fs::create_dir_all(&remote_root).unwrap();
        let (port, fingerprint, server) = start_sftp_server(remote_root.clone()).await;
        let target = remote_root.join("remote").join("batch").join("source");
        fs::create_dir_all(&target).unwrap();
        fs::write(target.join(".file.bin.lattice-part"), &content[..32 * 1024]).unwrap();

        let request = request(&source_root, RemoteProtocol::Sftp, port, Some(fingerprint));
        let summary = run_remote_transfer(
            request,
            "test",
            Arc::new(AtomicBool::new(false)),
            Arc::new(|_| {}),
        )
        .await
        .unwrap();
        server.abort();
        assert_eq!(summary.failed_files, 0);
        assert_eq!(summary.resumed_files, 1);
        assert_eq!(summary.verified_files, 1);
        assert_eq!(summary.files[0].resumed_bytes, 32 * 1024);
        assert_eq!(fs::read(target.join("file.bin")).unwrap(), content);
        assert!(!target.join(".file.bin.lattice-part").exists());
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn plain_ftp_uploads_resumes_verifies_and_renames_remote_temp_file() {
        let workspace = TempDir::new().unwrap();
        let source_root = workspace.path().join("source");
        let remote_root = workspace.path().join("remote-root");
        let content = prepare_resume(&source_root);
        fs::create_dir_all(&remote_root).unwrap();
        let port = start_ftp_server(remote_root.clone(), None).await;
        let target = remote_root.join("remote").join("batch").join("source");
        fs::create_dir_all(&target).unwrap();
        fs::write(target.join(".file.bin.lattice-part"), &content[..16 * 1024]).unwrap();

        let request = request(&source_root, RemoteProtocol::Ftp, port, None);
        let summary = run_remote_transfer(
            request,
            "test",
            Arc::new(AtomicBool::new(false)),
            Arc::new(|_| {}),
        )
        .await
        .unwrap();
        assert_eq!(summary.failed_files, 0);
        assert_eq!(summary.resumed_files, 1);
        assert_eq!(summary.verified_files, 1);
        assert_eq!(fs::read(target.join("file.bin")).unwrap(), content);
        assert!(!target.join(".file.bin.lattice-part").exists());
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn explicit_ftps_uploads_resumes_verifies_and_renames_remote_temp_file() {
        let workspace = TempDir::new().unwrap();
        let source_root = workspace.path().join("source");
        let remote_root = workspace.path().join("remote-root");
        let content = prepare_resume(&source_root);
        fs::create_dir_all(&remote_root).unwrap();
        let cert_dir = workspace.path().join("certificates");
        fs::create_dir_all(&cert_dir).unwrap();
        let (cert, key, _, _) = write_test_certificate(&cert_dir);
        let port = start_ftp_server(remote_root.clone(), Some((cert, key))).await;
        let target = remote_root.join("remote").join("batch").join("source");
        fs::create_dir_all(&target).unwrap();
        fs::write(target.join(".file.bin.lattice-part"), &content[..8 * 1024]).unwrap();

        let request = request(&source_root, RemoteProtocol::FtpsExplicit, port, None);
        let summary = run_remote_transfer(
            request,
            "test",
            Arc::new(AtomicBool::new(false)),
            Arc::new(|_| {}),
        )
        .await
        .unwrap();
        assert_eq!(summary.failed_files, 0);
        assert_eq!(summary.resumed_files, 1);
        assert_eq!(summary.verified_files, 1);
        assert_eq!(fs::read(target.join("file.bin")).unwrap(), content);
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn implicit_ftps_connects_over_tls_and_authenticates() {
        let workspace = TempDir::new().unwrap();
        let cert_dir = workspace.path().join("certificates");
        fs::create_dir_all(&cert_dir).unwrap();
        let (_, _, cert_der, key_der) = write_test_certificate(&cert_dir);
        let port = start_implicit_ftps_probe(&cert_der, &key_der).await;
        let profile = RemoteProfile {
            id: format!("implicit-{}", uuid::Uuid::new_v4()),
            name: "Implicit FTPS".into(),
            protocol: RemoteProtocol::FtpsImplicit,
            host: "127.0.0.1".into(),
            port,
            username: "test".into(),
            remote_root: "/remote".into(),
            accept_invalid_certificates: true,
            host_key_fingerprint: None,
        };
        let info =
            tokio::task::spawn_blocking(move || test_ftp_connection_blocking(&profile, "test"))
                .await
                .unwrap()
                .unwrap();
        assert!(info.protocol.contains("implicit"));
        assert!(info.security.contains("TLS"));
    }

    fn write_test_certificate(directory: &Path) -> (PathBuf, PathBuf, Vec<u8>, Vec<u8>) {
        let certified = rcgen::generate_simple_self_signed(vec!["localhost".into()]).unwrap();
        let cert_path = directory.join("server.pem");
        let key_path = directory.join("server.key");
        fs::write(&cert_path, certified.cert.pem()).unwrap();
        fs::write(&key_path, certified.signing_key.serialize_pem()).unwrap();
        (
            cert_path,
            key_path,
            certified.cert.der().to_vec(),
            certified.signing_key.serialize_der(),
        )
    }

    async fn start_ftp_server(root: PathBuf, certificates: Option<(PathBuf, PathBuf)>) -> u16 {
        let port = free_port();
        let mut builder =
            ServerBuilder::new(Box::new(move || Filesystem::new(root.clone()).unwrap()))
                .greeting("Lattice FTP test server");
        if let Some((cert, key)) = certificates {
            builder = builder.ftps(cert, key);
        }
        let server = builder.build().unwrap();
        tokio::spawn(async move {
            let _ = server.listen(format!("127.0.0.1:{port}")).await;
        });
        wait_for_port(port).await;
        port
    }

    async fn wait_for_port(port: u16) {
        for _ in 0..60 {
            if TokioTcpStream::connect(("127.0.0.1", port)).await.is_ok() {
                return;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
        panic!("local test server did not start on port {port}");
    }

    async fn start_sftp_server(root: PathBuf) -> (u16, String, tokio::task::JoinHandle<()>) {
        let mut rng = rand::rng();
        let key = PrivateKey::random(&mut rng, Algorithm::Ed25519).unwrap();
        let fingerprint = key.public_key().fingerprint(HashAlg::Sha256).to_string();
        let port = free_port();
        let config = russh::server::Config {
            auth_rejection_time: Duration::ZERO,
            auth_rejection_time_initial: Some(Duration::ZERO),
            inactivity_timeout: Some(Duration::from_secs(30)),
            keys: vec![key],
            ..Default::default()
        };
        let mut server = TestSshServer {
            root: Arc::new(root),
        };
        let handle = tokio::spawn(async move {
            let _ = server
                .run_on_address(Arc::new(config), ("127.0.0.1", port))
                .await;
        });
        wait_for_port(port).await;
        (port, fingerprint, handle)
    }

    #[derive(Clone)]
    struct TestSshServer {
        root: Arc<PathBuf>,
    }

    impl russh::server::Server for TestSshServer {
        type Handler = TestSshSession;

        fn new_client(&mut self, _: Option<SocketAddr>) -> Self::Handler {
            TestSshSession {
                channels: Arc::new(tokio::sync::Mutex::new(HashMap::new())),
                sftp_root: Arc::clone(&self.root),
            }
        }
    }

    struct TestSshSession {
        channels: Arc<tokio::sync::Mutex<HashMap<ChannelId, Channel<Msg>>>>,
        sftp_root: Arc<PathBuf>,
    }

    impl russh::server::Handler for TestSshSession {
        type Error = anyhow::Error;

        async fn auth_password(&mut self, user: &str, password: &str) -> Result<Auth, Self::Error> {
            Ok(if user == "test" && password == "test" {
                Auth::Accept
            } else {
                Auth::Reject {
                    proceed_with_methods: None,
                    partial_success: false,
                }
            })
        }

        async fn channel_open_session(
            &mut self,
            channel: Channel<Msg>,
            reply: ChannelOpenHandle,
            _session: &mut Session,
        ) -> Result<(), Self::Error> {
            self.channels.lock().await.insert(channel.id(), channel);
            reply.accept().await;
            Ok(())
        }

        async fn subsystem_request(
            &mut self,
            channel_id: ChannelId,
            name: &str,
            session: &mut Session,
        ) -> Result<(), Self::Error> {
            if name != "sftp" {
                session.channel_failure(channel_id)?;
                return Ok(());
            }
            let channel = self
                .channels
                .lock()
                .await
                .remove(&channel_id)
                .ok_or_else(|| anyhow::anyhow!("missing SSH channel"))?;
            session.channel_success(channel_id)?;
            russh_sftp::server::run(
                channel.into_stream(),
                TestSftpFilesystem::new((*self.sftp_root).clone()),
            )
            .await;
            Ok(())
        }
    }

    struct TestSftpFilesystem {
        root: PathBuf,
        files: HashMap<String, StdFile>,
        next_handle: u64,
    }

    impl TestSftpFilesystem {
        fn new(root: PathBuf) -> Self {
            Self {
                root,
                files: HashMap::new(),
                next_handle: 1,
            }
        }

        fn local_path(&self, remote: &str) -> Result<PathBuf, StatusCode> {
            let mut path = self.root.clone();
            for segment in remote
                .replace('\\', "/")
                .split('/')
                .filter(|segment| !segment.is_empty() && *segment != ".")
            {
                if segment == ".." {
                    return Err(StatusCode::PermissionDenied);
                }
                path.push(segment);
            }
            Ok(path)
        }

        fn ok(id: u32) -> Status {
            Status {
                id,
                status_code: StatusCode::Ok,
                error_message: "Ok".into(),
                language_tag: "en-US".into(),
            }
        }
    }

    impl russh_sftp::server::Handler for TestSftpFilesystem {
        type Error = StatusCode;

        fn unimplemented(&self) -> Self::Error {
            StatusCode::OpUnsupported
        }

        async fn open(
            &mut self,
            id: u32,
            filename: SftpString,
            pflags: OpenFlags,
            _attrs: FileAttributes,
        ) -> Result<Handle, Self::Error> {
            let path = self.local_path(filename.as_str())?;
            if let Some(parent) = path.parent() {
                fs::create_dir_all(parent).map_err(|_| StatusCode::Failure)?;
            }
            let file = OpenOptions::from(pflags)
                .open(path)
                .map_err(|_| StatusCode::Failure)?;
            let handle = format!("file-{}", self.next_handle);
            self.next_handle += 1;
            self.files.insert(handle.clone(), file);
            Ok(Handle {
                id,
                handle: SftpHandle::from(handle),
            })
        }

        async fn close(&mut self, id: u32, handle: SftpHandle) -> Result<Status, Self::Error> {
            self.files
                .remove(&String::from_utf8_lossy(handle.as_bytes()).to_string());
            Ok(Self::ok(id))
        }

        async fn read(
            &mut self,
            id: u32,
            handle: SftpHandle,
            offset: u64,
            len: u32,
        ) -> Result<Data, Self::Error> {
            let key = String::from_utf8_lossy(handle.as_bytes()).to_string();
            let file = self.files.get_mut(&key).ok_or(StatusCode::Failure)?;
            file.seek(SeekFrom::Start(offset))
                .map_err(|_| StatusCode::Failure)?;
            let mut data = vec![0_u8; len as usize];
            let read = file.read(&mut data).map_err(|_| StatusCode::Failure)?;
            if read == 0 {
                return Err(StatusCode::Eof);
            }
            data.truncate(read);
            Ok(Data { id, data })
        }

        async fn write(
            &mut self,
            id: u32,
            handle: SftpHandle,
            offset: u64,
            data: Vec<u8>,
        ) -> Result<Status, Self::Error> {
            let key = String::from_utf8_lossy(handle.as_bytes()).to_string();
            let file = self.files.get_mut(&key).ok_or(StatusCode::Failure)?;
            file.seek(SeekFrom::Start(offset))
                .map_err(|_| StatusCode::Failure)?;
            file.write_all(&data).map_err(|_| StatusCode::Failure)?;
            Ok(Self::ok(id))
        }

        async fn stat(&mut self, id: u32, path: SftpString) -> Result<Attrs, Self::Error> {
            let local = self.local_path(path.as_str())?;
            let metadata = fs::metadata(local).map_err(|_| StatusCode::NoSuchFile)?;
            Ok(Attrs {
                id,
                attrs: FileAttributes::from(&metadata),
            })
        }

        async fn lstat(&mut self, id: u32, path: SftpString) -> Result<Attrs, Self::Error> {
            self.stat(id, path).await
        }

        async fn fstat(&mut self, id: u32, handle: SftpHandle) -> Result<Attrs, Self::Error> {
            let key = String::from_utf8_lossy(handle.as_bytes()).to_string();
            let file = self.files.get(&key).ok_or(StatusCode::Failure)?;
            let metadata = file.metadata().map_err(|_| StatusCode::Failure)?;
            Ok(Attrs {
                id,
                attrs: FileAttributes::from(&metadata),
            })
        }

        async fn mkdir(
            &mut self,
            id: u32,
            path: SftpString,
            _attrs: FileAttributes,
        ) -> Result<Status, Self::Error> {
            let local = self.local_path(path.as_str())?;
            fs::create_dir_all(local).map_err(|_| StatusCode::Failure)?;
            Ok(Self::ok(id))
        }

        async fn remove(&mut self, id: u32, filename: SftpString) -> Result<Status, Self::Error> {
            let local = self.local_path(filename.as_str())?;
            fs::remove_file(local).map_err(|_| StatusCode::Failure)?;
            Ok(Self::ok(id))
        }

        async fn rename(
            &mut self,
            id: u32,
            oldpath: SftpString,
            newpath: SftpString,
        ) -> Result<Status, Self::Error> {
            let old = self.local_path(oldpath.as_str())?;
            let new = self.local_path(newpath.as_str())?;
            fs::rename(old, new).map_err(|_| StatusCode::Failure)?;
            Ok(Self::ok(id))
        }

        async fn realpath(&mut self, id: u32, path: SftpString) -> Result<Name, Self::Error> {
            Ok(Name {
                id,
                files: vec![File::dummy(format!("/{}", path.trim_matches('/')))],
            })
        }
    }

    async fn start_implicit_ftps_probe(cert: &[u8], key: &[u8]) -> u16 {
        // The ring provider is deprecated for lacking post-quantum algorithms; irrelevant for this loopback test server.
        #[allow(deprecated)]
        let _ = rustls::crypto::ring::default_provider().install_default();
        let cert = rustls::pki_types::CertificateDer::from(cert.to_vec());
        let key = rustls::pki_types::PrivatePkcs8KeyDer::from(key.to_vec());
        let config = rustls::ServerConfig::builder()
            .with_no_client_auth()
            .with_single_cert(vec![cert], key.into())
            .unwrap();
        let acceptor = tokio_rustls::TlsAcceptor::from(Arc::new(config));
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        listener.set_nonblocking(true).unwrap();
        let listener = tokio::net::TcpListener::from_std(listener).unwrap();
        tokio::spawn(async move {
            if let Ok((stream, _)) = listener.accept().await {
                if let Ok(tls) = acceptor.accept(stream).await {
                    let (read, mut write) = tokio::io::split(tls);
                    let _ = write.write_all(b"220 Implicit FTPS test\r\n").await;
                    let mut reader = tokio::io::BufReader::new(read);
                    loop {
                        let mut line = String::new();
                        if !matches!(
                            tokio::io::AsyncBufReadExt::read_line(&mut reader, &mut line).await,
                            Ok(read) if read > 0
                        ) {
                            break;
                        }
                        let command = line.trim().to_ascii_uppercase();
                        let response = if command.starts_with("USER ") {
                            "331 Password required\r\n"
                        } else if command.starts_with("PASS ") {
                            "230 Logged in\r\n"
                        } else if command == "PWD" {
                            "257 \"/\"\r\n"
                        } else if command.starts_with("MKD ") {
                            "257 \"/remote\"\r\n"
                        } else if command.starts_with("CWD ") {
                            "250 Directory changed\r\n"
                        } else if command == "QUIT" {
                            let _ = write.write_all(b"221 Bye\r\n").await;
                            break;
                        } else {
                            "200 Ok\r\n"
                        };
                        if write.write_all(response.as_bytes()).await.is_err() {
                            break;
                        }
                    }
                }
            }
        });
        port
    }
}
