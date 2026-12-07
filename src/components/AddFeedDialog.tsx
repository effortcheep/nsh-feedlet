/** "添加 RSS 订阅": the URL field, the folder, and the subscribe action. */

import { signal, Text, token, View, type JSX } from "nsh";
import { Input } from "nsh/base";
import { addFeed, updateFeed, syncFeed } from "../store/db";
import { feeds } from "../data";
import { addDialogOpen, notify, selectNav, touch } from "../state";
import { fetchFeed } from "../rss/fetch";
import { CategoryPicker } from "./CategoryPicker";
import { Icon } from "./Icon";
import { Spinner } from "./Spinner";

export function AddFeedDialog(): JSX.Element {
  const url = signal("");
  const folderId = signal<string | null>(null);
  const submitting = signal(false);
  const error = signal<string | null>(null);

  const submit = (): void => {
    if (submitting()) return;
    const target = url().trim();
    if (!target) {
      error.set("请输入 RSS、Atom 或博客主页链接");
      return;
    }
    error.set(null);
    submitting.set(true);
    void fetchFeed(target)
      .then((result) => {
        const existing = feeds().find(
          (feed) =>
            feed.url.replace(/\/$/, "").toLowerCase() ===
            target.replace(/\/$/, "").toLowerCase(),
        );
        const feed =
          existing ??
          addFeed({
            url: target,
            title: result.title || target,
            siteUrl: result.siteUrl || undefined,
            folderId: folderId() ?? undefined,
          });
        if (existing) {
          updateFeed(existing.id, { folderId: folderId() ?? null });
        }
        syncFeed({
          feedId: feed.id,
          articles: result.entries.map((entry) => ({
            guid: entry.guid || undefined,
            title: entry.title,
            link: entry.link || undefined,
            publishedAt: entry.publishedAt || undefined,
            summary: entry.summary,
            content: entry.content || undefined,
            contentSrc: entry.contentSrc || undefined,
            sourceKind: entry.sourceKind,
          })),
          title: result.title || feed.title,
          siteUrl: result.siteUrl || undefined,
          etag: result.etag || undefined,
          lastModified: result.lastModified || undefined,
          lastFetchedAt: new Date().toISOString(),
          error: null,
        });
        touch();
        selectNav({ type: "feed", id: feed.id });
        notify(`已订阅「${feed.title}」，获取 ${result.entries.length} 篇文章`);
        addDialogOpen.set(false);
      })
      .catch((reason: unknown) => {
        error.set(reason instanceof Error ? reason.message : "订阅失败，请确认链接有效");
      })
      .finally(() => submitting.set(false));
  };

  return (
    <View
      testID="add-feed-dialog"
      style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}
      class="items-center justify-center p-4 pt-[env(safe-area-inset-top)] pb-[env(keyboard-inset-height)]"
    >
      <View
        style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}
        class="bg-black/45"
        onPress={() => addDialogOpen.set(false)}
      />
      <View class="w-full rounded-xl border border-border bg-card">
        <View class="flex-row items-center justify-between border-b border-border px-5 py-4">
          <Text class="text-[15px] font-semibold text-foreground">添加 RSS 订阅</Text>
          <View
            role="button"
            accessibilityLabel="关闭窗口"
            testID="close-add-dialog"
            onPress={() => addDialogOpen.set(false)}
            class="rounded-md p-1.5 active:bg-hover"
          >
            <Icon name="x" size={16} tone="muted" />
          </View>
        </View>

        <View class="gap-4 p-5">
          <If when={error() !== null}>
            <View class="rounded-md border border-danger/30 bg-danger/5 px-3.5 py-2.5">
              <Text class="text-[12.5px] text-danger">{error() ?? ""}</Text>
            </View>
          </If>

          <View class="gap-1.5">
            <Text class="text-[12.5px] font-medium text-body">RSS 订阅链接</Text>
            <Input
              testID="feed-url"
              autoFocus
              value={url()}
              placeholder="https://example.com/feed.xml"
              autoCapitalize="none"
              autoCorrect={false}
              onChange={(event) => url.set(event.value)}
              onSubmit={submit}
              style={{ fontSize: 13.5, color: token("foreground") as string, placeholderColor: token("faint") as string }}
              class="rounded-md border border-field-border bg-field px-3 py-2"
            />
            <Text class="text-[11.5px] text-muted-foreground">
              支持 RSS 2.0、Atom、JSON Feed，或直接粘贴博客主页地址自动探测。
            </Text>
          </View>

          <View class="gap-1.5">
            <Text class="text-[12.5px] font-medium text-body">归入分类</Text>
            <CategoryPicker
              testID="feed-folder"
              value={folderId}
              onChange={(value) => folderId.set(value)}
            />
          </View>

          <View class="flex-row items-center justify-end gap-2 pt-2">
            <View
              role="button"
              testID="cancel-add-feed"
              onPress={() => addDialogOpen.set(false)}
              class="rounded-md px-3.5 py-2 active:bg-hover"
            >
              <Text class="text-[13px] text-muted-foreground">取消</Text>
            </View>
            <View
              role="button"
              testID="save-feed"
              disabled={submitting()}
              classList={{ "opacity-60": submitting() }}
              onPress={submit}
              class="flex-row items-center justify-center gap-1.5 rounded-md bg-sidebar-primary px-4 py-2 active:opacity-90"
            >
              <If
                when={submitting()}
                else={<Icon name="plus" size={16} tone="onPrimary" />}
              >
                <Spinner size={16} tone="onPrimary" />
              </If>
              <Text class="text-[13px] font-medium text-sidebar-primary-foreground">
                {submitting() ? "正在解析…" : "添加订阅"}
              </Text>
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}
