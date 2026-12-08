/** Display helpers: dates, safe links, and a cheap "is this HTML" check. */

export function formatRelativeTime(value?: string | null): string {
  if (!value) return "";
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return "";

  const diff = Date.now() - timestamp;
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return `${minutes} 分钟前`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} 天前`;

  const date = new Date(timestamp);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const year = date.getFullYear();
  return year === new Date().getFullYear()
    ? `${month}-${day}`
    : `${year}-${month}-${day}`;
}

export function formatFullDate(value?: string | null): string {
  if (!value) return "";
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return "";
  const date = new Date(timestamp);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${date.getFullYear()}年${month}月${day}日 ${hours}:${minutes}`;
}

/** Only schemes the app hands to the system, as the prototype's whitelist. */
export function safeExternalUrl(value?: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol === "http:" || url.protocol === "https:" || url.protocol === "mailto:") {
      return url.toString();
    }
  } catch {
    // Not an absolute URL.
  }
  return null;
}

export function looksLikeHtml(value: string): boolean {
  return /<\/?[A-Za-z][^>]*>/u.test(value);
}

function decodeEntities(value: string): string {
  if (!value.includes("&")) return value;
  return value.replace(
    /&(#x[0-9a-fA-F]+|#\d+|[A-Za-z][A-Za-z0-9]*);/g,
    (whole, code: string) => {
      switch (code) {
        case "lt": return "<";
        case "gt": return ">";
        case "amp": return "&";
        case "quot": return '"';
        case "apos": return "'";
        case "nbsp": return " ";
      }
      if (code.startsWith("#")) {
        const hex = code[1]?.toLowerCase() === "x";
        const digits = hex ? code.slice(2) : code.slice(1);
        const point = hex ? parseInt(digits, 16) : parseInt(digits, 10);
        if (Number.isFinite(point) && point >= 0 && point <= 0x10ffff) {
          try {
            return String.fromCodePoint(point);
          } catch {
            return whole;
          }
        }
      }
      return whole;
    },
  );
}

/**
 * Feed summaries and fallback bodies are often HTML. List rows need one plain
 * line, so drop scripts/styles and tags, decode entities and collapse spaces
 * instead of showing raw markup.
 */
export function htmlToText(value?: string | null): string {
  if (!value) return "";
  return decodeEntities(
    value
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<\/(?:p|div|li|h[1-6]|blockquote|tr|section|article)>/gi, " ")
      .replace(/<[^>]*>/g, ""),
  )
    .replace(/\s+/g, " ")
    .trim();
}

/** Only absolute http(s) links can be shown in the in-app browser. */
export function safeWebUrl(value?: string | null): string | null {
  const url = safeExternalUrl(value);
  if (!url) return null;
  return /^https?:\/\//i.test(url) ? url : null;
}
