/**
 * The folder field of the dialogs, and the overlay it opens. The overlay is
 * drawn by the shell at the root (above the dialogs) so it is never clipped by
 * the card it was opened from.
 */

import { Text, View, type JSX } from "nsh";
import { folders } from "../data";
import { categoryPicker } from "../state";
import { Icon } from "./Icon";

export function CategoryPicker(props: {
  value: () => string | null;
  onChange: (value: string | null) => void;
  testID?: string;
}): JSX.Element {
  const label = (): string =>
    folders().find((folder) => folder.id === props.value())?.name ?? "未分类";

  return (
    <View
      role="button"
      testID={props.testID}
      onPress={() =>
        categoryPicker.set({ value: props.value(), onPick: props.onChange })
      }
      class="flex-row items-center justify-between rounded-md border border-field-border bg-field px-3 py-2"
    >
      <Text class="text-[13.5px] text-foreground">{label()}</Text>
      <Icon name="chevronDown" size={14} tone="muted" />
    </View>
  );
}

/** The picker's floating card: a dimmed backdrop and the folders in a card. */
export function CategoryPickerOverlay(): JSX.Element {
  const pick = (value: string | null): void => {
    const picker = categoryPicker();
    categoryPicker.set(null);
    picker?.onPick(value);
  };

  return (
    <View
      testID="category-picker"
      style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}
      class="items-center justify-center p-6 pb-[calc(env(keyboard-inset-height)+24px)]"
    >
      <View
        style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}
        class="bg-black/45"
        onPress={() => categoryPicker.set(null)}
      />
      <View style={{ width: 320 }} class="rounded-xl border border-border bg-card p-2">
        <Text class="px-2 pb-1 pt-2 text-[12px] font-medium text-muted-foreground">
          归入分类
        </Text>
        <Option
          label="未分类"
          selected={categoryPicker()?.value == null}
          onPress={() => pick(null)}
        />
        {folders().map((folder) => (
          <Option
            label={folder.name}
            selected={categoryPicker()?.value === folder.id}
            onPress={() => pick(folder.id)}
          />
        ))}
      </View>
    </View>
  );
}

function Option(props: {
  label: string;
  selected: boolean;
  onPress: () => void;
}): JSX.Element {
  return (
    <View
      role="button"
      onPress={props.onPress}
      class="flex-row items-center justify-between rounded-md px-2 py-2.5 active:bg-selected"
    >
      <Text class="text-[13.5px] text-foreground">{props.label}</Text>
      <If when={props.selected}>
        <Icon name="check" size={14} tone="primary" />
      </If>
    </View>
  );
}
