mod backup;
mod diagnostics;
mod media;
mod models;
mod remote;
mod report;
mod report_i18n;
mod scanner;
mod snapshots;
mod system;

use backup::BackupJobContext;
use models::{
    BackupRequest, BackupSummary, DestinationProfile, JobProgressSnapshot, RemoteConnectionInfo,
    RemoteProfile, RemoteTransferProgress, RemoteTransferRequest, RemoteTransferSummary,
    ScanManifest, ScanProgress, ScanRequest, ScanSummary,
};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Default)]
struct AppState {
    jobs: Mutex<HashMap<String, ScanManifest>>,
    scans: Mutex<HashMap<String, ScanSummary>>,
    cancellations: Mutex<HashMap<String, Arc<AtomicBool>>>,
    remote_cancellations: Mutex<HashMap<String, Arc<AtomicBool>>>,
    scan_cancel: Mutex<Option<Arc<AtomicBool>>>,
    scan_progress: Mutex<Option<ScanProgress>>,
    backup_progress: Mutex<Option<models::BackupProgress>>,
    backup_pauses: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

#[tauri::command]
async fn scan_job(
    app: AppHandle,
    state: State<'_, AppState>,
    request: ScanRequest,
) -> Result<ScanSummary, String> {
    let cancel = Arc::new(AtomicBool::new(false));
    if let Ok(mut slot) = state.scan_progress.lock() {
        *slot = None;
    }
    *state
        .scan_cancel
        .lock()
        .map_err(|_| "扫描取消锁不可用".to_string())? = Some(Arc::clone(&cancel));
    let progress_app = app.clone();
    let emit = move |progress: ScanProgress| {
        if let Ok(mut slot) = progress_app.state::<AppState>().scan_progress.lock() {
            *slot = Some(progress.clone());
        }
        let _ = progress_app.emit("scan-progress", progress);
    };
    let request_for_worker = request.clone();
    let cancel_for_worker = Arc::clone(&cancel);
    let joined = tauri::async_runtime::spawn_blocking(move || {
        scanner::scan_job(&request_for_worker, cancel_for_worker, emit)
    })
    .await;
    if let Ok(mut slot) = state.scan_cancel.lock() {
        *slot = None;
    }
    let result = joined.map_err(|error| format!("扫描任务异常退出：{error}"))??;
    let (summary, manifest) = result;
    let session_id = summary.session_id.clone();
    state
        .cancellations
        .lock()
        .map_err(|_| "扫描状态锁不可用".to_string())?
        .insert(session_id.clone(), cancel);
    state
        .jobs
        .lock()
        .map_err(|_| "任务存储锁不可用".to_string())?
        .insert(session_id.clone(), manifest);
    state
        .scans
        .lock()
        .map_err(|_| "扫描结果锁不可用".to_string())?
        .insert(session_id, summary.clone());
    Ok(summary)
}

#[tauri::command]
async fn run_backup(
    app: AppHandle,
    state: State<'_, AppState>,
    request: BackupRequest,
) -> Result<BackupSummary, String> {
    let manifest = state
        .jobs
        .lock()
        .map_err(|_| "任务存储锁不可用".to_string())?
        .get(&request.session_id)
        .cloned()
        .ok_or_else(|| "扫描会话已失效，请重新扫描".to_string())?;
    let scan_summary = state
        .scans
        .lock()
        .map_err(|_| "扫描结果锁不可用".to_string())?
        .get(&request.session_id)
        .cloned()
        .ok_or_else(|| "扫描结果已失效，请重新扫描".to_string())?;
    let cancel = {
        let mut cancellations = state
            .cancellations
            .lock()
            .map_err(|_| "取消状态锁不可用".to_string())?;
        cancellations
            .entry(request.session_id.clone())
            .or_insert_with(|| Arc::new(AtomicBool::new(false)))
            .store(false, Ordering::Relaxed);
        Arc::clone(
            cancellations
                .get(&request.session_id)
                .expect("cancel token inserted"),
        )
    };

    let pause_session_id = request.session_id.clone();
    let pause = Arc::new(AtomicBool::new(false));
    if let Ok(mut slot) = state.backup_progress.lock() {
        *slot = None;
    }
    state
        .backup_pauses
        .lock()
        .map_err(|_| "备份暂停锁不可用".to_string())?
        .insert(pause_session_id.clone(), Arc::clone(&pause));
    let progress_app = app.clone();
    let emit: Arc<dyn Fn(models::BackupProgress) + Send + Sync> = Arc::new(move |progress| {
        if let Ok(mut slot) = progress_app.state::<AppState>().backup_progress.lock() {
            *slot = Some(progress.clone());
        }
        let _ = progress_app.emit("backup-progress", progress);
    });
    let context = BackupJobContext {
        scan_summary,
        manifest,
    };
    let joined = tauri::async_runtime::spawn_blocking(move || {
        backup::run_backup(context, &request, cancel, emit, pause)
    })
    .await;
    if let Ok(mut pauses) = state.backup_pauses.lock() {
        pauses.remove(&pause_session_id);
    }
    joined.map_err(|error| format!("备份任务异常退出：{error}"))?
}

#[tauri::command]
fn cancel_job(state: State<'_, AppState>, session_id: String) -> Result<(), String> {
    let cancellations = state
        .cancellations
        .lock()
        .map_err(|_| "取消状态锁不可用".to_string())?;
    if let Some(flag) = cancellations.get(&session_id) {
        flag.store(true, Ordering::Relaxed);
    }
    Ok(())
}

#[tauri::command]
fn cancel_scan(state: State<'_, AppState>) -> Result<(), String> {
    let guard = state
        .scan_cancel
        .lock()
        .map_err(|_| "扫描取消锁不可用".to_string())?;
    if let Some(flag) = guard.as_ref() {
        flag.store(true, Ordering::Relaxed);
    }
    Ok(())
}

#[tauri::command]
fn set_job_paused(
    state: State<'_, AppState>,
    session_id: String,
    paused: bool,
) -> Result<(), String> {
    let pauses = state
        .backup_pauses
        .lock()
        .map_err(|_| "备份暂停锁不可用".to_string())?;
    if let Some(flag) = pauses.get(&session_id) {
        flag.store(paused, Ordering::Relaxed);
    }
    Ok(())
}

#[tauri::command]
fn get_job_progress(state: State<'_, AppState>) -> Result<JobProgressSnapshot, String> {
    let scan = state
        .scan_progress
        .lock()
        .map_err(|_| "扫描进度锁不可用".to_string())?
        .clone();
    let backup = state
        .backup_progress
        .lock()
        .map_err(|_| "备份进度锁不可用".to_string())?
        .clone();
    let backup_paused = state
        .backup_pauses
        .lock()
        .map_err(|_| "备份暂停锁不可用".to_string())?
        .values()
        .any(|flag| flag.load(Ordering::Relaxed));
    Ok(JobProgressSnapshot {
        scan,
        backup,
        backup_paused,
    })
}

#[tauri::command]
fn inspect_destination(path: String) -> DestinationProfile {
    diagnostics::log("inspect_destination start");
    system::inspect_path(&path)
}

#[tauri::command]
async fn inspect_destinations(paths: Vec<String>) -> Result<Vec<DestinationProfile>, String> {
    let path_count = paths.len();
    tauri::async_runtime::spawn_blocking(move || {
        diagnostics::log(format!("inspect_destinations start count={path_count}"));
        let guarded = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            paths
                .iter()
                .map(|path| system::inspect_path(path))
                .collect::<Vec<_>>()
        }));
        match guarded {
            Ok(profiles) => {
                diagnostics::log(format!(
                    "inspect_destinations complete count={}",
                    profiles.len()
                ));
                Ok(profiles)
            }
            Err(_) => {
                diagnostics::log("inspect_destinations panic was caught");
                Err("分析网络目标时发生内部错误，请查看诊断日志".to_string())
            }
        }
    })
    .await
    .map_err(|error| format!("网络目标检测线程异常：{error}"))?
}

#[tauri::command]
fn open_path(path: String) -> Result<(), String> {
    system::open_path(&path)
}

#[tauri::command]
fn open_network_location(location: String) -> Result<(), String> {
    diagnostics::log("open_network_location requested");
    system::open_network_location(&location)
}

#[tauri::command]
fn write_diagnostic(event: String, detail: Option<String>) -> Result<(), String> {
    diagnostics::log(format!(
        "UI event={event} detail={}",
        detail.unwrap_or_default()
    ));
    Ok(())
}

#[tauri::command]
fn open_log_directory() -> Result<(), String> {
    let directory = diagnostics::log_directory();
    std::fs::create_dir_all(&directory).map_err(|error| format!("无法创建日志目录：{error}"))?;
    system::open_path(&directory.display().to_string())
}

#[tauri::command]
fn open_diagnostic_log() -> Result<(), String> {
    diagnostics::log("open diagnostic log requested");
    system::open_path(&diagnostics::log_path().display().to_string())
}

#[tauri::command]
fn export_diagnostics(destination: String) -> Result<String, String> {
    diagnostics::export_diagnostic_report(&destination)
}

#[tauri::command]
fn diagnostic_log_path() -> String {
    diagnostics::log_path().display().to_string()
}

#[tauri::command]
fn save_remote_credential(profile_id: String, password: String) -> Result<(), String> {
    diagnostics::log(format!("save_remote_credential profile={profile_id}"));
    remote::save_remote_password(&profile_id, &password)
}

#[tauri::command]
fn delete_remote_credential(profile_id: String) -> Result<(), String> {
    diagnostics::log(format!("delete_remote_credential profile={profile_id}"));
    remote::delete_remote_password(&profile_id)
}

#[tauri::command]
fn remote_credential_exists(profile_id: String) -> bool {
    remote::has_remote_password(&profile_id)
}

#[tauri::command]
async fn test_remote_connection(profile: RemoteProfile) -> Result<RemoteConnectionInfo, String> {
    diagnostics::log(format!(
        "test_remote_connection protocol={:?} port={}",
        profile.protocol,
        profile.effective_port()
    ));
    remote::test_saved_remote_connection(&profile).await
}

#[tauri::command]
async fn run_remote_transfer(
    app: AppHandle,
    state: State<'_, AppState>,
    request: RemoteTransferRequest,
) -> Result<RemoteTransferSummary, String> {
    diagnostics::log(format!(
        "run_remote_transfer job={} profile={} protocol={:?} sources={}",
        request.job_id,
        request.profile.id,
        request.profile.protocol,
        request.sources.len()
    ));
    let cancel = Arc::new(AtomicBool::new(false));
    state
        .remote_cancellations
        .lock()
        .map_err(|_| "远程任务状态锁不可用".to_string())?
        .insert(request.job_id.clone(), Arc::clone(&cancel));
    let progress_app = app.clone();
    let emit: Arc<dyn Fn(RemoteTransferProgress) + Send + Sync> = Arc::new(move |progress| {
        let _ = progress_app.emit("remote-progress", progress);
    });
    let job_id = request.job_id.clone();
    let result = remote::run_saved_remote_transfer(request, cancel, emit).await;
    if let Ok(mut jobs) = state.remote_cancellations.lock() {
        jobs.remove(&job_id);
    }
    result
}

#[tauri::command]
fn cancel_remote_job(state: State<'_, AppState>, job_id: String) -> Result<(), String> {
    let jobs = state
        .remote_cancellations
        .lock()
        .map_err(|_| "远程任务状态锁不可用".to_string())?;
    if let Some(cancel) = jobs.get(&job_id) {
        cancel.store(true, Ordering::Relaxed);
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    diagnostics::install_panic_hook();
    diagnostics::log(format!(
        "application start version={} platform={}",
        env!("CARGO_PKG_VERSION"),
        std::env::consts::OS
    ));
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            scan_job,
            run_backup,
            cancel_job,
            cancel_scan,
            set_job_paused,
            get_job_progress,
            inspect_destination,
            inspect_destinations,
            open_path,
            open_network_location,
            write_diagnostic,
            open_log_directory,
            open_diagnostic_log,
            export_diagnostics,
            diagnostic_log_path,
            save_remote_credential,
            delete_remote_credential,
            remote_credential_exists,
            test_remote_connection,
            run_remote_transfer,
            cancel_remote_job
        ])
        .run(tauri::generate_context!())
        .expect("error while running Lattice Backup");
}
