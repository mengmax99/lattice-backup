use crate::models::{AudioInfo, MediaInfo, MediaStreamInfo, VideoInfo};
use serde::Deserialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};
use std::time::{SystemTime, UNIX_EPOCH};

const VIDEO_EXTENSIONS: &[&str] = &[
    "mp4", "mov", "m4v", "mkv", "avi", "webm", "wmv", "flv", "ts", "mts", "m2ts", "mpg", "mpeg",
    "3gp", "ogv",
];
const AUDIO_EXTENSIONS: &[&str] = &[
    "mp3", "flac", "wav", "aac", "m4a", "ogg", "opus", "wma", "aiff", "aif", "ape",
];
const IMAGE_EXTENSIONS: &[&str] = &[
    "jpg", "jpeg", "png", "heic", "heif", "tiff", "tif", "webp", "bmp", "gif",
];

#[derive(Debug, Deserialize)]
struct ProbeOutput {
    #[serde(default)]
    streams: Vec<ProbeStream>,
    format: Option<ProbeFormat>,
}

#[derive(Debug, Deserialize)]
struct ProbeFormat {
    format_name: Option<String>,
    duration: Option<String>,
    bit_rate: Option<String>,
    #[serde(default)]
    tags: HashMap<String, String>,
}

#[derive(Debug, Deserialize)]
struct ProbeStream {
    index: Option<u32>,
    codec_type: Option<String>,
    codec_name: Option<String>,
    codec_long_name: Option<String>,
    duration: Option<String>,
    bit_rate: Option<String>,
    width: Option<u32>,
    height: Option<u32>,
    avg_frame_rate: Option<String>,
    r_frame_rate: Option<String>,
    sample_rate: Option<String>,
    channels: Option<u32>,
    channel_layout: Option<String>,
    #[serde(default)]
    tags: HashMap<String, String>,
    disposition: Option<ProbeDisposition>,
}

#[derive(Debug, Deserialize)]
struct ProbeDisposition {
    attached_pic: Option<u8>,
}

pub fn is_supported_media(path: &Path) -> bool {
    path.extension()
        .and_then(|extension| extension.to_str())
        .map(|extension| {
            let extension = extension.to_ascii_lowercase();
            VIDEO_EXTENSIONS.contains(&extension.as_str())
                || AUDIO_EXTENSIONS.contains(&extension.as_str())
                || IMAGE_EXTENSIONS.contains(&extension.as_str())
        })
        .unwrap_or(false)
}

pub fn ffmpeg_tools_available() -> bool {
    command_output(Command::new(resolve_tool("ffprobe")).args(["-version"])).is_ok()
}

pub fn probe(path: &Path) -> Result<MediaInfo, String> {
    let output = command_output(
        Command::new(resolve_tool("ffprobe"))
            .args([
                "-v",
                "error",
                "-show_format",
                "-show_streams",
                "-of",
                "json",
            ])
            .arg(path),
    )?;
    let probe: ProbeOutput = serde_json::from_slice(&output.stdout)
        .map_err(|error| format!("解析媒体信息失败：{error}"))?;

    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    let image_by_extension = IMAGE_EXTENSIONS.contains(&extension.as_str());
    let video_stream = probe
        .streams
        .iter()
        .find(|stream| stream.codec_type.as_deref() == Some("video"));
    let audio_stream = probe
        .streams
        .iter()
        .find(|stream| stream.codec_type.as_deref() == Some("audio"));
    let attached_picture = video_stream
        .and_then(|stream| stream.disposition.as_ref())
        .and_then(|disposition| disposition.attached_pic)
        .unwrap_or(0)
        > 0;

    let kind = if image_by_extension {
        "image"
    } else if audio_stream.is_some() && (video_stream.is_none() || attached_picture) {
        "audio"
    } else if video_stream.is_some() {
        "video"
    } else {
        return Err("未发现音频、视频或图像轨道".into());
    };

    let tags = probe
        .format
        .as_ref()
        .map(|format| &format.tags)
        .cloned()
        .unwrap_or_default();
    let video = video_stream.and_then(|stream| {
        if attached_picture {
            return None;
        }
        Some(VideoInfo {
            codec: stream.codec_name.clone(),
            codec_long_name: stream.codec_long_name.clone(),
            width: stream.width,
            height: stream.height,
            frame_rate: stream
                .avg_frame_rate
                .as_deref()
                .and_then(parse_rate)
                .or_else(|| stream.r_frame_rate.as_deref().and_then(parse_rate)),
            bit_rate: stream.bit_rate.as_deref().and_then(parse_u64),
            pixel_format: stream
                .tags
                .get("pixel_format")
                .cloned()
                .or_else(|| stream.codec_long_name.clone()),
        })
    });
    let audio = audio_stream.map(|stream| AudioInfo {
        codec: stream.codec_name.clone(),
        codec_long_name: stream.codec_long_name.clone(),
        sample_rate: stream.sample_rate.as_deref().and_then(parse_u32),
        channels: stream.channels,
        channel_layout: stream.channel_layout.clone(),
        bit_rate: stream.bit_rate.as_deref().and_then(parse_u64),
    });
    let streams = probe
        .streams
        .iter()
        .map(|stream| MediaStreamInfo {
            index: stream.index,
            stream_type: stream.codec_type.clone(),
            codec: stream.codec_name.clone(),
            duration_seconds: stream.duration.as_deref().and_then(parse_f64),
            language: stream.tags.get("language").cloned(),
            width: stream.width,
            height: stream.height,
            sample_rate: stream.sample_rate.as_deref().and_then(parse_u32),
            channels: stream.channels,
            channel_layout: stream.channel_layout.clone(),
            bit_rate: stream.bit_rate.as_deref().and_then(parse_u64),
        })
        .collect();

    Ok(MediaInfo {
        kind: kind.into(),
        format_name: probe
            .format
            .as_ref()
            .and_then(|format| format.format_name.clone()),
        duration_seconds: probe
            .format
            .as_ref()
            .and_then(|format| format.duration.as_deref())
            .and_then(parse_f64),
        bit_rate: probe
            .format
            .as_ref()
            .and_then(|format| format.bit_rate.as_deref())
            .and_then(parse_u64),
        title: find_tag(&tags, &["title"]),
        artist: find_tag(&tags, &["artist"]),
        album: find_tag(&tags, &["album"]),
        album_artist: find_tag(&tags, &["album_artist", "albumartist"]),
        creation_time: find_tag(&tags, &["creation_time", "date"]),
        encoder: find_tag(&tags, &["encoder", "encoded_by"]),
        video,
        audio,
        streams,
        has_thumbnail: kind == "image" || kind == "video" || attached_picture,
        thumbnail_file: None,
        thumbnail_files: Vec::new(),
        thumbnail_error: None,
    })
}

pub fn extract_thumbnail(
    media: &MediaInfo,
    source: &Path,
    destination: &Path,
) -> Result<(), String> {
    if !media.has_thumbnail {
        return Err("文件没有可提取的画面或封面".into());
    }
    if let Some(parent) = destination.parent() {
        std::fs::create_dir_all(parent).map_err(|error| format!("无法创建缩略图目录：{error}"))?;
    }

    let mut command = Command::new(resolve_tool("ffmpeg"));
    command.args(["-nostdin", "-v", "error", "-y"]);
    if media.kind == "video" {
        let seek = media
            .duration_seconds
            .map(|duration| (duration * 0.1).clamp(0.2, 3.0))
            .unwrap_or(1.0);
        command.args(["-ss", &format!("{seek:.3}")]);
    }
    command
        .arg("-i")
        .arg(source)
        .args([
            "-map",
            "0:v:0",
            "-frames:v",
            "1",
            "-vf",
            "scale='min(640,iw)':-2",
            "-q:v",
            "3",
        ])
        .arg(destination);
    let output = command_output(&mut command)?;
    if !destination.is_file() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("未生成静帧：{}", stderr.trim()));
    }
    Ok(())
}

pub fn extract_thumbnails(
    media: &MediaInfo,
    source: &Path,
    destination_prefix: &Path,
    frame_count: usize,
) -> Result<Vec<PathBuf>, String> {
    let count = if media.kind == "video" {
        frame_count.clamp(1, 10)
    } else {
        1
    };
    if count == 1 {
        let destination = numbered_thumbnail_path(destination_prefix, 1);
        extract_thumbnail(media, source, &destination)?;
        return Ok(vec![destination]);
    }

    if !media.has_thumbnail {
        return Err("文件没有可提取的画面或封面".into());
    }
    let parent = destination_prefix
        .parent()
        .ok_or_else(|| "无效的静帧输出路径".to_string())?;
    std::fs::create_dir_all(parent).map_err(|error| format!("无法创建缩略图目录：{error}"))?;
    let stem = destination_prefix
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("thumbnail");
    let output_pattern = parent.join(format!("{stem}-%02d.jpg"));
    let duration = media.duration_seconds.unwrap_or_default().max(0.4);
    let interval = 0.2;
    let span = (count.saturating_sub(1) as f64) * interval;
    let latest_start = (duration - span - 0.15).max(0.0);
    let jitter = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|value| value.subsec_nanos() as f64 / 1_000_000_000.0)
        .unwrap_or(0.35);
    let start = latest_start * (0.1 + jitter * 0.8);
    let frame_count_arg = count.to_string();

    let mut command = Command::new(resolve_tool("ffmpeg"));
    command
        .args(["-nostdin", "-v", "error", "-y", "-ss"])
        .arg(format!("{start:.3}"))
        .arg("-i")
        .arg(source)
        .args([
            "-map",
            "0:v:0",
            "-an",
            "-sn",
            "-frames:v",
            &frame_count_arg,
            "-vf",
            "fps=5,scale='min(640,iw)':-2",
            "-q:v",
            "3",
            "-start_number",
            "1",
        ])
        .arg(&output_pattern);
    let output = command_output(&mut command)?;
    let files = (1..=count)
        .map(|index| numbered_thumbnail_path(destination_prefix, index))
        .filter(|path| path.is_file())
        .collect::<Vec<_>>();
    if files.is_empty() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("未生成连续静帧：{}", stderr.trim()));
    }
    Ok(files)
}

fn numbered_thumbnail_path(prefix: &Path, index: usize) -> PathBuf {
    PathBuf::from(format!("{}-{index:02}.jpg", prefix.display()))
}

pub(crate) fn resolve_tool(name: &str) -> String {
    let executable = if cfg!(windows) {
        format!("{name}.exe")
    } else {
        name.to_string()
    };
    let env_name = format!("LATTICE_{}", name.to_ascii_uppercase());
    if let Ok(path) = std::env::var(&env_name) {
        if Path::new(&path).is_file() {
            return path;
        }
    }
    if let Ok(executable_path) = std::env::current_exe() {
        if let Some(directory) = executable_path.parent() {
            let platform = platform_name();
            for candidate in [
                directory.join(&executable),
                directory.join("resources").join(&executable),
                directory
                    .join("resources")
                    .join("bin")
                    .join(platform)
                    .join(&executable),
                directory.join("bin").join(platform).join(&executable),
                directory.join("..").join("Resources").join(&executable),
                directory
                    .join("..")
                    .join("Resources")
                    .join("resources")
                    .join("bin")
                    .join(platform)
                    .join(&executable),
            ] {
                if candidate.is_file() {
                    return candidate.display().to_string();
                }
            }
        }
    }
    let platform = platform_name();
    let working_directory = std::env::current_dir().ok();
    let mut bases = vec![working_directory.clone()];
    if let Some(current) = &working_directory {
        bases.push(Some(current.join("src-tauri")));
        if let Some(parent) = current.parent() {
            bases.push(Some(parent.join("src-tauri")));
        }
    }
    for base in bases.into_iter().flatten() {
        let candidate = base
            .join("resources")
            .join("bin")
            .join(platform)
            .join(&executable);
        if candidate.is_file() {
            return candidate.display().to_string();
        }
    }
    name.to_string()
}

fn platform_name() -> &'static str {
    if cfg!(windows) {
        "windows"
    } else if cfg!(target_os = "macos") {
        "macos"
    } else {
        "linux"
    }
}

fn command_output(command: &mut Command) -> Result<Output, String> {
    hide_console_window(command);
    let output = command
        .output()
        .map_err(|error| format!("无法启动媒体分析工具：{error}"))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!(
            "媒体分析工具执行失败（{}）：{}",
            output.status,
            stderr.trim()
        ));
    }
    Ok(output)
}

#[cfg(windows)]
fn hide_console_window(command: &mut Command) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;
    command.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(windows))]
fn hide_console_window(_command: &mut Command) {}

fn parse_u64(value: &str) -> Option<u64> {
    value.parse().ok()
}

fn parse_u32(value: &str) -> Option<u32> {
    value.parse().ok()
}

fn parse_f64(value: &str) -> Option<f64> {
    value.parse().ok()
}

fn parse_rate(value: &str) -> Option<f64> {
    let (numerator, denominator) = value.split_once('/')?;
    let numerator = numerator.parse::<f64>().ok()?;
    let denominator = denominator.parse::<f64>().ok()?;
    if denominator <= 0.0 {
        None
    } else {
        Some(numerator / denominator)
    }
}

fn find_tag(tags: &HashMap<String, String>, keys: &[&str]) -> Option<String> {
    keys.iter().find_map(|key| {
        tags.iter()
            .find(|(candidate, _)| candidate.eq_ignore_ascii_case(key))
            .map(|(_, value)| value.clone())
    })
}

#[cfg(test)]
mod tests {
    use super::{
        extract_thumbnails, ffmpeg_tools_available, is_supported_media, probe, resolve_tool,
    };
    use std::path::Path;
    use std::process::Command;

    #[test]
    fn detects_supported_extensions() {
        assert!(is_supported_media(Path::new("clip.MP4")));
        assert!(is_supported_media(Path::new("music.flac")));
        assert!(is_supported_media(Path::new("photo.HEIC")));
        assert!(!is_supported_media(Path::new("archive.zip")));
    }

    #[test]
    fn probes_generated_video_when_ffmpeg_is_available() {
        if !ffmpeg_tools_available() {
            eprintln!("FFmpeg unavailable; skipping media probe test");
            return;
        }
        let directory = tempfile::tempdir().unwrap();
        let video = directory.path().join("fixture.mp4");
        let status = Command::new(resolve_tool("ffmpeg"))
            .args([
                "-nostdin",
                "-v",
                "error",
                "-y",
                "-f",
                "lavfi",
                "-i",
                "testsrc=size=320x180:rate=25",
                "-f",
                "lavfi",
                "-i",
                "sine=frequency=440:sample_rate=48000",
                "-t",
                "3",
                "-c:v",
                "mpeg4",
                "-c:a",
                "aac",
            ])
            .arg(&video)
            .status()
            .unwrap();
        assert!(status.success());
        let info = probe(&video).unwrap();
        assert_eq!(info.kind, "video");
        assert_eq!(info.video.as_ref().unwrap().width, Some(320));
        assert!(info.audio.is_some());
        assert!(info.has_thumbnail);
        let frames = extract_thumbnails(
            &info,
            &video,
            &directory.path().join("frames").join("sequence"),
            10,
        )
        .unwrap();
        assert_eq!(frames.len(), 10);
        assert!(frames.iter().all(|frame| frame.is_file()));
    }
}
