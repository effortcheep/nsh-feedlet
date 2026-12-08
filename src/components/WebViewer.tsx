/**
 * An in-app browser for article links: http(s) pages stay inside the app
 * (WKWebView / Android WebView); mailto still goes to the system.
 */

import {
  signal,
  Text,
  View,
  WebView,
  type JSX,
  type WebViewNavigation,
} from "nsh";
import type { WebViewRef } from "nsh/types";
import { webViewUrl } from "../state";
import { Icon } from "./Icon";
import { Spinner } from "./Spinner";

export function WebViewer(): JSX.Element {
  const webRef = signal<WebViewRef>();
  const nav = signal<WebViewNavigation | null>(null);
  const error = signal<string | null>(null);
  const url = webViewUrl() ?? "";

  const close = (): void => webViewUrl.set(null);

  return (
    <View
      testID="web-viewer"
      style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}
      class="h-full w-full bg-background"
    >
      {/* Toolbar */}
      <View
        class="flex-row items-center gap-2 border-b border-border bg-background px-3 pb-2.5"
        style={{ paddingTop: "calc(env(safe-area-inset-top) + 10px)" }}
      >
        <View role="button" testID="web-close" onPress={close} class="rounded-md p-1.5 active:bg-selected">
          <Icon name="x" size={18} tone="body" />
        </View>
        <View class="flex-1">
          <Text class="text-[13.5px] font-medium text-foreground" style={{ numberOfLines: 1 }}>
            {nav()?.title || "网页"}
          </Text>
          <Text class="text-[11px] text-muted-foreground" style={{ numberOfLines: 1 }}>
            {url}
          </Text>
        </View>
        <View
          role="button"
          testID="web-back"
          onPress={() => webRef()?.goBack()}
          class="rounded-md p-1.5 active:bg-selected"
        >
          <Icon name="chevronLeft" size={18} tone={nav()?.canGoBack ? "body" : "faint"} />
        </View>
        <View
          role="button"
          testID="web-forward"
          onPress={() => webRef()?.goForward()}
          class="rounded-md p-1.5 active:bg-selected"
        >
          <Icon name="chevronRight" size={18} tone={nav()?.canGoForward ? "body" : "faint"} />
        </View>
        <View
          role="button"
          testID="web-reload"
          onPress={() => webRef()?.reload()}
          class="rounded-md p-1.5 active:bg-selected"
        >
          <Icon name="refreshCw" size={18} tone="body" />
        </View>
      </View>

      <If when={nav()?.loading === true}>
        <View class="h-[2px] w-full bg-transparent">
          <View class="h-full w-full animate-pulse bg-primary" />
        </View>
      </If>

      <If when={error() !== null}>
        <View class="flex-row items-center gap-2 border-b border-border bg-danger/5 px-4 py-2.5">
          <Text class="text-[12.5px] text-danger">{error() ?? ""}</Text>
        </View>
      </If>

      <WebView
        ref={webRef}
        testID="web-page"
        src={url}
        style={{ flex: 1 }}
        incognito
        onNavigationStateChange={(event) => {
          nav.set(event);
          error.set(null);
        }}
        onError={(event) => error.set(event.message)}
      />
    </View>
  );
}
