/** "管理订阅源": rename, move folder, refresh, cache the body, unsubscribe. */

import { signal, Text, token, View, type JSX } from "nsh";
import { Input } from "nsh/base";
import {
  getFeed,
  removeFeed,
  updateFeed,
  type Feed,
} from "../store/db";
import {
  managingFeedId,
  notify,
  selectNav,
  touch,
} from "../state";
import { cacheFeedArticles, refreshFeed } from "../sync";
import { CategoryPicker } from "./CategoryPicker";
import { Icon } from "./Icon";
import { Spinner } from "./Spinner";

export function ManageFeedDialog(): JSX.Element {
  const feed = getFeed(managingFeedId() ?? "");
  if (!feed) return <View />;

  return <ManageForm feed={feed} />;
}

function ManageForm(props: { feed: Feed }): JSX.Element {
  const title = signal(props.feed.title);
  const folderId = signal<string | null>(props.feed.folderId ?? null);
  const confirming = signal(false);
  const deleteArticles = signal(false);
  const refreshing = signal(false);
  const caching = signal(false);

  const save = (): void => {
    const name = title().trim();
    if (!name) return;
    updateFeed(props.feed.id, { title: name, folderId: folderId() });
    touch();
    notify("订阅源设置已保存");
    managingFeedId.set(null);
  };

  const refreshThisFeed = (): void => {
    if (refreshing()) return;
    refreshing.set(true);
    void refreshFeed(props.feed.id)
      .then((result) => {
        touch();
        notify(result.message);
      })
      .catch(() => notify("更新失败，请稍后重试"))
      .finally(() => refreshing.set(false));
  };

  const cacheThisFeed = (): void => {
    if (caching()) return;
    caching.set(true);
    void cacheFeedArticles(props.feed.id)
      .then((result) => {
        touch();
        notify(result.message);
      })
      .catch(() => notify("离线缓存失败，请稍后重试"))
      .finally(() => caching.set(false));
  };

  return (
    <View
      testID="manage-feed-dialog"
      style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}
      class="items-center justify-center p-4 pt-[env(safe-area-inset-top)] pb-[env(keyboard-inset-height)]"
    >
      <View
        style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}
        class="bg-black/45"
        onPress={() => managingFeedId.set(null)}
      />
      <View class="w-full rounded-xl border border-border bg-card">
        <View class="flex-row items-center justify-between border-b border-border px-5 py-4">
          <Text class="text-[15px] font-semibold text-foreground">管理订阅源</Text>
          <View
            role="button"
            accessibilityLabel="关闭"
            testID="close-manage-dialog"
            onPress={() => managingFeedId.set(null)}
            class="rounded-md p-1.5 active:bg-hover"
          >
            <Icon name="x" size={16} tone="muted" />
          </View>
        </View>

        <View class="gap-4 p-5">
          <View class="gap-1.5">
            <Text class="text-[12.5px] font-medium text-body">订阅名称</Text>
            <Input
              testID="manage-feed-title"
              value={title()}
              onChange={(event) => title.set(event.value)}
              onSubmit={save}
              style={{ fontSize: 13.5, color: token("foreground") as string, placeholderColor: token("faint") as string }}
              class="rounded-md border border-field-border bg-field px-3 py-2"
            />
          </View>

          <View class="gap-1.5">
            <Text class="text-[12.5px] font-medium text-body">所属分类</Text>
            <CategoryPicker
              testID="manage-feed-folder"
              value={folderId}
              onChange={(value) => folderId.set(value)}
            />
          </View>

          <View class="gap-1">
            <Text class="text-[12px] text-muted-foreground">订阅源地址</Text>
            <Text class="rounded-md bg-sidebar px-3 py-2 text-[11.5px] text-muted-foreground">
              {props.feed.url}
            </Text>
            <If when={props.feed.error !== null && props.feed.error !== undefined}>
              <Text class="text-[12px] text-danger">
                上次更新失败：{props.feed.error ?? ""}
              </Text>
            </If>
          </View>

          <View class="flex-row items-center gap-2 pt-1">
            <View
              role="button"
              testID="refresh-this-feed"
              disabled={refreshing()}
              classList={{ "opacity-50": refreshing() }}
              onPress={refreshThisFeed}
              class="flex-row items-center gap-1.5 rounded-md border border-field-border px-3 py-1.5 active:bg-hover"
            >
              <If
                when={refreshing()}
                else={<Icon name="refreshCw" size={14} tone="body" />}
              >
                <Spinner size={14} tone="body" />
              </If>
              <Text class="text-[12.5px] text-body">
                {refreshing() ? "更新中…" : "立即更新"}
              </Text>
            </View>
            <View
              role="button"
              testID="cache-this-feed"
              disabled={caching()}
              classList={{ "opacity-50": caching() }}
              onPress={cacheThisFeed}
              class="flex-row items-center gap-1.5 rounded-md border border-field-border px-3 py-1.5 active:bg-hover"
            >
              <If
                when={caching()}
                else={<Icon name="cloudDownload" size={14} tone="body" />}
              >
                <Spinner size={14} tone="body" />
              </If>
              <Text class="text-[12.5px] text-body">
                {caching() ? "缓存中…" : "该源全部离线缓存"}
              </Text>
            </View>
          </View>

          <View class="flex-row items-center justify-between gap-2 border-t border-border pt-4">
            <If when={confirming()}>
              <View class="gap-1.5">
                <View
                  role="button"
                  testID="unsubscribe-keep"
                  onPress={() => {
                    removeFeed(props.feed.id, false);
                    touch();
                    selectNav({ type: "smart", view: "all" });
                    managingFeedId.set(null);
                    notify("已退订该订阅源，文章保留在本地");
                  }}
                  class="rounded-md bg-danger px-3 py-1.5"
                >
                  <Text class="text-[12.5px] font-medium text-danger-foreground">
                    只退订，保留文章
                  </Text>
                </View>
                <View
                  role="button"
                  testID="unsubscribe-purge"
                  onPress={() => {
                    removeFeed(props.feed.id, true);
                    touch();
                    selectNav({ type: "smart", view: "all" });
                    managingFeedId.set(null);
                    notify("已退订并删除该源的文章");
                  }}
                  class="rounded-md border border-danger px-3 py-1.5"
                >
                  <Text class="text-[12.5px] font-medium text-danger">
                    同时删除文章
                  </Text>
                </View>
                <View
                  role="button"
                  onPress={() => confirming.set(false)}
                  class="rounded-md px-2.5 py-1.5 active:bg-hover"
                >
                  <Text class="text-[12.5px] text-muted-foreground">取消</Text>
                </View>
              </View>
            </If>

            <If when={!confirming()}>
              <View
                role="button"
                testID="unsubscribe-feed"
                onPress={() => confirming.set(true)}
                class="flex-row items-center gap-1.5 rounded-md px-2.5 py-1.5 active:bg-danger/10"
              >
                <Icon name="trash2" size={14} tone="danger" />
                <Text class="text-[12.5px] text-danger">退订该源</Text>
              </View>
            </If>

            <View
              role="button"
              testID="save-feed-settings"
              onPress={save}
              class="rounded-md bg-sidebar-primary px-4 py-1.5 active:opacity-90"
            >
              <Text class="text-[13px] font-medium text-sidebar-primary-foreground">
                保存更改
              </Text>
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}
