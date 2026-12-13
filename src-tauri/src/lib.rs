mod backup;
mod diagnostics;
mod diff;
mod media;
mod mhl;
mod models;
mod remote;
mod report;
mod report_i18n;
mod restore;
mod scanner;
mod snapshots;
mod sync_ext;
mod system;
mod verify;

use crate::sync_ext::MutexRecover;
use backup::BackupJobContext;
use models::{
    BackupRequest, BackupSummary, DestinationProfile, JobProgressSnapshot, MhlExportRequest,
    MhlExportResult, MhlVerifyRequest, MhlVerifySummary, RemoteConnectionInfo, RemoteProfile,
    RemoteTransferProgress, RemoteTransferRequest, RemoteTransferSummary, RestoreDiscovery,
    RestoreFileListRequest, RestoreFilePage, RestoreProgress, RestoreRequest, RestoreSummary,
    ScanManifest, ScanProgress, ScanRequest, ScanSummary, SnapshotDiffSummary, VerifyProgress,
    VerifyRequest, VerifySummary,
};
use std::collections::HashMap;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};

static CLOSE_TO_TRAY: AtomicBool = AtomicBool::new(true);

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

#[tauri::command]
fn set_close_to_tray(enabled: bool) {
    CLOSE_TO_TRAY.store(enabled, Ordering::Relaxed);
}

struct TrayMenu {
    show: MenuItem<tauri::Wry>,
    quit: MenuItem<tauri::Wry>,
}

fn tray_labels(language: &str) -> (&'static str, &'static str) {
    match language {
        "en-US" => ("Show window", "Quit"),
        "fr-FR" => ("Afficher la fenêtre", "Quitter"),
        "ru-RU" => ("Показать окно", "Выход"),
        "ko-KR" => ("창 표시", "종료"),
        "ar-SA" => ("إظهار النافذة", "إنهاء"),
        _ => ("显示主窗口", "退出"),
    }
}

#[tauri::command]
fn set_tray_language(language: String, menu: State<'_, TrayMenu>) {
    let (show_text, quit_text) = tray_labels(&language);
    if let Err(error) = menu.show.set_text(show_text) {
        diagnostics::log(format!("无法更新托盘“显示”菜单：{error}"));
    }
    if let Err(error) = menu.quit.set_text(quit_text) {
        diagnostics::log(format!("无法更新托盘“退出”菜单：{error}"));
    }
}

fn active_job_count(state: &AppState) -> usize {
    let scan = state.scan_cancel.lock_recover().as_ref().is_some() as usize;
    scan + state.backup_pauses.lock_recover().len()
        + state.restore_pauses.lock_recover().len()
        + state.verify_pauses.lock_recover().len()
        + state.mhl_pauses.lock_recover().len()
        + state.remote_cancellations.lock_recover().len()
}

fn cancel_all_jobs(state: &AppState) {
    if let Some(token) = state.scan_cancel.lock_recover().as_ref() {
        token.store(true, Ordering::Relaxed);
    }
    for token in state.cancellations.lock_recover().values() {
        token.store(true, Ordering::Relaxed);
    }
    for token in state.restore_cancellations.lock_recover().values() {
        token.store(true, Ordering::Relaxed);
    }
    for token in state.verify_cancellations.lock_recover().values() {
        token.store(true, Ordering::Relaxed);
    }
    for token in state.mhl_cancellations.lock_recover().values() {
        token.store(true, Ordering::Relaxed);
    }
    for token in state.remote_cancellations.lock_recover().values() {
        token.store(true, Ordering::Relaxed);
    }
}

fn request_quit(app: &AppHandle) {
    if active_job_count(&app.state::<AppState>()) > 0 {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.show();
            let _ = window.unminimize();
            let _ = window.set_focus();
            let _ = window.emit("request-quit", ());
        } else {
            app.exit(0);
        }
    } else {
        app.exit(0);
    }
}

#[tauri::command]
fn quit_app(app: AppHandle, state: State<'_, AppState>) {
    cancel_all_jobs(&state);
    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(1200));
        handle.exit(0);
    });
}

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
    restore_cancellations: Mutex<HashMap<String, Arc<AtomicBool>>>,
    restore_pauses: Mutex<HashMap<String, Arc<AtomicBool>>>,
    restore_progress: Mutex<Option<RestoreProgress>>,
    verify_cancellations: Mutex<HashMap<String, Arc<AtomicBool>>>,
    verify_pauses: Mutex<HashMap<String, Arc<AtomicBool>>>,
    verify_progress: Mutex<Option<VerifyProgress>>,
    mhl_cancellations: Mutex<HashMap<String, Arc<AtomicBool>>>,
    mhl_pauses: Mutex<HashMap<String, Arc<AtomicBool>>>,
    restore_manifests: Arc<restore::ManifestCache>,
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
    let restore = state
        .restore_progress
        .lock()
        .map_err(|_| "恢复进度锁不可用".to_string())?
        .clone();
    let restore_paused = state
        .restore_pauses
        .lock()
        .map_err(|_| "恢复暂停锁不可用".to_string())?
        .values()
        .any(|flag| flag.load(Ordering::Relaxed));
    let verify = state
        .verify_progress
        .lock()
        .map_err(|_| "验证进度锁不可用".to_string())?
        .clone();
    let verify_paused = state
        .verify_pauses
        .lock()
        .map_err(|_| "验证暂停锁不可用".to_string())?
        .values()
        .any(|flag| flag.load(Ordering::Relaxed));
    Ok(JobProgressSnapshot {
        scan,
        backup,
        backup_paused,
        restore,
        restore_paused,
        verify,
        verify_paused,
    })
}

#[tauri::command]
async fn discover_restore_snapshots(
    state: State<'_, AppState>,
    path: String,
) -> Result<RestoreDiscovery, String> {
    let cache = Arc::clone(&state.restore_manifests);
    tauri::async_runtime::spawn_blocking(move || restore::discover_snapshots(&cache, &path))
        .await
        .map_err(|error| format!("扫描快照目录异常：{error}"))?
}

#[tauri::command]
async fn list_restore_files(
    state: State<'_, AppState>,
    request: RestoreFileListRequest,
) -> Result<RestoreFilePage, String> {
    let cache = Arc::clone(&state.restore_manifests);
    tauri::async_runtime::spawn_blocking(move || {
        let manifest = cache.get_or_load(Path::new(&request.manifest_path))?;
        Ok(restore::restore_file_page(&manifest, &request))
    })
    .await
    .map_err(|error| format!("读取快照文件列表异常：{error}"))?
}

#[tauri::command]
async fn run_restore(
    app: AppHandle,
    state: State<'_, AppState>,
    request: RestoreRequest,
) -> Result<RestoreSummary, String> {
    diagnostics::log(format!(
        "run_restore job={} snapshot={}",
        request.job_id, request.snapshot_id
    ));
    let manifest = {
        let cache = Arc::clone(&state.restore_manifests);
        let manifest_path = request.manifest_path.clone();
        tauri::async_runtime::spawn_blocking(move || cache.get_or_load(Path::new(&manifest_path)))
            .await
            .map_err(|error| format!("读取快照清单异常：{error}"))??
    };
    let cancel = Arc::new(AtomicBool::new(false));
    let pause = Arc::new(AtomicBool::new(false));
    {
        let mut cancellations = state
            .restore_cancellations
            .lock()
            .map_err(|_| "恢复取消锁不可用".to_string())?;
        cancellations.insert(request.job_id.clone(), Arc::clone(&cancel));
        let mut pauses = state
            .restore_pauses
            .lock()
            .map_err(|_| "恢复暂停锁不可用".to_string())?;
        pauses.insert(request.job_id.clone(), Arc::clone(&pause));
    }
    if let Ok(mut slot) = state.restore_progress.lock() {
        *slot = None;
    }
    let job_id = request.job_id.clone();
    let progress_app = app.clone();
    let emit: restore::RestoreEmit = Arc::new(move |progress| {
        if let Ok(mut slot) = progress_app.state::<AppState>().restore_progress.lock() {
            *slot = Some(progress.clone());
        }
        let _ = progress_app.emit("restore-progress", progress);
    });
    let joined = tauri::async_runtime::spawn_blocking(move || {
        restore::run_restore(&request, manifest, cancel, pause, emit)
    })
    .await;
    if let Ok(mut jobs) = state.restore_cancellations.lock() {
        jobs.remove(&job_id);
    }
    if let Ok(mut jobs) = state.restore_pauses.lock() {
        jobs.remove(&job_id);
    }
    joined.map_err(|error| format!("恢复任务异常退出：{error}"))?
}

#[tauri::command]
fn cancel_restore(state: State<'_, AppState>, job_id: String) -> Result<(), String> {
    let jobs = state
        .restore_cancellations
        .lock()
        .map_err(|_| "恢复取消锁不可用".to_string())?;
    if let Some(cancel) = jobs.get(&job_id) {
        cancel.store(true, Ordering::Relaxed);
    }
    Ok(())
}

#[tauri::command]
fn set_restore_paused(
    state: State<'_, AppState>,
    job_id: String,
    paused: bool,
) -> Result<(), String> {
    let pauses = state
        .restore_pauses
        .lock()
        .map_err(|_| "恢复暂停锁不可用".to_string())?;
    if let Some(flag) = pauses.get(&job_id) {
        flag.store(paused, Ordering::Relaxed);
    }
    Ok(())
}

#[tauri::command]
async fn compare_snapshots(
    state: State<'_, AppState>,
    base_manifest_path: String,
    compare_manifest_path: String,
) -> Result<SnapshotDiffSummary, String> {
    let cache = Arc::clone(&state.restore_manifests);
    tauri::async_runtime::spawn_blocking(move || {
        let base = cache.get_or_load(Path::new(&base_manifest_path))?;
        let compare = cache.get_or_load(Path::new(&compare_manifest_path))?;
        Ok(diff::compare_manifests(
            &base,
            &compare,
            &base_manifest_path,
            &compare_manifest_path,
        ))
    })
    .await
    .map_err(|error| format!("对比快照异常：{error}"))?
}

#[tauri::command]
async fn run_verify(
    app: AppHandle,
    state: State<'_, AppState>,
    request: VerifyRequest,
) -> Result<VerifySummary, String> {
    diagnostics::log(format!(
        "run_verify job={} snapshot={}",
        request.job_id, request.snapshot_id
    ));
    let manifest = {
        let cache = Arc::clone(&state.restore_manifests);
        let manifest_path = request.manifest_path.clone();
        tauri::async_runtime::spawn_blocking(move || cache.get_or_load(Path::new(&manifest_path)))
            .await
            .map_err(|error| format!("读取快照清单异常：{error}"))??
    };
    let cancel = Arc::new(AtomicBool::new(false));
    let pause = Arc::new(AtomicBool::new(false));
    {
        let mut cancellations = state
            .verify_cancellations
            .lock()
            .map_err(|_| "验证取消锁不可用".to_string())?;
        cancellations.insert(request.job_id.clone(), Arc::clone(&cancel));
        let mut pauses = state
            .verify_pauses
            .lock()
            .map_err(|_| "验证暂停锁不可用".to_string())?;
        pauses.insert(request.job_id.clone(), Arc::clone(&pause));
    }
    if let Ok(mut slot) = state.verify_progress.lock() {
        *slot = None;
    }
    let job_id = request.job_id.clone();
    let progress_app = app.clone();
    let emit: verify::VerifyEmit = Arc::new(move |progress| {
        if let Ok(mut slot) = progress_app.state::<AppState>().verify_progress.lock() {
            *slot = Some(progress.clone());
        }
        let _ = progress_app.emit("verify-progress", progress);
    });
    let joined = tauri::async_runtime::spawn_blocking(move || {
        verify::run_verify(&request, &manifest, cancel, pause, emit)
    })
    .await;
    if let Ok(mut jobs) = state.verify_cancellations.lock() {
        jobs.remove(&job_id);
    }
    if let Ok(mut jobs) = state.verify_pauses.lock() {
        jobs.remove(&job_id);
    }
    joined.map_err(|error| format!("验证任务异常退出：{error}"))?
}

#[tauri::command]
fn cancel_verify(state: State<'_, AppState>, job_id: String) -> Result<(), String> {
    let jobs = state
        .verify_cancellations
        .lock()
        .map_err(|_| "验证取消锁不可用".to_string())?;
    if let Some(cancel) = jobs.get(&job_id) {
        cancel.store(true, Ordering::Relaxed);
    }
    Ok(())
}

#[tauri::command]
fn set_verify_paused(
    state: State<'_, AppState>,
    job_id: String,
    paused: bool,
) -> Result<(), String> {
    let pauses = state
        .verify_pauses
        .lock()
        .map_err(|_| "验证暂停锁不可用".to_string())?;
    if let Some(flag) = pauses.get(&job_id) {
        flag.store(paused, Ordering::Relaxed);
    }
    Ok(())
}

fn mhl_progress_emitter(app: &AppHandle) -> verify::VerifyEmit {
    let app = app.clone();
    Arc::new(move |progress| {
        let _ = app.emit("mhl-progress", progress);
    })
}

fn register_mhl_job(
    state: &AppState,
    job_id: &str,
) -> Result<(Arc<AtomicBool>, Arc<AtomicBool>), String> {
    let cancel = Arc::new(AtomicBool::new(false));
    let pause = Arc::new(AtomicBool::new(false));
    state
        .mhl_cancellations
        .lock()
        .map_err(|_| "ASC MHL 取消锁不可用".to_string())?
        .insert(job_id.to_string(), Arc::clone(&cancel));
    state
        .mhl_pauses
        .lock()
        .map_err(|_| "ASC MHL 暂停锁不可用".to_string())?
        .insert(job_id.to_string(), Arc::clone(&pause));
    Ok((cancel, pause))
}

fn unregister_mhl_job(state: &AppState, job_id: &str) {
    if let Ok(mut jobs) = state.mhl_cancellations.lock() {
        jobs.remove(job_id);
    }
    if let Ok(mut jobs) = state.mhl_pauses.lock() {
        jobs.remove(job_id);
    }
}

#[tauri::command]
async fn export_mhl(
    app: AppHandle,
    state: State<'_, AppState>,
    request: MhlExportRequest,
) -> Result<MhlExportResult, String> {
    diagnostics::log(format!(
        "export_mhl job={} manifest={}",
        request.job_id, request.snapshot_manifest_path
    ));
    let (cancel, pause) = register_mhl_job(&state, &request.job_id)?;
    let job_id = request.job_id.clone();
    let emit = mhl_progress_emitter(&app);
    let joined = tauri::async_runtime::spawn_blocking(move || {
        mhl::export_mhl(&request, cancel, pause, emit)
    })
    .await;
    unregister_mhl_job(&state, &job_id);
    joined.map_err(|error| format!("ASC MHL 导出任务异常退出：{error}"))?
}

#[tauri::command]
async fn verify_mhl(
    app: AppHandle,
    state: State<'_, AppState>,
    request: MhlVerifyRequest,
) -> Result<MhlVerifySummary, String> {
    diagnostics::log(format!(
        "verify_mhl job={} mhl={}",
        request.job_id, request.mhl_path
    ));
    let (cancel, pause) = register_mhl_job(&state, &request.job_id)?;
    let job_id = request.job_id.clone();
    let emit = mhl_progress_emitter(&app);
    let joined = tauri::async_runtime::spawn_blocking(move || {
        mhl::run_mhl_verify(&request, cancel, pause, emit)
    })
    .await;
    unregister_mhl_job(&state, &job_id);
    joined.map_err(|error| format!("ASC MHL 校验任务异常退出：{error}"))?
}

#[tauri::command]
fn cancel_mhl(state: State<'_, AppState>, job_id: String) -> Result<(), String> {
    let jobs = state
        .mhl_cancellations
        .lock()
        .map_err(|_| "ASC MHL 取消锁不可用".to_string())?;
    if let Some(cancel) = jobs.get(&job_id) {
        cancel.store(true, Ordering::Relaxed);
    }
    Ok(())
}

#[tauri::command]
fn set_mhl_paused(state: State<'_, AppState>, job_id: String, paused: bool) -> Result<(), String> {
    let pauses = state
        .mhl_pauses
        .lock()
        .map_err(|_| "ASC MHL 暂停锁不可用".to_string())?;
    if let Some(flag) = pauses.get(&job_id) {
        flag.store(paused, Ordering::Relaxed);
    }
    Ok(())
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
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(AppState::default())
        .setup(|app| {
            let (show_label, quit_label) = tray_labels("zh-CN");
            let show = MenuItem::with_id(app, "show", show_label, true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", quit_label, true, None::<&str>)?;
            app.manage(TrayMenu {
                show: show.clone(),
                quit: quit.clone(),
            });
            let menu = Menu::with_items(app, &[&show, &quit])?;
            let mut tray = TrayIconBuilder::with_id("main-tray")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .tooltip("Lattice Backup")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show_main_window(app),
                    "quit" => request_quit(app),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main_window(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;

            if let Some(window) = app.get_webview_window("main") {
                let app_handle = app.handle().clone();
                let window_clone = window.clone();
                window.on_window_event(move |event| {
                    if let WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        if CLOSE_TO_TRAY.load(Ordering::Relaxed) {
                            let _ = window_clone.hide();
                        } else {
                            request_quit(&app_handle);
                        }
                    }
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            scan_job,
            run_backup,
            cancel_job,
            cancel_scan,
            set_job_paused,
            get_job_progress,
            set_close_to_tray,
            set_tray_language,
            quit_app,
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
            cancel_remote_job,
            discover_restore_snapshots,
            list_restore_files,
            compare_snapshots,
            run_restore,
            cancel_restore,
            set_restore_paused,
            run_verify,
            cancel_verify,
            set_verify_paused,
            export_mhl,
            verify_mhl,
            cancel_mhl,
            set_mhl_paused
        ])
        .run(tauri::generate_context!())
        .expect("error while running Lattice Backup");
}
