import { expect, test } from "nsh/test";
import { toastMessage } from "./state";
import {
  availableAppUpdate,
  checkForUpdates,
  currentVersionLabel,
  installAvailableAppUpdate,
  readyPackage,
  setUpdaterClientForTest,
  updatePhase,
  updateProgress,
  type UpdaterClient,
} from "./updater";

function stubClient(overrides: Partial<UpdaterClient> = {}): UpdaterClient {
  return {
    checkForPackage: async () => null,
    downloadPackage: async () => {},
    checkForUpdate: async () => null,
    downloadUpdate: async () => {},
    installAndRestart: async () => {},
    runningPackage: () => null,
    shellInfo: () => ({ version: "1.0.0", build: 1, nshVersion: "0.11.0", packages: true }),
    openUrl: async () => {},
    isOnline: () => true,
    ...overrides,
  };
}

test("downloads an OTA package and marks it ready for the next cold start", async () => {
  const seenProgress: (number | null)[] = [];
  setUpdaterClientForTest(
    stubClient({
      checkForPackage: async () => ({
        version: "1.0.1",
        build: 2,
        notes: "bugfix",
        size: 12000,
      }),
      downloadPackage: async (onProgress) => {
        onProgress?.({ received: 6000, total: 12000 });
        seenProgress.push(updateProgress());
        onProgress?.({ received: 12000, total: 12000 });
        seenProgress.push(updateProgress());
      },
    }),
  );

  await checkForUpdates({ quiet: true });

  expect(updatePhase()).toBe("ready");
  expect(readyPackage()?.version).toBe("1.0.1");
  expect(readyPackage()?.build).toBe(2);
  expect(seenProgress).toEqual([50, 100]);
  expect(updateProgress()).toBe(null);
  expect(toastMessage()).toContain("1.0.1");

  setUpdaterClientForTest(null);
});

test("falls back to an app shell update when no OTA package is offered", async () => {
  let installed = false;
  let openedUrl: string | null = null;
  setUpdaterClientForTest(
    stubClient({
      checkForUpdate: async () => ({
        version: "1.1.0",
        notes: "new native store",
        url: "https://github.com/effortcheep/nsh-feedlet/releases/tag/v1.1.0",
        canInstall: true,
        shell: false,
      }),
      downloadUpdate: async (onProgress) => {
        onProgress?.({ received: 100, total: 100 });
      },
      installAndRestart: async () => {
        installed = true;
      },
      openUrl: async (url) => {
        openedUrl = url;
      },
    }),
  );

  await checkForUpdates({ quiet: false });
  expect(updatePhase()).toBe("app-available");
  expect(availableAppUpdate()?.version).toBe("1.1.0");

  await installAvailableAppUpdate();
  expect(installed).toBe(true);
  expect(openedUrl).toBe(null);

  setUpdaterClientForTest(null);
});

test("opens the release url when shell update cannot self-install (iOS)", async () => {
  let openedUrl: string | null = null;
  setUpdaterClientForTest(
    stubClient({
      checkForUpdate: async () => ({
        version: "1.1.0",
        url: "https://github.com/effortcheep/nsh-feedlet/releases/tag/v1.1.0",
        canInstall: false,
        shell: false,
      }),
      openUrl: async (url) => {
        openedUrl = url;
      },
    }),
  );

  await checkForUpdates({ quiet: true });
  await installAvailableAppUpdate();
  expect(openedUrl).toBe("https://github.com/effortcheep/nsh-feedlet/releases/tag/v1.1.0");

  setUpdaterClientForTest(null);
});

test("formats running OTA package and shell versions", () => {
  setUpdaterClientForTest(
    stubClient({
      runningPackage: () => ({ version: "1.0.2", build: 3 }),
    }),
  );
  expect(currentVersionLabel()).toBe("v1.0.2 (#3 · 热更)");

  setUpdaterClientForTest(stubClient());
  expect(currentVersionLabel()).toBe("v1.0.0 (#1)");

  setUpdaterClientForTest(null);
});
