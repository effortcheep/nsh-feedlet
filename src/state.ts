/**
 * App-wide state: navigation, filters, reader preferences and transient UI.
 * Business data lives in the store; this module only holds what the UI owns.
 */

import { signal } from "nsh";

export type SmartView = "all" | "unread" | "starred" | "offline";
export type ListQuickFilter = "all" | "unread" | "offline";
export type ThemeMode = "light" | "dark";
/** The app's font: the system's, or monospace throughout. */
export type AppFont = "system" | "mono";
export type ReaderFontSize = "sm" | "base" | "lg";

export type ActiveNav =
  | { type: "smart"; view: SmartView }
  | { type: "category"; id: string }
  | { type: "uncategorized" }
  | { type: "feed"; id: string };

export const activeNav = signal<ActiveNav>({ type: "smart", view: "all" });
export const selectedArticleId = signal<string | null>(null);

/** Only while a row is being pressed: transient feedback, never persisted. */
export const pressedArticleId = signal<string | null>(null);
export const searchQuery = signal("");
export const quickFilter = signal<ListQuickFilter>("all");

export const themeMode = signal<ThemeMode>("light");
export const appFont = signal<AppFont>("system");
export const readerFontSize = signal<ReaderFontSize>("base");
export const focusMode = signal(false);

export const drawerOpen = signal(false);
export const mobileShowReader = signal(false);
export const addDialogOpen = signal(false);

/** The in-app browser overlay: an http(s) link opened from article text. */
export const webViewUrl = signal<string | null>(null);

/** The image viewer's overlay: the image a press in an article opened. */
export const imageViewer = signal<{
  src: string;
  alt?: string | null;
} | null>(null);

/** The category picker's overlay: which folder is chosen and who takes the pick. */
export const categoryPicker = signal<{
  value: string | null;
  onPick: (value: string | null) => void;
} | null>(null);
export const managingFeedId = signal<string | null>(null);

export const toastMessage = signal<string | null>(null);
export const isRefreshing = signal(false);
/** A batch offline-cache run started from the list header. */
export const cachingArticles = signal(false);
/** The article whose full text is being fetched, while that runs. */
export const fetchingArticleId = signal<string | null>(null);
export const fullTextError = signal<string | null>(null);

/** Whether a full-text fetch runs (one at a time, whichever article starts it). */
export function fetchingFullText(): boolean {
  return fetchingArticleId() !== null;
}

/** Bumped after every store mutation so reads recompute. */
export const dataVersion = signal(0);

export function touch(): void {
  dataVersion.update((value) => value + 1);
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;

/** Shows the transient status pill for 3.2 seconds, as the prototype does. */
export function notify(message: string): void {
  toastMessage.set(message);
  if (toastTimer !== null) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastMessage.set(null);
    toastTimer = null;
  }, 3200);
}

export function selectNav(nav: ActiveNav): void {
  activeNav.set(nav);
  quickFilter.set("all");
  drawerOpen.set(false);
  mobileShowReader.set(false);
}
