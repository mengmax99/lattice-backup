import {
  isPermissionGranted,
  requestPermission,
  sendNotification
} from "@tauri-apps/plugin-notification";

export async function notifyIfUnfocused(title: string, body: string): Promise<void> {
  if (typeof document !== "undefined" && document.hasFocus()) return;
  try {
    let granted = await isPermissionGranted();
    if (!granted) {
      granted = (await requestPermission()) === "granted";
    }
    if (granted) {
      sendNotification({ title, body });
    }
  } catch {
    // Notifications are best-effort; a denied permission must not break jobs.
  }
}
