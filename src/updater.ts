/**
 * Over-the-air (OTA) package updates and fallback app-shell updates, backed by
 * `nsh/updater`. On iOS and Android, downloaded OTA packages verify against the
 * trusted root in `nsh.json` and activate on the next cold start.
 */

import { network, openUrl, signal } from "nsh";
import {
  checkForPackage,
  checkForUpdate,
  downloadPackage,
  downloadUpdate,
  installAndRestart,
  runningPackage,
  shellInfo,
  type AppUpdate,
  type PackageUpdate,
  type RunningPackage,
  type ShellInfo,
  type UpdateProgress,
} from "nsh/updater";
import { notify } from "./state";

export type UpdatePhase =
  | "idle"
  | "checking"
  | "downloading"
  | "ready"
  | "app-available";

export interface UpdaterClient {
  checkForPackage: () => Promise<PackageUpdate | null>;
  downloadPackage: (onProgress?: ((progress: UpdateProgress) => void) | null) => Promise<void>;
  checkForUpdate: () => Promise<AppUpdate | null>;
  downloadUpdate: (onProgress?: ((progress: UpdateProgress) => void) | null) => Promise<void>;
  installAndRestart: () => Promise<void>;
  runningPackage: () => RunningPackage | null;
  shellInfo: () => ShellInfo;
  openUrl: (url: string) => Promise<void>;
  isOnline: () => boolean;
}

const defaultClient: UpdaterClient = {
  checkForPackage: () => checkForPackage(),
  downloadPackage: (onProgress) => downloadPackage(onProgress),
  checkForUpdate: () => checkForUpdate(),
  downloadUpdate: (onProgress) => downloadUpdate(onProgress),
  installAndRestart: () => installAndRestart(),
  runningPackage: () => runningPackage(),
  shellInfo: () => shellInfo(),
  openUrl: async (url) => {
    await openUrl(url);
  },
  isOnline: () => network().online,
};

let client: UpdaterClient = defaultClient;

export const updatePhase = signal<UpdatePhase>("idle");
/** 0..100 while downloading when total size is known; otherwise null. */
export const updateProgress = signal<number | null>(null);
/** OTA package already downloaded and verified, waiting for the next cold start. */
export const readyPackage = signal<PackageUpdate | null>(null);
/** A newer native app shell (when a change needs Rust or a newer NSH runtime). */
export const availableAppUpdate = signal<AppUpdate | null>(null);

export function updateBusy(): boolean {
  const phase = updatePhase();
  return phase === "checking" || phase === "downloading";
}

/** Human-readable label for the running code / shell version. */
export function currentVersionLabel(): string {
  const running = client.runningPackage();
  if (running) {
    return `v${running.version} (#${running.build} · 热更)`;
  }
  const shell = client.shellInfo();
  if (shell.version) {
    return shell.build ? `v${shell.version} (#${shell.build})` : `v${shell.version}`;
  }
  return `开发版 · nsh ${shell.nshVersion}`;
}

function progressPercent(progress: UpdateProgress): number | null {
  if (!progress.total || progress.total <= 0) return null;
  return Math.min(100, Math.max(0, Math.round((progress.received / progress.total) * 100)));
}

function settledPhase(): UpdatePhase {
  if (readyPackage() !== null) return "ready";
  if (availableAppUpdate() !== null) return "app-available";
  return "idle";
}

/**
 * Checks for an OTA package first and downloads it in the background; if none
 * is offered, checks whether a newer native app shell is available.
 */
export async function checkForUpdates(options: { quiet?: boolean } = {}): Promise<void> {
  const quiet = options.quiet === true;
  if (updateBusy()) return;

  if (!client.isOnline()) {
    if (!quiet) notify("当前处于离线状态，无法检查更新");
    return;
  }

  const existingReady = readyPackage();
  if (existingReady !== null) {
    if (!quiet) notify(`v${existingReady.version} 已就绪，重启应用即可生效`);
    return;
  }

  updatePhase.set("checking");
  updateProgress.set(null);

  try {
    const pkg = await client.checkForPackage();
    if (pkg) {
      updatePhase.set("downloading");
      await client.downloadPackage((progress) => {
        updateProgress.set(progressPercent(progress));
      });
      readyPackage.set(pkg);
      availableAppUpdate.set(null);
      updatePhase.set("ready");
      updateProgress.set(null);
      notify(`已下载热更新 v${pkg.version}，下次启动自动生效`);
      return;
    }

    const app = await client.checkForUpdate();
    if (app) {
      availableAppUpdate.set(app);
      updatePhase.set("app-available");
      if (!quiet) {
        notify(
          app.shell
            ? `发现新版安装包 v${app.version}，点击更新`
            : `发现新版本 v${app.version}，点击更新`,
        );
      }
      return;
    }

    updatePhase.set("idle");
    if (!quiet) {
      const shell = client.shellInfo();
      notify(
        shell.version === null && !shell.packages
          ? "当前为开发模式，打包后启用热更新"
          : "当前已是最新版本",
      );
    }
  } catch {
    updatePhase.set(settledPhase());
    updateProgress.set(null);
    if (!quiet) notify("检查更新失败，请稍后重试");
  }
}

/**
 * Installs a newer native app shell when `availableAppUpdate()` is set:
 * downloads and launches Android's APK installer when `canInstall` is true,
 * otherwise opens the release/store URL.
 */
export async function installAvailableAppUpdate(): Promise<void> {
  if (updateBusy()) return;
  const update = availableAppUpdate();
  if (!update) return;

  if (!update.canInstall) {
    await client.openUrl(update.url);
    return;
  }

  updatePhase.set("downloading");
  updateProgress.set(0);
  try {
    await client.downloadUpdate((progress) => {
      updateProgress.set(progressPercent(progress));
    });
    await client.installAndRestart();
    updatePhase.set("app-available");
    updateProgress.set(null);
  } catch (error: unknown) {
    updatePhase.set("app-available");
    updateProgress.set(null);
    const code =
      error && typeof error === "object" && "code" in error
        ? String((error as { code?: unknown }).code)
        : "";
    if (code === "ERR_NSH_UPDATE_PERMISSION_REQUIRED") {
      notify("请先在系统设置中允许安装未知来源应用，再点击重试");
    } else {
      notify("安装包更新失败，请稍后重试");
    }
  }
}

/** Test-only hook to inject a stub updater client and reset signals. */
export function setUpdaterClientForTest(override: UpdaterClient | null): void {
  client = override ?? defaultClient;
  updatePhase.set("idle");
  updateProgress.set(null);
  readyPackage.set(null);
  availableAppUpdate.set(null);
}
