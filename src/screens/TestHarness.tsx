/**
 * Test-only entry: seeds the headless in-memory store from Storage before
 * mounting the real shell. Device builds always use App.tsx.
 */

import { mount, Storage, View, type JSX } from "nsh";
import {
  initStore,
  seedMemoryStore,
  type Article,
  type ArticleBody,
  type Feed,
  type Folder,
} from "../store/db";
import { Main } from "./Main";

interface Seed {
  folders?: Folder[];
  feeds?: Feed[];
  articles?: Article[];
  bodies?: Record<string, string | ArticleBody>;
}

function mountSeeded(): void {
  void Storage.getItem("feedlet.testSeed").then((raw) => {
    if (raw) {
      try {
        seedMemoryStore(JSON.parse(raw) as Seed);
      } catch {
        seedMemoryStore({});
      }
    }
    initStore();
    mount(Main);
  });
}

function Harness(): JSX.Element {
  return <View class="h-full w-full" />;
}

mountSeeded();
