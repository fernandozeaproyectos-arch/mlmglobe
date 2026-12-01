/* eslint-disable @typescript-eslint/no-explicit-any */
/** Cover metadata comes from the actual article page, never a stock search or a guessed filename. */
import { titleMatches } from "./evidence";
export type SourceCover = { url: string; page: string; credit: string };
const decode = (s: string) => s.replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#(x[0-9a-f]+|[0-9]+);/gi, (entity, code) => {
  const value = code[0].toLowerCase() === "x" ? parseInt(code.slice(1), 16) : Number(code);
  return value > 0 && value <= 0x10ffff ? String.fromCodePoint(value) : entity;
});
export function sourceCoverCandidates(html: string, page: string, publication: string, headline?: string, exactStructuredOnly = false): SourceCover[] {
  const urls: string[] = [];
  const add = (raw: unknown) => {
    if (typeof raw !== "string") return;
    try {
      const url = new URL(decode(raw), page);
      if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) return;
      if (/logo|placeholder|default[-_](?:og|image|cover)|favicon|avatar|gradient/i.test(url.pathname)) return;
      if (!urls.includes(url.href)) urls.push(url.href);
    } catch { /* invalid metadata is not a cover */ }
  };
  // Prefer article-scoped structured data to a site's generic social sharing image.
  for (const script of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const visit = (value: any) => {
        if (Array.isArray(value)) { value.forEach(visit); return; }
        if (!value || typeof value !== "object") return;
        const types = [value['@type']].flat();
        if (types.some((type) => /^(NewsArticle|Article|BlogPosting|ReportageNewsArticle)$/.test(type))) {
          const identity = value.url ?? (typeof value.mainEntityOfPage === "string" ? value.mainEntityOfPage : value.mainEntityOfPage?.['@id']);
          let samePage = false;
          try { const clean = (url: string) => new URL(url, page).href.replace(/^https:\/\/www\./, "https://").replace(/[?#].*$/, "").replace(/\/$/, ""); samePage = !!identity && clean(identity) === clean(page); } catch { /* not an article identity */ }
          if (!samePage && (exactStructuredOnly || !(headline && titleMatches(value.headline ?? value.name, headline)))) return;
          for (const image of [value.image].flat()) {
            add(typeof image === "string" ? image : image?.url ?? image?.contentUrl);
          }
        }
        if (value['@graph']) visit(value['@graph']);
      };
      visit(JSON.parse(script[1]!));
    } catch { /* malformed JSON-LD does not justify an invented image */ }
  }
  if (exactStructuredOnly) return urls.slice(0, 8).map((url) => ({ url, page, credit: publication }));
  for (const tag of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attributes = Object.fromEntries([...tag[0].matchAll(/([\w:-]+)\s*=\s*(["'])([\s\S]*?)\2/g)].map((m) => [m[1]!.toLowerCase(), m[3]!]));
    if (/^(og:image(?::secure_url)?|twitter:image(?::src)?)$/i.test(attributes['property'] ?? attributes['name'] ?? "")) add(attributes['content']);
  }
  // Some publishers expose the real lead photograph only in article markup.
  const articleHtml = /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(html)?.[1];
  if (articleHtml) {
    const figure = /<figure\b[^>]*>([\s\S]*?)<\/figure>/i.exec(articleHtml)?.[1];
    const image = /<img\b[^>]*class=["'][^"']*(?:wp-post-image|featured|hero)[^"']*["'][^>]*>/i.exec(articleHtml)?.[0]
      ?? (figure ? /<img\b[^>]*>/i.exec(figure)?.[0] : undefined);
    if (image) {
      const attributes = Object.fromEntries([...image.matchAll(/([\w:-]+)\s*=\s*(["'])([\s\S]*?)\2/g)].map((m)=>[m[1]!.toLowerCase(),m[3]!]));
      // Lazy-loading plugins often leave a spacer in src and the real photo in these attributes.
      add(attributes['data-original']);
      add(attributes['data-lazy-src']);
      add(attributes['data-src']);
      const srcset = attributes['data-srcset'] ?? attributes['srcset'];
      if (srcset) {
        const sizes = srcset.split(',').map((entry) => entry.trim().split(/\s+/))
          .sort((a,b) => parseFloat(b[1] ?? '0') - parseFloat(a[1] ?? '0'));
        for (const entry of sizes) add(entry[0]);
      }
      add(attributes['src']);
    }
  }
  return urls.slice(0, 8).map((url) => ({ url, page, credit: publication }));
}

/** Read dimensions without canvas/native dependencies or decompression. */
export function sourceImageDimensions(b: Uint8Array): { width: number; height: number; mime: string } {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length >= 24 && b[0] === 137 && b[1] === 80 && b[2] === 78 && b[3] === 71)
    return { width: v.getUint32(16), height: v.getUint32(20), mime: "image/png" };
  if (b[0] === 255 && b[1] === 216) {
    let p = 2;
    while (p + 9 < b.length) {
      if (b[p] !== 255) break;
      const marker = b[p + 1]!;
      if (marker === 255) { p++; continue; }
      if (marker === 217 || marker === 218) break;
      const length = v.getUint16(p + 2);
      if (length < 2 || p + 2 + length > b.length) break;
      if ([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker))
        return { width: v.getUint16(p + 7), height: v.getUint16(p + 5), mime: "image/jpeg" };
      p += 2 + length;
    }
  }
  if (b.length >= 30 && String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") {
    const type = String.fromCharCode(...b.slice(12, 16));
    if (type === "VP8X") return { width: 1 + b[24]! + (b[25]! << 8) + (b[26]! << 16), height: 1 + b[27]! + (b[28]! << 8) + (b[29]! << 16), mime: "image/webp" };
    if (type === "VP8 " && b[23] === 157 && b[24] === 1 && b[25] === 42) return { width: v.getUint16(26, true) & 0x3fff, height: v.getUint16(28, true) & 0x3fff, mime: "image/webp" };
    if (type === "VP8L" && b[20] === 47) return { width: 1 + (((b[22]! & 63) << 8) | b[21]!), height: 1 + (((b[24]! & 15) << 10) | (b[23]! << 2) | (b[22]! >> 6)), mime: "image/webp" };
  }
  throw new Error("The source cover must be a readable JPEG, PNG or WebP photograph");
}
