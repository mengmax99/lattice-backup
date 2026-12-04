import { getVersion } from "@tauri-apps/api/app";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, Update } from "@tauri-apps/plugin-updater";
import { useEffect, useRef, useState } from "react";
import {
  translateMessage,
  type UiLanguage
} from "../i18n/core";

const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;
const UPDATE_CHECK_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const LAST_UPDATE_CHECK_KEY = "lattice.lastUpdateCheck";

export type UpdatePhase =
  | "idle"
  | "checking"
  | "available"
  | "upToDate"
  | "downloading"
  | "installing"
  | "error"
  | "notConfigured";

export interface UpdateUiState {
  phase: UpdatePhase;
  currentVersion: string;
  version?: string;
  notes?: string;
  publishedAt?: string;
  progress?: number;
  error?: string;
  lastCheckedAt?: string;
}

export function localizeUpdateNotes(
  notes: string | undefined,
  language: UiLanguage
): string | undefined {
  if (!notes) return notes;
  const zhMatch = notes.search(/^##\s+中文\s*$/m);
  const enMatch = notes.search(/^##\s+English\s*$/m);
  if (zhMatch < 0 && enMatch < 0) return notes;
  const zhBody =
    zhMatch >= 0
      ? notes
          .slice(zhMatch)
          .replace(/^##\s+中文\s*$/m, "")
          .split(/^##\s+English\s*$/m)[0]
          .trim()
      : undefined;
  const enBody =
    enMatch >= 0
      ? notes.slice(enMatch).replace(/^##\s+English\s*$/m, "").trim()
      : undefined;
  if (language === "zh-CN") {
    return zhBody || enBody || notes;
  }
  return enBody || zhBody || notes;
}

interface UseUpdaterOptions {
  autoCheck: boolean;
  busy: boolean;
  language: UiLanguage;
  onNotify: (message: string) => void;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function isMissingUpdateConfiguration(error: unknown): boolean {
  const message = errorMessage(error).toLowerCase();
  return (
    message.includes("does not have any endpoints") ||
    message.includes("no endpoints") ||
    message.includes("public key")
  );
}

export function useUpdater({
  autoCheck,
  busy,
  language,
  onNotify
}: UseUpdaterOptions) {
  const [state, setState] = useState<UpdateUiState>({
    phase: "idle",
    currentVersion: ""
  });
  const updateRef = useRef<Update | null>(null);
  const checkingRef = useRef(false);
  const unavailableRef = useRef(false);
  const mountedRef = useRef(true);
  const languageRef = useRef(language);
  const notifyRef = useRef(onNotify);

  useEffect(() => {
    languageRef.current = language;
    notifyRef.current = onNotify;
  }, [language, onNotify]);

  useEffect(() => {
    mountedRef.current = true;
    void getVersion()
      .then((currentVersion) => {
        if (mountedRef.current) {
          setState((current) => ({ ...current, currentVersion }));
        }
      })
      .catch(() => undefined);
    return () => {
      mountedRef.current = false;
      void updateRef.current?.close().catch(() => undefined);
      updateRef.current = null;
    };
  }, []);

  async function runCheck(manual: boolean): Promise<void> {
    if (checkingRef.current || unavailableRef.current) {
      if (unavailableRef.current) {
        setState((current) => ({ ...current, phase: "notConfigured" }));
      }
      return;
    }
    checkingRef.current = true;
    if (manual) {
      setState((current) => ({ ...current, phase: "checking", error: undefined }));
    }
    try {
      const nextUpdate = await check({ timeout: 15_000 });
      const checkedAt = new Date().toISOString();
      localStorage.setItem(LAST_UPDATE_CHECK_KEY, checkedAt);
      if (!mountedRef.current) {
        await nextUpdate?.close();
        return;
      }
      if (updateRef.current) {
        await updateRef.current.close().catch(() => undefined);
      }
      updateRef.current = nextUpdate;
      if (nextUpdate) {
        setState((current) => ({
          ...current,
          phase: "available",
          currentVersion: nextUpdate.currentVersion,
          version: nextUpdate.version,
          notes: nextUpdate.body,
          publishedAt: nextUpdate.date,
          lastCheckedAt: checkedAt,
          error: undefined,
          progress: 0
        }));
        notifyRef.current(
          translateMessage(languageRef.current, "updateAvailable", {
            version: nextUpdate.version
          })
        );
      } else {
        setState((current) => ({
          ...current,
          phase: "upToDate",
          lastCheckedAt: checkedAt,
          error: undefined
        }));
        if (manual) {
          notifyRef.current(
            translateMessage(languageRef.current, "updateUpToDate")
          );
        }
      }
    } catch (error) {
      if (isMissingUpdateConfiguration(error)) {
        unavailableRef.current = true;
        if (mountedRef.current) {
          setState((current) => ({
            ...current,
            phase: "notConfigured",
            error: undefined
          }));
        }
      } else if (mountedRef.current) {
        const message = errorMessage(error);
        setState((current) => ({
          ...current,
          phase: "error",
          error: translateMessage(languageRef.current, "updateFailed", { error: message })
        }));
      }
    } finally {
      checkingRef.current = false;
    }
  }

  useEffect(() => {
    if (!autoCheck) return;
    const automaticCheck = () => {
      const last = Date.parse(localStorage.getItem(LAST_UPDATE_CHECK_KEY) ?? "");
      if (Number.isFinite(last) && Date.now() - last < UPDATE_CHECK_MAX_AGE_MS) {
        return;
      }
      void runCheck(false);
    };
    const initial = window.setTimeout(automaticCheck, 8_000);
    const interval = window.setInterval(
      automaticCheck,
      UPDATE_CHECK_INTERVAL_MS
    );
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
    };
    // The automatic scheduler is intentionally recreated when this preference changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoCheck]);

  async function install(): Promise<void> {
    const update = updateRef.current;
    if (!update) return;
    if (busy) {
      const message = translateMessage(languageRef.current, "updateTaskRunning");
      setState((current) => ({ ...current, phase: "error", error: message }));
      notifyRef.current(message);
      return;
    }

    let downloaded = 0;
    let total = 0;
    setState((current) => ({
      ...current,
      phase: "downloading",
      progress: 0,
      error: undefined
    }));
    try {
      await update.downloadAndInstall((event) => {
        if (event.event === "Started") {
          total = event.data.contentLength ?? 0;
        } else if (event.event === "Progress") {
          downloaded += event.data.chunkLength;
        }
        const progress =
          total > 0
            ? Math.min(100, Math.round((downloaded / total) * 100))
            : undefined;
        if (mountedRef.current) {
          setState((current) => ({ ...current, progress }));
        }
      });
      if (mountedRef.current) {
        setState((current) => ({
          ...current,
          phase: "installing",
          progress: 100
        }));
      }
      await relaunch();
    } catch (error) {
      if (!mountedRef.current) return;
      const message = translateMessage(languageRef.current, "updateFailed", {
        error: errorMessage(error)
      });
      setState((current) => ({ ...current, phase: "error", error: message }));
      notifyRef.current(message);
    }
  }

  async function dismiss(): Promise<void> {
    if (updateRef.current) {
      await updateRef.current.close().catch(() => undefined);
      updateRef.current = null;
    }
    setState((current) => ({
      ...current,
      phase: "idle",
      version: undefined,
      notes: undefined,
      publishedAt: undefined,
      progress: undefined,
      error: undefined
    }));
  }

  return {
    state,
    checking: state.phase === "checking",
    available: state.phase === "available",
    check: () => runCheck(true),
    install,
    dismiss
  };
}
