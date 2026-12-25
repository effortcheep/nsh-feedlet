/**
 * The prototype's shell: sidebar / article list / reader panes, the phone
 * drawer, the two dialogs, the toast, and the preference side effects.
 */

import {
  effect,
  network,
  safeArea,
  setColorScheme,
  signal,
  Storage,
  Text,
  View,
  windowSize,
  type JSX,
} from "nsh";
import { BackHandler } from "nsh/mobile";
import { ArticleList, refreshScope } from "../components/ArticleList";
import { Sidebar } from "../components/Sidebar";
import { ReaderPane } from "../components/ReaderPane";
import { AddFeedDialog } from "../components/AddFeedDialog";
import { CategoryPickerOverlay } from "../components/CategoryPicker";
import { ImageViewer } from "../components/ImageViewer";
import { WebViewer } from "../components/WebViewer";
import { ManageFeedDialog } from "../components/ManageFeedDialog";
import { Icon } from "../components/Icon";
import { feeds } from "../data";
import { checkForUpdates } from "../updater";
import {
  addDialogOpen,
  categoryPicker,
  drawerOpen,
  imageViewer,
  managingFeedId,
  mobileShowReader,
  notify,
  appFont,
  readerFontSize,
  selectedArticleId,
  themeMode,
  webViewUrl,
  toastMessage,
  type AppFont,
  type ReaderFontSize,
} from "../state";

const KEY_THEME = "feedlet.theme";
const KEY_FONT = "feedlet.font";
const KEY_SIZE = "feedlet.size";

let prefsLoaded = false;

function loadPreferences(): void {
  if (prefsLoaded) return;
  prefsLoaded = true;
  void Storage.getItem(KEY_THEME).then((value) => {
    if (value === "light" || value === "dark") themeMode.set(value);
  });
  void Storage.getItem(KEY_FONT).then((value) => {
    if (value === "system" || value === "mono") {
      appFont.set(value as AppFont);
    }
  });
  void Storage.getItem(KEY_SIZE).then((value) => {
    if (value === "sm" || value === "base" || value === "lg") {
      readerFontSize.set(value as ReaderFontSize);
    }
  });
}

function safeAreaBottom(): number {
  return safeArea().bottom;
}

export function Main(): JSX.Element {
  loadPreferences();

  effect(() => {
    setColorScheme(themeMode());
    void Storage.setItem(KEY_THEME, themeMode());
  });
  effect(() => {
    void Storage.setItem(KEY_FONT, appFont());
  });
  effect(() => {
    void Storage.setItem(KEY_SIZE, readerFontSize());
  });

  // One silent OTA check after launch (outside any effect so writing update
  // signals does not re-enter the reactive graph).
  queueMicrotask(() => {
    if (network().online) void checkForUpdates({ quiet: true });
  });

  // One refresh after launch, as the prototype does.
  const refreshed = signal(false);
  effect(() => {
    if (refreshed()) return;
    refreshed.set(true);
    if (!network().online || feeds().length === 0) return;
    void refreshScope();
  });

  // Android back: dialog, then drawer, then the reader, then the app.
  effect(() => {
    BackHandler.on("press", () => {
      if (webViewUrl() !== null) {
        webViewUrl.set(null);
        return true;
      }
      if (imageViewer() !== null) {
        imageViewer.set(null);
        return true;
      }
      if (categoryPicker() !== null) {
        categoryPicker.set(null);
        return true;
      }
      if (addDialogOpen()) {
        addDialogOpen.set(false);
        return true;
      }
      if (managingFeedId() !== null) {
        managingFeedId.set(null);
        return true;
      }
      if (drawerOpen()) {
        drawerOpen.set(false);
        return true;
      }
      if (mobileShowReader()) {
        mobileShowReader.set(false);
        selectedArticleId.set(null);
        return true;
      }
      return false;
    });
  });

  const width = (): number => windowSize().width;
  const wide = (): boolean => width() >= 768;
  const threePane = (): boolean => width() >= 1024;

  return (
    <View
      class={
        appFont() === "mono"
          ? "h-full w-full flex-row bg-background font-mono"
          : "h-full w-full flex-row bg-background"
      }
    >
      {/* Left sidebar, wide screens only */}
      <If when={threePane()}>
        <View style={{ width: 248 }} class="h-full shrink-0">
          <Sidebar />
        </View>
      </If>

      {/* Article stream */}
      <If when={threePane() || !mobileShowReader()}>
        <View
          style={threePane() ? { width: 330 } : undefined}
          class={threePane() ? "h-full shrink-0" : "h-full flex-1"}
        >
          <ArticleList compact={!wide()} />
        </View>
      </If>

      {/* Reader */}
      <If when={wide() || mobileShowReader()}>
        <View class={threePane() || wide() ? "h-full flex-1" : "h-full w-full"}>
          <ReaderPane
            compact={!wide()}
            showFocus={wide()}
            wide={wide()}
            threePane={threePane()}
          />
        </View>
      </If>

      {/* Phone drawer */}
      <If when={drawerOpen()}>
        {() => (
          <View
            testID="drawer"
            style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}
            class="flex-row bg-black/40"
          >
            <View
              style={{ width: 272 }}
              class="h-full bg-sidebar"
            >
              <Sidebar onClose={() => drawerOpen.set(false)} />
            </View>
            <View class="flex-1" onPress={() => drawerOpen.set(false)} />
          </View>
        )}
      </If>

      <If when={addDialogOpen()}>{() => <AddFeedDialog />}</If>
      <If when={managingFeedId()}>{() => <ManageFeedDialog />}</If>

      <If when={categoryPicker() !== null}>{() => <CategoryPickerOverlay />}</If>

      <If when={imageViewer() !== null}>{() => <ImageViewer />}</If>

      <If when={webViewUrl() !== null}>{() => <WebViewer />}</If>

      <If when={toastMessage() !== null}>
        <View
          testID="toast"
          style={{
            position: "absolute",
            right: 16,
            bottom: 24 + safeAreaBottom(),
            maxWidth: 280,
            pointerEvents: "none",
          }}
          class="rounded-lg border border-border bg-foreground px-4 py-2.5"
        >
          <Text class="text-[12.5px] font-medium text-background">
            {toastMessage() ?? ""}
          </Text>
        </View>
      </If>
    </View>
  );
}
