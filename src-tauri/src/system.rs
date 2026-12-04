use crate::models::DestinationProfile;
use std::path::{Path, PathBuf};

pub fn inspect_path(raw: &str) -> DestinationProfile {
    let input = PathBuf::from(raw);
    let probe = nearest_existing_path(&input);
    let transport = classify_transport(raw, &probe);
    let (workers, buffer_bytes, note) = match transport.as_str() {
        "network" => (
            2,
            1024 * 1024,
            "网络目标使用双流与 1 MB 缓冲区，优先保持链路持续饱和",
        ),
        "removable" => (
            2,
            4 * 1024 * 1024,
            "移动介质使用双流与 4 MB 缓冲区，在吞吐和随机写入之间折中",
        ),
        _ => (
            3,
            8 * 1024 * 1024,
            "本地磁盘使用三流与 8 MB 缓冲区，充分利用 NVMe/SATA 顺序吞吐",
        ),
    };
    let transport_label = match transport.as_str() {
        "network" => "局域网 / 网络卷",
        "removable" => "可移动磁盘",
        _ => "本地磁盘",
    };
    DestinationProfile {
        path: input.display().to_string(),
        label: input
            .file_name()
            .and_then(|value| value.to_str())
            .filter(|value| !value.is_empty())
            .unwrap_or(raw)
            .to_string(),
        transport,
        transport_label: transport_label.into(),
        recommended_workers: workers,
        recommended_buffer_bytes: buffer_bytes,
        available_bytes: fs2::available_space(&probe).ok(),
        optimization_note: note.into(),
    }
}

fn nearest_existing_path(path: &Path) -> PathBuf {
    let mut candidate = path.to_path_buf();
    loop {
        if candidate.exists() {
            return candidate;
        }
        if !candidate.pop() {
            return PathBuf::from(".");
        }
    }
}

fn classify_transport(raw: &str, probe: &Path) -> String {
    if raw.starts_with(r"\\") || raw.starts_with("//") {
        return "network".into();
    }
    #[cfg(windows)]
    {
        use std::os::windows::ffi::OsStrExt;
        use windows_sys::Win32::Storage::FileSystem::GetDriveTypeW;
        use windows_sys::Win32::System::WindowsProgramming::{
            DRIVE_FIXED, DRIVE_REMOTE, DRIVE_REMOVABLE,
        };
        let mut root = probe.as_os_str().encode_wide().collect::<Vec<_>>();
        while root.last().is_some_and(|value| *value == b'\\' as u16) {
            root.pop();
        }
        if root.len() >= 2 && root[1] == b':' as u16 {
            root.truncate(2);
            root.push(b'\\' as u16);
            root.push(0);
            let drive_type = unsafe { GetDriveTypeW(root.as_ptr()) };
            return match drive_type {
                DRIVE_REMOTE => "network",
                DRIVE_REMOVABLE => "removable",
                DRIVE_FIXED => "local",
                _ => "local",
            }
            .into();
        }
    }
    #[cfg(target_os = "macos")]
    {
        if probe.starts_with("/Volumes/") {
            return "removable".into();
        }
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let probe_text = probe.to_string_lossy();
        if probe_text.contains("/gvfs/")
            || probe_text.starts_with("/run/user/")
            || probe_text.starts_with("//")
        {
            return "network".into();
        }
        if probe_text.starts_with("/media/") || probe_text.starts_with("/mnt/") {
            return "removable".into();
        }
    }
    "local".into()
}

pub fn paths_overlap(source: &Path, target: &Path) -> bool {
    let source = std::fs::canonicalize(source).unwrap_or_else(|_| source.to_path_buf());
    let target_probe = nearest_existing_path(target);
    let target = std::fs::canonicalize(&target_probe).unwrap_or(target_probe);
    source == target || target.starts_with(&source)
}

pub fn open_path(path: &str) -> Result<(), String> {
    #[cfg(windows)]
    let status = std::process::Command::new("explorer.exe").arg(path).spawn();
    #[cfg(target_os = "macos")]
    let status = std::process::Command::new("open").arg(path).spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let status = std::process::Command::new("xdg-open").arg(path).spawn();

    status
        .map(|_| ())
        .map_err(|error| format!("无法打开路径：{error}"))
}

pub fn open_network_location(location: &str) -> Result<(), String> {
    let location = location.trim();
    if location.is_empty() {
        return Err("网络地址不能为空".into());
    }
    #[cfg(windows)]
    {
        let normalized = if location.starts_with("smb://") {
            location.replacen("smb://", r"\\", 1).replace('/', r"\")
        } else if location.starts_with("\\\\") {
            location.to_string()
        } else {
            format!(r"\\{location}")
        };
        std::process::Command::new("explorer.exe")
            .arg(normalized)
            .spawn()
            .map(|_| ())
            .map_err(|error| format!("无法打开网络位置：{error}"))
    }
    #[cfg(target_os = "macos")]
    {
        let url = if location.starts_with("smb://") {
            location.to_string()
        } else {
            format!("smb://{location}")
        };
        std::process::Command::new("open")
            .arg(url)
            .spawn()
            .map(|_| ())
            .map_err(|error| format!("无法打开网络位置：{error}"))
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let url = if location.starts_with("smb://") {
            location.to_string()
        } else {
            format!("smb://{location}")
        };
        std::process::Command::new("xdg-open")
            .arg(url)
            .spawn()
            .map(|_| ())
            .map_err(|error| format!("无法打开网络位置：{error}"))
    }
}

#[cfg(test)]
mod tests {
    use super::inspect_path;

    #[test]
    fn classifies_unc_as_network() {
        let profile = inspect_path(r"\\server\share\backup");
        assert_eq!(profile.transport, "network");
        assert_eq!(profile.recommended_buffer_bytes, 1024 * 1024);
    }

    #[test]
    fn inspects_configured_network_target_without_panicking() {
        let Ok(path) = std::env::var("LATTICE_TEST_NETWORK_TARGET") else {
            return;
        };
        let profile = inspect_path(&path);
        assert!(profile.available_bytes.is_some());
    }
}
