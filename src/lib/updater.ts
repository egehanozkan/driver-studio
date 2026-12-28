import { isTauriRuntime } from "./tauriApi";

export interface AvailableAppUpdate {
  version: string;
  notes?: string;
  install: (onProgress?: (percent: number | null) => void) => Promise<void>;
}

/**
 * Checks GitHub Releases via Tauri's signed updater endpoint when running in the desktop shell.
 * Fails silently so offline trackside usage never raises errors or blocks workflows.
 */
export async function checkForAppUpdate(): Promise<AvailableAppUpdate | null> {
  if (!isTauriRuntime()) return null;
  try {
    const { check } = await import("@tauri-apps/plugin-updater");
    const update = await check();
    if (!update) return null;
    return {
      version: update.version,
      notes: update.body,
      install: async (onProgress) => {
        let total = 0;
        let downloaded = 0;
        await update.downloadAndInstall((event) => {
          if (event.event === "Started") {
            total = event.data.contentLength ?? 0;
            onProgress?.(total > 0 ? 0 : null);
          } else if (event.event === "Progress") {
            downloaded += event.data.chunkLength;
            onProgress?.(total > 0 ? Math.min(100, Math.round((downloaded / total) * 100)) : null);
          } else if (event.event === "Finished") {
            onProgress?.(100);
          }
        });
        const { relaunch } = await import("@tauri-apps/plugin-process");
        await relaunch();
      },
    };
  } catch {
    return null;
  }
}
