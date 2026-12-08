/** Explicit feed/article fetching. Called from event handlers and pull-to-refresh only. */

import { network } from "nsh";
import {
  getArticleBody,
  getFeed,
  listArticles,
  saveArticleBody,
  saveImageBase64,
  syncFeed,
  updateFeed,
  type Article,
  type ArticleInput,
} from "./store/db";
import {
  cacheArticleImages,
  fetchArticle,
  fetchFeed,
  mapWithConcurrency,
} from "./rss/fetch";
import { looksLikeHtml, htmlToText } from "./text";
import { extractArticleHtml } from "./rss/extract";

export interface RefreshResult {
  ok: boolean;
  count: number;
  message: string;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function refreshFeed(feedId: string): Promise<RefreshResult> {
  const feed = getFeed(feedId);
  if (!feed) return { ok: false, count: 0, message: "订阅源不存在" };
  if (!network().online) {
    updateFeed(feedId, { error: "离线，暂未刷新" });
    return { ok: false, count: 0, message: "当前离线，正在阅读本地缓存" };
  }
  try {
    const result = await fetchFeed(feed.url, feed.etag ?? undefined, feed.lastModified ?? undefined);
    if (result.status === 304) {
      updateFeed(feedId, { lastFetchedAt: new Date().toISOString(), error: null });
      return { ok: true, count: 0, message: "没有新文章" };
    }
    const articles: ArticleInput[] = result.entries.map((entry) => ({
      guid: entry.guid || undefined,
      title: entry.title,
      link: entry.link || undefined,
      publishedAt: entry.publishedAt || undefined,
      summary: htmlToText(entry.summary),
      content: entry.content || undefined,
      contentSrc: entry.contentSrc || undefined,
      sourceKind: entry.sourceKind,
    }));
    syncFeed({
      feedId,
      articles,
      title: result.title || feed.title,
      siteUrl: result.siteUrl || feed.siteUrl || undefined,
      etag: result.etag || undefined,
      lastModified: result.lastModified || undefined,
      lastFetchedAt: new Date().toISOString(),
      error: null,
    });
    return { ok: true, count: articles.length, message: `已更新 ${articles.length} 篇` };
  } catch (error) {
    updateFeed(feedId, { error: errorMessage(error) });
    return { ok: false, count: 0, message: "刷新失败，已保留本地内容" };
  }
}

export async function refreshAllFeeds(feedIds: string[]): Promise<RefreshResult> {
  if (!network().online) return { ok: false, count: 0, message: "当前离线，正在阅读本地缓存" };
  const results = await mapWithConcurrency(feedIds, 3, (id) => refreshFeed(id));
  const count = results.reduce((sum, item) => sum + item.count, 0);
  const failed = results.filter((item) => !item.ok).length;
  return {
    ok: failed === 0,
    count,
    message: failed ? `${failed} 个订阅源刷新失败，其余已更新` : `已更新 ${count} 篇`,
  };
}

/** Write a fetched document back through the same sync route as feed imports. */
export async function fetchFullText(article: Article): Promise<{ ok: boolean; message: string }> {
  const target = article.contentSrc || article.link;
  if (!target) return { ok: false, message: "这篇文章没有可用的原文链接" };
  if (!network().online) return { ok: false, message: "当前离线，只能阅读缓存内容" };
  try {
    const result = await fetchArticle(target);
    let body = result.body;
    const isHtml = looksLikeHtml(body) || result.mime.includes("html");
    if (isHtml) {
      body = extractArticleHtml(body, result.url, article.title);
      body = await cacheArticleImages(body, result.url, (url, base64, mime) =>
        saveImageBase64(url, base64, mime),
      );
    }
    saveArticleBody(
      article.id,
      body,
      isHtml ? "html" : "markdown",
      article.contentSrc ?? article.link ?? null,
    );
    return { ok: true, message: "已保存全文" };
  } catch (error) {
    return { ok: false, message: `全文获取失败：${errorMessage(error)}` };
  }
}

export async function cacheFeedArticles(feedId: string): Promise<RefreshResult> {
  if (!network().online) return { ok: false, count: 0, message: "当前离线，无法缓存新正文" };
  const items = listArticles({ feedId, limit: 50 }).items;
  const missing = items.filter(
    (article) => article.link && !getArticleBody(article.id)?.body,
  );
  try {
    const results = await mapWithConcurrency(missing, 3, async (article) => {
      const result = await fetchFullText(article);
      return result.ok;
    });
    const count = results.filter(Boolean).length;
    return { ok: count === missing.length, count, message: `已缓存 ${count} 篇正文` };
  } catch {
    // A failed batch keeps what was cached and reports instead of rejecting.
    return { ok: false, count: 0, message: "离线缓存失败，请稍后重试" };
  }
}
