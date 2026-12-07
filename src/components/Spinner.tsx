/**
 * A loading indicator: the `loaderCircle` icon turning in place, sized like
 * the 16pt toolbar icons around it. It only shows while a real async step
 * runs, so callers pair it with a disabled press target.
 */

import { View, type JSX } from "nsh";
import { Icon, type IconTone } from "./Icon";

export function Spinner(props: {
  size?: number;
  tone?: IconTone;
  testID?: string;
}): JSX.Element {
  return (
    <View
      testID={props.testID}
      accessibilityElementsHidden
      class="animate-spin"
    >
      <Icon
        name="loaderCircle"
        size={props.size ?? 16}
        tone={props.tone ?? "body"}
      />
    </View>
  );
}
