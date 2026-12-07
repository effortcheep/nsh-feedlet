/**
 * The prototype's `.reader-prose` typography, expressed as `TextView` part
 * styles. Numbers are derived from the chosen base size, as the CSS used `em`.
 */

import { colorScheme, token } from "nsh";
import type { ReaderFontSize } from "../state";

const BASE_SIZE: Record<ReaderFontSize, number> = { sm: 15, base: 16.5, lg: 18.5 };

export function proseBaseSize(size: ReaderFontSize): number {
  return BASE_SIZE[size];
}

export function proseClasses(): Record<string, string> {
  return {
    root: "text-prose",
    heading: "font-semibold text-foreground",
    strong: "font-semibold text-foreground",
    link: "text-primary",
    code: "font-mono",
  };
}

export function proseStyles(
  size: ReaderFontSize,
): Record<string, Record<string, unknown>> {
  const base = BASE_SIZE[size];
  // Read the appearance so a light/dark switch re-evaluates these colors.
  colorScheme();
  const border = token("border") as string;
  const foreground = token("foreground") as string;
  const muted = token("muted-foreground") as string;
  const quote = token("quote") as string;
  const code = token("code") as string;
  const prose = token("prose") as string;
  const primary = token("primary") as string;
  // System monospace: code is set in the platform's own fixed-width face
  // (SF Mono on iOS, Roboto Mono on Android), never a bundled font.
  const mono = "monospace";

  return {
    root: {
      fontSize: base,
      lineHeight: base * 1.85,
      color: prose,
    },
    paragraph: { marginTop: base * 1.25, marginBottom: base * 1.25 },
    list: { marginTop: base, marginBottom: base * 1.25 },
    // Item text carries the paragraph margins; cancel one of the two and keep
    // the prototype's 0.4em item gap.
    listItem: { marginTop: -base * 0.85, marginBottom: -base * 0.85 },
    // TextView gives an item's text the paragraph margins; cancel the first
    // one so the marker sits beside the first line, as the prototype's does.
    listItemContent: { marginTop: 0 },
    listMarker: { color: muted, marginTop: base * 1.25 },
    heading1: {
      fontSize: base * 1.75,
      lineHeight: base * 1.75 * 1.35,
      letterSpacing: -0.015 * base * 1.75,
      marginTop: base * 2,
      marginBottom: base * 0.8,
      color: foreground,
    },
    heading2: {
      fontSize: base * 1.375,
      lineHeight: base * 1.375 * 1.35,
      letterSpacing: -0.015 * base * 1.375,
      marginTop: base * 2,
      marginBottom: base * 0.75,
      paddingBottom: base * 0.4,
      borderBottomWidth: 1,
      borderBottomColor: border,
      color: foreground,
    },
    heading3: {
      fontSize: base * 1.15,
      lineHeight: base * 1.15 * 1.35,
      letterSpacing: -0.015 * base * 1.15,
      marginTop: base * 1.65,
      marginBottom: base * 0.6,
      color: foreground,
    },
    heading4: {
      fontSize: base,
      lineHeight: base * 1.35,
      letterSpacing: -0.015 * base,
      marginTop: base * 1.33,
      marginBottom: base * 0.66,
      color: foreground,
    },



    blockquote: {
      marginTop: base * 1.75,
      marginBottom: base * 1.75,
      paddingTop: base * 1.1,
      paddingBottom: base * 1.1,
      paddingLeft: base * 1.25,
      paddingRight: base * 1.25,
      borderTopWidth: 1,
      borderBottomWidth: 1,
      borderTopColor: border,
      borderBottomColor: border,
      backgroundColor: quote,
      color: token("body") as string,
      fontStyle: "italic",
    },
    link: {
      color: primary,
      textDecorationLine: "underline",
      textDecorationColor: primary,
    },
    code: {
      fontFamily: mono,
      fontSize: base * 0.87,
      // Padding on an inline code fragment makes a visible empty box at the
      // end of a wrapped line; keep the tint without padding instead.
      backgroundColor: code,
      color: foreground,
    },
    codeBlock: {
      marginTop: base * 1.5,
      marginBottom: base * 1.5,
      paddingTop: 17.6,
      paddingBottom: 17.6,
      paddingLeft: 20,
      paddingRight: 20,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: border,
      backgroundColor: quote,
    },
    codeBlockCode: {
      fontFamily: mono,
      fontSize: 13.44,
      lineHeight: 13.44 * 1.65,
      color: foreground,
    },
    rule: {
      marginTop: base * 2.25,
      marginBottom: base * 2.25,
      borderTopWidth: 1,
      borderTopColor: border,
    },
    image: {
      borderRadius: 6,
      marginTop: base * 1.5,
      marginBottom: base * 1.5,
    },
    table: { marginTop: base * 1.5, marginBottom: base * 1.5, fontSize: base * 0.9 },
    tableCell: {
      paddingTop: base * 0.65,
      paddingBottom: base * 0.65,
      paddingLeft: base * 0.85,
      paddingRight: base * 0.85,
      borderBottomWidth: 1,
      borderBottomColor: border,
    },
    tableHeaderCell: {
      fontWeight: "600",
      backgroundColor: quote,
      color: foreground,
      borderBottomColor: border,
    },
    tableGrid: { borderColor: border },
    tableRow: { borderBottomColor: border },
  };
}
