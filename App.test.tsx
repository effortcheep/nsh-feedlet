import { expect, open, test } from "nsh/test";

test("counts taps", async () => {
  // Headless defaults to iOS; use a desktop platform so the device-only
  // SQLite probe stays out of this counter test.
  const app = await open("./App.tsx", { platform: "linux" });
  expect(app.texts()).toContain("0");
  await app.press("Tap");
  await app.press("Tap");
  expect(app.texts()).toContain("2");
});
