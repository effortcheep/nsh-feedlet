/**
 * The sidebar: brand, smart views, categories and their feeds, and the
 * bottom actions. On phones it opens as a drawer (same component, `onClose`
 * adds the close button and makes selections dismiss it).
 */

import { Scroll, signal, Text, token, View, type JSX } from "nsh";
import { Input } from "nsh/base";
import { addFolder, removeFolder, updateFolder, type Feed } from "../store/db";
import {
  feedsByCategory,
  feedUnread,
  folders,
  offlineTotal,
  starredTotal,
  totalArticles,
  unreadTotal,
} from "../data";
import {
  activeNav,
  addDialogOpen,
  appFont,
  managingFeedId,
  notify,
  selectNav,
  themeMode,
  touch,
  type SmartView,
} from "../state";
import { Icon } from "./Icon";
import { Spinner } from "./Spinner";
import {
  availableAppUpdate,
  checkForUpdates,
  currentVersionLabel,
  installAvailableAppUpdate,
  readyPackage,
  updateBusy,
  updatePhase,
  updateProgress,
} from "../updater";

function smartActive(view: SmartView): boolean {
  const nav = activeNav();
  return nav.type === "smart" && nav.view === view;
}

function SmartRow(props: {
  view: SmartView;
  label: string;
  icon: "inbox" | "bookMarked" | "star" | "cloudDownload";
  count: number;
}): JSX.Element {
  return (
    <View
      role="button"
      testID={`nav-${props.view}`}
      onPress={() => selectNav({ type: "smart", view: props.view })}
      class={
        smartActive(props.view)
          ? "flex-row items-center justify-between rounded-md bg-sidebar-accent px-2.5 py-2 text-foreground"
          : "flex-row items-center justify-between rounded-md px-2.5 py-2 text-body active:bg-hover"
      }
    >
      <View class="min-w-0 flex-1 flex-row items-center gap-2.5">
        <Icon
          name={props.icon}
          size={16}
          tone={smartActive(props.view) ? "primary" : "muted"}
        />
        <Text class="flex-1 text-[13.5px] truncate">{props.label}</Text>
      </View>
      <If when={props.count > 0}>
        <Text
          testID={`count-smart-${props.view}`}
          class="ml-2 shrink-0 text-right text-[11.5px] tabular-nums text-muted-foreground"
        >
          {String(props.count)}
        </Text>
      </If>
    </View>
  );
}

export function Sidebar(props: { onClose?: () => void }): JSX.Element {
  const collapsed = signal<Record<string, boolean>>({});
  const editingId = signal<string | null>(null);
  const editingName = signal("");
  const confirmingDeleteId = signal<string | null>(null);
  const creating = signal(false);
  const newFolderName = signal("");

  const submitNewFolder = (): void => {
    const name = newFolderName().trim();
    if (!name) return;
    if (folders().some((folder) => folder.name === name)) {
      notify(`分类「${name}」已存在`);
      return;
    }
    addFolder(name, folders().length);
    touch();
    newFolderName.set("");
    creating.set(false);
    notify(`已创建分类「${name}」`);
  };

  const submitRename = (folderId: string): void => {
    const name = editingName().trim();
    if (!name) return;
    updateFolder(folderId, { name });
    touch();
    editingId.set(null);
    notify(`分类已重命名为「${name}」`);
  };

  return (
    <View class="h-full w-full bg-sidebar border-r border-sidebar-border">
      {/* Brand header */}
      <View class="flex-row items-center justify-between border-b border-sidebar-border px-4 pb-3.5 pt-[calc(env(safe-area-inset-top)+14px)]">
        <Text class="text-[19px] font-semibold tracking-tight text-foreground">
          墨阅
        </Text>
        <If when={props.onClose !== undefined}>
          <View
            role="button"
            accessibilityLabel="关闭侧边栏"
            testID="close-drawer"
            onPress={() => props.onClose?.()}
            class="rounded-md p-1.5 active:bg-hover"
          >
            <Icon name="x" size={16} tone="muted" />
          </View>
        </If>
      </View>

      {/* Navigation body */}
      <Scroll class="flex-1" testID="sidebar-scroll">
        <View class="px-2.5 py-3 gap-6">
        <View class="gap-0.5">
          <SmartRow view="all" label="全部文章" icon="inbox" count={totalArticles()} />
          <SmartRow view="unread" label="未读" icon="bookMarked" count={unreadTotal()} />
          <SmartRow view="starred" label="星标收藏" icon="star" count={starredTotal()} />
          <SmartRow
            view="offline"
            label="离线阅读"
            icon="cloudDownload"
            count={offlineTotal()}
          />
        </View>

        <View class="gap-1">
          <View class="flex-row items-center justify-between px-2.5 pb-1">
            <Text class="text-[12px] font-medium text-muted-foreground">
              订阅分类
            </Text>
            <View
              role="button"
              accessibilityLabel="新建分类"
              testID="new-folder"
              onPress={() => {
                creating.update((value) => !value);
                newFolderName.set("");
              }}
              class="rounded p-1 active:bg-sidebar-accent"
            >
              <Icon name="folderPlus" size={14} tone="muted" />
            </View>
          </View>

          <If when={creating()}>
            <View class="px-2 pb-2">
              <View class="flex-row items-center gap-1 rounded-md border border-field-border bg-field px-2 py-1">
                <Input
                  testID="new-folder-input"
                  autoFocus
                  value={newFolderName()}
                  maxLength={24}
                  placeholder="输入分类名称"
                  onChange={(event) => newFolderName.set(event.value)}
                  onSubmit={submitNewFolder}
                  style={{ fontSize: 13, color: token("foreground") as string, placeholderColor: token("faint") as string }}
                  class="flex-1"
                />
                <View
                  role="button"
                  accessibilityLabel="确认创建分类"
                  testID="save-folder"
                  onPress={submitNewFolder}
                  class="rounded p-1 active:bg-sidebar-accent"
                >
                  <Icon name="check" size={14} tone="primary" />
                </View>
                <View
                  role="button"
                  accessibilityLabel="取消创建分类"
                  onPress={() => creating.set(false)}
                  class="rounded p-1 active:bg-sidebar-accent"
                >
                  <Icon name="x" size={14} tone="muted" />
                </View>
              </View>
            </View>
          </If>

          <Each of={folders()} key={(folder) => folder.id}>
            {(folder) => {
              const folderFeeds = () =>
                feedsByCategory().byCategory.get(folder().id) ?? [];
              const folderUnread = () => {
                const map = feedUnread();
                return folderFeeds().reduce(
                  (sum, feed) => sum + (map.get(feed.id) ?? 0),
                  0,
                );
              };
              const isCollapsed = () => collapsed()[folder().id] === true;
              const isActive = () => {
                const nav = activeNav();
                return nav.type === "category" && nav.id === folder().id;
              };

              return (
                <View class="gap-0.5">
                  <If when={editingId() === folder().id}>
                    <View class="flex-row items-center gap-1 px-2 py-1">
                      <Input
                        autoFocus
                        value={editingName()}
                        maxLength={24}
                        onChange={(event) => editingName.set(event.value)}
                        onSubmit={() => submitRename(folder().id)}
                        style={{ fontSize: 13, color: token("foreground") as string, placeholderColor: token("faint") as string }}
                        class="flex-1 rounded border border-field-border bg-field px-2 py-1"
                      />
                      <View
                        role="button"
                        accessibilityLabel="保存分类名称"
                        onPress={() => submitRename(folder().id)}
                        class="rounded p-1 active:bg-sidebar-accent"
                      >
                        <Icon name="check" size={14} tone="primary" />
                      </View>
                      <View
                        role="button"
                        accessibilityLabel="取消重命名"
                        onPress={() => editingId.set(null)}
                        class="rounded p-1 active:bg-sidebar-accent"
                      >
                        <Icon name="x" size={14} tone="muted" />
                      </View>
                    </View>
                  </If>

                  <If when={editingId() !== folder().id}>
                    <View
                      class={
                        isActive()
                          ? "flex-row items-center rounded-md bg-sidebar-accent text-foreground"
                          : "flex-row items-center rounded-md text-body"
                      }
                    >
                      <View
                        role="button"
                        accessibilityLabel={
                          isCollapsed()
                            ? `展开分类 ${folder().name}`
                            : `折叠分类 ${folder().name}`
                        }
                        testID={`toggle-folder-${folder().id}`}
                        onPress={() =>
                          collapsed.update((state) => ({
                            ...state,
                            [folder().id]: !isCollapsed(),
                          }))
                        }
                        class="p-1.5 pl-2"
                      >
                        <Icon
                          testID={`folder-chevron-${folder().id}`}
                          name={isCollapsed() ? "chevronRight" : "chevronDown"}
                          size={14}
                          tone="muted"
                        />
                      </View>
                      <View
                        role="button"
                        testID={`nav-folder-${folder().id}`}
                        onPress={() => selectNav({ type: "category", id: folder().id })}
                        class={
                          isActive()
                            ? "min-w-0 flex-1 flex-row items-center justify-between py-1.5 pr-1"
                            : "min-w-0 flex-1 flex-row items-center justify-between py-1.5 pr-2.5"
                        }
                      >
                        <View class="min-w-0 flex-1 flex-row items-center gap-2">
                          <Icon name="folder" size={14} tone="muted" />
                          <Text
                            class={
                              isActive()
                                ? "flex-1 truncate text-[13.5px] font-medium"
                                : "flex-1 truncate text-[13.5px]"
                            }
                          >
                            {folder().name}
                          </Text>
                        </View>
                        <If when={folderUnread() > 0 && !isActive()}>
                          <Text
                            testID={`count-folder-${folder().id}`}
                            class="ml-2 shrink-0 text-right text-[11.5px] tabular-nums text-muted-foreground"
                          >
                            {String(folderUnread())}
                          </Text>
                        </If>
                      </View>

                      <If when={confirmingDeleteId() === folder().id}>
                        <View class="flex-row items-center gap-1 pr-1.5">
                          <View
                            role="button"
                            testID={`delete-folder-${folder().id}`}
                            onPress={() => {
                              removeFolder(folder().id);
                              touch();
                              confirmingDeleteId.set(null);
                              notify("已删除分类，原订阅源已移至未分类");
                            }}
                            class="rounded px-1.5 py-0.5"
                          >
                            <Text class="text-[11px] font-medium text-danger">删除</Text>
                          </View>
                          <View
                            role="button"
                            onPress={() => confirmingDeleteId.set(null)}
                            class="rounded px-1 py-0.5 active:bg-hover"
                          >
                            <Text class="text-[11px] text-muted-foreground">取消</Text>
                          </View>
                        </View>
                      </If>

                      <If when={confirmingDeleteId() !== folder().id && isActive()}>
                        <View class="flex-row items-center gap-0.5 pr-1.5">
                          <View
                            role="button"
                            accessibilityLabel={`重命名分类 ${folder().name}`}
                            onPress={() => {
                              editingId.set(folder().id);
                              editingName.set(folder().name);
                            }}
                            class="rounded p-1"
                          >
                            <Icon name="pencil" size={12} tone="muted" />
                          </View>
                          <View
                            role="button"
                            accessibilityLabel={`删除分类 ${folder().name}`}
                            onPress={() => confirmingDeleteId.set(folder().id)}
                            class="rounded p-1"
                          >
                            <Icon name="trash2" size={12} tone="muted" />
                          </View>
                        </View>
                      </If>
                    </View>

                    <If when={!isCollapsed() && folderFeeds().length > 0}>
                      <View class="pl-5 gap-0.5">
                        <Each of={folderFeeds()} key={(feed) => feed.id}>
                          {(feed) => (
                            <FeedRow
                              feed={feed()}
                              unread={feedUnread().get(feed().id) ?? 0}
                            />
                          )}
                        </Each>
                      </View>
                    </If>
                  </If>
                </View>
              );
            }}
          </Each>

          <If when={feedsByCategory().uncategorized.length > 0}>
            <View class="pt-2 gap-0.5">
              <View
                role="button"
                testID="nav-uncategorized"
                onPress={() => selectNav({ type: "uncategorized" })}
                class={
                  activeNav().type === "uncategorized"
                    ? "flex-row items-center justify-between rounded-md bg-sidebar-accent px-2.5 py-1.5 font-medium text-foreground"
                    : "flex-row items-center justify-between rounded-md px-2.5 py-1.5 text-muted-foreground"
                }
              >
                <Text class="min-w-0 flex-1 truncate text-[12.5px]">未分类</Text>
                <If
                  when={
                    feedsByCategory().uncategorized.reduce(
                      (sum, feed) => sum + (feedUnread().get(feed.id) ?? 0),
                      0,
                    ) > 0
                  }
                >
                  <Text
                    testID="count-uncategorized"
                    class="ml-2 shrink-0 text-right text-[11.5px] tabular-nums text-muted-foreground"
                  >
                    {String(
                      feedsByCategory().uncategorized.reduce(
                        (sum, feed) => sum + (feedUnread().get(feed.id) ?? 0),
                        0,
                      ),
                    )}
                  </Text>
                </If>
              </View>
              <View class="pl-2 gap-0.5">
                <Each of={feedsByCategory().uncategorized} key={(feed) => feed.id}>
                  {(feed) => (
                    <FeedRow
                      feed={feed()}
                      unread={feedUnread().get(feed().id) ?? 0}
                    />
                  )}
                </Each>
              </View>
            </View>
          </If>
        </View>
        </View>
      </Scroll>

      {/* Bottom actions */}
      <View class="gap-2 border-t border-sidebar-border px-3 pt-3 pb-[calc(env(safe-area-inset-bottom)+10px)]">
        <View class="flex-row items-center gap-2">
          <View
            role="button"
            testID="open-add-dialog"
            onPress={() => {
              addDialogOpen.set(true);
              props.onClose?.();
            }}
            class="flex-1 flex-row items-center justify-center gap-1.5 rounded-md bg-sidebar-primary px-3.5 py-2 active:opacity-90"
          >
            <Icon name="plus" size={16} tone="onPrimary" />
            <Text class="text-[13px] font-medium text-sidebar-primary-foreground">
              添加订阅
            </Text>
          </View>
          <View
            role="button"
            accessibilityLabel={appFont() === "mono" ? "切换系统字体" : "切换等宽字体"}
            testID="toggle-font"
            onPress={() => {
              const next = appFont() === "mono" ? "system" : "mono";
              appFont.set(next);
              notify(next === "mono" ? "已切换到等宽字体" : "已切换到系统字体");
            }}
            class="flex-row items-center justify-center rounded-md border border-field-border px-2.5 py-2 active:bg-hover"
          >
            <Icon name="type" size={14} tone="body" />
          </View>
          <View
            role="button"
            testID="toggle-theme"
            onPress={() => themeMode.set(themeMode() === "dark" ? "light" : "dark")}
            class="flex-row items-center justify-center gap-1.5 rounded-md border border-field-border px-2.5 py-2 active:bg-hover"
          >
            <Icon name={themeMode() === "dark" ? "sun" : "moon"} size={14} tone="body" />
            <Text class="text-[12.5px] text-body">
              {themeMode() === "dark" ? "浅色" : "暗黑"}
            </Text>
          </View>
        </View>

        <UpdateStatusRow />
      </View>
    </View>
  );
}

function UpdateStatusRow(): JSX.Element {
  const actionLabel = (): string => {
    const phase = updatePhase();
    if (phase === "checking") return "检查更新中…";
    if (phase === "downloading") {
      const pct = updateProgress();
      return pct !== null ? `下载更新 ${pct}%` : "下载更新中…";
    }
    if (phase === "ready") {
      const pkg = readyPackage();
      return pkg ? `v${pkg.version} 重启生效` : "已就绪，重启生效";
    }
    if (phase === "app-available") {
      const app = availableAppUpdate();
      return app ? `更新到 v${app.version}` : "发现新版本";
    }
    return "检查更新";
  };

  const handlePress = (): void => {
    if (updateBusy()) return;
    if (updatePhase() === "app-available") {
      void installAvailableAppUpdate();
      return;
    }
    void checkForUpdates({ quiet: false });
  };

  return (
    <View
      role="button"
      testID="check-updates"
      disabled={updateBusy()}
      classList={{ "opacity-60": updateBusy() }}
      onPress={handlePress}
      class="flex-row items-center justify-between rounded-md px-1.5 py-1 active:bg-hover"
    >
      <Text class="text-[11px] text-faint truncate">{currentVersionLabel()}</Text>
      <View class="flex-row items-center gap-1">
        <If when={updateBusy()}>
          <Spinner size={12} tone="muted" />
        </If>
        <If when={updatePhase() === "ready"}>
          <Icon name="check" size={12} tone="primary" />
        </If>
        <If when={updatePhase() === "app-available"}>
          <Icon name="cloudDownload" size={12} tone="primary" />
        </If>
        <Text
          class={
            updatePhase() === "ready" || updatePhase() === "app-available"
              ? "text-[11px] font-medium text-primary"
              : "text-[11px] text-muted-foreground"
          }
        >
          {actionLabel()}
        </Text>
      </View>
    </View>
  );
}

function FeedRow(props: { feed: Feed; unread: number }): JSX.Element {
  const isActive = (): boolean => {
    const nav = activeNav();
    return nav.type === "feed" && nav.id === props.feed.id;
  };
  return (
    <View
      class={
        isActive()
          ? "flex-row items-center rounded-md bg-sidebar-accent text-foreground"
          : "flex-row items-center rounded-md text-body"
      }
    >
      <View
        role="button"
        testID={`nav-feed-${props.feed.id}`}
        onPress={() => selectNav({ type: "feed", id: props.feed.id })}
        class={
          isActive()
            ? "min-w-0 flex-1 flex-row items-center justify-between py-1.5 pl-2 pr-1"
            : "min-w-0 flex-1 flex-row items-center justify-between py-1.5 pl-2 pr-2.5"
        }
      >
        <View class="min-w-0 flex-1 flex-row items-center gap-2">
          <Icon name="rss" size={14} tone="muted" />
          <Text
            class={
              isActive()
                ? "flex-1 truncate text-[13px] font-medium"
                : "flex-1 truncate text-[13px]"
            }
          >
            {props.feed.title}
          </Text>
        </View>
        <If when={props.unread > 0 && !isActive()}>
          <Text
            testID={`count-feed-${props.feed.id}`}
            class="ml-2 shrink-0 text-right text-[11.5px] tabular-nums text-muted-foreground"
          >
            {String(props.unread)}
          </Text>
        </If>
      </View>
      <If when={isActive()}>
        <View
          role="button"
          accessibilityLabel={`管理 ${props.feed.title}`}
          testID={`manage-feed-${props.feed.id}`}
          onPress={() => managingFeedId.set(props.feed.id)}
          class="mr-1.5 rounded p-1"
        >
          <Icon name="settings2" size={14} tone="muted" />
        </View>
      </If>
    </View>
  );
}
