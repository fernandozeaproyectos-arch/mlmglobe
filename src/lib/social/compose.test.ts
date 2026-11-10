import { describe, expect, it, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { encode as png } from "fast-png";
import jpeg from "jpeg-js";
import { composeSocialImages } from "./compose.server";

const font = readFileSync("public/fonts/roboto-latin-700.woff");
const pixels = new Uint8Array(16 * 16 * 4).fill(200);
for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
const source = png({ width: 16, height: 16, channels: 4, data: pixels });
afterEach(() => vi.unstubAllGlobals());
it("renders real, distinct JPEG post and Story with no browser or WASM", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async (url) =>
        new Response(new Uint8Array(String(url).includes(".woff") ? font : source).buffer),
    ),
  );
  const images: Record<string, Uint8Array> = {};
  const upload = vi.fn(async (path, bytes) => {
    images[path] = bytes;
    return { error: null };
  });
  const db = {
    storage: {
      from: () => ({
        download: async () => ({ data: new Blob([new Uint8Array(source).buffer]) }),
        upload,
        remove: vi.fn(),
      }),
    },
  };
  const paths = await composeSocialImages(
    db,
    "p1",
    "news.jpg",
    "Company appoints a new president",
    "https://example.com",
  );
  expect(paths).toEqual({ feed_path: "social/p1/photo-v2/feed.jpg", story_path: "social/p1/photo-v2/story.jpg" });
  expect(upload).toHaveBeenCalledTimes(2);
  const post = jpeg.decode(images[paths.feed_path]!);
  const story = jpeg.decode(images[paths.story_path]!);
  expect([post.width, post.height]).toEqual([1080, 1350]);
  expect([story.width, story.height]).toEqual([1080, 1920]);
  let white = 0;
  for (let y = 800; y < 1210; y++)
    for (let x = 70; x < 1010; x++) {
      const p = (y * 1080 + x) * 4;
      if (post.data[p]! > 245 && post.data[p + 1]! > 245 && post.data[p + 2]! > 245) white++;
    }
  expect(white).toBeGreaterThan(500); // rasterized title, not just a plain cover
}, 20000);
it("removes the first image if the second upload fails, and surfaces the error", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async (url) =>
        new Response(new Uint8Array(String(url).includes(".woff") ? font : source).buffer),
    ),
  );
  const remove = vi.fn();
  let uploads = 0;
  const db = {
    storage: {
      from: () => ({
        download: async () => ({ data: new Blob([new Uint8Array(source).buffer]) }),
        upload: async () => ({ error: ++uploads === 2 ? { message: "storage down" } : null }),
        remove,
      }),
    },
  };
  await expect(
    composeSocialImages(db, "p2", "news.jpg", "Company launches a product", "https://example.com"),
  ).rejects.toThrow("storage down");
  expect(remove).toHaveBeenCalledWith(["social/p2/photo-v2/feed.jpg"]);
}, 20000);
it("does not disguise missing image assets as a successful design", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("missing", { status: 404 })),
  );
  const upload = vi.fn();
  const db = {
    storage: {
      from: () => ({
        download: async () => ({ data: new Blob([new Uint8Array(source).buffer]) }),
        upload,
      }),
    },
  };
  await expect(
    composeSocialImages(db, "p", "news.jpg", "Title", "https://example.com"),
  ).rejects.toThrow("Social assets unavailable");
  expect(upload).not.toHaveBeenCalled();
});

it.each(["@neutral", "", "social/a1b2c3d4-0000-4000-8000-000000000202.jpg"])("rejects empty or generic cover %s before uploading", async (path) => {
  const upload = vi.fn();
  await expect(composeSocialImages({ storage: { from: () => ({ upload }) } }, "p", path, "Title", "https://example.com")).rejects.toThrow("article photograph");
  expect(upload).not.toHaveBeenCalled();
});
