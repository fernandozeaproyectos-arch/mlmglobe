import { useEffect, useRef, useState, type ImgHTMLAttributes } from "react";
import { coverUrl } from "../../lib/public/seo";

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "onError" | "lang"> & {
  lang: string; slug: string; imagePath?: string | null;
};

/** Request a cover even when no image is assigned yet. Retry temporary recovery
 * responses, with bounded staggered delays so a page cannot flood the worker.
 */
export function ArticleCover({ lang, slug, imagePath, style, onLoad, ...props }: Props) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const src = coverUrl(lang, slug, imagePath ?? "recover-source-v1");
  useEffect(() => {
    setAttempt(0); setFailed(false);
    return () => { if (timer.current !== null) { clearTimeout(timer.current); timer.current = null; } };
  }, [src]);
  return <img {...props} src={`${src}${attempt ? `&retry=${attempt}` : ""}`} style={{ ...style, ...(failed ? { visibility: "hidden" } : {}) }}
    onLoad={(event) => { setFailed(false); onLoad?.(event); }}
    onError={() => {
      setFailed(true);
      if (attempt >= 10 || timer.current !== null) return;
      const stagger = [...slug].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 10;
      timer.current = setTimeout(() => { timer.current = null; setAttempt((value) => value + 1); }, (Math.min(60, 15 * (attempt + 1)) + stagger) * 1000);
    }} />;
}
