/**
 * A pressed image of an article, shown over everything: fitted to the screen,
 * zoomable by pinching, dismissed by a press outside, the close button or back.
 */

import { Image, Scroll, Text, View, windowSize, type JSX } from "nsh";
import { imageViewer } from "../state";
import { Icon } from "./Icon";

export function ImageViewer(): JSX.Element {
  const close = (): void => imageViewer.set(null);
  const image = imageViewer();

  return (
    <View
      testID="image-viewer"
      style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}
      class="bg-black"
      onPress={close}
    >
      <Scroll
        class="flex-1"
        minimumZoomScale={1}
        maximumZoomScale={4}
        bounces={false}
      >
        <Image
          src={image?.src ?? ""}
          accessibilityLabel={image?.alt ?? "文章图片"}
          onPress={close}
          style={{
            width: windowSize().width,
            height: windowSize().height,
            objectFit: "contain",
          }}
        />
      </Scroll>

      <View
        role="button"
        accessibilityLabel="关闭图片"
        testID="close-image-viewer"
        onPress={close}
        style={{ position: "absolute", right: 16, top: 0 }}
        class="mt-[calc(env(safe-area-inset-top)+12px)] rounded-full bg-black/60 p-2"
      >
        <Icon name="x" size={18} color="#FFFFFF" />
      </View>

      <If when={(image?.alt ?? "").length > 0}>
        <Text
          style={{ position: "absolute", left: 24, right: 24, bottom: 0 }}
          class="mb-[calc(env(safe-area-inset-bottom)+20px)] text-center text-[12.5px] text-white/80"
        >
          {image?.alt ?? ""}
        </Text>
      </If>
    </View>
  );
}
