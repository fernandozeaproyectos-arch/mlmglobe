import { useEffect, useState, type ImgHTMLAttributes } from "react";
import { coverUrl } from "../../lib/public/seo";

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "onError" | "lang"> & {
  lang: string; slug: string; imagePath?: string | null;
};

/** Fetch before attaching an image source: pending media never becomes a broken
 * browser image. Bounded retries still allow an approved photo to appear later. */
export function ArticleCover({ lang, slug, imagePath, style, onLoad, ...props }: Props) {
  const [image, setImage] = useState<{ source: string; url: string } | null>(null);
  const src = coverUrl(lang, slug, imagePath ?? "recover-source-v1");
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let objectUrl: string | null = null;
    let attempt = 0;
    const load = async () => {
      try {
        const response = await fetch(`${src}${attempt ? `&retry=${attempt}` : ""}`, { signal: controller.signal });
        if (response.ok && response.status !== 204 && /^image\/(jpeg|png|webp)(?:;|$)/i.test(response.headers.get("Content-Type") ?? "")) {
          const blob = await response.blob();
          if (blob.size && !controller.signal.aborted) {
            objectUrl = URL.createObjectURL(blob);
            setImage({ source: src, url: objectUrl });
            return;
          }
        }
        if (response.status === 404) return;
      } catch { if (controller.signal.aborted) return; }
      if (controller.signal.aborted || attempt >= 10) return;
      const stagger = [...slug].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 10;
      attempt += 1;
      timer = setTimeout(load, (60 + stagger) * 1000);
    };
    void load();
    return () => {
      controller.abort();
      if (timer !== null) clearTimeout(timer);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src, slug]);
  const ready = image?.source === src ? image.url : undefined;
  return <img {...props} src={ready} data-cover-source={src} style={{ ...style, ...(!ready ? { visibility: "hidden" } : {}) }}
    onLoad={onLoad} onError={() => setImage(null)} />;
}
