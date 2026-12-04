import {
  formatNumber,
  localeTags,
  translateMessage,
  type UiLanguage
} from "../i18n/core";

function isolateLtr(value: string): string {
  return `\u2066${value}\u2069`;
}

function isolateBidi(value: string): string {
  return `\u2068${value}\u2069`;
}

const dateFormatters = new Map<string, Intl.DateTimeFormat>();
const byteFormatters = new Map<string, Intl.NumberFormat>();

export function formatBytes(
  bytes: number,
  language: UiLanguage = "zh-CN",
  precision = 1
): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return isolateLtr("0 B");
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const exponent = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1
  );
  const value = bytes / Math.pow(1024, exponent);
  const digits = exponent === 0 ? 0 : precision;
  const key = `${language}:${digits}`;
  let formatter = byteFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(localeTags[language], {
      maximumFractionDigits: digits,
      minimumFractionDigits: digits
    });
    byteFormatters.set(key, formatter);
  }
  const formatted = formatter.format(value);
  return isolateLtr(`${formatted} ${units[exponent]}`);
}

export function formatSpeed(bytes: number, language: UiLanguage = "zh-CN"): string {
  return isolateLtr(`${formatBytes(bytes, language).replace(/[\u2066\u2069]/g, "")}/s`);
}

export function formatDuration(
  milliseconds: number,
  language: UiLanguage = "zh-CN"
): string {
  if (!Number.isFinite(milliseconds) || milliseconds <= 0) {
    return isolateBidi(translateMessage(language, "timeZero"));
  }
  if (milliseconds < 1000) {
    return isolateBidi(
      translateMessage(language, "timeMilliseconds", {
        count: Math.max(1, Math.round(milliseconds))
      })
    );
  }
  const seconds = Math.round(milliseconds / 100) / 10;
  if (seconds < 60) {
    return isolateBidi(translateMessage(language, "timeSeconds", { count: seconds }));
  }
  const totalSeconds = Math.round(milliseconds / 1000);
  if (totalSeconds < 3600) {
    const minutes = Math.floor(totalSeconds / 60);
    const rest = totalSeconds % 60;
    return isolateBidi(
      translateMessage(language, "timeCombine", {
        first: translateMessage(language, "timeMinutes", { count: minutes }),
        second: translateMessage(language, "timeSeconds", { count: rest })
      })
    );
  }
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  return isolateBidi(
    translateMessage(language, "timeCombine", {
      first: translateMessage(language, "timeHours", { count: hours }),
      second: translateMessage(language, "timeMinutes", { count: minutes })
    })
  );
}

export function shortPath(path: string, max = 58): string {
  if (path.length <= max) return path;
  const head = Math.ceil((max - 3) * 0.45);
  const tail = max - 3 - head;
  return `${path.slice(0, head)}...${path.slice(-tail)}`;
}

export function basename(path: string): string {
  const normalized = path.replace(/[\\/]+$/, "");
  return normalized.split(/[\\/]/).pop() || path;
}

export function formatDate(iso: string, language: UiLanguage = "zh-CN"): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  let formatter = dateFormatters.get(language);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(localeTags[language], {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    });
    dateFormatters.set(language, formatter);
  }
  return isolateLtr(
    formatter.format(date)
  );
}

export function formatNumberForLocale(
  value: number,
  language: UiLanguage = "zh-CN"
): string {
  return formatNumber(value, language);
}
