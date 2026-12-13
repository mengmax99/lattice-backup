//! Localized HTML, PDF, spreadsheet, JSON, CSV, and media report generation.

use crate::media;
use crate::models::{
    DestinationSummary, FileOutcome, MediaInfo, ReportArtifact, ReportDocument, ReportLanguage,
};
use crate::report_i18n;
use genpdf::elements;
use genpdf::fonts::{FontData, FontFamily};
use genpdf::style::{Color as PdfColor, Style};
use genpdf::{
    render, style, Context, Element, PageDecorator, Position, RenderResult, Rotation, Scale,
};
use image::{DynamicImage, GenericImageView, Rgb, RgbImage};
use rust_xlsxwriter::{Color, Format, Image, Workbook};
use std::borrow::Cow;
use std::fmt::Write as _;
use std::fs;
use std::path::{Path, PathBuf};
use unicode_bidi::{Level, ParagraphBidiInfo};

const PDF_FONT: &[u8] = include_bytes!("../resources/fonts/NotoSansSC-Medium.ttf");
const PDF_BOLD_FONT: &[u8] = include_bytes!("../resources/fonts/NotoSansSC-Bold.ttf");
const PDF_ARABIC_FONT: &[u8] = include_bytes!("../resources/fonts/Vazirmatn-Regular.ttf");
const PDF_ARABIC_BOLD_FONT: &[u8] = include_bytes!("../resources/fonts/Vazirmatn-Bold.ttf");
const PDF_KOREAN_FONT: &[u8] = include_bytes!("../resources/fonts/NanumGothic-Regular.ttf");
const PDF_KOREAN_BOLD_FONT: &[u8] = include_bytes!("../resources/fonts/NanumGothic-Bold.ttf");
const PDF_LATIN_FONT: &[u8] = include_bytes!("../resources/fonts/NotoSans-Regular.ttf");
const PDF_LATIN_BOLD_FONT: &[u8] = include_bytes!("../resources/fonts/NotoSans-Bold.ttf");

fn report_text(
    language: ReportLanguage,
    chinese: &'static str,
    english: &'static str,
) -> &'static str {
    report_i18n::text(language, chinese, english)
}

fn report_duration(milliseconds: u128, language: ReportLanguage) -> String {
    report_i18n::duration(milliseconds, language)
}

pub fn write_reports(
    document: &ReportDocument<'_>,
    destinations: &[DestinationSummary],
) -> Result<Vec<ReportArtifact>, String> {
    let mut artifacts = Vec::new();
    for destination in destinations {
        let report_dir = Path::new(&destination.job_root).join(".lattice-reports");
        let asset_dir = report_dir.join("assets");
        fs::create_dir_all(&asset_dir)
            .map_err(|error| format!("无法创建报告目录 {}：{error}", asset_dir.display()))?;

        let mut report_files = document.files.to_vec();
        let mut thumbnail_failures = 0usize;
        let mut thumbnail_count = 0usize;
        for (index, file) in report_files.iter_mut().enumerate() {
            let filename = thumbnail_stem(file, index);
            let source_path = file.source_path.clone();
            let Some(metadata) = file.media.as_mut() else {
                continue;
            };
            if !metadata.has_thumbnail {
                continue;
            }
            let thumbnail_prefix = asset_dir.join(&filename);
            match media::extract_thumbnails(
                metadata,
                Path::new(&source_path),
                &thumbnail_prefix,
                document.media_frame_count,
            ) {
                Ok(paths) => {
                    let relatives = paths
                        .iter()
                        .filter_map(|path| path.file_name())
                        .map(|name| format!("assets/{}", name.to_string_lossy()))
                        .collect::<Vec<_>>();
                    metadata.thumbnail_file = relatives.first().cloned();
                    metadata.thumbnail_files = relatives.clone();
                    thumbnail_count += relatives.len();
                }
                Err(error) => {
                    metadata.thumbnail_error = Some(error);
                    thumbnail_failures += 1;
                }
            }
        }

        let mut report_warnings = document.warnings.to_vec();
        if thumbnail_failures > 0 {
            report_warnings.push(match document.report_language {
                ReportLanguage::ZhCn => format!(
                    "{thumbnail_failures} 个媒体文件未能生成静帧，但源文件已按 {} 完成备份校验",
                    document.scan.hash_algorithm
                ),
                ReportLanguage::EnUs => format!(
                    "{thumbnail_failures} media files could not generate still frames, but source files were backed up and verified with {}",
                    document.scan.hash_algorithm
                ),
                _ => format!(
                    "{thumbnail_failures} media files could not generate still frames, but source files were backed up and verified with {}",
                    document.scan.hash_algorithm
                ),
            });
        }
        let enriched_document = ReportDocument {
            report_id: document.report_id,
            started_at: document.started_at,
            finished_at: document.finished_at,
            status: document.status,
            scan: document.scan,
            destinations: document.destinations,
            files: &report_files,
            warnings: &report_warnings,
            verify_after_copy: document.verify_after_copy,
            media_frame_count: document.media_frame_count,
            report_language: document.report_language,
            report_logo_path: document.report_logo_path,
        };

        let stem = format!("backup-report-{}", document.report_id);
        let json_path = report_dir.join(format!("{stem}.json"));
        let html_path = report_dir.join(format!("{stem}.html"));
        let csv_path = report_dir.join(format!("{stem}.csv"));
        let xlsx_path = report_dir.join(format!("{stem}.xlsx"));
        let pdf_path = report_dir.join(format!("{stem}.pdf"));

        let mut json_value = serde_json::to_value(&enriched_document)
            .map_err(|error| format!("序列化 JSON 报告失败：{error}"))?;
        if let Some(object) = json_value.as_object_mut() {
            object.insert(
                "mediaFiles".into(),
                serde_json::Value::from(document.scan.media_count),
            );
            object.insert(
                "thumbnailsGenerated".into(),
                serde_json::Value::from(thumbnail_count),
            );
            object.insert(
                "localizedMetadata".into(),
                serde_json::json!({
                    "language": report_i18n::language_code(document.report_language),
                    "title": report_text(
                        document.report_language,
                        "Lattice 备份完整性报告",
                        "Lattice Backup Integrity Report",
                    ),
                    "status": overall_status_text(document.status, document.report_language),
                    "direction": if document.report_language == ReportLanguage::ArSa {
                        "rtl"
                    } else {
                        "ltr"
                    },
                    "formats": ["html", "pdf", "xlsx", "json", "csv"],
                }),
            );
        }
        fs::write(
            &json_path,
            serde_json::to_string_pretty(&json_value)
                .map_err(|error| format!("格式化 JSON 报告失败：{error}"))?,
        )
        .map_err(|error| format!("写入 JSON 报告失败：{error}"))?;
        fs::write(&html_path, render_html(&enriched_document, thumbnail_count))
            .map_err(|error| format!("写入 HTML 报告失败：{error}"))?;
        fs::write(&csv_path, render_csv(&enriched_document))
            .map_err(|error| format!("写入 CSV 报告失败：{error}"))?;
        render_xlsx(&enriched_document, &report_dir, &xlsx_path)?;
        render_pdf(&enriched_document, &report_dir, &pdf_path)?;

        artifacts.push(ReportArtifact {
            destination: destination.root.clone(),
            json_path: json_path.display().to_string(),
            html_path: html_path.display().to_string(),
            csv_path: csv_path.display().to_string(),
            xlsx_path: xlsx_path.display().to_string(),
            pdf_path: pdf_path.display().to_string(),
        });
    }
    Ok(artifacts)
}

fn render_html(document: &ReportDocument<'_>, thumbnail_count: usize) -> String {
    let mut html = String::with_capacity(96 * 1024);
    let language = document.report_language;
    let status_label = if document.status != "completed" {
        report_text(
            language,
            "完成，但有项目需要检查",
            "Completed with items to review",
        )
    } else if document.verify_after_copy {
        report_text(language, "全部完成 · 已校验", "Completed · verified")
    } else {
        report_text(
            language,
            "备份完成 · 未执行复制后校验",
            "Backup complete · read-back verification disabled",
        )
    };
    let total_copied: u64 = document
        .destinations
        .iter()
        .map(|destination| destination.copied_bytes)
        .sum();
    let total_verified: u64 = document
        .destinations
        .iter()
        .map(|destination| destination.verified_files)
        .sum();
    let total_failed: u64 = document
        .destinations
        .iter()
        .map(|destination| destination.failed_files + destination.conflict_files)
        .sum();
    let total_reused: u64 = document
        .destinations
        .iter()
        .map(|destination| destination.reused_files)
        .sum();
    let total_hardlinks: u64 = document
        .destinations
        .iter()
        .map(|destination| destination.hardlink_files)
        .sum();
    let total_copy_fallbacks: u64 = document
        .destinations
        .iter()
        .map(|destination| destination.copy_fallback_files)
        .sum();
    let total_deleted_candidates: u64 = document
        .destinations
        .iter()
        .map(|destination| destination.deleted_candidates)
        .sum();
    let media_files: Vec<&FileOutcome> = document
        .files
        .iter()
        .filter(|file| file.media.is_some())
        .collect();
    let source_files_label = if document.scan.file_count == 1 {
        report_text(language, "个源文件", "source file")
    } else {
        report_text(language, "个源文件", "source files")
    };
    let targets_label = if document.destinations.len() == 1 {
        report_text(language, "个目标", "target")
    } else {
        report_text(language, "个目标", "targets")
    };
    let frame_cover_label = if thumbnail_count == 1 {
        report_text(language, "张静帧 / 封面", "still / cover")
    } else {
        report_text(language, "张静帧 / 封面", "stills / covers")
    };
    let snapshot_reuse_detail = format!(
        "{} {} · {} {} · {} {}",
        total_hardlinks,
        report_text(language, "个硬链接", "hard links"),
        total_copy_fallbacks,
        report_text(language, "个复制回退", "copy fallbacks"),
        total_deleted_candidates,
        report_text(language, "个删除候选", "deleted candidates")
    );
    let logo_markup = report_logo_data_uri(document.report_logo_path)
        .map(|source| format!(r#"<img class="report-logo" alt="Logo" src="{source}">"#))
        .unwrap_or_default();

    let _ = write!(
        html,
        r#"<!doctype html>
<html lang="{html_language}" dir="{html_direction}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{report_title}</title>
<style>
:root{{--ink:#10211f;--muted:#667773;--line:#dce6e2;--mint:#0d8f73;--paper:#f4f8f6;--warn:#b45b31;--dark:#10261f}}
@page{{size:A4 landscape;margin:10mm}}
*{{box-sizing:border-box}} body{{margin:0;background:var(--paper);color:var(--ink);font:14px/1.65 ui-sans-serif,-apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif}}
main{{max-width:1500px;margin:0 auto;padding:42px 34px 64px}} .eyebrow{{letter-spacing:.16em;text-transform:uppercase;color:var(--mint);font-weight:700;font-size:12px}}
h1{{font-size:38px;line-height:1.15;margin:12px 0 10px;letter-spacing:-.03em}} h2{{margin:38px 0 14px;font-size:21px;letter-spacing:-.02em}} .muted{{color:var(--muted)}}
.header{{padding:28px 30px;background:linear-gradient(135deg,var(--dark),#07130f);color:#effbf6;border-radius:22px;box-shadow:0 18px 50px rgba(12,36,27,.13)}}
.header h1{{margin-bottom:5px}} .header .eyebrow{{color:#68cfac}} .header .muted{{color:#8eaaa0}}
.status{{display:inline-flex;padding:6px 12px;border-radius:999px;background:#d9f2ea;color:#086b56;font-weight:700}} .header .status{{background:rgba(93,218,174,.13);color:#8ae5c5;border:1px solid rgba(115,226,187,.18)}}
.header-top{{display:flex;align-items:flex-start;justify-content:space-between;gap:26px}} .report-logo{{max-height:66px;max-width:220px;object-fit:contain;border-radius:12px;background:rgba(255,255,255,.94);padding:8px 10px;box-shadow:0 10px 24px rgba(0,0,0,.22)}}
.grid{{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:12px;margin:18px 0 0}} .card{{background:white;border:1px solid var(--line);border-radius:16px;padding:18px}}
.header-grid .card{{background:rgba(255,255,255,.055);border-color:rgba(255,255,255,.09)}} .header-grid .label,.header-grid .muted{{color:#8fa99f}}
.label{{font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.08em}} .value{{font-size:24px;font-weight:750;margin-top:7px}}
table{{width:100%;border-collapse:collapse;background:white;border:1px solid var(--line);border-radius:14px;overflow:hidden}} th,td{{padding:11px 13px;text-align:left;border-bottom:1px solid var(--line);vertical-align:top}} th{{background:#eef5f2;font-size:11px;text-transform:uppercase;color:#53645f}} tr:last-child td{{border-bottom:0}}
.ok{{color:var(--mint);font-weight:650}} .bad{{color:var(--warn);font-weight:650}} code{{font:12px ui-monospace,SFMono-Regular,Consolas,monospace;word-break:break-all}}
.warnings{{background:#fff5ef;border:1px solid #f1d4c5;border-radius:16px;padding:18px 22px}}
.media-stack{{display:flex;flex-direction:column;gap:18px}} .media-card{{display:grid;grid-template-columns:330px minmax(0,1fr);background:white;border:1px solid var(--line);border-radius:20px;overflow:hidden;box-shadow:0 14px 36px rgba(20,40,32,.06)}}
.media-info{{display:flex;flex-direction:column;gap:10px;padding:22px 22px 20px;border-right:1px solid var(--line)}}
.media-visual{{position:relative;display:flex;flex-direction:column;min-height:380px;padding:18px;background:linear-gradient(180deg,#f4f9f6,#eaf2ee)}}
.frame-grid{{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));align-content:center;flex:1}}
.frame-grid.frames-5{{grid-template-columns:repeat(6,minmax(0,1fr))}}
.frame-grid.frames-5 figure{{grid-column:span 2}}
.frame-grid.frames-5 figure:nth-child(4){{grid-column:2/span 2}}
.frame-grid.frames-5 figure:nth-child(5){{grid-column:4/span 2}}
.frame-grid.frames-10{{grid-template-columns:repeat(5,minmax(0,1fr))}}
.frame-grid figure{{position:relative;margin:0;aspect-ratio:16/9;overflow:hidden;border-radius:10px;border:1px solid #dbe7e1;background:white;cursor:zoom-in;transition:transform .15s ease,box-shadow .15s ease,border-color .15s ease;box-shadow:0 6px 16px rgba(16,44,35,.08)}}
.frame-grid figure:hover{{transform:translateY(-2px);border-color:#9dcdb8;box-shadow:0 12px 26px rgba(16,44,35,.15)}}
.frame-grid img{{width:100%;height:100%;object-fit:contain;display:block}}
.frame-grid.single{{grid-template-columns:1fr;align-content:stretch}}
.frame-grid.single figure{{aspect-ratio:auto;display:grid;place-items:center;padding:6px}}
.frame-grid.single img{{width:auto;height:auto;max-width:100%;max-height:470px;border-radius:6px}}
.frame-grid figcaption{{position:absolute;right:8px;bottom:8px;padding:2px 7px;color:#d6f7eb;font:11px/1.35 ui-monospace,Consolas,monospace;background:rgba(4,15,11,.72);border-radius:5px;pointer-events:none}}
.media-badges{{display:flex;align-items:center;gap:8px;flex-wrap:wrap}}
.frame-pill{{padding:4px 9px;border-radius:6px;background:#eef5f2;color:#53645f;font-size:10px;font-weight:650;letter-spacing:.04em}}
.audio-placeholder{{color:#7edebd;text-align:center;margin:auto}} .audio-placeholder b{{display:block;font-size:45px;font-weight:500;margin-bottom:8px}}
.kind{{display:inline-flex;align-self:flex-start;padding:4px 9px;border-radius:6px;background:#0f4935;color:#a9f0d7;font-size:10px;letter-spacing:.08em;font-weight:700}}
.media-info h3{{font-size:16px;margin:0;word-break:break-all;line-height:1.35}} .media-path{{font-size:10px;color:var(--muted);word-break:break-all}}
.facts{{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;margin-top:6px}} .fact{{padding:8px 10px;background:#f6f9f7;border-radius:8px}} .fact span{{display:block;font-size:9px;color:var(--muted)}} .fact strong{{font-size:11px;font-weight:650}}
.lightbox{{position:fixed;inset:0;z-index:80;display:none;place-items:center;padding:34px;background:rgba(4,10,8,.93);backdrop-filter:blur(8px)}}
.lightbox.open{{display:grid}}
.lightbox figure{{margin:0;display:flex;flex-direction:column;align-items:center;gap:12px;max-width:94vw;max-height:92vh}}
.lightbox img{{max-width:94vw;max-height:84vh;border-radius:10px;background:#07110e;box-shadow:0 30px 80px rgba(0,0,0,.55)}}
.lightbox figcaption{{color:#cfe9df;font:12px/1.5 ui-monospace,Consolas,monospace;max-width:80vw;text-align:center;word-break:break-all}}
.lb-btn{{position:fixed;top:50%;transform:translateY(-50%);width:44px;height:44px;border-radius:50%;border:1px solid rgba(207,233,223,.3);background:rgba(10,24,19,.65);color:#dff6ec;font-size:22px;line-height:1;cursor:pointer;display:grid;place-items:center}}
.lb-btn:hover{{background:rgba(24,52,42,.9)}}
.lb-prev{{left:18px}} .lb-next{{right:18px}} .lb-close{{top:18px;right:18px;transform:none}}
.tags{{margin-top:11px;color:#5e7169;font-size:10px;line-height:1.7}} details{{margin-top:10px;font-size:10px;color:#61746b}} summary{{cursor:pointer;color:var(--mint);font-weight:650}} .streams{{margin:8px 0 0;padding-left:18px}}
.filetable{{font-size:12px}} .filetable td:nth-child(2){{min-width:280px}}
html[dir="rtl"] body{{direction:rtl}} html[dir="rtl"] th,html[dir="rtl"] td{{text-align:right}} html[dir="rtl"] .status,html[dir="rtl"] .kind{{direction:rtl}} html[dir="rtl"] code,html[dir="rtl"] .media-path{{direction:ltr;text-align:left;unicode-bidi:embed}}
html[dir="rtl"] .fact strong,html[dir="rtl"] .tags{{unicode-bidi:plaintext}} html[dir="rtl"] .media-info{{border-right:0;border-left:1px solid var(--line)}}
@media(max-width:900px){{.grid{{grid-template-columns:repeat(2,1fr)}} .media-card{{grid-template-columns:1fr}} .media-info{{border-right:0;border-bottom:1px solid var(--line)}} .frame-grid.frames-5,.frame-grid.frames-10{{grid-template-columns:repeat(2,minmax(0,1fr))}} .frame-grid.frames-5 figure,.frame-grid.frames-5 figure:nth-child(4),.frame-grid.frames-5 figure:nth-child(5){{grid-column:auto}} h1{{font-size:30px}} .filetable{{display:block;overflow:auto}}}}
@media print{{body{{background:#fff}} main{{max-width:none;padding:0}} .header{{box-shadow:none}} .media-card{{break-inside:avoid}} .lightbox{{display:none!important}} table{{break-inside:auto}} tr{{break-inside:avoid}}}}
</style>
</head>
<body><main>
<section class="header">
<div class="header-top"><div>
<div class="eyebrow">Lattice Backup · Integrity Report</div>
<h1>{report_heading}</h1>
<p><span class="status">{status_label}</span> <span class="muted">{report_id_label} {report_id} · {hash_algorithm} {hash_label}</span></p>
</div>{logo_markup}</div>
<div class="grid header-grid">
<div class="card"><div class="label">{copied_label}</div><div class="value">{copied}</div><div class="muted">{selected_files} {source_files_label} · {destinations} {targets_label}</div></div>
<div class="card"><div class="label">{verified_label}</div><div class="value">{verified}</div><div class="muted">{per_file_label} {hash_algorithm} {compare_label}</div></div>
<div class="card"><div class="label">{duplicates_label}</div><div class="value">{duplicates}</div><div class="muted">{saved_label} {duplicate_bytes}</div></div>
<div class="card"><div class="label">{reused_label}</div><div class="value">{reused}</div><div class="muted">{snapshot_reuse_detail}</div></div>
<div class="card"><div class="label">{media_files_label}</div><div class="value">{media_count}</div><div class="muted">{thumbnail_count} {frame_cover_label}</div></div>
<div class="card"><div class="label">{conflict_failed_label}</div><div class="value">{failed}</div><div class="muted">{manual_review_label}</div></div>
</div>
</section>"#,
        status_label = escape_html(status_label),
        html_language = report_i18n::language_code(language),
        html_direction = if language == ReportLanguage::ArSa {
            "rtl"
        } else {
            "ltr"
        },
        report_title = report_text(language, "Lattice 备份报告", "Lattice Backup Report"),
        report_heading = report_text(language, "备份完整性报告", "Backup Integrity Report"),
        report_id_label = report_text(language, "报告编号", "Report ID"),
        hash_label = report_text(language, "内容指纹", "content fingerprint"),
        copied_label = report_text(language, "已备份内容", "Content backed up"),
        source_files_label = source_files_label,
        targets_label = targets_label,
        verified_label = report_text(language, "已校验文件", "Verified files"),
        per_file_label = report_text(language, "逐文件", "Per-file"),
        compare_label = report_text(language, "比对", "comparison"),
        duplicates_label = report_text(language, "跳过重复", "Duplicates skipped"),
        reused_label = report_text(language, "快照复用", "Snapshot reuse"),
        reused = total_reused,
        snapshot_reuse_detail = snapshot_reuse_detail,
        saved_label = report_text(language, "节省", "Saved"),
        media_files_label = report_text(language, "媒体文件", "Media files"),
        frame_cover_label = frame_cover_label,
        conflict_failed_label = report_text(language, "冲突 / 失败", "Conflicts / failed"),
        manual_review_label = report_text(language, "需要人工检查", "Manual review required"),
        report_id = escape_html(document.report_id),
        hash_algorithm = escape_html(&document.scan.hash_algorithm),
        copied = escape_html(&format_bytes(total_copied)),
        selected_files = document.scan.file_count,
        destinations = document.destinations.len(),
        verified = total_verified,
        duplicates = document.scan.duplicate_count,
        duplicate_bytes = escape_html(&format_bytes(document.scan.duplicate_bytes)),
        media_count = document.scan.media_count,
        thumbnail_count = thumbnail_count,
        failed = total_failed,
        logo_markup = logo_markup,
    );

    let _ = write!(
        html,
        "<h2>{}</h2><table><thead><tr><th>{}</th><th>{}</th><th>{}</th><th>{}</th><th>{}</th><th>{}</th><th>{}</th><th>{}</th></tr></thead><tbody>",
        report_text(language, "目标执行结果", "Destination Results"),
        report_text(language, "目标", "Target"),
        report_text(language, "传输类型", "Transport"),
        report_text(language, "并发 / 缓冲", "Streams / buffer"),
        report_text(language, "新写入", "Written"),
        report_text(language, "新增 / 修改 / 复用 / 删除候选", "Added / modified / reused / deleted"),
        report_text(language, "验证", "Verified"),
        report_text(language, "冲突 / 失败", "Conflicts / failed"),
        report_text(language, "平均速度", "Average speed"),
    );
    for destination in document.destinations {
        let stream_label = if destination.workers == 1 {
            report_text(language, "流", "stream")
        } else {
            report_text(language, "流", "streams")
        };
        let copied_label = if destination.copied_files == 1 {
            report_text(language, "个 ·", "file ·")
        } else {
            report_text(language, "个 ·", "files ·")
        };
        let snapshot_text = format!(
            "{}{}",
            destination.snapshot_id,
            destination
                .previous_snapshot_id
                .as_ref()
                .map(|previous| format!(
                    "\n{} {previous}",
                    report_text(language, "上一快照", "Previous")
                ))
                .unwrap_or_default()
        );
        let copied_summary = format!(
            "{} {}",
            copied_label,
            escape_html(&format_bytes(destination.copied_bytes))
        );
        let _ = write!(
            html,
            "<tr><td><code>{}</code><br><span class=\"muted\">{}</span><br><span class=\"muted\">{}</span></td><td>{}</td><td>{} {} / {}</td><td class=\"ok\">{} {}</td><td>{} / {} / {} / {}</td><td>{}</td><td class=\"{}\">{} / {}</td><td>{}/s</td></tr>",
            escape_html(&destination.root),
            escape_html(&destination.job_root),
            escape_html(&snapshot_text),
            escape_html(&destination.transport),
            destination.workers,
            stream_label,
            escape_html(&format_bytes(destination.buffer_bytes)),
            destination.copied_files,
            copied_summary,
            destination.added_files,
            destination.modified_files,
            destination.reused_files,
            destination.deleted_candidates,
            destination.verified_files,
            if destination.failed_files + destination.conflict_files > 0 { "bad" } else { "ok" },
            destination.conflict_files,
            destination.failed_files,
            escape_html(&format_speed(destination.average_speed_bytes_per_second)),
        );
    }
    html.push_str("</tbody></table>");

    if !document.warnings.is_empty() {
        let _ = write!(
            html,
            "<h2>{}</h2><div class=\"warnings\"><ul>",
            report_text(language, "需要留意", "Warnings")
        );
        for warning in document.warnings {
            let _ = write!(html, "<li>{}</li>", escape_html(warning));
        }
        html.push_str("</ul></div>");
    }

    if !media_files.is_empty() {
        let click_hint = report_text(language, "点击放大", "Click to enlarge");
        let _ = write!(
            html,
            "<h2>{}</h2><div class=\"media-stack\">",
            report_text(language, "音视频与图像", "Media")
        );
        for file in media_files {
            let metadata = file.media.as_ref().expect("media checked");
            let kind_label = match metadata.kind.as_str() {
                "video" => "VIDEO",
                "audio" => "AUDIO",
                _ => "IMAGE",
            };
            let frames = if metadata.thumbnail_files.is_empty() {
                metadata.thumbnail_file.iter().cloned().collect::<Vec<_>>()
            } else {
                metadata.thumbnail_files.clone()
            };
            let sequence = frames.len() > 1;
            let title = metadata.title.as_deref().unwrap_or_else(|| {
                file.source_path
                    .rsplit(['/', '\\'])
                    .next()
                    .unwrap_or(report_text(language, "媒体文件", "Media file"))
            });
            let badges = if sequence {
                format!(
                    "<div class=\"media-badges\"><span class=\"kind\">{kind_label}</span><span class=\"frame-pill\">{} {}</span></div>",
                    frames.len(),
                    report_text(language, "帧连贯静帧", "consecutive frames")
                )
            } else {
                format!(
                    "<div class=\"media-badges\"><span class=\"kind\">{kind_label}</span></div>"
                )
            };
            let _ = write!(
                html,
                "<article class=\"media-card\"><div class=\"media-info\">{badges}<h3>{}</h3><div class=\"media-path\">{}</div><div class=\"facts\">",
                escape_html(title),
                escape_html(&display_path(&file.source_path))
            );
            let is_image = metadata.kind == "image";
            if !is_image {
                media_fact(
                    &mut html,
                    report_text(language, "时长", "Duration"),
                    &metadata
                        .duration_seconds
                        .map(format_media_duration)
                        .unwrap_or_else(|| report_text(language, "未知", "Unknown").into()),
                );
            }
            media_fact(
                &mut html,
                report_text(language, "格式 / 封装", "Format / container"),
                metadata
                    .format_name
                    .as_deref()
                    .unwrap_or(report_text(language, "未知", "Unknown")),
            );
            if let Some(video) = &metadata.video {
                media_fact(
                    &mut html,
                    report_text(language, "分辨率", "Resolution"),
                    &format!(
                        "{} × {}",
                        video.width.unwrap_or_default(),
                        video.height.unwrap_or_default()
                    ),
                );
                if is_image {
                    media_fact(
                        &mut html,
                        report_text(language, "图像编码", "Image codec"),
                        video
                            .codec_long_name
                            .as_deref()
                            .or(video.codec.as_deref())
                            .unwrap_or(report_text(language, "未知", "Unknown")),
                    );
                    if let Some(pixel_format) = &video.pixel_format {
                        media_fact(
                            &mut html,
                            report_text(language, "像素格式", "Pixel format"),
                            pixel_format,
                        );
                    }
                } else {
                    media_fact(
                        &mut html,
                        report_text(language, "帧率 / 视频编码", "Frame rate / video codec"),
                        &format!(
                            "{} fps · {}",
                            video
                                .frame_rate
                                .map(|rate| format!("{rate:.2}"))
                                .unwrap_or_else(|| "?".into()),
                            video
                                .codec
                                .as_deref()
                                .unwrap_or(report_text(language, "未知", "Unknown"))
                        ),
                    );
                }
            }
            if is_image {
                if let Some(created) = &metadata.creation_time {
                    media_fact(
                        &mut html,
                        report_text(language, "创建时间", "Created"),
                        created,
                    );
                }
            }
            media_fact(
                &mut html,
                report_text(language, "文件大小", "File size"),
                &format_bytes(file.size),
            );
            if let Some(audio) = &metadata.audio {
                media_fact(
                    &mut html,
                    report_text(language, "音频编码", "Audio codec"),
                    audio
                        .codec
                        .as_deref()
                        .unwrap_or(report_text(language, "未知", "Unknown")),
                );
                media_fact(
                    &mut html,
                    report_text(language, "采样率 / 声道", "Sample rate / channels"),
                    &format!(
                        "{} Hz · {} {} {}",
                        audio.sample_rate.unwrap_or_default(),
                        audio.channels.unwrap_or_default(),
                        if audio.channels.unwrap_or_default() == 1 {
                            report_text(language, "声道", "channel")
                        } else {
                            report_text(language, "声道", "channels")
                        },
                        audio.channel_layout.as_deref().unwrap_or("")
                    ),
                );
            }
            media_fact(
                &mut html,
                report_text(language, "总码率", "Total bitrate"),
                &metadata
                    .bit_rate
                    .map(format_bitrate)
                    .unwrap_or_else(|| report_text(language, "未知", "Unknown").into()),
            );
            media_fact(
                &mut html,
                &document.scan.hash_algorithm,
                &format!("{}…", &file.source_hash[..16]),
            );
            html.push_str("</div>");

            let tags =
                [
                    metadata.artist.as_ref().map(|value| {
                        format!("{}: {value}", report_text(language, "艺术家", "Artist"))
                    }),
                    metadata.album.as_ref().map(|value| {
                        format!("{}: {value}", report_text(language, "专辑", "Album"))
                    }),
                    metadata.album_artist.as_ref().map(|value| {
                        format!(
                            "{}: {value}",
                            report_text(language, "专辑艺术家", "Album artist")
                        )
                    }),
                    metadata.creation_time.as_ref().map(|value| {
                        format!("{}: {value}", report_text(language, "创建时间", "Created"))
                    }),
                    metadata.encoder.as_ref().map(|value| {
                        format!("{}: {value}", report_text(language, "编码器", "Encoder"))
                    }),
                ]
                .into_iter()
                .flatten()
                .collect::<Vec<_>>();
            if !tags.is_empty() {
                let _ = write!(
                    html,
                    "<div class=\"tags\">{}</div>",
                    tags.iter()
                        .map(|value| escape_html(value))
                        .collect::<Vec<_>>()
                        .join(" · ")
                );
            }
            if let Some(error) = &metadata.thumbnail_error {
                let _ = write!(
                    html,
                    "<div class=\"tags bad\">{}: {}</div>",
                    report_text(language, "静帧未生成", "Still frame unavailable"),
                    escape_html(error)
                );
            }
            if !metadata.streams.is_empty() {
                let _ = write!(
                    html,
                    "<details><summary>{}</summary><ul class=\"streams\">",
                    report_text(language, "查看媒体轨道", "View media streams")
                );
                for stream in &metadata.streams {
                    let _ = write!(
                        html,
                        "<li>#{} {} · {} · {} Hz · {} {}</li>",
                        stream
                            .index
                            .map(|value| value.to_string())
                            .unwrap_or_else(|| "?".into()),
                        stream.stream_type.as_deref().unwrap_or("unknown"),
                        stream.codec.as_deref().unwrap_or("unknown"),
                        stream
                            .sample_rate
                            .map(|value| value.to_string())
                            .unwrap_or_else(|| "-".into()),
                        stream
                            .channels
                            .map(|value| value.to_string())
                            .unwrap_or_else(|| "-".into()),
                        report_text(language, "声道", "channels"),
                    );
                }
                html.push_str("</ul></details>");
            }
            html.push_str("</div><div class=\"media-visual\">");
            if !frames.is_empty() {
                if sequence {
                    let _ = write!(html, "<div class=\"frame-grid frames-{}\">", frames.len());
                    for (frame_index, relative) in frames.iter().enumerate() {
                        let source = relative.replace('\\', "/");
                        let caption = format!("{title} · {}/{}", frame_index + 1, frames.len());
                        let _ = write!(
                            html,
                            "<figure data-full=\"{}\" data-caption=\"{}\" title=\"{}\"><img loading=\"lazy\" src=\"{}\" alt=\"{} {}\"><figcaption>{:02}</figcaption></figure>",
                            escape_html(&source),
                            escape_html(&caption),
                            escape_html(click_hint),
                            escape_html(&source),
                            report_text(language, "媒体连续静帧", "Consecutive media frame"),
                            frame_index + 1,
                            frame_index + 1
                        );
                    }
                    html.push_str("</div>");
                } else {
                    let source = frames[0].replace('\\', "/");
                    let _ = write!(
                        html,
                        "<div class=\"frame-grid single\"><figure data-full=\"{}\" data-caption=\"{}\" title=\"{}\"><img loading=\"lazy\" src=\"{}\" alt=\"{}\"></figure></div>",
                        escape_html(&source),
                        escape_html(title),
                        escape_html(click_hint),
                        escape_html(&source),
                        report_text(language, "媒体静帧", "Media still")
                    );
                }
            } else {
                html.push_str(&format!(
                    "<div class=\"audio-placeholder\"><b>◉</b><span>{}</span></div>",
                    report_text(language, "音频文件", "Audio file")
                ));
            }
            html.push_str("</div></article>");
        }
        html.push_str("</div>");
    }

    let _ = write!(
        html,
        "<h2>{}</h2><table class=\"filetable\"><thead><tr><th>{}</th><th>{}</th><th>{}</th><th>{}</th><th>{}</th><th>{}</th></tr></thead><tbody>",
        report_text(language, "逐文件校验记录", "Per-file verification"),
        report_text(language, "变更 / 状态", "Change / status"),
        report_text(language, "源文件", "Source"),
        report_text(language, "目标", "Target"),
        report_text(language, "大小", "Size"),
        report_text(language, "媒体 / 传输信息", "Media / transfer"),
        escape_html(&document.scan.hash_algorithm)
    );
    for file in document.files {
        for target in &file.targets {
            let change = change_text(&file.change_kind, language);
            let status = format!(
                "<strong>{}</strong><br>{}",
                escape_html(change),
                status_html(&target.status, language)
            );
            let media_text = file
                .media
                .as_ref()
                .map(|media| media_summary(media, language))
                .unwrap_or_default();
            let attempt_unit = if target.attempts == 1 {
                report_text(language, "次尝试", "attempt")
            } else {
                report_text(language, "次尝试", "attempts")
            };
            let transfer_text = format!(
                "{} {} {} · {} {}",
                target
                    .reuse_method
                    .as_ref()
                    .map(|method| format!("{} · ", reuse_method_text(method, language)))
                    .unwrap_or_default(),
                target.attempts,
                attempt_unit,
                report_text(language, "续传", "resumed"),
                format_bytes(target.resumed_bytes)
            );
            let _ = write!(
                html,
                "<tr><td>{}</td><td><code>{}</code></td><td><code>{}</code>{}</td><td>{}</td><td>{}<br>{}</td><td><code>{}</code></td></tr>",
                status,
                escape_html(&display_path(&file.source_path)),
                escape_html(&display_path(&target.target_path)),
                target
                    .error
                    .as_ref()
                    .map(|error| format!("<br><span class=\"bad\">{}</span>", escape_html(error)))
                    .unwrap_or_default(),
                escape_html(&format_bytes(file.size)),
                escape_html(&media_text),
                escape_html(&transfer_text),
                escape_html(target.verified_hash.as_deref().unwrap_or(&file.source_hash)),
            );
        }
    }
    let _ = write!(
        html,
        "</tbody></table><p class=\"muted\">{}: {}<br>{}: {}<br>{}: {}<br>{}</p></main>",
        report_text(language, "开始", "Started"),
        escape_html(document.started_at),
        report_text(language, "完成", "Finished"),
        escape_html(document.finished_at),
        report_text(language, "总耗时", "Total time"),
        escape_html(&report_duration(
            document
                .destinations
                .iter()
                .map(|item| item.elapsed_ms)
                .max()
                .unwrap_or(0),
            language
        )),
        report_text(
            language,
            "报告附带 PDF、Excel、JSON 与 CSV。",
            "Reports include PDF, Excel, JSON, and CSV.",
        ),
    );
    let _ = write!(
        html,
        "<div class=\"lightbox\" id=\"lightbox\"><figure><img alt=\"\"><figcaption></figcaption></figure><button class=\"lb-btn lb-prev\" type=\"button\" aria-label=\"{}\">‹</button><button class=\"lb-btn lb-next\" type=\"button\" aria-label=\"{}\">›</button><button class=\"lb-btn lb-close\" type=\"button\" aria-label=\"{}\">×</button></div>",
        report_text(language, "上一帧", "Previous frame"),
        report_text(language, "下一帧", "Next frame"),
        report_text(language, "关闭", "Close"),
    );
    html.push_str("<script>(function(){var lb=document.getElementById('lightbox');if(!lb){return;}var img=lb.querySelector('img');var cap=lb.querySelector('figcaption');var entries=[];var at=0;function render(){var figure=entries[at];img.src=figure.getAttribute('data-full');var source=figure.querySelector('img');img.alt=source?source.alt:'';cap.textContent=figure.getAttribute('data-caption')||'';}function open(grid,index){entries=Array.prototype.slice.call(grid.querySelectorAll('figure[data-full]'));at=Math.max(0,index);render();lb.classList.add('open');document.body.style.overflow='hidden';}function close(){lb.classList.remove('open');document.body.style.overflow='';img.removeAttribute('src');}function step(delta){if(!entries.length){return;}at=(at+delta+entries.length)%entries.length;render();}document.querySelectorAll('.frame-grid figure[data-full]').forEach(function(figure){figure.addEventListener('click',function(){var grid=figure.closest('.frame-grid');open(grid,Array.prototype.indexOf.call(grid.querySelectorAll('figure[data-full]'),figure));});});lb.addEventListener('click',function(event){if(event.target===lb||event.target.closest('.lb-close')){close();}else if(event.target.closest('.lb-prev')){step(-1);}else if(event.target.closest('.lb-next')){step(1);}});document.addEventListener('keydown',function(event){if(!lb.classList.contains('open')){return;}if(event.key==='Escape'){close();}else if(event.key==='ArrowLeft'){step(-1);}else if(event.key==='ArrowRight'){step(1);}});})();</script></body></html>");
    html
}

fn render_pdf(
    document: &ReportDocument<'_>,
    report_dir: &Path,
    output: &Path,
) -> Result<(), String> {
    let language = document.report_language;
    let (regular_font, bold_font) = match language {
        ReportLanguage::ZhCn => (PDF_FONT, PDF_BOLD_FONT),
        ReportLanguage::ArSa => (PDF_ARABIC_FONT, PDF_ARABIC_BOLD_FONT),
        ReportLanguage::KoKr => (PDF_KOREAN_FONT, PDF_KOREAN_BOLD_FONT),
        ReportLanguage::EnUs | ReportLanguage::FrFr | ReportLanguage::RuRu => {
            (PDF_LATIN_FONT, PDF_LATIN_BOLD_FONT)
        }
    };
    let font_data = FontData::new(regular_font.to_vec(), None)
        .map_err(|error| format!("无法加载 PDF 中文字体：{error}"))?;
    let bold_font_data = FontData::new(bold_font.to_vec(), None)
        .map_err(|error| format!("无法加载 PDF 中文粗体：{error}"))?;
    let font_family = FontFamily {
        regular: font_data.clone(),
        bold: bold_font_data.clone(),
        italic: font_data.clone(),
        bold_italic: bold_font_data,
    };
    let mut pdf = genpdf::Document::new(font_family);
    pdf.set_title(format!("Lattice Backup Report {}", document.report_id));
    pdf.set_minimal_conformance();
    pdf.set_paper_size(genpdf::Size::new(297, 210));
    pdf.set_font_size(8);
    pdf.set_line_spacing(1.34);
    let footer_label = format!(
        "LATTICE BACKUP  ·  {}  ·  {}",
        report_text(
            language,
            "本地备份完整性报告",
            "verified backup integrity report"
        ),
        document.report_id,
    );
    pdf.set_page_decorator(PdfPageDecorator::new(footer_label, language));

    let ink = style::Color::Rgb(18, 36, 31);
    let muted = style::Color::Rgb(96, 116, 108);
    let mint = style::Color::Rgb(13, 143, 115);
    let warm = style::Color::Rgb(180, 91, 49);

    let total_copied: u64 = document
        .destinations
        .iter()
        .map(|destination| destination.copied_bytes)
        .sum();
    let total_verified: u64 = document
        .destinations
        .iter()
        .map(|destination| destination.verified_files)
        .sum();
    let total_failed: u64 = document
        .destinations
        .iter()
        .map(|destination| destination.failed_files + destination.conflict_files)
        .sum();
    let total_reused: u64 = document
        .destinations
        .iter()
        .map(|destination| destination.reused_files)
        .sum();
    let total_hardlinks: u64 = document
        .destinations
        .iter()
        .map(|destination| destination.hardlink_files)
        .sum();
    let total_deleted_candidates: u64 = document
        .destinations
        .iter()
        .map(|destination| destination.deleted_candidates)
        .sum();
    let status_label = if document.status == "completed" {
        if document.verify_after_copy {
            report_text(language, "全部完成 · 已校验", "Completed · verified")
        } else {
            report_text(language, "备份完成 · 未校验", "Completed · not verified")
        }
    } else {
        report_text(
            language,
            "完成，但有项目需要检查",
            "Completed with items to review",
        )
    };
    let status_tone = if total_failed > 0 || document.status != "completed" {
        [[93, 43, 26], [153, 73, 39]]
    } else {
        [[16, 76, 58], [13, 111, 82]]
    };
    pdf.push(PdfHero::new(
        status_label,
        status_tone,
        document.report_id,
        document.started_at,
        document.finished_at,
        language,
        pdf_report_logo(document.report_logo_path),
    ));
    pdf.push(elements::Break::new(1.2));

    let mut cards = elements::TableLayout::new(vec![1, 1, 1, 1, 1, 1]);
    cards
        .row()
        .element(PdfMetricCard::new(
            report_text(language, "源文件", "Source files"),
            &document.scan.file_count.to_string(),
            report_text(language, "本次扫描清单", "Current scan"),
            [13, 143, 115],
        ))
        .element(PdfMetricCard::new(
            report_text(language, "已备份内容", "Content backed up"),
            &format_bytes(total_copied),
            report_text(language, "多目标实际写入", "Across destinations"),
            [13, 143, 115],
        ))
        .element(PdfMetricCard::new(
            report_text(language, "已校验文件", "Verified files"),
            &total_verified.to_string(),
            report_text(language, "逐文件内容比对", "Per-file comparison"),
            [13, 143, 115],
        ))
        .element(PdfMetricCard::new(
            report_text(language, "快照复用", "Snapshot reuse"),
            &total_reused.to_string(),
            &format!(
                "{} {} · {} {}",
                total_hardlinks,
                report_text(language, "硬链接", "hard links"),
                total_deleted_candidates,
                report_text(language, "删除候选", "deleted candidates")
            ),
            [36, 131, 151],
        ))
        .element(PdfMetricCard::new(
            report_text(language, "跳过重复", "Duplicates skipped"),
            &document.scan.duplicate_count.to_string(),
            report_text(language, "按内容指纹识别", "Detected by content hash"),
            [28, 119, 154],
        ))
        .element(PdfMetricCard::new(
            report_text(language, "冲突 / 失败", "Conflicts / failed"),
            &total_failed.to_string(),
            report_text(language, "需要人工检查", "Manual review"),
            if total_failed > 0 {
                [180, 91, 49]
            } else {
                [13, 143, 115]
            },
        ))
        .push()
        .map_err(|error| format!("生成 PDF 指标卡失败：{error}"))?;
    pdf.push(cards);
    pdf.push(elements::Break::new(1.5));
    pdf.push(PdfCallout::new(
        report_text(language, "完整性策略", "Integrity policy"),
        vec![
            format!(
                "{} {}; {}",
                document.scan.hash_algorithm,
                report_text(language, "内容指纹", "content fingerprint"),
                if document.verify_after_copy {
                    report_text(
                        language,
                        "复制后逐文件回读校验已启用",
                        "per-file read-back verification enabled",
                    )
                } else {
                    report_text(
                        language,
                        "本任务未启用复制后回读校验",
                        "per-file read-back verification disabled",
                    )
                }
            ),
            format!(
                "{} {}: {} {} / {} {} / {} {}",
                report_text(language, "媒体文件", "Media files"),
                document.scan.media_count,
                report_text(language, "视频", "video"),
                document.scan.video_count,
                report_text(language, "音频", "audio"),
                document.scan.audio_count,
                report_text(language, "图像", "image"),
                document.scan.image_count
            ),
            format!(
                "{} {}; {} {}; {} {}",
                report_text(language, "报告编号", "Report ID"),
                document.report_id,
                report_text(language, "开始", "started"),
                document.started_at,
                report_text(language, "完成", "finished"),
                document.finished_at
            ),
        ],
        [13, 143, 115],
        false,
    ));
    pdf.push(elements::Break::new(1.6));

    pdf.push(PdfSectionHeader::new(
        report_text(language, "目标执行结果", "Destination results"),
        report_text(
            language,
            "每个备份目的地的写入、校验和吞吐表现",
            "Write, verification, and throughput for each destination",
        ),
        [13, 143, 115],
    ));
    let mut target_table = elements::TableLayout::new(vec![9, 2, 3, 4, 2, 2]);
    target_table.set_cell_decorator(PdfRuleDecorator::new([218, 231, 226]));
    target_table
        .row()
        .element(PdfTableHeaderCell::new(report_text(
            language,
            "目标与备份目录",
            "Target and backup folder",
        )))
        .element(PdfTableHeaderCell::new(report_text(
            language,
            "传输",
            "Transport",
        )))
        .element(PdfTableHeaderCell::new(report_text(
            language,
            "并发 / 缓冲",
            "Streams / buffer",
        )))
        .element(PdfTableHeaderCell::new(report_text(
            language,
            "写入 / 验证",
            "Written / verified",
        )))
        .element(PdfTableHeaderCell::new(report_text(
            language,
            "平均速度",
            "Average speed",
        )))
        .element(PdfTableHeaderCell::new(report_text(
            language,
            "冲突 / 失败",
            "Conflicts / failed",
        )))
        .push()
        .map_err(|error| format!("生成 PDF 目标表头失败：{error}"))?;
    for destination in document.destinations {
        let paths = format!(
            "{}\n{}\n{}: {}\n{}: {}",
            pdf_wrap_path(&destination.root, 60),
            pdf_wrap_path(&destination.job_root, 60),
            report_text(language, "快照", "Snapshot"),
            destination.snapshot_id,
            report_text(language, "上一快照", "Previous"),
            destination
                .previous_snapshot_id
                .as_ref()
                .cloned()
                .unwrap_or_else(|| report_text(language, "无", "None").into())
        );
        let stream_label = if destination.workers == 1 {
            report_text(language, "流", "stream")
        } else {
            report_text(language, "流", "streams")
        };
        target_table
            .row()
            .element(pdf_table_cell(&paths, ink, 7.2))
            .element(pdf_table_cell(&destination.transport, ink, 7.4))
            .element(pdf_table_cell(
                &format!(
                    "{} {}\n{}",
                    destination.workers,
                    stream_label,
                    format_bytes(destination.buffer_bytes)
                ),
                ink,
                7.3,
            ))
            .element(pdf_table_cell(
                &format!(
                    "{} {} · {}\n{} {}\n{} {} · {} {} · {} {}",
                    report_text(language, "写入", "Written"),
                    destination.copied_files,
                    format_bytes(destination.copied_bytes),
                    report_text(language, "验证", "Verified"),
                    destination.verified_files,
                    report_text(language, "新增", "Added"),
                    destination.added_files,
                    report_text(language, "修改", "Modified"),
                    destination.modified_files,
                    report_text(language, "复用", "Reused"),
                    destination.reused_files
                ),
                ink,
                7.3,
            ))
            .element(pdf_table_cell(
                &format_speed(destination.average_speed_bytes_per_second),
                ink,
                7.4,
            ))
            .element(pdf_table_cell(
                &format!(
                    "{} {}\n{} {}",
                    report_text(language, "冲突", "Conflicts"),
                    destination.conflict_files,
                    report_text(language, "失败", "Failed"),
                    destination.failed_files
                ),
                if destination.conflict_files + destination.failed_files > 0 {
                    warm
                } else {
                    ink
                },
                7.3,
            ))
            .push()
            .map_err(|error| format!("生成 PDF 目标行失败：{error}"))?;
    }
    pdf.push(target_table);

    let media_files: Vec<&FileOutcome> = document
        .files
        .iter()
        .filter(|file| file.media.is_some())
        .collect();
    if !media_files.is_empty() {
        pdf.push(elements::PageBreak::new());
        pdf.push(PdfSectionHeader::new(
            report_text(
                language,
                "媒体静帧与音视频信息",
                "Media stills and metadata",
            ),
            &format!(
                "{} {} {} · {} {}",
                report_text(language, "共", "Total"),
                media_files.len(),
                if media_files.len() == 1 {
                    report_text(language, "个媒体文件", "media file")
                } else {
                    report_text(language, "个媒体文件", "media files")
                },
                report_text(language, "内容指纹", "content fingerprint"),
                document.scan.hash_algorithm
            ),
            [36, 131, 151],
        ));
        pdf.push(elements::Break::new(0.5));
        let mut media_table = elements::TableLayout::new(vec![1]);
        for file in &media_files {
            let mut row = media_table.row();
            let metadata = file.media.as_ref().expect("media checked");
            let title = metadata.title.as_deref().unwrap_or_else(|| {
                file.source_path
                    .rsplit(['/', '\\'])
                    .next()
                    .unwrap_or(report_text(language, "媒体", "Media"))
            });
            let thumbnails = if metadata.thumbnail_files.is_empty() {
                metadata
                    .thumbnail_file
                    .iter()
                    .map(|relative| report_dir.join(relative))
                    .collect::<Vec<_>>()
            } else {
                metadata
                    .thumbnail_files
                    .iter()
                    .map(|relative| report_dir.join(relative))
                    .collect::<Vec<_>>()
            };
            row = row.element(PdfMediaCard::new(
                title,
                &metadata.kind.to_uppercase(),
                &if metadata.kind == "image" {
                    let mut parts = vec![
                        report_text(language, "图像", "image").to_string(),
                        metadata
                            .format_name
                            .as_deref()
                            .unwrap_or(report_text(language, "未知格式", "unknown format"))
                            .to_string(),
                    ];
                    if let Some(video) = &metadata.video {
                        parts.push(format!(
                            "{} × {}",
                            video.width.unwrap_or_default(),
                            video.height.unwrap_or_default()
                        ));
                        if let Some(codec) =
                            video.codec_long_name.as_deref().or(video.codec.as_deref())
                        {
                            parts.push(codec.to_string());
                        }
                    }
                    parts.join(" · ")
                } else {
                    format!(
                        "{} · {} · {} {} · {} {}",
                        report_text(
                            language,
                            match metadata.kind.as_str() {
                                "video" => "视频",
                                "audio" => "音频",
                                _ => "图像",
                            },
                            match metadata.kind.as_str() {
                                "video" => "video",
                                "audio" => "audio",
                                _ => "image",
                            },
                        ),
                        metadata.format_name.as_deref().unwrap_or(report_text(
                            language,
                            "未知格式",
                            "unknown format",
                        )),
                        report_text(language, "时长", "duration"),
                        metadata
                            .duration_seconds
                            .map(format_media_duration)
                            .unwrap_or_else(|| {
                                report_text(language, "未知", "unknown").into()
                            }),
                        report_text(language, "码率", "bitrate"),
                        metadata.bit_rate.map(format_bitrate).unwrap_or_else(|| {
                            report_text(language, "未知", "unknown").into()
                        })
                    )
                },
                &media_summary(metadata, language),
                &display_path(&file.source_path),
                thumbnails,
                language,
            ));
            row.push()
                .map_err(|error| format!("生成 PDF 媒体卡片失败：{error}"))?;
        }
        pdf.push(media_table);
    }

    pdf.push(elements::PageBreak::new());
    pdf.push(PdfSectionHeader::new(
        report_text(language, "逐文件校验记录", "Per-file verification"),
        report_text(
            language,
            "源路径、落盘路径、内容指纹与传输稳定性信息",
            "Source, destination, content fingerprint, and transfer stability",
        ),
        [13, 143, 115],
    ));
    pdf.push(elements::Break::new(0.3));
    let mut file_table = elements::TableLayout::new(vec![4, 7, 8, 8, 5]);
    file_table.set_cell_decorator(PdfRuleDecorator::new([218, 231, 226]));
    file_table
        .row()
        .element(PdfTableHeaderCell::new(report_text(
            language,
            "变更 / 状态",
            "Change / status",
        )))
        .element(PdfTableHeaderCell::new(report_text(
            language,
            "源文件",
            "Source",
        )))
        .element(PdfTableHeaderCell::new(report_text(
            language,
            "目标文件",
            "Target",
        )))
        .element(PdfTableHeaderCell::new(report_text(
            language,
            "大小 / 内容指纹",
            "Size / content hash",
        )))
        .element(PdfTableHeaderCell::new(report_text(
            language,
            "传输 / 错误",
            "Transfer / error",
        )))
        .push()
        .map_err(|error| format!("生成 PDF 文件表头失败：{error}"))?;
    for file in document.files {
        for target in &file.targets {
            file_table
                .row()
                .element(pdf_table_cell(
                    &if target.status == "deletedCandidate" {
                        change_text(&file.change_kind, language).to_string()
                    } else {
                        format!(
                            "{} / {}",
                            change_text(&file.change_kind, language),
                            status_text(&target.status, language)
                        )
                    },
                    if matches!(
                        target.status.as_str(),
                        "copiedVerified"
                            | "verifiedExisting"
                            | "reusedHardLink"
                            | "reusedResumedVerified"
                            | "reusedResumedUnverified"
                            | "reusedCopyFallbackVerified"
                            | "reusedCopyFallbackUnverified"
                            | "reusedSourceCopyVerified"
                            | "reusedSourceCopyUnverified"
                    ) {
                        mint
                    } else if matches!(target.status.as_str(), "conflict" | "failed") {
                        warm
                    } else {
                        ink
                    },
                    7.4,
                ))
                .element(pdf_table_cell(
                    &pdf_wrap_path(&display_path(&file.source_path), 30),
                    ink,
                    7.0,
                ))
                .element(pdf_table_cell(
                    &pdf_wrap_path(&display_path(&target.target_path), 30),
                    ink,
                    7.0,
                ))
                .element(pdf_table_cell(
                    &format!(
                        "{}\n{}\n{}",
                        format_bytes(file.size),
                        document.scan.hash_algorithm,
                        pdf_wrap_hash(
                            target.verified_hash.as_deref().unwrap_or(&file.source_hash),
                            18
                        )
                    ),
                    ink,
                    7.0,
                ))
                .element(pdf_table_cell(
                    &match language {
                        ReportLanguage::ZhCn => format!(
                            "尝试 {} 次\n续传 {}\n{}",
                            target.attempts,
                            format_bytes(target.resumed_bytes),
                            target.error.as_deref().unwrap_or("无错误")
                        ),
                        ReportLanguage::EnUs => format!(
                            "Attempts {}\nResumed {}\n{}",
                            target.attempts,
                            format_bytes(target.resumed_bytes),
                            target.error.as_deref().unwrap_or("No errors")
                        ),
                        _ => format!(
                            "Attempts {}\nResumed {}\n{}",
                            target.attempts,
                            format_bytes(target.resumed_bytes),
                            target.error.as_deref().unwrap_or("No errors")
                        ),
                    },
                    if target.error.is_some() { warm } else { muted },
                    7.0,
                ))
                .push()
                .map_err(|error| format!("生成 PDF 文件行失败：{error}"))?;
        }
    }
    pdf.push(file_table);

    if !document.warnings.is_empty() {
        pdf.push(elements::Break::new(4.5));
        let lines = document
            .warnings
            .iter()
            .map(|warning| format!("• {warning}"))
            .collect();
        pdf.push(PdfCallout::new(
            report_text(language, "需要留意", "Warnings"),
            lines,
            [180, 91, 49],
            true,
        ));
    }

    pdf.render_to_file(output)
        .map_err(|error| format!("生成 PDF 报告失败：{error}"))
}

const PDF_RENDER_DPI: f64 = 101.6;
const PDF_PIXELS_PER_MM: f64 = 4.0;

struct PdfPageDecorator {
    label: String,
    page: usize,
    language: ReportLanguage,
}

impl PdfPageDecorator {
    fn new(label: String, language: ReportLanguage) -> Self {
        Self {
            label,
            page: 0,
            language,
        }
    }
}

impl PageDecorator for PdfPageDecorator {
    fn decorate_page<'a>(
        &mut self,
        context: &Context,
        mut area: render::Area<'a>,
        style: Style,
    ) -> Result<render::Area<'a>, genpdf::error::Error> {
        self.page += 1;
        let page_number = self.page;
        let page_size = area.size();
        let mut content = area.clone();
        content.add_margins(genpdf::Margins::trbl(10, 13, 16, 13));

        area.add_offset(Position::new(13.0, page_size.height.value() - 11.0));
        area.set_size(genpdf::Size::new(
            (page_size.width.value() - 26.0).max(10.0),
            7.0,
        ));
        area.draw_line(
            vec![
                Position::default(),
                Position::new(page_size.width.value() - 26.0, 0),
            ],
            Style::new().with_color(style::Color::Rgb(218, 231, 226)),
        );
        pdf_print(
            &area,
            context,
            Position::new(0.0, 3.2),
            style
                .with_font_size(7)
                .with_color(style::Color::Rgb(101, 122, 114)),
            &self.label,
        )?;
        let page_label = report_i18n::page_label(page_number, self.language);
        let page_width = style
            .with_font_size(7)
            .str_width(&context.font_cache, &page_label)
            .value();
        pdf_print(
            &area,
            context,
            Position::new(page_size.width.value() - 26.0 - page_width, 3.2),
            style
                .with_font_size(7)
                .with_color(style::Color::Rgb(101, 122, 114)),
            &page_label,
        )?;
        Ok(content)
    }
}

struct PdfHero {
    status: String,
    status_tone: [[u8; 3]; 2],
    report_id: String,
    started_at: String,
    finished_at: String,
    language: ReportLanguage,
    logo: Option<DynamicImage>,
}

impl PdfHero {
    fn new(
        status: &str,
        status_tone: [[u8; 3]; 2],
        report_id: &str,
        started_at: &str,
        finished_at: &str,
        language: ReportLanguage,
        logo: Option<DynamicImage>,
    ) -> Self {
        Self {
            status: status.into(),
            status_tone,
            report_id: report_id.into(),
            started_at: pdf_short_timestamp(started_at),
            finished_at: pdf_short_timestamp(finished_at),
            language,
            logo,
        }
    }
}

impl Element for PdfHero {
    fn render(
        &mut self,
        context: &Context,
        area: render::Area<'_>,
        style: Style,
    ) -> Result<RenderResult, genpdf::error::Error> {
        let width = area.size().width.value();
        let height = 46.0;
        let background = pdf_panel_image(
            width,
            height,
            [13, 39, 31],
            [5, 18, 14],
            [22, 57, 46],
            3.6,
            true,
        );
        pdf_add_image(&area, &background, 0.0, 0.0);

        if let Some(logo) = &self.logo {
            let logo_width = logo.width() as f64 * 25.4 / PDF_RENDER_DPI;
            pdf_add_scaled_image(&area, logo, width - 8.5 - logo_width, 7.5, 1.0);
        }

        let light = style.with_color(PdfColor::Rgb(240, 252, 247));
        let soft = style.with_color(PdfColor::Rgb(154, 187, 175));
        let accent = style.with_color(PdfColor::Rgb(103, 220, 180));
        pdf_print(
            &area,
            context,
            Position::new(8.5, 6.2),
            light.with_font_size(8).bold(),
            "LATTICE BACKUP  /  VERIFIED BACKUP",
        )?;
        pdf_print(
            &area,
            context,
            Position::new(8.5, 12.0),
            light
                .with_font_size(if self.language == ReportLanguage::ZhCn {
                    27
                } else {
                    23
                })
                .bold(),
            report_text(self.language, "备份完整性报告", "Backup Integrity Report"),
        )?;
        pdf_print(
            &area,
            context,
            Position::new(8.5, 27.3),
            soft.with_font_size(9),
            report_text(
                self.language,
                "内容指纹、传输结果与文件完整性记录",
                "Content fingerprints, transfer results, and integrity records",
            ),
        )?;

        let pill = pdf_panel_image(
            79.0,
            9.0,
            self.status_tone[0],
            self.status_tone[1],
            [55, 116, 91],
            1.8,
            false,
        );
        pdf_add_image(&area, &pill, 8.5, 35.0);
        pdf_print(
            &area,
            context,
            Position::new(11.5, 37.1),
            light.with_font_size(8).bold(),
            &self.status,
        )?;

        pdf_print(
            &area,
            context,
            Position::new(170.0, 7.0),
            accent.with_font_size(7).bold(),
            report_text(self.language, "报告编号", "Report ID"),
        )?;
        pdf_print(
            &area,
            context,
            Position::new(170.0, 12.0),
            light.with_font_size(8),
            &self.report_id,
        )?;
        pdf_print(
            &area,
            context,
            Position::new(170.0, 20.0),
            soft.with_font_size(7),
            report_text(self.language, "开始", "Started"),
        )?;
        pdf_print(
            &area,
            context,
            Position::new(184.0, 20.0),
            light.with_font_size(8),
            &self.started_at,
        )?;
        pdf_print(
            &area,
            context,
            Position::new(170.0, 25.0),
            soft.with_font_size(7),
            report_text(self.language, "完成", "Finished"),
        )?;
        pdf_print(
            &area,
            context,
            Position::new(184.0, 25.0),
            light.with_font_size(8),
            &self.finished_at,
        )?;
        pdf_print(
            &area,
            context,
            Position::new(170.0, 35.6),
            accent.with_font_size(7),
            report_text(
                self.language,
                "A4 横向  ·  打印就绪",
                "A4 landscape · print ready",
            ),
        )?;

        Ok(RenderResult {
            size: genpdf::Size::new(width, height),
            has_more: false,
        })
    }
}

struct PdfMetricCard {
    label: String,
    value: String,
    note: String,
    accent: [u8; 3],
}

impl PdfMetricCard {
    fn new(label: &str, value: &str, note: &str, accent: [u8; 3]) -> Self {
        Self {
            label: label.into(),
            value: value.into(),
            note: note.into(),
            accent,
        }
    }
}

impl Element for PdfMetricCard {
    fn render(
        &mut self,
        context: &Context,
        area: render::Area<'_>,
        style: Style,
    ) -> Result<RenderResult, genpdf::error::Error> {
        let outer_width = area.size().width.value();
        let gap = 1.15;
        let width = (outer_width - gap * 2.0).max(10.0);
        let height = 21.0;
        let background = pdf_panel_image(
            width,
            height,
            [249, 252, 250],
            [237, 246, 242],
            [214, 228, 222],
            2.2,
            false,
        );
        pdf_add_image(&area, &background, gap, 0.0);
        let accent = pdf_panel_image(
            1.15,
            12.0,
            self.accent,
            self.accent,
            self.accent,
            0.45,
            false,
        );
        pdf_add_image(&area, &accent, gap + 3.1, 5.0);

        pdf_print(
            &area,
            context,
            Position::new(gap + 6.1, 3.8),
            style
                .with_font_size(7)
                .with_color(PdfColor::Rgb(77, 99, 90))
                .bold(),
            &self.label,
        )?;
        pdf_print(
            &area,
            context,
            Position::new(gap + 6.1, 8.2),
            style
                .with_font_size(17)
                .with_color(PdfColor::Rgb(18, 36, 31))
                .bold(),
            &self.value,
        )?;
        pdf_print(
            &area,
            context,
            Position::new(gap + 6.1, 17.2),
            style
                .with_font_size(7)
                .with_color(PdfColor::Rgb(112, 132, 124)),
            &self.note,
        )?;
        Ok(RenderResult {
            size: genpdf::Size::new(outer_width, height),
            has_more: false,
        })
    }
}

struct PdfSectionHeader {
    title: String,
    subtitle: String,
    accent: [u8; 3],
}

impl PdfSectionHeader {
    fn new(title: &str, subtitle: &str, accent: [u8; 3]) -> Self {
        Self {
            title: title.into(),
            subtitle: subtitle.into(),
            accent,
        }
    }
}

impl Element for PdfSectionHeader {
    fn render(
        &mut self,
        context: &Context,
        area: render::Area<'_>,
        style: Style,
    ) -> Result<RenderResult, genpdf::error::Error> {
        let width = area.size().width.value();
        let height = 13.0;
        let accent = pdf_panel_image(1.8, 8.2, self.accent, self.accent, self.accent, 0.7, false);
        pdf_add_image(&area, &accent, 0.0, 1.0);
        pdf_print(
            &area,
            context,
            Position::new(4.7, 0.4),
            style
                .with_font_size(14)
                .with_color(PdfColor::Rgb(18, 36, 31))
                .bold(),
            &self.title,
        )?;
        pdf_print(
            &area,
            context,
            Position::new(4.7, 7.5),
            style
                .with_font_size(8)
                .with_color(PdfColor::Rgb(99, 120, 112)),
            &self.subtitle,
        )?;
        Ok(RenderResult {
            size: genpdf::Size::new(width, height),
            has_more: false,
        })
    }
}

struct PdfTableHeaderCell {
    text: String,
}

impl PdfTableHeaderCell {
    fn new(text: &str) -> Self {
        Self { text: text.into() }
    }
}

impl Element for PdfTableHeaderCell {
    fn render(
        &mut self,
        context: &Context,
        area: render::Area<'_>,
        style: Style,
    ) -> Result<RenderResult, genpdf::error::Error> {
        let width = area.size().width.value();
        let height = 10.2;
        let background = pdf_panel_image(
            width,
            height,
            [238, 247, 243],
            [225, 240, 234],
            [214, 230, 224],
            1.0,
            false,
        );
        pdf_add_image(&area, &background, 0.0, 0.0);
        pdf_print(
            &area,
            context,
            Position::new(2.4, 2.7),
            style
                .with_font_size(7)
                .with_color(PdfColor::Rgb(53, 76, 67))
                .bold(),
            &self.text,
        )?;
        Ok(RenderResult {
            size: genpdf::Size::new(width, height),
            has_more: false,
        })
    }
}

struct PdfCallout {
    title: String,
    lines: Vec<String>,
    accent: [u8; 3],
    warning: bool,
}

impl PdfCallout {
    fn new(title: &str, lines: Vec<String>, accent: [u8; 3], warning: bool) -> Self {
        Self {
            title: title.into(),
            lines,
            accent,
            warning,
        }
    }
}

impl Element for PdfCallout {
    fn render(
        &mut self,
        context: &Context,
        area: render::Area<'_>,
        style: Style,
    ) -> Result<RenderResult, genpdf::error::Error> {
        let width = area.size().width.value();
        let height = 10.5 + self.lines.len() as f64 * 4.4;
        let (top, bottom, border) = if self.warning {
            ([255, 248, 243], [252, 237, 228], [238, 211, 196])
        } else {
            ([245, 251, 248], [231, 244, 238], [211, 231, 222])
        };
        let background = pdf_panel_image(width, height, top, bottom, border, 2.8, self.warning);
        pdf_add_image(&area, &background, 0.0, 0.0);
        let accent = pdf_panel_image(
            1.5,
            height - 5.0,
            self.accent,
            self.accent,
            self.accent,
            0.6,
            false,
        );
        pdf_add_image(&area, &accent, 4.0, 2.5);
        pdf_print(
            &area,
            context,
            Position::new(8.2, 3.7),
            style
                .with_font_size(9)
                .with_color(PdfColor::Rgb(
                    self.accent[0],
                    self.accent[1],
                    self.accent[2],
                ))
                .bold(),
            &self.title,
        )?;
        for (index, line) in self.lines.iter().enumerate() {
            let wrapped = pdf_wrap_measured(
                context,
                style
                    .with_font_size(7)
                    .with_color(PdfColor::Rgb(65, 82, 75)),
                line,
                width - 15.0,
            );
            if let Some(first) = wrapped.first() {
                pdf_print(
                    &area,
                    context,
                    Position::new(8.2, 9.1 + index as f64 * 4.4),
                    style
                        .with_font_size(7)
                        .with_color(PdfColor::Rgb(65, 82, 75)),
                    first,
                )?;
            }
        }
        Ok(RenderResult {
            size: genpdf::Size::new(width, height),
            has_more: false,
        })
    }
}

struct PdfMediaCard {
    title: String,
    kind: String,
    detail: String,
    summary: String,
    source_path: String,
    thumbnails: Vec<PathBuf>,
    language: ReportLanguage,
}

impl PdfMediaCard {
    fn new(
        title: &str,
        kind: &str,
        detail: &str,
        summary: &str,
        source_path: &str,
        thumbnails: Vec<PathBuf>,
        language: ReportLanguage,
    ) -> Self {
        Self {
            title: title.into(),
            kind: kind.into(),
            detail: detail.into(),
            summary: summary.into(),
            source_path: source_path.into(),
            thumbnails,
            language,
        }
    }
}

impl Element for PdfMediaCard {
    fn render(
        &mut self,
        context: &Context,
        area: render::Area<'_>,
        style: Style,
    ) -> Result<RenderResult, genpdf::error::Error> {
        let outer_width = area.size().width.value();
        let gap = 1.5;
        let width = (outer_width - gap * 2.0).max(80.0);
        let height = 84.0;
        let background = pdf_panel_image(
            width,
            height,
            [251, 253, 252],
            [242, 248, 245],
            [215, 228, 222],
            3.2,
            false,
        );
        pdf_add_image(&area, &background, gap, 0.0);

        let info_width = 94.0;
        let visual_x = gap + info_width + 8.0;
        let visual_width = (width - info_width - 14.0).max(60.0);
        let visual_height = height - 10.0;
        let visual = pdf_panel_image(
            visual_width,
            visual_height,
            [240, 247, 243],
            [229, 239, 234],
            [210, 225, 218],
            2.4,
            false,
        );
        pdf_add_image(&area, &visual, visual_x, 5.0);

        if !self.thumbnails.is_empty() {
            let count = self.thumbnails.len();
            let columns = if count == 1 {
                1usize
            } else if count <= 3 {
                count
            } else if count <= 5 {
                3usize
            } else {
                5usize
            };
            let rows = count.div_ceil(columns);
            let inset = 2.4;
            let cell_gap = 1.0;
            let cell_width =
                (visual_width - inset * 2.0 - cell_gap * (columns.saturating_sub(1)) as f64)
                    / columns as f64;
            let cell_height =
                (visual_height - inset * 2.0 - cell_gap * (rows.saturating_sub(1)) as f64)
                    / rows as f64;
            for (index, path) in self.thumbnails.iter().enumerate() {
                let Ok(image) = image::open(path) else {
                    continue;
                };
                let image = pdf_frame_border(image, [214, 228, 221], 3);
                let (pixel_width, pixel_height) = image.dimensions();
                let natural_width = pixel_width as f64 * 25.4 / PDF_RENDER_DPI;
                let natural_height = pixel_height as f64 * 25.4 / PDF_RENDER_DPI;
                let scale = (cell_width / natural_width.max(0.1))
                    .min(cell_height / natural_height.max(0.1));
                let shown_width = natural_width * scale;
                let shown_height = natural_height * scale;
                let column = index % columns;
                let row = index / columns;
                let items_in_row = columns.min(count - row * columns);
                let row_offset = (visual_width
                    - inset * 2.0
                    - items_in_row as f64 * cell_width
                    - items_in_row.saturating_sub(1) as f64 * cell_gap)
                    / 2.0;
                pdf_add_scaled_image(
                    &area,
                    &image,
                    visual_x
                        + inset
                        + row_offset
                        + column as f64 * (cell_width + cell_gap)
                        + (cell_width - shown_width) / 2.0,
                    5.0 + inset
                        + row as f64 * (cell_height + cell_gap)
                        + (cell_height - shown_height) / 2.0,
                    scale,
                );
            }
        } else {
            pdf_print(
                &area,
                context,
                Position::new(
                    visual_x + visual_width / 2.0 - 10.0,
                    5.0 + visual_height / 2.0 - 3.0,
                ),
                style
                    .with_font_size(13)
                    .with_color(PdfColor::Rgb(83, 104, 96)),
                if self.kind == "AUDIO" {
                    "AUDIO"
                } else {
                    "NO PREVIEW"
                },
            )?;
        }

        let kind_box = pdf_panel_image(
            18.0,
            6.2,
            [15, 69, 53],
            [12, 52, 41],
            [42, 104, 82],
            1.2,
            false,
        );
        pdf_add_image(&area, &kind_box, gap + 5.0, 3.0);
        pdf_print(
            &area,
            context,
            Position::new(gap + 8.0, 4.5),
            style
                .with_font_size(6)
                .with_color(PdfColor::Rgb(169, 240, 215))
                .bold(),
            &self.kind,
        )?;

        let content_x = gap + 5.0;
        let content_width = info_width - 6.0;
        let title_style = style
            .with_font_size(11)
            .with_color(PdfColor::Rgb(18, 36, 31))
            .bold();
        let title = pdf_truncate_to_width(context, title_style, &self.title, content_width);
        pdf_print(
            &area,
            context,
            Position::new(content_x, 11.0),
            title_style,
            &title,
        )?;
        for (index, line) in pdf_wrap_measured(
            context,
            style
                .with_font_size(7)
                .with_color(PdfColor::Rgb(83, 104, 96)),
            &self.detail,
            content_width,
        )
        .into_iter()
        .take(3)
        .enumerate()
        {
            pdf_print(
                &area,
                context,
                Position::new(content_x, 18.6 + index as f64 * 4.3),
                style
                    .with_font_size(7)
                    .with_color(PdfColor::Rgb(83, 104, 96)),
                &line,
            )?;
        }
        for (index, line) in pdf_wrap_measured(
            context,
            style
                .with_font_size(7)
                .with_color(PdfColor::Rgb(33, 55, 47))
                .bold(),
            &self.summary,
            content_width,
        )
        .into_iter()
        .take(2)
        .enumerate()
        {
            pdf_print(
                &area,
                context,
                Position::new(content_x, 32.4 + index as f64 * 4.4),
                style
                    .with_font_size(7)
                    .with_color(PdfColor::Rgb(33, 55, 47))
                    .bold(),
                &line,
            )?;
        }
        pdf_print(
            &area,
            context,
            Position::new(content_x, 42.6),
            style
                .with_font_size(7)
                .with_color(PdfColor::Rgb(13, 143, 115)),
            report_text(self.language, "源文件", "Source"),
        )?;
        for (index, line) in pdf_wrap_measured(
            context,
            style
                .with_font_size(7)
                .with_color(PdfColor::Rgb(105, 124, 117)),
            &self.source_path,
            content_width,
        )
        .into_iter()
        .take(5)
        .enumerate()
        {
            pdf_print(
                &area,
                context,
                Position::new(content_x, 46.8 + index as f64 * 4.2),
                style
                    .with_font_size(7)
                    .with_color(PdfColor::Rgb(105, 124, 117)),
                &line,
            )?;
        }
        let note_style = style
            .with_font_size(6)
            .with_color(PdfColor::Rgb(105, 124, 117));
        let note = pdf_truncate_to_width(
            context,
            note_style,
            report_text(
                self.language,
                "静帧在报告生成时解析，不依赖播放器或本地媒体库。",
                "Frames are extracted during report generation without a media player or local library.",
            ),
            visual_width,
        );
        pdf_print(
            &area,
            context,
            Position::new(visual_x, height - 4.2),
            note_style,
            &note,
        )?;
        Ok(RenderResult {
            size: genpdf::Size::new(outer_width, height),
            has_more: false,
        })
    }
}

struct PdfRuleDecorator {
    color: [u8; 3],
    rows: usize,
}

impl PdfRuleDecorator {
    fn new(color: [u8; 3]) -> Self {
        Self { color, rows: 0 }
    }
}

impl elements::CellDecorator for PdfRuleDecorator {
    fn set_table_size(&mut self, _num_columns: usize, num_rows: usize) {
        self.rows = num_rows;
    }

    fn decorate_cell(
        &mut self,
        _column: usize,
        row: usize,
        has_more: bool,
        area: render::Area<'_>,
        _style: Style,
    ) {
        let size = area.size();
        let color = style::Color::Rgb(self.color[0], self.color[1], self.color[2]);
        if row == 0 {
            area.draw_line(
                vec![Position::default(), Position::new(size.width, 0)],
                Style::new().with_color(color),
            );
        }
        if has_more || row + 1 == self.rows {
            area.draw_line(
                vec![
                    Position::new(0, size.height),
                    Position::new(size.width, size.height),
                ],
                Style::new().with_color(color),
            );
        }
    }
}

fn pdf_table_cell(text: &str, color: style::Color, font_size: f64) -> impl Element {
    let mut layout = elements::LinearLayout::vertical();
    let style = Style::new()
        .with_font_size(font_size.round().max(8.0) as u8)
        .with_color(color);
    for line in text.lines() {
        layout.push(elements::Paragraph::new(pdf_display_text(line).as_ref()).styled(style));
    }
    layout.padded(genpdf::Margins::trbl(2.0, 2.2, 2.0, 2.2))
}

fn pdf_print(
    area: &render::Area<'_>,
    context: &Context,
    position: Position,
    style: Style,
    text: &str,
) -> Result<(), genpdf::error::Error> {
    let display = pdf_display_text(text);
    area.print_str(&context.font_cache, position, style, display.as_ref())
        .map(|_| ())
}

fn pdf_display_text(text: &str) -> Cow<'_, str> {
    if !text.chars().any(|character| {
        matches!(
            character,
            '\u{0600}'..='\u{06ff}'
                | '\u{0750}'..='\u{077f}'
                | '\u{08a0}'..='\u{08ff}'
                | '\u{fb50}'..='\u{fdff}'
                | '\u{fe70}'..='\u{feff}'
        )
    }) {
        return Cow::Borrowed(text);
    }

    let reshaped = arabic_reshaper::arabic_reshape(text);
    if !reshaped.contains('\n') {
        let bidi = ParagraphBidiInfo::new(&reshaped, Some(Level::rtl()));
        return Cow::Owned(bidi.reorder_line(0..reshaped.len()).into_owned());
    }

    let reordered = reshaped
        .split('\n')
        .map(|line| {
            let bidi = ParagraphBidiInfo::new(line, Some(Level::rtl()));
            bidi.reorder_line(0..line.len()).into_owned()
        })
        .collect::<Vec<_>>()
        .join("\n");
    Cow::Owned(reordered)
}

fn pdf_add_image(area: &render::Area<'_>, image: &DynamicImage, x: f64, y: f64) {
    pdf_add_scaled_image(area, image, x, y, 1.0);
}

fn pdf_add_scaled_image(area: &render::Area<'_>, image: &DynamicImage, x: f64, y: f64, scale: f64) {
    let height_mm = image.height() as f64 * 25.4 / PDF_RENDER_DPI;
    area.add_image(
        image,
        Position::new(x, y + height_mm * scale),
        Scale::new(scale, scale),
        Rotation::default(),
        Some(PDF_RENDER_DPI),
    );
}

fn pdf_frame_border(image: DynamicImage, color: [u8; 3], thickness: u32) -> DynamicImage {
    let base = image.to_rgb8();
    let (width, height) = base.dimensions();
    let mut canvas =
        RgbImage::from_pixel(width + thickness * 2, height + thickness * 2, Rgb(color));
    image::imageops::replace(&mut canvas, &base, thickness, thickness);
    DynamicImage::ImageRgb8(canvas)
}

fn open_report_logo(path: Option<&str>) -> Option<DynamicImage> {
    let path = Path::new(path?);
    if !path.is_file() {
        return None;
    }
    image::open(path).ok()
}

fn report_logo_data_uri(path: Option<&str>) -> Option<String> {
    use base64::Engine as _;
    let logo = open_report_logo(path)?;
    let mut png = Vec::new();
    logo.resize(480, 240, image::imageops::FilterType::Lanczos3)
        .write_to(
            &mut std::io::Cursor::new(&mut png),
            image::ImageOutputFormat::Png,
        )
        .ok()?;
    Some(format!(
        "data:image/png;base64,{}",
        base64::engine::general_purpose::STANDARD.encode(png)
    ))
}

fn pdf_report_logo(path: Option<&str>) -> Option<DynamicImage> {
    let logo = open_report_logo(path)?;
    let max_width = (26.0 * PDF_RENDER_DPI / 25.4).round() as u32;
    let max_height = (10.0 * PDF_RENDER_DPI / 25.4).round() as u32;
    let resized = logo.resize(max_width, max_height, image::imageops::FilterType::Lanczos3);
    // printpdf encodes RGBA images as a DeviceN colorspace that most viewers
    // cannot render, so flatten the logo to plain RGB before embedding it.
    Some(DynamicImage::ImageRgb8(resized.to_rgb8()))
}

fn pdf_panel_image(
    width_mm: f64,
    height_mm: f64,
    top: [u8; 3],
    bottom: [u8; 3],
    border: [u8; 3],
    radius_mm: f64,
    decorative: bool,
) -> DynamicImage {
    let width = (width_mm * PDF_PIXELS_PER_MM).round().max(2.0) as u32;
    let height = (height_mm * PDF_PIXELS_PER_MM).round().max(2.0) as u32;
    let radius = (radius_mm * PDF_PIXELS_PER_MM)
        .round()
        .clamp(0.0, height.min(width) as f64 / 2.0) as i32;
    let mut canvas = RgbImage::from_pixel(width, height, Rgb([255, 255, 255]));

    let inside = |x: i32, y: i32| {
        let radius = radius as f64;
        if radius <= 0.0 {
            return x >= 0 && y >= 0 && x < width as i32 && y < height as i32;
        }
        let center_x = if (x as f64) < radius {
            radius
        } else if (x as f64) > width as f64 - radius {
            width as f64 - radius
        } else {
            x as f64
        };
        let center_y = if (y as f64) < radius {
            radius
        } else if (y as f64) > height as f64 - radius {
            height as f64 - radius
        } else {
            y as f64
        };
        let dx = x as f64 - center_x;
        let dy = y as f64 - center_y;
        let distance = dx * dx + dy * dy;
        x >= 0 && y >= 0 && x < width as i32 && y < height as i32 && distance <= radius * radius
    };

    for y in 0..height as i32 {
        let ratio = if height > 1 {
            y as f64 / (height - 1) as f64
        } else {
            0.0
        };
        for x in 0..width as i32 {
            if !inside(x, y) {
                continue;
            }
            let mut rgb = [
                (top[0] as f64 * (1.0 - ratio) + bottom[0] as f64 * ratio) as u8,
                (top[1] as f64 * (1.0 - ratio) + bottom[1] as f64 * ratio) as u8,
                (top[2] as f64 * (1.0 - ratio) + bottom[2] as f64 * ratio) as u8,
            ];
            if decorative {
                let cx = width as f64 * 0.86;
                let cy = height as f64 * 0.18;
                let distance = ((x as f64 - cx).powi(2) + (y as f64 - cy).powi(2)).sqrt();
                let alpha = (1.0 - distance / (width as f64 * 0.34)).clamp(0.0, 1.0) * 0.12;
                rgb = [
                    (rgb[0] as f64 * (1.0 - alpha) + 54.0 * alpha) as u8,
                    (rgb[1] as f64 * (1.0 - alpha) + 133.0 * alpha) as u8,
                    (rgb[2] as f64 * (1.0 - alpha) + 105.0 * alpha) as u8,
                ];
            }
            let edge =
                !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
            if edge {
                rgb = border;
            }
            canvas.put_pixel(x as u32, y as u32, Rgb(rgb));
        }
    }
    DynamicImage::ImageRgb8(canvas)
}

fn pdf_wrap_path(path: &str, max_chars: usize) -> String {
    let mut output = String::with_capacity(path.len() + path.len() / max_chars);
    let mut line_chars = 0usize;
    for character in path.chars() {
        if line_chars >= max_chars {
            output.push('\n');
            line_chars = 0;
        }
        output.push(character);
        line_chars += 1;
        if matches!(character, '/' | '\\' | ':' | ' ') && line_chars >= max_chars / 2 {
            output.push('\n');
            line_chars = 0;
        }
    }
    output
}

fn pdf_wrap_hash(hash: &str, group_size: usize) -> String {
    hash.as_bytes()
        .chunks(group_size)
        .map(|chunk| String::from_utf8_lossy(chunk).into_owned())
        .collect::<Vec<_>>()
        .join("\n")
}

fn pdf_wrap_measured(context: &Context, style: Style, text: &str, max_width: f64) -> Vec<String> {
    let mut lines = Vec::new();
    let mut current = String::new();
    for character in text.chars() {
        if character == '\n' {
            lines.push(current);
            current = String::new();
            continue;
        }
        let mut candidate = current.clone();
        candidate.push(character);
        if !current.is_empty()
            && style.str_width(&context.font_cache, &candidate).value() > max_width
        {
            lines.push(current);
            current = character.to_string();
        } else {
            current = candidate;
        }
    }
    if !current.is_empty() || lines.is_empty() {
        lines.push(current);
    }
    lines
}

fn pdf_truncate_to_width(context: &Context, style: Style, text: &str, max_width: f64) -> String {
    if style.str_width(&context.font_cache, text).value() <= max_width {
        return text.into();
    }
    let mut output = String::new();
    for character in text.chars() {
        let mut candidate = output.clone();
        candidate.push(character);
        candidate.push('…');
        if style.str_width(&context.font_cache, &candidate).value() > max_width {
            break;
        }
        output.push(character);
    }
    output.push('…');
    output
}

fn pdf_short_timestamp(value: &str) -> String {
    let mut compact: String = value.chars().take(19).collect();
    compact = compact.replace('T', " ");
    compact.push_str(" UTC");
    compact
}

fn render_xlsx(
    document: &ReportDocument<'_>,
    report_dir: &Path,
    output: &Path,
) -> Result<(), String> {
    let language = document.report_language;
    let mut workbook = Workbook::new();
    let header = Format::new()
        .set_bold()
        .set_background_color(Color::RGB(0x0D8F73))
        .set_font_color(Color::White);
    let title_format = Format::new().set_bold().set_font_size(16);

    let summary = workbook.add_worksheet();
    summary
        .set_name(report_text(language, "汇总", "Summary"))
        .map_err(|error| error.to_string())?;
    summary
        .set_paper_size(9)
        .set_landscape()
        .set_margins(0.4, 0.4, 0.5, 0.5, 0.2, 0.2);
    if language == ReportLanguage::ArSa {
        summary.set_right_to_left(true);
    }
    summary
        .merge_range(
            0,
            0,
            0,
            3,
            report_text(
                language,
                "Lattice 备份完整性报告",
                "Lattice Backup Integrity Report",
            ),
            &title_format,
        )
        .map_err(|error| error.to_string())?;
    let summary_rows = [
        (
            report_text(language, "报告编号", "Report ID"),
            document.report_id.to_string(),
        ),
        (
            report_text(language, "状态", "Status"),
            overall_status_text(document.status, language).to_string(),
        ),
        (
            report_text(language, "开始时间", "Started"),
            document.started_at.to_string(),
        ),
        (
            report_text(language, "完成时间", "Finished"),
            document.finished_at.to_string(),
        ),
        (
            report_text(language, "复制后校验", "Read-back verification"),
            if document.verify_after_copy {
                report_text(language, "已启用", "Enabled")
            } else {
                report_text(language, "未启用", "Disabled")
            }
            .to_string(),
        ),
        (
            report_text(language, "内容指纹算法", "Content fingerprint"),
            document.scan.hash_algorithm.clone(),
        ),
        (
            report_text(language, "源文件数", "Source files"),
            document.scan.file_count.to_string(),
        ),
        (
            report_text(language, "源文件总大小", "Source bytes"),
            format_bytes(document.scan.total_bytes),
        ),
        (
            report_text(language, "重复文件数", "Duplicate files"),
            document.scan.duplicate_count.to_string(),
        ),
        (
            report_text(language, "媒体文件数", "Media files"),
            document.scan.media_count.to_string(),
        ),
        (
            report_text(language, "视频文件数", "Video files"),
            document.scan.video_count.to_string(),
        ),
        (
            report_text(language, "音频文件数", "Audio files"),
            document.scan.audio_count.to_string(),
        ),
        (
            report_text(language, "图像文件数", "Image files"),
            document.scan.image_count.to_string(),
        ),
        (
            report_text(language, "目标数", "Destinations"),
            document.destinations.len().to_string(),
        ),
    ];
    for (row, (label, value)) in summary_rows.iter().enumerate() {
        let row = row as u32 + 2;
        summary
            .write_with_format(row, 0, *label, &header)
            .map_err(|error| error.to_string())?;
        summary
            .write_string(row, 1, value)
            .map_err(|error| error.to_string())?;
    }
    summary
        .set_column_width(0, 20)
        .map_err(|error| error.to_string())?;
    summary
        .set_column_width(1, 70)
        .map_err(|error| error.to_string())?;

    let targets = workbook.add_worksheet();
    targets
        .set_name(report_text(language, "目标", "Targets"))
        .map_err(|error| error.to_string())?;
    targets
        .set_paper_size(9)
        .set_landscape()
        .set_margins(0.4, 0.4, 0.5, 0.5, 0.2, 0.2);
    if language == ReportLanguage::ArSa {
        targets.set_right_to_left(true);
    }
    let target_headers = [
        report_text(language, "目标根目录", "Target root"),
        report_text(language, "备份目录", "Backup folder"),
        report_text(language, "快照", "Snapshot"),
        report_text(language, "上一快照", "Previous snapshot"),
        report_text(language, "传输类型", "Transport"),
        report_text(language, "并发", "Streams"),
        report_text(language, "缓冲字节", "Buffer bytes"),
        report_text(language, "新写入文件", "Files written"),
        report_text(language, "复用文件", "Files reused"),
        report_text(language, "新增文件", "Files added"),
        report_text(language, "修改文件", "Files modified"),
        report_text(language, "硬链接", "Hard links"),
        report_text(language, "复制回退", "Copy fallbacks"),
        report_text(language, "删除候选", "Deleted candidates"),
        report_text(language, "验证文件", "Files verified"),
        report_text(language, "冲突", "Conflicts"),
        report_text(language, "失败", "Failed"),
        report_text(language, "写入字节", "Bytes written"),
        report_text(language, "耗时毫秒", "Elapsed ms"),
        report_text(language, "平均速度B/s", "Average B/s"),
    ];
    for (column, value) in target_headers.iter().enumerate() {
        targets
            .write_with_format(0, column as u16, *value, &header)
            .map_err(|error| error.to_string())?;
    }
    for (index, destination) in document.destinations.iter().enumerate() {
        let row = index as u32 + 1;
        let values = [
            destination.root.clone(),
            destination.job_root.clone(),
            destination.snapshot_id.clone(),
            destination.previous_snapshot_id.clone().unwrap_or_default(),
            destination.transport.clone(),
            destination.workers.to_string(),
            destination.buffer_bytes.to_string(),
            destination.copied_files.to_string(),
            destination.skipped_files.to_string(),
            destination.added_files.to_string(),
            destination.modified_files.to_string(),
            destination.hardlink_files.to_string(),
            destination.copy_fallback_files.to_string(),
            destination.deleted_candidates.to_string(),
            destination.verified_files.to_string(),
            destination.conflict_files.to_string(),
            destination.failed_files.to_string(),
            destination.copied_bytes.to_string(),
            destination.elapsed_ms.to_string(),
            format!("{:.0}", destination.average_speed_bytes_per_second),
        ];
        for (column, value) in values.iter().enumerate() {
            targets
                .write_string(row, column as u16, value)
                .map_err(|error| error.to_string())?;
        }
    }
    targets
        .set_column_width(0, 48)
        .map_err(|error| error.to_string())?;
    targets
        .set_column_width(1, 70)
        .map_err(|error| error.to_string())?;

    let files = workbook.add_worksheet();
    files
        .set_name(report_text(language, "逐文件", "Files"))
        .map_err(|error| error.to_string())?;
    files
        .set_paper_size(9)
        .set_landscape()
        .set_margins(0.4, 0.4, 0.5, 0.5, 0.2, 0.2);
    if language == ReportLanguage::ArSa {
        files.set_right_to_left(true);
    }
    let file_headers = vec![
        report_text(language, "变更", "Change").to_string(),
        report_text(language, "状态", "Status").to_string(),
        report_text(language, "复用方式", "Reuse method").to_string(),
        report_text(language, "源文件", "Source").to_string(),
        report_text(language, "目标文件", "Target").to_string(),
        report_text(language, "大小字节", "Size bytes").to_string(),
        format!(
            "{} {}",
            report_text(language, "源", "Source"),
            document.scan.hash_algorithm
        ),
        format!(
            "{} {}",
            report_text(language, "目标", "Target"),
            document.scan.hash_algorithm
        ),
        report_text(language, "错误", "Error").to_string(),
        report_text(language, "媒体类型", "Media type").to_string(),
        report_text(language, "时长秒", "Duration sec").to_string(),
        report_text(language, "分辨率", "Resolution").to_string(),
        report_text(language, "视频编码", "Video codec").to_string(),
        report_text(language, "音频编码", "Audio codec").to_string(),
        report_text(language, "尝试次数", "Attempts").to_string(),
        report_text(language, "断点续传字节", "Resumed bytes").to_string(),
    ];
    for (column, value) in file_headers.iter().enumerate() {
        files
            .write_with_format(0, column as u16, value.clone(), &header)
            .map_err(|error| error.to_string())?;
    }
    let mut row = 1u32;
    for file in document.files {
        for target in &file.targets {
            let media_info = file.media.as_ref();
            let values = [
                change_text(&file.change_kind, language).to_string(),
                status_text(&target.status, language).to_string(),
                target
                    .reuse_method
                    .as_deref()
                    .map(|method| reuse_method_text(method, language).to_string())
                    .unwrap_or_default(),
                display_path(&file.source_path),
                display_path(&target.target_path),
                file.size.to_string(),
                file.source_hash.clone(),
                target.verified_hash.clone().unwrap_or_default(),
                target.error.clone().unwrap_or_default(),
                media_info.map(|item| item.kind.clone()).unwrap_or_default(),
                media_info
                    .and_then(|item| item.duration_seconds)
                    .map(|value| format!("{value:.3}"))
                    .unwrap_or_default(),
                media_info
                    .and_then(|item| item.video.as_ref())
                    .map(|video| {
                        format!(
                            "{}x{}",
                            video.width.unwrap_or_default(),
                            video.height.unwrap_or_default()
                        )
                    })
                    .unwrap_or_default(),
                media_info
                    .and_then(|item| item.video.as_ref())
                    .and_then(|video| video.codec.clone())
                    .unwrap_or_default(),
                media_info
                    .and_then(|item| item.audio.as_ref())
                    .and_then(|audio| audio.codec.clone())
                    .unwrap_or_default(),
                target.attempts.to_string(),
                target.resumed_bytes.to_string(),
            ];
            for (column, value) in values.iter().enumerate() {
                files
                    .write_string(row, column as u16, value)
                    .map_err(|error| error.to_string())?;
            }
            row += 1;
        }
    }
    files
        .set_column_width(3, 65)
        .map_err(|error| error.to_string())?;
    files
        .set_column_width(4, 75)
        .map_err(|error| error.to_string())?;
    files
        .set_freeze_panes(1, 0)
        .map_err(|error| error.to_string())?;

    let media_files: Vec<_> = document
        .files
        .iter()
        .filter(|file| file.media.is_some())
        .collect();
    if !media_files.is_empty() {
        let media_sheet = workbook.add_worksheet();
        media_sheet
            .set_name(report_text(language, "媒体信息", "Media"))
            .map_err(|error| error.to_string())?;
        media_sheet
            .set_paper_size(9)
            .set_landscape()
            .set_margins(0.4, 0.4, 0.5, 0.5, 0.2, 0.2);
        if language == ReportLanguage::ArSa {
            media_sheet.set_right_to_left(true);
        }
        let media_headers = [
            report_text(language, "静帧", "Still"),
            report_text(language, "文件", "File"),
            report_text(language, "类型", "Type"),
            report_text(language, "标题", "Title"),
            report_text(language, "艺术家", "Artist"),
            report_text(language, "专辑", "Album"),
            report_text(language, "时长", "Duration"),
            report_text(language, "格式", "Format"),
            report_text(language, "总码率", "Bitrate"),
            report_text(language, "视频编码", "Video codec"),
            report_text(language, "分辨率", "Resolution"),
            report_text(language, "帧率", "Frame rate"),
            report_text(language, "音频编码", "Audio codec"),
            report_text(language, "采样率", "Sample rate"),
            report_text(language, "声道", "Channels"),
            report_text(language, "创建时间", "Created"),
            report_text(language, "帧序列", "Frame files"),
        ];
        for (column, value) in media_headers.iter().enumerate() {
            media_sheet
                .write_with_format(0, column as u16, *value, &header)
                .map_err(|error| error.to_string())?;
        }
        media_sheet
            .set_column_width(0, 28)
            .map_err(|error| error.to_string())?;
        media_sheet
            .set_column_width(1, 70)
            .map_err(|error| error.to_string())?;
        for (index, file) in media_files.iter().enumerate() {
            let row = index as u32 + 1;
            let metadata = file.media.as_ref().expect("media checked");
            if let Some(relative) = &metadata.thumbnail_file {
                let thumbnail = report_dir.join(relative);
                if let Ok(image) = Image::new(&thumbnail) {
                    media_sheet
                        .insert_image_fit_to_cell(row, 0, &image, true)
                        .map_err(|error| error.to_string())?;
                }
            }
            media_sheet
                .set_row_height_pixels(row, 92)
                .map_err(|error| error.to_string())?;
            let values = [
                display_path(&file.source_path),
                report_media_kind(&metadata.kind, language).to_string(),
                metadata.title.clone().unwrap_or_default(),
                metadata.artist.clone().unwrap_or_default(),
                metadata.album.clone().unwrap_or_default(),
                metadata
                    .duration_seconds
                    .map(format_media_duration)
                    .unwrap_or_default(),
                metadata.format_name.clone().unwrap_or_default(),
                metadata.bit_rate.map(format_bitrate).unwrap_or_default(),
                metadata
                    .video
                    .as_ref()
                    .and_then(|video| video.codec.clone())
                    .unwrap_or_default(),
                metadata
                    .video
                    .as_ref()
                    .map(|video| {
                        format!(
                            "{}x{}",
                            video.width.unwrap_or_default(),
                            video.height.unwrap_or_default()
                        )
                    })
                    .unwrap_or_default(),
                metadata
                    .video
                    .as_ref()
                    .filter(|_| metadata.kind != "image")
                    .and_then(|video| video.frame_rate)
                    .map(|value| format!("{value:.3}"))
                    .unwrap_or_default(),
                metadata
                    .audio
                    .as_ref()
                    .and_then(|audio| audio.codec.clone())
                    .unwrap_or_default(),
                metadata
                    .audio
                    .as_ref()
                    .and_then(|audio| audio.sample_rate)
                    .map(|value| value.to_string())
                    .unwrap_or_default(),
                metadata
                    .audio
                    .as_ref()
                    .and_then(|audio| audio.channels)
                    .map(|value| value.to_string())
                    .unwrap_or_default(),
                metadata.creation_time.clone().unwrap_or_default(),
                metadata.thumbnail_files.join("\n"),
            ];
            for (column, value) in values.iter().enumerate() {
                media_sheet
                    .write_string(row, column as u16 + 1, value)
                    .map_err(|error| error.to_string())?;
            }
        }
        media_sheet
            .set_freeze_panes(1, 0)
            .map_err(|error| error.to_string())?;
    }

    workbook
        .save(output)
        .map_err(|error| format!("生成 Excel 报告失败：{error}"))
}

fn render_csv(document: &ReportDocument<'_>) -> String {
    let language = document.report_language;
    let headers = [
        report_text(language, "变更", "Change"),
        report_text(language, "状态", "Status"),
        report_text(language, "复用方式", "Reuse method"),
        report_text(language, "源文件", "Source"),
        report_text(language, "目标文件", "Target"),
        report_text(language, "大小字节", "Size bytes"),
        report_text(language, "源内容指纹", "Source fingerprint"),
        report_text(language, "目标内容指纹", "Target fingerprint"),
        report_text(language, "错误", "Error"),
        report_text(language, "媒体类型", "Media type"),
        report_text(language, "时长秒", "Duration sec"),
        report_text(language, "宽度", "Width"),
        report_text(language, "高度", "Height"),
        report_text(language, "帧率", "Frame rate"),
        report_text(language, "视频编码", "Video codec"),
        report_text(language, "音频编码", "Audio codec"),
        report_text(language, "采样率", "Sample rate"),
        report_text(language, "声道", "Channels"),
        report_text(language, "媒体总码率", "Media bitrate"),
        report_text(language, "媒体标题", "Media title"),
        report_text(language, "艺术家", "Artist"),
        report_text(language, "专辑", "Album"),
        report_text(language, "静帧文件", "Still file"),
        report_text(language, "帧序列", "Frame files"),
        report_text(language, "尝试次数", "Attempts"),
        report_text(language, "断点续传字节", "Resumed bytes"),
    ];
    let mut csv = format!("\u{feff}{}\n", headers.join(","));
    for file in document.files {
        for target in &file.targets {
            let media_info = file.media.as_ref();
            let video = media_info.and_then(|item| item.video.as_ref());
            let audio = media_info.and_then(|item| item.audio.as_ref());
            let _ = writeln!(
                csv,
                "{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{}",
                csv_quote(change_text(&file.change_kind, language)),
                csv_quote(status_text(&target.status, language)),
                csv_quote(
                    target
                        .reuse_method
                        .as_deref()
                        .map(|method| reuse_method_text(method, language))
                        .unwrap_or("")
                ),
                csv_quote(&display_path(&file.source_path)),
                csv_quote(&display_path(&target.target_path)),
                file.size,
                csv_quote(&file.source_hash),
                csv_quote(target.verified_hash.as_deref().unwrap_or("")),
                csv_quote(target.error.as_deref().unwrap_or("")),
                csv_quote(
                    media_info
                        .map(|item| report_media_kind(&item.kind, language))
                        .unwrap_or("")
                ),
                media_info
                    .and_then(|item| item.duration_seconds)
                    .map(|value| format!("{value:.3}"))
                    .unwrap_or_default(),
                video
                    .and_then(|item| item.width)
                    .map(|value| value.to_string())
                    .unwrap_or_default(),
                video
                    .and_then(|item| item.height)
                    .map(|value| value.to_string())
                    .unwrap_or_default(),
                video
                    .and_then(|item| item.frame_rate)
                    .map(|value| format!("{value:.3}"))
                    .unwrap_or_default(),
                csv_quote(video.and_then(|item| item.codec.as_deref()).unwrap_or("")),
                csv_quote(audio.and_then(|item| item.codec.as_deref()).unwrap_or("")),
                audio
                    .and_then(|item| item.sample_rate)
                    .map(|value| value.to_string())
                    .unwrap_or_default(),
                audio
                    .and_then(|item| item.channels)
                    .map(|value| value.to_string())
                    .unwrap_or_default(),
                media_info
                    .and_then(|item| item.bit_rate)
                    .map(|value| value.to_string())
                    .unwrap_or_default(),
                csv_quote(
                    media_info
                        .and_then(|item| item.title.as_deref())
                        .unwrap_or("")
                ),
                csv_quote(
                    media_info
                        .and_then(|item| item.artist.as_deref())
                        .unwrap_or("")
                ),
                csv_quote(
                    media_info
                        .and_then(|item| item.album.as_deref())
                        .unwrap_or("")
                ),
                csv_quote(
                    media_info
                        .and_then(|item| item.thumbnail_file.as_deref())
                        .unwrap_or("")
                ),
                csv_quote(
                    media_info
                        .map(|item| item.thumbnail_files.join(";"))
                        .unwrap_or_default()
                        .as_str()
                ),
                target.attempts,
                target.resumed_bytes,
            );
        }
    }
    csv
}

fn thumbnail_stem(file: &FileOutcome, index: usize) -> String {
    let hash = file.source_hash.get(..12).unwrap_or("media");
    format!("{index:05}-{hash}")
}

fn media_fact(html: &mut String, label: &str, value: &str) {
    let _ = write!(
        html,
        "<div class=\"fact\"><span>{}</span><strong>{}</strong></div>",
        escape_html(label),
        escape_html(value)
    );
}

fn media_summary(metadata: &MediaInfo, language: ReportLanguage) -> String {
    let mut parts = vec![match metadata.kind.as_str() {
        "video" => report_text(language, "视频", "Video").to_string(),
        "audio" => report_text(language, "音频", "Audio").to_string(),
        _ => report_text(language, "图像", "Image").to_string(),
    }];
    if metadata.kind != "image" {
        if let Some(duration) = metadata.duration_seconds {
            parts.push(format_media_duration(duration));
        }
    }
    if let Some(video) = &metadata.video {
        parts.push(format!(
            "{}x{}",
            video.width.unwrap_or_default(),
            video.height.unwrap_or_default()
        ));
        if let Some(codec) = &video.codec {
            parts.push(codec.clone());
        }
        if metadata.kind == "image" {
            if let Some(pixel_format) = &video.pixel_format {
                parts.push(pixel_format.clone());
            }
        }
    }
    if let Some(audio) = &metadata.audio {
        if let Some(codec) = &audio.codec {
            parts.push(codec.clone());
        }
        if let Some(channels) = audio.channels {
            let label = if channels == 1 {
                report_text(language, "声道", "channel")
            } else {
                report_text(language, "声道", "channels")
            };
            parts.push(format!("{channels} {}", label));
        }
    }
    parts.join(" · ")
}

fn change_text(change_kind: &str, language: ReportLanguage) -> &'static str {
    match (change_kind, language) {
        ("added", ReportLanguage::ZhCn) => "新增",
        ("added", ReportLanguage::EnUs) => "Added",
        ("modified", ReportLanguage::ZhCn) => "修改",
        ("modified", ReportLanguage::EnUs) => "Modified",
        ("reused", ReportLanguage::ZhCn) => "复用",
        ("reused", ReportLanguage::EnUs) => "Reused",
        ("deletedCandidate", ReportLanguage::ZhCn) => "删除候选",
        ("deletedCandidate", ReportLanguage::EnUs) => "Deleted candidate",
        (
            kind,
            ReportLanguage::FrFr
            | ReportLanguage::RuRu
            | ReportLanguage::KoKr
            | ReportLanguage::ArSa,
        ) => report_i18n::text(
            language,
            "",
            match kind {
                "added" => "Added",
                "modified" => "Modified",
                "reused" => "Reused",
                "deletedCandidate" => "Deleted candidate",
                _ => "Unknown",
            },
        ),
        (_, ReportLanguage::ZhCn) => "未知",
        (_, ReportLanguage::EnUs) => "Unknown",
    }
}

fn reuse_method_text(method: &str, language: ReportLanguage) -> &'static str {
    match (method, language) {
        ("hardLink", ReportLanguage::ZhCn) => "硬链接",
        ("hardLink", ReportLanguage::EnUs) => "Hard link",
        ("copyFallback", ReportLanguage::ZhCn) => "复制回退",
        ("copyFallback", ReportLanguage::EnUs) => "Copy fallback",
        ("sourceCopy", ReportLanguage::ZhCn) => "源文件复制",
        ("sourceCopy", ReportLanguage::EnUs) => "Source copy",
        ("resumedExisting", ReportLanguage::ZhCn) => "续传文件",
        ("resumedExisting", ReportLanguage::EnUs) => "Resumed file",
        (
            method,
            ReportLanguage::FrFr
            | ReportLanguage::RuRu
            | ReportLanguage::KoKr
            | ReportLanguage::ArSa,
        ) => report_i18n::text(
            language,
            "",
            match method {
                "hardLink" => "Hard links",
                "copyFallback" => "Copy fallbacks",
                "sourceCopy" => "Source copy",
                "resumedExisting" => "Resumed file",
                _ => "Unknown",
            },
        ),
        (_, ReportLanguage::ZhCn) => "未知方式",
        (_, ReportLanguage::EnUs) => "Unknown method",
    }
}

fn status_text(status: &str, language: ReportLanguage) -> &'static str {
    match (status, language) {
        ("reusedHardLink", ReportLanguage::ZhCn) => "已复用（硬链接）",
        ("reusedHardLink", ReportLanguage::EnUs) => "Reused (hard link)",
        ("reusedResumedVerified", ReportLanguage::ZhCn) => "续传文件已验证",
        ("reusedResumedVerified", ReportLanguage::EnUs) => "Resumed file verified",
        ("reusedResumedUnverified", ReportLanguage::ZhCn) => "续传文件（未校验）",
        ("reusedResumedUnverified", ReportLanguage::EnUs) => "Resumed file (unverified)",
        ("reusedCopyFallbackVerified", ReportLanguage::ZhCn) => "已复用（完整复制）",
        ("reusedCopyFallbackVerified", ReportLanguage::EnUs) => "Reused (full copy)",
        ("reusedCopyFallbackUnverified", ReportLanguage::ZhCn) => "已复用（复制回退，未校验）",
        ("reusedCopyFallbackUnverified", ReportLanguage::EnUs) => {
            "Reused (copy fallback, unverified)"
        }
        ("reusedSourceCopyVerified", ReportLanguage::ZhCn) => "已复用（源文件复制）",
        ("reusedSourceCopyVerified", ReportLanguage::EnUs) => "Reused (source copy)",
        ("reusedSourceCopyUnverified", ReportLanguage::ZhCn) => "已复用（源文件复制，未校验）",
        ("reusedSourceCopyUnverified", ReportLanguage::EnUs) => "Reused (source copy, unverified)",
        ("deletedCandidate", ReportLanguage::ZhCn) => "删除候选",
        ("deletedCandidate", ReportLanguage::EnUs) => "Deleted candidate",
        ("copiedVerified" | "verifiedExisting", ReportLanguage::ZhCn) => "已校验",
        ("copiedVerified" | "verifiedExisting", ReportLanguage::EnUs) => "Verified",
        ("copied" | "copiedUnverified", ReportLanguage::ZhCn) => "已复制（未校验）",
        ("copied" | "copiedUnverified", ReportLanguage::EnUs) => "Copied (unverified)",
        ("existing" | "existingUnverified", ReportLanguage::ZhCn) => "已存在（未校验）",
        ("existing" | "existingUnverified", ReportLanguage::EnUs) => "Existing (unverified)",
        ("conflict", ReportLanguage::ZhCn) => "冲突",
        ("conflict", ReportLanguage::EnUs) => "Conflict",
        (
            status,
            ReportLanguage::FrFr
            | ReportLanguage::RuRu
            | ReportLanguage::KoKr
            | ReportLanguage::ArSa,
        ) => report_i18n::text(
            language,
            "",
            match status {
                "reusedHardLink" => "Reused (hard link)",
                "reusedResumedVerified" => "Resumed file verified",
                "reusedResumedUnverified" => "Resumed file (unverified)",
                "reusedCopyFallbackVerified" => "Reused (full copy)",
                "reusedCopyFallbackUnverified" => "Reused (copy fallback, unverified)",
                "reusedSourceCopyVerified" => "Reused (source copy)",
                "reusedSourceCopyUnverified" => "Reused (source copy, unverified)",
                "deletedCandidate" => "Deleted candidate",
                "copiedVerified" | "verifiedExisting" => "Verified",
                "copied" | "copiedUnverified" => "Copied (unverified)",
                "existing" | "existingUnverified" => "Existing (unverified)",
                "conflict" => "Conflict",
                _ => "Failed",
            },
        ),
        (_, ReportLanguage::ZhCn) => "失败",
        (_, ReportLanguage::EnUs) => "Failed",
    }
}

fn overall_status_text(status: &str, language: ReportLanguage) -> &'static str {
    match (status, language) {
        ("completed", ReportLanguage::ZhCn) => "全部完成",
        ("completed", ReportLanguage::EnUs) => "Completed",
        (
            status,
            ReportLanguage::FrFr
            | ReportLanguage::RuRu
            | ReportLanguage::KoKr
            | ReportLanguage::ArSa,
        ) => report_i18n::text(
            language,
            "",
            if status == "completed" {
                "Completed"
            } else {
                "Review required"
            },
        ),
        (_, ReportLanguage::ZhCn) => "需要检查",
        (_, ReportLanguage::EnUs) => "Review required",
    }
}

fn report_media_kind(kind: &str, language: ReportLanguage) -> &'static str {
    match (kind, language) {
        ("video", ReportLanguage::ZhCn) => "视频",
        ("video", ReportLanguage::EnUs) => "Video",
        ("audio", ReportLanguage::ZhCn) => "音频",
        ("audio", ReportLanguage::EnUs) => "Audio",
        (
            kind,
            ReportLanguage::FrFr
            | ReportLanguage::RuRu
            | ReportLanguage::KoKr
            | ReportLanguage::ArSa,
        ) => report_i18n::text(
            language,
            "",
            match kind {
                "video" => "Video",
                "audio" => "Audio",
                _ => "Image",
            },
        ),
        (_, ReportLanguage::ZhCn) => "图像",
        (_, ReportLanguage::EnUs) => "Image",
    }
}

fn status_html(status: &str, language: ReportLanguage) -> String {
    let label = status_text(status, language);
    match status {
        "copiedVerified"
        | "verifiedExisting"
        | "copied"
        | "copiedUnverified"
        | "reusedHardLink"
        | "reusedResumedVerified"
        | "reusedResumedUnverified"
        | "reusedCopyFallbackVerified"
        | "reusedCopyFallbackUnverified"
        | "reusedSourceCopyVerified"
        | "reusedSourceCopyUnverified" => {
            format!("<span class=\"ok\">{label}</span>")
        }
        "existing" | "existingUnverified" => label.into(),
        "deletedCandidate" => format!("<span class=\"muted\">{label}</span>"),
        _ => format!("<span class=\"bad\">{label}</span>"),
    }
}

fn csv_quote(value: &str) -> String {
    format!("\"{}\"", value.replace('"', "\"\""))
}

fn escape_html(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}

fn display_path(value: &str) -> String {
    if let Some(network) = value.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{network}")
    } else if let Some(local) = value.strip_prefix(r"\\?\") {
        local.to_string()
    } else {
        value.to_string()
    }
}

fn format_bytes(bytes: u64) -> String {
    const UNITS: [&str; 5] = ["B", "KB", "MB", "GB", "TB"];
    let mut value = bytes as f64;
    let mut unit = 0;
    while value >= 1024.0 && unit < UNITS.len() - 1 {
        value /= 1024.0;
        unit += 1;
    }
    if unit == 0 {
        format!("{bytes} B")
    } else {
        format!("{value:.2} {}", UNITS[unit])
    }
}

fn format_bitrate(bytes_per_second: u64) -> String {
    const UNITS: [&str; 4] = ["bps", "kbps", "Mbps", "Gbps"];
    let mut value = bytes_per_second as f64;
    let mut unit = 0;
    while value >= 1000.0 && unit < UNITS.len() - 1 {
        value /= 1000.0;
        unit += 1;
    }
    format!("{value:.1} {}", UNITS[unit])
}

fn format_speed(bytes_per_second: f64) -> String {
    format!("{}/s", format_bytes(bytes_per_second.max(0.0) as u64))
}

fn format_media_duration(seconds: f64) -> String {
    let seconds = seconds.max(0.0);
    let hours = (seconds / 3600.0).floor() as u64;
    let minutes = ((seconds % 3600.0) / 60.0).floor() as u64;
    let remaining = seconds % 60.0;
    if hours > 0 {
        format!("{hours:02}:{minutes:02}:{remaining:04.1}")
    } else {
        format!("{minutes:02}:{remaining:04.1}")
    }
}

pub(crate) fn format_duration(milliseconds: u128) -> String {
    if milliseconds < 1000 {
        format!("{milliseconds} 毫秒")
    } else if milliseconds < 60_000 {
        format!("{:.1} 秒", milliseconds as f64 / 1000.0)
    } else {
        let minutes = milliseconds / 60_000;
        let seconds = (milliseconds % 60_000) / 1000;
        format!("{minutes} 分 {seconds} 秒")
    }
}

#[cfg(test)]
mod tests {
    use super::{write_reports, ReportDocument, ReportLanguage};
    use crate::models::{DestinationSummary, ScanSummary};
    use std::fs;
    use std::path::Path;

    fn report_language_code(language: ReportLanguage) -> &'static str {
        match language {
            ReportLanguage::ZhCn => "zh",
            ReportLanguage::EnUs => "en",
            ReportLanguage::FrFr => "fr",
            ReportLanguage::RuRu => "ru",
            ReportLanguage::KoKr => "ko",
            ReportLanguage::ArSa => "ar",
        }
    }

    #[test]
    fn writes_all_report_formats_for_each_supported_language() {
        for language in [
            ReportLanguage::ZhCn,
            ReportLanguage::EnUs,
            ReportLanguage::FrFr,
            ReportLanguage::RuRu,
            ReportLanguage::KoKr,
            ReportLanguage::ArSa,
        ] {
            let directory = tempfile::tempdir().expect("temporary report directory");
            let job_root = directory.path().join(report_language_code(language));
            fs::create_dir_all(&job_root).expect("job root");
            let scan = ScanSummary {
                session_id: format!("session-{}", report_language_code(language)),
                roots: vec![r"C:\source".into()],
                file_count: 0,
                total_bytes: 0,
                unique_bytes: 0,
                duplicate_count: 0,
                duplicate_bytes: 0,
                media_count: 0,
                video_count: 0,
                audio_count: 0,
                image_count: 0,
                warning_count: 0,
                elapsed_ms: 0,
                hash_algorithm: "SHA-256".into(),
                scanned_at: "2026-12-04T00:00:00Z".into(),
                duplicate_groups: Vec::new(),
                warnings: Vec::new(),
            };
            let destinations = vec![DestinationSummary {
                root: job_root.display().to_string(),
                job_root: job_root.display().to_string(),
                snapshot_id: "snapshot-test".into(),
                snapshot_manifest_path: String::new(),
                previous_snapshot_id: None,
                transport: "local".into(),
                workers: 1,
                buffer_bytes: 1024,
                copied_files: 0,
                skipped_files: 0,
                added_files: 0,
                modified_files: 0,
                reused_files: 0,
                hardlink_files: 0,
                copy_fallback_files: 0,
                deleted_candidates: 0,
                retention_deleted_snapshots: Vec::new(),
                warnings: Vec::new(),
                conflict_files: 0,
                failed_files: 0,
                verified_files: 0,
                copied_bytes: 0,
                elapsed_ms: 1,
                average_speed_bytes_per_second: 0.0,
            }];
            let report_id = format!("report-{}", report_language_code(language));
            let document = ReportDocument {
                report_id: &report_id,
                started_at: "2026-12-04T00:00:00Z",
                finished_at: "2026-12-04T00:00:01Z",
                status: "completed",
                scan: &scan,
                destinations: &destinations,
                files: &[],
                warnings: &[],
                verify_after_copy: true,
                media_frame_count: 1,
                report_language: language,
                report_logo_path: None,
            };

            let artifacts = write_reports(&document, &destinations).expect("write reports");
            let artifact = artifacts.first().expect("report artifact");
            for path in [
                &artifact.json_path,
                &artifact.html_path,
                &artifact.csv_path,
                &artifact.xlsx_path,
                &artifact.pdf_path,
            ] {
                let metadata = fs::metadata(path).expect("report file");
                assert!(metadata.len() > 0, "{path} should not be empty");
            }

            let html = fs::read_to_string(&artifact.html_path).expect("HTML report");
            let csv = fs::read_to_string(&artifact.csv_path).expect("CSV report");
            if language == ReportLanguage::ArSa {
                assert!(html.contains(r#"dir="rtl""#));
            }
            if language != ReportLanguage::ZhCn {
                assert!(!html.chars().any(is_han));
                assert!(!csv.chars().any(is_han));
            }
            assert!(csv.starts_with('\u{feff}'));
            let json: serde_json::Value = serde_json::from_str(
                &fs::read_to_string(&artifact.json_path).expect("JSON report"),
            )
            .expect("valid JSON report");
            assert_eq!(
                json["localizedMetadata"]["direction"],
                if language == ReportLanguage::ArSa {
                    "rtl"
                } else {
                    "ltr"
                }
            );
            if language != ReportLanguage::EnUs {
                assert_ne!(json["localizedMetadata"]["status"], "Completed");
            }
            let pdf = fs::read(&artifact.pdf_path).expect("PDF report");
            assert!(pdf.starts_with(b"%PDF"));

            if std::env::var_os("LATTICE_KEEP_MULTILINGUAL_REPORTS").is_some() {
                let output = Path::new(env!("CARGO_MANIFEST_DIR"))
                    .join("../tmp/test-multilingual-reports")
                    .join(report_language_code(language));
                fs::create_dir_all(&output).expect("output report directory");
                for source in [
                    &artifact.html_path,
                    &artifact.csv_path,
                    &artifact.xlsx_path,
                    &artifact.pdf_path,
                    &artifact.json_path,
                ] {
                    let filename = Path::new(source).file_name().expect("report filename");
                    fs::copy(source, output.join(filename)).expect("copy report fixture");
                }
            }
        }
    }

    #[test]
    fn embeds_custom_logo_in_html_and_pdf() {
        let directory = tempfile::tempdir().expect("temporary report directory");
        let job_root = directory.path().join("job");
        fs::create_dir_all(&job_root).expect("job root");
        let logo_path = match std::env::var_os("LATTICE_LOGO_FIXTURE") {
            Some(path) => std::path::PathBuf::from(path),
            None => {
                let path = directory.path().join("logo.png");
                image::DynamicImage::ImageRgb8(image::RgbImage::from_pixel(
                    96,
                    32,
                    image::Rgb([13, 143, 115]),
                ))
                .save(&path)
                .expect("logo file");
                path
            }
        };
        let logo_path_text = logo_path.display().to_string();

        let scan = ScanSummary {
            session_id: "session-logo".into(),
            roots: vec![r"C:\source".into()],
            file_count: 0,
            total_bytes: 0,
            unique_bytes: 0,
            duplicate_count: 0,
            duplicate_bytes: 0,
            media_count: 0,
            video_count: 0,
            audio_count: 0,
            image_count: 0,
            warning_count: 0,
            elapsed_ms: 0,
            hash_algorithm: "SHA-256".into(),
            scanned_at: "2026-12-04T00:00:00Z".into(),
            duplicate_groups: Vec::new(),
            warnings: Vec::new(),
        };
        let destinations = vec![DestinationSummary {
            root: job_root.display().to_string(),
            job_root: job_root.display().to_string(),
            snapshot_id: "snapshot-logo".into(),
            snapshot_manifest_path: String::new(),
            previous_snapshot_id: None,
            transport: "local".into(),
            workers: 1,
            buffer_bytes: 1024,
            copied_files: 0,
            skipped_files: 0,
            added_files: 0,
            modified_files: 0,
            reused_files: 0,
            hardlink_files: 0,
            copy_fallback_files: 0,
            deleted_candidates: 0,
            retention_deleted_snapshots: Vec::new(),
            warnings: Vec::new(),
            conflict_files: 0,
            failed_files: 0,
            verified_files: 0,
            copied_bytes: 0,
            elapsed_ms: 1,
            average_speed_bytes_per_second: 0.0,
        }];
        let document = ReportDocument {
            report_id: "report-logo",
            started_at: "2026-12-04T00:00:00Z",
            finished_at: "2026-12-04T00:00:01Z",
            status: "completed",
            scan: &scan,
            destinations: &destinations,
            files: &[],
            warnings: &[],
            verify_after_copy: true,
            media_frame_count: 1,
            report_language: ReportLanguage::EnUs,
            report_logo_path: Some(&logo_path_text),
        };

        let artifacts = write_reports(&document, &destinations).expect("write reports");
        let artifact = artifacts.first().expect("report artifact");
        let html = fs::read_to_string(&artifact.html_path).expect("HTML report");
        assert!(html.contains(r#"class="report-logo""#));
        assert!(html.contains("data:image/png;base64,"));
        let pdf = fs::read(&artifact.pdf_path).expect("PDF report");
        assert!(pdf.starts_with(b"%PDF"));
        assert!(pdf.len() > 1024, "PDF with logo should not be empty");

        if std::env::var_os("LATTICE_KEEP_LOGO_REPORTS").is_some() {
            let output = Path::new(env!("CARGO_MANIFEST_DIR")).join("../tmp/test-logo-report");
            fs::create_dir_all(&output).expect("output report directory");
            for source in [&artifact.html_path, &artifact.pdf_path] {
                let filename = Path::new(source).file_name().expect("report filename");
                fs::copy(source, output.join(filename)).expect("copy report fixture");
            }
        }
    }

    fn is_han(character: char) -> bool {
        matches!(character, '\u{3400}'..='\u{9fff}')
    }
}
