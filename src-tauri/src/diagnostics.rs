use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::sync::OnceLock;
use std::time::{SystemTime, UNIX_EPOCH};

const MAX_LOG_BYTES: u64 = 8 * 1024 * 1024;

pub fn log_directory() -> PathBuf {
    #[cfg(windows)]
    {
        if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
            return PathBuf::from(local_app_data)
                .join("com.lattice.backup")
                .join("logs");
        }
    }
    #[cfg(target_os = "macos")]
    {
        if let Ok(home) = std::env::var("HOME") {
            return PathBuf::from(home)
                .join("Library")
                .join("Logs")
                .join("LatticeBackup");
        }
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        if let Ok(state_home) = std::env::var("XDG_STATE_HOME") {
            return PathBuf::from(state_home).join("lattice-backup");
        }
        if let Ok(home) = std::env::var("HOME") {
            return PathBuf::from(home)
                .join(".local")
                .join("state")
                .join("lattice-backup");
        }
    }
    std::env::temp_dir().join("lattice-backup")
}

pub fn log_path() -> PathBuf {
    log_directory().join("lattice.log")
}

pub fn log(message: impl AsRef<str>) {
    let directory = log_directory();
    if fs::create_dir_all(&directory).is_err() {
        return;
    }
    let path = log_path();
    if fs::metadata(&path)
        .map(|metadata| metadata.len() > MAX_LOG_BYTES)
        .unwrap_or(false)
    {
        let _ = fs::rename(&path, directory.join("lattice.previous.log"));
    }
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(path) {
        let timestamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|duration| duration.as_secs())
            .unwrap_or(0);
        let _ = writeln!(file, "[{timestamp}] {}", message.as_ref());
    }
}

pub fn install_panic_hook() {
    let default_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |panic_info| {
        log(format!(
            "PANIC thread={:?} info={}\nbacktrace:\n{}",
            std::thread::current().name(),
            panic_info,
            std::backtrace::Backtrace::force_capture()
        ));
        default_hook(panic_info);
    }));
}

fn redaction_patterns() -> &'static [regex::Regex] {
    static PATTERNS: OnceLock<Vec<regex::Regex>> = OnceLock::new();
    PATTERNS.get_or_init(|| {
        [
            r"(?i)\b[a-z]:\\[^\r\n\t]+",
            r"\\\\[^\\\r\n\s]+\\[^\r\n\t]+",
            r"(?i)\b[a-z][a-z0-9+.-]*://[^\s]+",
            r"\b(?:\d{1,3}\.){3}\d{1,3}\b",
            r"(?i)\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b",
            r"(?i)\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b",
        ]
        .into_iter()
        .map(|pattern| regex::Regex::new(pattern).expect("valid diagnostic redaction pattern"))
        .collect()
    })
}

pub fn redact_diagnostic_text(input: &str) -> String {
    let mut output = input.to_string();
    for key in ["USERPROFILE", "LOCALAPPDATA", "APPDATA", "HOME"] {
        if let Ok(value) = std::env::var(key) {
            if !value.trim().is_empty() {
                output = output.replace(&value, &format!("%{key}%"));
            }
        }
    }

    let patterns = redaction_patterns();
    for (pattern, replacement) in patterns.iter().zip([
        "<LOCAL_PATH>",
        "<NETWORK_PATH>",
        "<REMOTE_URL>",
        "<IP>",
        "<EMAIL>",
        "<ID>",
    ]) {
        output = pattern.replace_all(&output, replacement).into_owned();
    }
    output
}

pub fn export_diagnostic_report(destination: &str) -> Result<String, String> {
    let path = PathBuf::from(destination);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| format!("无法创建诊断报告目录：{error}"))?;
    }

    let generated = chrono::Utc::now().to_rfc3339();
    let mut report = format!(
        "Lattice Backup diagnostic report\n\
         Generated: {generated}\n\
         Version: {}\n\
         Platform: {} {}\n\
         Privacy: local paths, network paths, URLs, IP addresses, email addresses, and UUIDs are redacted automatically. Review the file before uploading it.\n\n",
        env!("CARGO_PKG_VERSION"),
        std::env::consts::OS,
        std::env::consts::ARCH
    );

    for filename in ["lattice.log", "lattice.previous.log"] {
        report.push_str(&format!("--- {filename} ---\n"));
        match fs::read_to_string(log_directory().join(filename)) {
            Ok(content) => report.push_str(&redact_diagnostic_text(&content)),
            Err(_) => report.push_str("(not available)\n"),
        }
        if !report.ends_with('\n') {
            report.push('\n');
        }
        report.push('\n');
    }

    fs::write(&path, report).map_err(|error| format!("无法写入诊断报告：{error}"))?;
    log("diagnostic report exported");
    Ok(path.display().to_string())
}

#[cfg(test)]
mod tests {
    use super::{export_diagnostic_report, redact_diagnostic_text};

    #[test]
    fn redacts_common_sensitive_values() {
        let input = [
            r"C:\Users\alice\private\file.txt",
            r"\\nas.local\share",
            "user@example.com",
            "192.168.1.10",
            "smb://server/share",
            "123e4567-e89b-12d3-a456-426614174000",
        ]
        .join("\n");
        let redacted = redact_diagnostic_text(&input);
        assert!(!redacted.contains("alice"));
        assert!(!redacted.contains("nas.local"));
        assert!(!redacted.contains("user@example.com"));
        assert!(!redacted.contains("192.168.1.10"));
        assert!(!redacted.contains("server/share"));
        assert!(!redacted.contains("123e4567-e89b-12d3-a456-426614174000"));
    }

    #[test]
    fn writes_diagnostic_report_file() {
        let directory = tempfile::tempdir().expect("diagnostic test directory");
        let destination = directory.path().join("diagnostics.txt");
        export_diagnostic_report(destination.to_str().expect("UTF-8 test path"))
            .expect("diagnostic export");
        let report = std::fs::read_to_string(destination).expect("diagnostic report");
        assert!(report.contains("Lattice Backup diagnostic report"));
        assert!(report.contains(&format!("Version: {}", env!("CARGO_PKG_VERSION"))));
        assert!(report.contains("--- lattice.log ---"));
    }
}
