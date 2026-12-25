/**
 * Lucide icons as bundled SVGs (lucide-static v1.88.0, ISC): the same 24×24
 * grid, stroke width 2, round caps and joins as before, but drawn by the
 * image pipeline instead of a canvas. The SVGs keep `stroke="currentColor"`,
 * so `tintColor` recolors them from the theme token (and the appearance) at
 * render time.
 */

import { colorScheme, Image, token } from "nsh";
import type { ImageAsset } from "nsh/types";

import arrowLeft from "../../assets/icons/arrow-left.svg";
import bookMarked from "../../assets/icons/book-marked.svg";
import bookOpen from "../../assets/icons/book-open.svg";
import check from "../../assets/icons/check.svg";
import checkCheck from "../../assets/icons/check-check.svg";
import chevronDown from "../../assets/icons/chevron-down.svg";
import chevronLeft from "../../assets/icons/chevron-left.svg";
import chevronRight from "../../assets/icons/chevron-right.svg";
import circle from "../../assets/icons/circle.svg";
import circleCheck from "../../assets/icons/circle-check.svg";
import cloudDownload from "../../assets/icons/cloud-download.svg";
import cloudOff from "../../assets/icons/cloud-off.svg";
import externalLink from "../../assets/icons/external-link.svg";
import fileText from "../../assets/icons/file-text.svg";
import folder from "../../assets/icons/folder.svg";
import folderPlus from "../../assets/icons/folder-plus.svg";
import inbox from "../../assets/icons/inbox.svg";
import loaderCircle from "../../assets/icons/loader-circle.svg";
import maximize2 from "../../assets/icons/maximize-2.svg";
import menu from "../../assets/icons/menu.svg";
import minimize2 from "../../assets/icons/minimize-2.svg";
import moon from "../../assets/icons/moon.svg";
import pencil from "../../assets/icons/pencil.svg";
import plus from "../../assets/icons/plus.svg";
import refreshCw from "../../assets/icons/refresh-cw.svg";
import rss from "../../assets/icons/rss.svg";
import search from "../../assets/icons/search.svg";
import settings2 from "../../assets/icons/settings-2.svg";
import star from "../../assets/icons/star.svg";
import starFilled from "../../assets/icons/star-filled.svg";
import sun from "../../assets/icons/sun.svg";
import trash2 from "../../assets/icons/trash-2.svg";
import typeIcon from "../../assets/icons/type.svg";
import wifiOff from "../../assets/icons/wifi-off.svg";
import x from "../../assets/icons/x.svg";

const ICONS = {
  arrowLeft,
  bookMarked,
  bookOpen,
  check,
  checkCheck,
  chevronDown,
  chevronLeft,
  chevronRight,
  circle,
  circleCheck,
  cloudDownload,
  cloudOff,
  externalLink,
  fileText,
  folder,
  folderPlus,
  inbox,
  loaderCircle,
  maximize2,
  menu,
  minimize2,
  moon,
  pencil,
  plus,
  refreshCw,
  rss,
  search,
  settings2,
  star,
  sun,
  trash2,
  type: typeIcon,
  wifiOff,
  x,
} satisfies Record<string, ImageAsset>;

export type IconName = keyof typeof ICONS;

export type IconTone =
  | "foreground"
  | "body"
  | "muted"
  | "faint"
  | "primary"
  | "star"
  | "danger"
  | "onPrimary"
  | "sidebar"
  | "sidebarAccent";

const TONE_TOKENS = {
  foreground: "foreground",
  body: "body",
  muted: "muted-foreground",
  faint: "faint",
  primary: "primary",
  star: "star",
  danger: "danger",
  onPrimary: "primary-foreground",
  sidebar: "sidebar-foreground",
  sidebarAccent: "sidebar-accent-foreground",
} as const;

/** The color of a tone now: reads the appearance and the theme token. */
function toneColor(tone: IconTone): string {
  colorScheme();
  return token(TONE_TOKENS[tone]) as string;
}

export function Icon(props: {
  name: IconName;
  size?: number;
  tone?: IconTone;
  /** A literal color (only for the map-free call sites). */
  color?: string;
  /** Fills the shape with the stroke color (a filled star). */
  filled?: boolean;
  /** Kept for the callers: the bundled SVGs carry stroke width 2. */
  strokeWidth?: number;
  testID?: string;
}) {
  return (
    <Image
      testID={props.testID}
      // Read `props.name`, `props.filled` and `props.size` inside JSX
      // expressions so reactive props (e.g. collapsed chevron, theme icon)
      // update the native image view instead of staying frozen at mount time.
      src={
        props.filled && props.name === "star" ? starFilled : ICONS[props.name]
      }
      style={{
        width: props.size ?? 16,
        height: props.size ?? 16,
        // Read the token here, inside the style expression, so a theme switch
        // repaints every icon: a value computed in the component body is set once.
        tintColor: props.color ?? toneColor(props.tone ?? "muted"),
      }}
    />
  );
}
