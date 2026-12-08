/**
 * The reading canvas: progress hairline, action toolbar, editorial header,
 * the body through `TextView`, and the previous/next footer.
 */

import {
  colorScheme,
  effect,
  network,
  openUrl,
  Scroll,
  signal,
  Text,
  View,
  type JSX,
} from "nsh";
import type { ScrollRef } from "nsh/types";
import { TextView } from "nsh/base";
import {
  dropArticleBody,
  getArticleBody,
  markRead,
  saveArticleProgress,
  star,
  type Article,
} from "../store/db";
import { feeds, readingMinutes, selectedArticle, visibleArticles } from "../data";
import {
  fetchingArticleId,
  fetchingFullText,
  fullTextError,
  imageViewer,
  mobileShowReader,
  notify,
  readerFontSize,
  selectedArticleId,
  touch,
  webViewUrl,
  type ReaderFontSize,
} from "../state";
import { fetchFullText } from "../sync";
import { normalizeCodeBlocks } from "../rss/extract";
import { formatFullDate, htmlToText, safeExternalUrl, safeWebUrl } from "../text";
import { Icon } from "./Icon";
import { Spinner } from "./Spinner";
import { proseClasses, proseStyles } from "./readerProse";

let progressSaveTimer: ReturnType<typeof setTimeout> | null = null;

const SIZE_OPTIONS: { id: ReaderFontSize; label: string }[] = [
  { id: "sm", label: "小" },
  { id: "base", label: "标准" },
  { id: "lg", label: "大" },
];

export function ReaderPane(props: {
  compact: boolean;
  showFocus: boolean;
  wide: boolean;
  threePane: boolean;
}): JSX.Element {
  return (
    <If when={selectedArticle()} else={<EmptyReader />}>
      {(article) => (
        <ArticleView
          article={article}
          compact={props.compact}
          showFocus={props.showFocus}
          wide={props.wide}
          threePane={props.threePane}
        />
      )}
    </If>
  );
}

function EmptyReader(): JSX.Element {
  return (
    <View class="h-full flex-1 items-center justify-center bg-background px-8">
      <Icon name="bookOpen" size={36} tone="faint" strokeWidth={1.5} />
      <Text class="mt-4 text-[18px] font-medium text-body">
        选择一篇文章开始阅读
      </Text>
      <Text class="mt-1.5 text-center text-[13px] leading-relaxed text-muted-foreground">
        点击左侧列表中的任意文章，即可在无干扰的排版画布中阅读 Markdown 与 RSS 正文。
      </Text>
    </View>
  );
}

/**
 * Blog pages often ship both a light and a dark image variant and hide one
 * with CSS. The reader keeps only the one for the current appearance.
 */
/**
 * Older cached bodies still carry Jekyll's Rouge tables; normalizing at render
 * time fixes them without a re-fetch (the extractor already does it for new
 * ones, and the rewrite is idempotent).
 */
function prepareHtml(html: string, dark: boolean): string {
  return filterThemeImages(normalizeCodeBlocks(html), dark);
}

function filterThemeImages(html: string, dark: boolean): string {
  const hidden = dark ? "light-theme" : "dark-theme";
  const pattern = new RegExp(
    `<img\\b[^>]*class\\s*=\\s*"[^"]*${hidden}[^"]*"[^>]*>`,
    "gi",
  );
  return html.replace(pattern, "");
}

function articleText(article: Article): string {
  const body = getArticleBody(article.id)?.body ?? "";
  return body.length > 0 ? body : htmlToText(article.summary);
}

function articleIsMarkdown(article: Article): boolean {
  const body = getArticleBody(article.id);
  if (!body || body.body.length === 0) return true; // a summary reads as Markdown
  return body.sourceKind === "markdown";
}

function ArticleView(props: {
  article: () => Article;
  compact: boolean;
  showFocus: boolean;
  wide: boolean;
  threePane: boolean;
}): JSX.Element {
  const progress = signal(0);
  const showTypography = signal(false);
  const autoFetched = signal<string | null>(null);
  const restoredFor = signal<string | null>(null);
  const restoring = signal(false);
  const scrollRef = signal<ScrollRef>();

  const toggleRead = (current: Article): void => {
    markRead(current.id, !current.read);
    touch();
  };

  const toggleStar = (current: Article): void => {
    star(current.id, !current.starred);
    touch();
  };

  const loadFullText = (current: Article): void => {
    if (fetchingFullText()) return;
    fetchingArticleId.set(current.id);
    fullTextError.set(null);
    void fetchFullText(current)
      .then((result) => {
        touch();
        if (!result.ok) {
          fullTextError.set(result.message);
        } else {
          notify("已提取完整正文并自动离线归档");
        }
      })
      .catch((reason: unknown) => {
        fullTextError.set(
          reason instanceof Error ? reason.message : "全文获取失败，请稍后重试",
        );
      })
      .finally(() => fetchingArticleId.set(null));
  };

  /** The article whose own body a running fetch is downloading. */
  const busyBody = (current: Article): boolean =>
    !current.hasBody && fetchingArticleId() === current.id;

  /** http(s) opens in the in-app WebView; only mailto leaves the app. */
  const openLink = (value: string | null | undefined): void => {
    const web = safeWebUrl(value);
    if (web) {
      webViewUrl.set(web);
      return;
    }
    const mail = safeExternalUrl(value);
    if (mail?.startsWith("mailto:")) void openUrl(mail);
  };

  // Open an article online: fetch its full text automatically. Offline and
  // failures keep the cached summary; the toolbar button still retries.
  effect(() => {
    const current = props.article();
    if (!current || autoFetched() === current.id) return;
    autoFetched.set(current.id);
    if (current.hasBody || !network().online) return;
    if (!safeWebUrl(current.contentSrc ?? current.link)) return;
    loadFullText(current);
  });

  // Restore the last reading position after the body has laid out. Offsets
  // are stored in points; the ratio is only for the bar.
  effect(() => {
    const current = props.article();
    if (!current) {
      restoredFor.set(null);
      return;
    }
    if (restoredFor() === current.id) return;
    restoredFor.set(current.id);
    progress.set(current.progress ?? 0);
    const y = current.scrollY ?? 0;
    if (y <= 0) return;
    restoring.set(true);
    setTimeout(() => {
      scrollRef()?.scrollTo({ y, animated: false });
      restoring.set(false);
    }, 0);
  });

  const toggleOffline = (current: Article): void => {
    if (current.hasBody) {
      dropArticleBody(current.id);
      touch();
      notify("已移出离线阅读库");
      return;
    }
    loadFullText(current);
  };


  return (
    <View class="h-full flex-1 bg-background  pb-[env(safe-area-inset-bottom)]">
      {/* Toolbar */}
      <View class="flex-row items-center justify-between gap-3 border-b border-border px-4 py-2.5  pt-[calc(env(safe-area-inset-top)+14px)]">
        <View class="flex-row items-center gap-1.5">
          <If when={props.compact}>
            <View
              role="button"
              accessibilityLabel="返回文章列表"
              testID="back-to-list"
              onPress={() => {
                mobileShowReader.set(false);
                // Back on the list: nothing is open, so no row stays lit.
                selectedArticleId.set(null);
              }}
              class="flex-row items-center gap-1 rounded-md px-1.5 py-1.5 active:bg-selected"
            >
              <Icon name="arrowLeft" size={16} tone="body" />
              <Text class="text-[13px] text-body">列表</Text>
            </View>
          </If>
          <If when={props.showFocus}>
            <View
              role="button"
              testID="toggle-focus"
              onPress={() => notify("专注模式仅在宽屏可用")}
              class="flex-row items-center gap-1.5 rounded-md px-2 py-1.5 active:bg-selected"
            >
              <Icon name="maximize2" size={14} tone="body" />
              <Text class="text-[12.5px] text-body">专注</Text>
            </View>
          </If>
        </View>

        <View class="flex-row items-center gap-0.5">
          <View
            role="button"
            accessibilityLabel={props.article().read ? "标为未读" : "标为已读"}
            testID="article-read"
            onPress={() => toggleRead(props.article())}
            class="flex-row items-center gap-1.5 rounded-md px-2 py-1.5 active:bg-selected"
          >
            <Icon
              name={props.article().read ? "circleCheck" : "circle"}
              size={16}
              tone={props.article().read ? "primary" : "body"}
            />
            <If when={props.wide}>
              <Text class="text-[12.5px] text-body">
                {props.article().read ? "已读" : "未读"}
              </Text>
            </If>
          </View>

          <View
            role="button"
            accessibilityLabel={props.article().starred ? "取消星标" : "加入星标"}
            testID="article-star"
            onPress={() => toggleStar(props.article())}
            class="flex-row items-center gap-1.5 rounded-md px-2 py-1.5 active:bg-selected"
          >
            <If
              when={props.article().starred}
              else={<Icon name="star" size={16} tone="body" />}
            >
              <Icon name="star" size={16} tone="star" filled />
            </If>
            <If when={props.wide}>
              <Text class="text-[12.5px] text-body">
                {props.article().starred ? "已星标" : "星标"}
              </Text>
            </If>
          </View>

          <View
            role="button"
            testID="article-offline"
            disabled={fetchingFullText() && !props.article().hasBody}
            classList={{
              "opacity-60": fetchingFullText() && !props.article().hasBody,
            }}
            onPress={() => toggleOffline(props.article())}
            class={
              props.article().hasBody
                ? "flex-row items-center gap-1.5 rounded-md bg-primary/10 px-2 py-1.5"
                : "flex-row items-center gap-1.5 rounded-md px-2.5 py-1.5 active:bg-selected"
            }
          >
            <If
              when={props.article().hasBody}
              else={
                busyBody(props.article()) ? (
                  <Spinner size={16} tone="body" />
                ) : (
                  <Icon name="cloudDownload" size={16} tone="body" />
                )
              }
            >
              <Icon name="check" size={16} tone="primary" />
            </If>
            <Text
              class={
                props.article().hasBody
                  ? "text-[12.5px] font-medium text-primary"
                  : "text-[12.5px] text-body"
              }
            >
              {props.article().hasBody
                ? "已离线保存"
                : busyBody(props.article())
                  ? "保存中…"
                  : "离线保存"}
            </Text>
          </View>

          <If when={safeExternalUrl(props.article().link) !== null}>
            <View
              role="button"
              testID="article-fetch-full"
              disabled={fetchingFullText()}
              classList={{ "opacity-50": fetchingFullText() }}
              onPress={() => loadFullText(props.article())}
              class="flex-row items-center gap-1.5 rounded-md px-2 py-1.5 active:bg-selected"
            >
              <If
                when={busyBody(props.article())}
                else={<Icon name="fileText" size={16} tone="body" />}
              >
                <Spinner size={16} tone="body" />
              </If>
              <If when={props.threePane}>
                <Text class="text-[12.5px] text-body">
                  {busyBody(props.article()) ? "抓取中…" : "抓取全文"}
                </Text>
              </If>
            </View>
          </If>

          <View
            role="button"
            accessibilityLabel="排版设置"
            testID="article-typography"
            onPress={() => showTypography.update((value) => !value)}
            class={
              showTypography()
                ? "rounded-md bg-selected p-1.5"
                : "rounded-md p-1.5 active:bg-selected"
            }
          >
            <Icon name="type" size={16} tone="body" />
          </View>

          <If when={safeExternalUrl(props.article().link) !== null}>
            <View
              role="button"
              accessibilityLabel="访问原文网页"
              testID="article-external"
              onPress={() => openLink(props.article().link)}
              class="rounded-md p-1.5 active:bg-selected"
            >
              <Icon name="externalLink" size={16} tone="body" />
            </View>
          </If>
        </View>
      </View>

      {/* Reading progress, directly under the toolbar */}
      <View class="h-[2px] w-full bg-transparent">
        <View style={{ width: `${Math.round(progress())}%` }} class="h-full bg-primary" />
      </View>

      {/* Article */}
      <Scroll
        ref={scrollRef}
        class="flex-1"
        testID="article-scroll"
        scrollEventThrottle={16}
        onScroll={(event) => {
          if (restoring()) return;
          const current = props.article();
          if (!current) return;
          const max = event.contentSize.height - event.size.height;
          const ratio =
            max <= 10 ? 0 : Math.min(100, Math.max(0, (event.offset.y / max) * 100));
          progress.set(ratio);
          if (progressSaveTimer !== null) clearTimeout(progressSaveTimer);
          const id = current.id;
          const y = event.offset.y;
          progressSaveTimer = setTimeout(() => {
            saveArticleProgress(id, y, ratio / 100);
            touch();
            progressSaveTimer = null;
          }, 300);
        }}
      >
        <View class="w-full items-center px-5 pt-8 pb-[calc(env(safe-area-inset-bottom)+32px)]">
          <View style={{ width: "100%", maxWidth: 620 }}>
            {/* Metadata */}
            <View class="flex-row flex-wrap items-center gap-x-2 gap-y-1">
              <Text class="text-[12.5px] font-medium text-body">
                {feedTitle(props.article().feedId)}
              </Text>
              <Text class="text-[12.5px] text-muted-foreground">·</Text>
              <Text class="text-[12px] text-muted-foreground">
                {formatFullDate(props.article().publishedAt)}
              </Text>
              <Text class="text-[12.5px] text-muted-foreground">·</Text>
              <Text class="text-[12.5px] text-muted-foreground">
                约 {String(readingMinutes(articleText(props.article())))} 分钟阅读
              </Text>
              <If when={props.article().hasBody}>
                <Text class="text-[12.5px] text-muted-foreground">·</Text>
                <Text class="text-[12.5px] text-primary">已本地离线归档</Text>
              </If>
            </View>

            {/* Headline */}
            <Text class="mt-3 text-[26px] font-semibold leading-[1.3] tracking-[-0.015em] text-foreground">
              {props.article().title}
            </Text>

            {/* Full-text error */}
            <If when={fullTextError() !== null}>
              <View class="mt-4 flex-row items-center gap-2 rounded-md border border-danger/30 bg-danger/5 px-3.5 py-2.5">
                <Icon name="cloudOff" size={16} tone="danger" />
                <Text class="text-[12.5px] text-danger">
                  {fullTextError() ?? ""}
                </Text>
              </View>
            </If>

            <View class="my-7 h-[1px] w-full bg-border" />

            <If when={busyBody(props.article())}>
              <View class="flex-row items-center gap-2 py-2">
                <Spinner size={16} tone="body" />
                <Text class="text-[13px] text-muted-foreground">正在获取完整正文…</Text>
              </View>
            </If>

            {/* Body */}
            <If when={articleText(props.article()).length > 0}>
              <View>
                <TextView
                  testID="article-body"
                  markdown={articleIsMarkdown(props.article()) ? articleText(props.article()) : undefined}
                  html={
                    articleIsMarkdown(props.article())
                      ? undefined
                      : prepareHtml(
                          articleText(props.article()),
                          colorScheme() === "dark",
                        )
                  }
                  classes={proseClasses()}
                  styles={
                    proseStyles(
                      readerFontSize(),
                    ) as unknown as import("nsh/base").TextViewStyles
                  }
                  selectable
                  links="report"
                  codeBlockActions={[{ id: "copy" }]}
                  onImagePress={(event) =>
                    imageViewer.set({
                      src: event.image.src,
                      alt: event.image.alt ?? null,
                    })
                  }
                  onLinkPress={(event) => openLink(event.url)}
                />
              </View>
            </If>
            <If when={articleText(props.article()).length === 0}>
              <Text class="text-[15px] leading-relaxed text-muted-foreground">
                该订阅源未提供文章正文。
                {safeWebUrl(props.article().link) !== null
                  ? "联网打开时会自动获取原文；也可以点击上方「抓取全文」重试。"
                  : ""}
              </Text>
            </If>

            {/* Footer */}
            <View class="mt-14 flex-row items-center justify-between gap-4 border-t border-border pt-6">
              <View class="flex-row items-center gap-2">
                <View
                  role="button"
                  testID="article-prev"
                  onPress={() => {
                    const list = visibleArticles();
                    const index = list.findIndex((item) => item.id === props.article().id);
                    const prev = index > 0 ? list[index - 1] : undefined;
                    if (prev) {
                      selectedArticleId.set(prev.id);
                      touch();
                    }
                  }}
                  class="flex-row items-center gap-1 rounded-md border border-border px-3 py-1.5 active:bg-selected"
                >
                  <Icon name="chevronLeft" size={14} tone="body" />
                  <Text class="text-[12.5px] text-body">上一篇</Text>
                </View>
                <View
                  role="button"
                  testID="article-next"
                  onPress={() => {
                    const list = visibleArticles();
                    const index = list.findIndex((item) => item.id === props.article().id);
                    const next = index >= 0 ? list[index + 1] : undefined;
                    if (next) {
                      selectedArticleId.set(next.id);
                      touch();
                    }
                  }}
                  class="flex-row items-center gap-1 rounded-md border border-border px-3 py-1.5 active:bg-selected"
                >
                  <Text class="text-[12.5px] text-body">下一篇</Text>
                  <Icon name="chevronRight" size={14} tone="body" />
                </View>
              </View>

              <If when={safeExternalUrl(props.article().link) !== null}>
                <View
                  role="button"
                  testID="article-read-original"
                  onPress={() => openLink(props.article().link)}
                  class="flex-row items-center gap-1.5 py-1"
                >
                  <Text class="text-[12.5px] text-primary">在原站阅读完整页面</Text>
                  <Icon name="externalLink" size={14} tone="primary" />
                </View>
              </If>
            </View>
          </View>
        </View>
      </Scroll>

      {/* Typography popover: over the content, dismissed by a press anywhere else */}
      <If when={showTypography()}>
        <View
          style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}
          onPress={() => showTypography.set(false)}
        />
      </If>
        <If when={showTypography()}>
          <View
            testID="typography-menu"
            style={{ position: "absolute", top: 84, right: 12, width: 224 }}
            class="gap-3.5 rounded-lg border border-border bg-popover p-3.5 shadow-lg"
          >
            <View class="gap-1.5">
              <Text class="text-[11.5px] font-medium text-muted-foreground">
                字号大小
              </Text>
              <View class="flex-row gap-1 rounded-md bg-chip p-0.5">
                {SIZE_OPTIONS.map((option) => (
                  <View
                    role="button"
                    testID={`size-${option.id}`}
                    onPress={() => readerFontSize.set(option.id)}
                    class={
                      readerFontSize() === option.id
                        ? "flex-1 items-center rounded bg-background py-1"
                        : "flex-1 items-center rounded py-1"
                    }
                  >
                    <Text
                      class={
                        readerFontSize() === option.id
                          ? "text-[12.5px] font-medium text-foreground"
                          : "text-[12.5px] text-muted-foreground"
                      }
                    >
                      {option.label}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          </View>
        </If>
    </View>
  );
}

function feedTitle(feedId: string): string {
  return feeds().find((feed) => feed.id === feedId)?.title ?? "";
}
