/**
 * The article stream: the header with refresh and read-all actions, the
 * offline notice, search and quick filters, then the virtualized rows.
 */

import { List, network, Text, token, View, type JSX } from "nsh";
import { Input } from "nsh/base";
import { feeds, visibleArticles, viewHeader } from "../data";
import {
  activeNav,
  addDialogOpen,
  cachingArticles,
  drawerOpen,
  isRefreshing,
  mobileShowReader,
  notify,
  pressedArticleId,
  quickFilter,
  searchQuery,
  selectNav,
  selectedArticleId,
  touch,
  type ListQuickFilter,
} from "../state";
import { markRead, type Article } from "../store/db";
import { refreshFeed, cacheFeedArticles } from "../sync";
import { formatRelativeTime, htmlToText } from "../text";
import { Icon } from "./Icon";
import { Spinner } from "./Spinner";

const QUICK_TABS: { id: ListQuickFilter; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "unread", label: "仅未读" },
  { id: "offline", label: "已离线" },
];

/** The feeds the current navigation covers, for refresh. */
function scopeFeedIds(): string[] {
  const nav = activeNav();
  if (nav.type === "feed") return [nav.id];
  if (nav.type === "category") {
    return feeds()
      .filter((feed) => feed.folderId === nav.id)
      .map((feed) => feed.id);
  }
  if (nav.type === "uncategorized") {
    const known = new Set(
      feeds()
        .filter((feed) => feed.folderId)
        .map((feed) => feed.folderId as string),
    );
    return feeds()
      .filter((feed) => !feed.folderId || !known.has(feed.folderId))
      .map((feed) => feed.id);
  }
  return feeds().map((feed) => feed.id);
}

export function openArticle(article: Article): void {
  selectedArticleId.set(article.id);
  mobileShowReader.set(true);
  if (!article.read) {
    markRead(article.id, true);
    touch();
  }
}

export async function refreshScope(): Promise<void> {
  // One run at a time: a second press while the first is in flight is ignored.
  if (isRefreshing()) return;
  if (!network().online) {
    notify("当前处于离线状态，无法更新订阅源");
    return;
  }
  const ids = scopeFeedIds();
  if (ids.length === 0) {
    notify("暂无可拉取的在线订阅源");
    return;
  }
  isRefreshing.set(true);
  try {
    const results = await Promise.all(ids.map((id) => refreshFeed(id)));
    touch();
    const added = results.reduce((sum, item) => sum + item.count, 0);
    const failed = results.filter((item) => !item.ok).length;
    if (failed === results.length) {
      notify("更新失败，请检查网络或订阅源链接");
    } else if (added > 0) {
      notify(
        failed > 0
          ? `已同步 ${added} 篇新文章（${failed} 个源更新失败）`
          : `已同步 ${added} 篇新文章`,
      );
    } else {
      notify(failed > 0 ? `已是最新（${failed} 个源暂不可访问）` : "订阅源均已是最新");
    }
  } catch {
    notify("更新失败，请稍后重试");
  } finally {
    // Always reset, even if a scrape failed or the user navigated away.
    isRefreshing.set(false);
  }
}

/** Cache the body of every article in the current scope, with a busy state. */
async function cacheScopeArticles(): Promise<void> {
  if (cachingArticles()) return;
  const ids = scopeFeedIds();
  if (ids.length === 0) return;
  cachingArticles.set(true);
  try {
    const results = await Promise.all(ids.map((id) => cacheFeedArticles(id)));
    touch();
    const failed = results.filter((item) => !item.ok).length;
    if (results.length > 0 && failed === results.length) {
      notify("离线缓存失败，请检查网络后重试");
    } else if (failed > 0) {
      notify(`已将当前订阅源的正文缓存到本地（${failed} 个源失败）`);
    } else {
      notify("已将当前订阅源的正文缓存到本地");
    }
  } catch {
    notify("离线缓存失败，请稍后重试");
  } finally {
    cachingArticles.set(false);
  }
}

function headerTitle(): string {
  return viewHeader(visibleArticles().length).title;
}

function headerSubtitle(): string {
  return viewHeader(visibleArticles().length).subtitle;
}

function hasUnread(): boolean {
  return visibleArticles().some((article) => !article.read);
}

function hasUncached(): boolean {
  return visibleArticles().some((article) => !article.hasBody);
}

export function ArticleList(props: { compact: boolean }): JSX.Element {

  return (
    <View class="h-full w-full bg-background border-r border-border pb-[env(safe-area-inset-bottom)]">
      {/* Top bar */}
      <View class="flex-row items-center justify-between gap-2 border-b border-border px-4 pb-3.5 pt-[calc(env(safe-area-inset-top)+14px)]">
        <View class="flex-row items-center gap-2.5">
          <If when={props.compact}>
            <View
              role="button"
              accessibilityLabel="打开导航菜单"
              testID="open-drawer"
              onPress={() => drawerOpen.set(true)}
              class="rounded-md p-1.5 active:bg-selected"
            >
              <Icon name="menu" size={16} tone="body" />
            </View>
          </If>
          <View>
            <Text class="text-[15px] font-semibold text-foreground">
              {headerTitle()}
            </Text>
            <Text class="text-[11.5px] text-muted-foreground">
              {headerSubtitle()}
            </Text>
          </View>
        </View>

        <View class="flex-row items-center gap-1">
          <If when={visibleArticles().length > 0 && hasUncached()}>
            <View
              role="button"
              accessibilityLabel="将当前列表全部加入离线阅读"
              testID="cache-visible"
              disabled={cachingArticles()}
              classList={{ "opacity-50": cachingArticles() }}
              onPress={() => void cacheScopeArticles()}
              class="rounded-md p-1.5 active:bg-selected"
            >
              <If
                when={cachingArticles()}
                else={<Icon name="cloudDownload" size={16} tone="body" />}
              >
                <Spinner size={16} tone="body" />
              </If>
            </View>
          </If>
          <If when={hasUnread()}>
            <View
              role="button"
              accessibilityLabel="全部标为已读"
              testID="mark-all-read"
              onPress={() => {
                markRead(visibleArticles().map((article) => article.id), true);
                touch();
                notify("已将当前列表全部标为已读");
              }}
              class="rounded-md p-1.5 active:bg-selected"
            >
              <Icon name="checkCheck" size={16} tone="body" />
            </View>
          </If>
          <View
            role="button"
            accessibilityLabel="刷新订阅源"
            testID="refresh"
            disabled={isRefreshing()}
            classList={{ "opacity-50": isRefreshing() }}
            onPress={() => void refreshScope()}
            class="rounded-md p-1.5 active:bg-selected"
          >
            <If
              when={isRefreshing()}
              else={<Icon name="refreshCw" size={16} tone="body" />}
            >
              <Spinner size={16} tone="body" />
            </If>
          </View>
        </View>
      </View>

      {/* Offline notice */}
      <If when={!network().online}>
        <View
          testID="offline-banner"
          class="flex-row items-center gap-2 border-b border-border bg-sidebar px-4 py-2"
        >
          <Icon name="wifiOff" size={14} tone="star" />
          <Text class="text-[12px] text-star">
            当前处于离线状态，已缓存文章仍可正常阅读
          </Text>
        </View>
      </If>

      {/* Search and quick filters */}
      <View class="gap-2 border-b border-border px-3.5 py-2.5">
        <View class="flex-row items-center rounded-md border border-border bg-muted/70 px-2.5">
          <Icon name="search" size={14} tone="muted" />
          <Input
            testID="search-input"
            value={searchQuery()}
            placeholder="搜索标题、正文或来源…"
            autoCapitalize="none"
            autoCorrect={false}
            onChange={(event) => searchQuery.set(event.value)}
            style={{ fontSize: 13, color: token("foreground") as string, placeholderColor: token("faint") as string }}
            class="flex-1 py-1.5 pl-2"
          />
          <If when={searchQuery().length > 0}>
            <View
              role="button"
              accessibilityLabel="清除搜索"
              testID="clear-search"
              onPress={() => searchQuery.set("")}
              class="rounded p-0.5"
            >
              <Icon name="x" size={14} tone="muted" />
            </View>
          </If>
        </View>

        <View class="flex-row gap-1 rounded-md bg-chip p-0.5">
          {QUICK_TABS.map((tab) => (
            <View
              role="button"
              testID={`filter-${tab.id}`}
              onPress={() => quickFilter.set(tab.id)}
              class={
                quickFilter() === tab.id
                  ? "flex-1 items-center rounded bg-background py-1"
                  : "flex-1 items-center rounded py-1"
              }
            >
              <Text
                class={
                  quickFilter() === tab.id
                    ? "text-[12px] font-medium text-foreground"
                    : "text-[12px] font-medium text-muted-foreground"
                }
              >
                {tab.label}
              </Text>
            </View>
          ))}
        </View>
      </View>

      {/* Rows */}
      <If when={visibleArticles().length > 0}>
        <List
          testID="article-list"
          class="flex-1"
          each={visibleArticles()}
          keyExtractor={(article) => article.id}
        >
          {(article) => (
            <View
              role="button"
              testID={`article-row-${article().id}`}
              onPressDown={() => pressedArticleId.set(article().id)}
              onPressUp={() => pressedArticleId.set(null)}
              onPress={() => {
                // Give the tap a visible highlight even when the platform does
                // not deliver press-down/up; it clears shortly after navigation.
                const id = article().id;
                pressedArticleId.set(id);
                setTimeout(() => {
                  if (pressedArticleId() === id) pressedArticleId.set(null);
                }, 260);
                openArticle(article());
              }}
              class={
                selectedArticleId() === article().id ||
                pressedArticleId() === article().id
                  ? "border-b border-hairline bg-selected px-4 py-3.5"
                  : "border-b border-hairline bg-background px-4 py-3.5"
              }
            >
              <View class="flex-row items-center justify-between gap-2">
                <Text class="text-[11.5px] text-muted-foreground truncate">
                  {feedTitle(article().feedId)}
                </Text>
                <View class="flex-row items-center gap-1.5">
                  <If when={article().hasBody === true}>
                    <Text class="text-[11.5px] text-primary">离线</Text>
                    <Text class="text-[11.5px] text-muted-foreground">·</Text>
                  </If>
                  <If when={article().starred}>
                    <Icon name="star" size={12} tone="star" filled />
                  </If>
                  <Text class="text-[11.5px] text-muted-foreground">
                    {formatRelativeTime(article().publishedAt)}
                  </Text>
                </View>
              </View>

              <Text
                class={
                  article().read
                    ? "mt-1.5 text-[14.5px] leading-[1.45] text-body line-clamp-2"
                    : "mt-1.5 text-[14.5px] leading-[1.45] font-semibold text-foreground line-clamp-2"
                }
              >
                {article().title}
              </Text>

              <If when={htmlToText(article().summary).length > 0}>
                <Text class="mt-1.5 text-[12.5px] leading-[1.55] text-muted-foreground line-clamp-2">
                  {htmlToText(article().summary)}
                </Text>
              </If>
            </View>
          )}
        </List>
      </If>

      {/* Empty state */}
      <If when={visibleArticles().length === 0}>
        <View class="flex-1 items-center justify-center px-6 py-16">
          <Text class="text-[14px] font-medium text-body">
            {emptyTitle()}
          </Text>
          <Text class="mt-1.5 text-center text-[12.5px] leading-relaxed text-muted-foreground">
            {emptyHint()}
          </Text>
          <If when={searchQuery().trim().length === 0 && quickFilter() === "all"}>
            <View class="mt-5 flex-row items-center gap-2">
              <View
                role="button"
                testID="empty-refresh"
                disabled={isRefreshing()}
                classList={{ "opacity-50": isRefreshing() }}
                onPress={() => void refreshScope()}
                class="flex-row items-center gap-1.5 rounded-md border border-field-border px-3.5 py-1.5 active:bg-selected"
              >
                <If
                  when={isRefreshing()}
                  else={<Icon name="refreshCw" size={14} tone="body" />}
                >
                  <Spinner size={14} tone="body" />
                </If>
                <Text class="text-[12.5px] font-medium text-foreground">
                  刷新订阅
                </Text>
              </View>
              <View
                role="button"
                testID="empty-add"
                onPress={() => addDialogOpen.set(true)}
                class="flex-row items-center gap-1.5 rounded-md bg-sidebar-primary px-3.5 py-1.5 active:opacity-90"
              >
                <Icon name="plus" size={14} tone="onPrimary" />
                <Text class="text-[12.5px] font-medium text-sidebar-primary-foreground">
                  添加订阅
                </Text>
              </View>
            </View>
          </If>
        </View>
      </If>
    </View>
  );
}

function feedTitle(feedId: string): string {
  return feeds().find((feed) => feed.id === feedId)?.title ?? "";
}

function emptyTitle(): string {
  if (searchQuery().trim()) return "没有找到匹配的文章";
  if (quickFilter() === "offline") return "暂无离线保存的文章";
  if (quickFilter() === "unread") return "所有文章均已读完";
  return "当前列表还没有文章";
}

function emptyHint(): string {
  if (searchQuery().trim()) return "尝试换一个关键词，或清空搜索条件。";
  if (quickFilter() === "offline") {
    return "在阅读文章时点击「离线保存」，即可在无网络时随时阅读。";
  }
  return "可以点击右上角刷新拉取最新文章，或添加新的 RSS 订阅链接。";
}
