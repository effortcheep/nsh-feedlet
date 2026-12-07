import { mount, platform, signal, Text, View } from "nsh";
import process from "process";
import { Store } from "feedlet-store";

function App() {
  const count = signal(0);
  // Spike: call the native module while the component's reactive graph is
  // entered. Headless tests use a desktop platform to skip this.
  let probeResult = "skipped off-device";
  if (platform.os === "ios" || platform.os === "android") {
    try {
      probeResult = Store.probe(process.dataDir ?? "");
    } catch (error) {
      probeResult = `error: ${String(error)}`;
    }
  }
  return (
    <View class="flex-1 pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] items-center justify-center gap-4 bg-background">
      <Text testID="probe-result" class="text-sm text-muted-foreground">
        {probeResult}
      </Text>
      <Text class="text-3xl font-semibold text-foreground">{count()}</Text>
      <View
        onPress={() => count.update((c) => c + 1)}
        role="button"
        class="rounded-(--radius) bg-primary px-5 py-3 active:bg-primary/90"
      >
        <Text class="text-lg text-primary-foreground">Tap</Text>
      </View>
    </View>
  );
}

mount(App);
