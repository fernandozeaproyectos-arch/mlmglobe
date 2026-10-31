// Deterministic JavaScript renderer: no canvas, native binaries, WASM compilation or AI.
import { decode as pngDecode, convertIndexedToRgb } from "fast-png";
import jpeg from "jpeg-js";
import { parse, type Font, type PathCommand } from "opentype.js";
import logo from "../../assets/mlm-logo-white.png.asset.json";

type Image = { width: number; height: number; data: Uint8Array };
type Point = [number, number];
const BUCKET = "media-variants";
const MAX_PIXELS = 4_000_000;

function decode(bytes: Uint8Array): Image {
  if (bytes.length > 8_000_000) throw new Error("Social source image exceeds 8 MB");
  if (bytes[0] === 0xff && bytes[1] === 0xd8)
    return jpeg.decode(bytes, { useTArray: true, maxResolutionInMP: 4, maxMemoryUsageInMB: 64 });
  if (bytes[0] !== 137 || bytes[1] !== 80)
    throw new Error("Social rendering requires a JPEG or PNG source");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(16) * view.getUint32(20) > MAX_PIXELS)
    throw new Error("Social PNG exceeds 4 megapixels");
  const image = pngDecode(bytes);
  if (image.palette) {
    image.data = convertIndexedToRgb(image);
    image.channels = image.palette[0]!.length as 3 | 4;
    image.depth = 8;
  }
  if (image.depth !== 8 || image.width * image.height > MAX_PIXELS)
    throw new Error("Unsupported social PNG dimensions/depth");
  const data = new Uint8Array(image.width * image.height * 4);
  for (let i = 0; i < image.width * image.height; i++) {
    const source = i * image.channels,
      dest = i * 4;
    data[dest] = image.data[source]!;
    data[dest + 1] = image.channels < 3 ? image.data[source]! : image.data[source + 1]!;
    data[dest + 2] = image.channels < 3 ? image.data[source]! : image.data[source + 2]!;
    data[dest + 3] =
      image.channels === 2 || image.channels === 4 ? image.data[source + image.channels - 1]! : 255;
  }
  return { width: image.width, height: image.height, data };
}

export function wrapTitle(title: string, maxChars: number, maxLines = 5) {
  const lines: string[] = [];
  let current = "";
  for (const word of title.split(/\s+/).filter(Boolean)) {
    if (current && `${current} ${word}`.length > maxChars) {
      lines.push(current);
      current = word;
    } else current = current ? `${current} ${word}` : word;
  }
  if (current) lines.push(current);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] += "…";
  }
  return lines;
}

// Flatten glyph contours, then fill with a nonzero winding scanline (keeps letter counters transparent).
function contours(commands: PathCommand[]): Point[][] {
  const all: Point[][] = [];
  let line: Point[] = [];
  let last: Point = [0, 0];
  for (const c of commands) {
    if (c.type === "M") {
      line = [[c.x, c.y]];
      all.push(line);
      last = [c.x, c.y];
    } else if (c.type === "L") {
      last = [c.x, c.y];
      line.push(last);
    } else if (c.type === "Q" || c.type === "C") {
      const [x, y] = last;
      for (let step = 1; step <= 12; step++) {
        const t = step / 12,
          u = 1 - t;
        line.push(
          c.type === "Q"
            ? [
                u * u * x + 2 * u * t * c.x1 + t * t * c.x,
                u * u * y + 2 * u * t * c.y1 + t * t * c.y,
              ]
            : [
                u * u * u * x + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t * t * t * c.x,
                u * u * u * y + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t * t * t * c.y,
              ],
        );
      }
      last = [c.x, c.y];
    }
  }
  return all;
}
function text(image: Image, font: Font, value: string, x: number, y: number, size: number) {
  const paths = contours(font.getPath(value, x, y, size).commands);
  const points = paths.flat();
  if (!points.length) return;
  const top = Math.max(0, Math.floor(Math.min(...points.map((p) => p[1]))));
  const bottom = Math.min(image.height - 1, Math.ceil(Math.max(...points.map((p) => p[1]))));
  for (let yy = top; yy <= bottom; yy++) {
    const hits: { x: number; direction: number }[] = [];
    const scan = yy + 0.5;
    for (const path of paths)
      for (let i = 0; i < path.length; i++) {
        const a = path[i]!,
          b = path[(i + 1) % path.length]!;
        if ((a[1] <= scan && b[1] > scan) || (b[1] <= scan && a[1] > scan))
          hits.push({
            x: a[0] + ((scan - a[1]) * (b[0] - a[0])) / (b[1] - a[1]),
            direction: b[1] > a[1] ? 1 : -1,
          });
      }
    hits.sort((a, b) => a.x - b.x);
    let winding = 0;
    for (let i = 0; i + 1 < hits.length; i++) {
      winding += hits[i]!.direction;
      if (!winding) continue;
      for (
        let xx = Math.max(0, Math.ceil(hits[i]!.x));
        xx < Math.min(image.width, hits[i + 1]!.x);
        xx++
      ) {
        const p = (yy * image.width + xx) * 4;
        image.data[p] = image.data[p + 1] = image.data[p + 2] = 255;
      }
    }
  }
}

export function renderSocial(
  photo: Image,
  mark: Image,
  font: Font,
  W: number,
  H: number,
  title: string,
) {
  const image: Image = { width: W, height: H, data: new Uint8Array(W * H * 4) };
  const scale = Math.max(W / photo.width, H / photo.height);
  const left = (photo.width - W / scale) / 2,
    top = (photo.height - H / scale) / 2;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const src =
        (Math.min(photo.height - 1, Math.floor(top + y / scale)) * photo.width +
          Math.min(photo.width - 1, Math.floor(left + x / scale))) *
        4;
      const dst = (y * W + x) * 4;
      const dark = y > H * 0.45 ? ((y - H * 0.45) / (H * 0.55)) * 0.85 : 0;
      const blue = y < 260 ? (1 - y / 260) * 0.85 : 0;
      for (let c = 0; c < 3; c++)
        image.data[dst + c] =
          photo.data[src + c]! * (1 - dark) * (1 - blue) + [3, 57, 106][c]! * blue;
      image.data[dst + 3] = 255;
    }
  const logoH = Math.round((300 * mark.height) / mark.width),
    logoY = H > 1500 ? 160 : 60;
  for (let y = 0; y < logoH; y++)
    for (let x = 0; x < 300; x++) {
      const src =
        (Math.min(mark.height - 1, Math.floor((y * mark.height) / logoH)) * mark.width +
          Math.floor((x * mark.width) / 300)) *
        4;
      const dst = ((y + logoY) * W + x + 70) * 4,
        alpha = mark.data[src + 3]! / 255;
      for (let c = 0; c < 3; c++)
        image.data[dst + c] = image.data[dst + c]! * (1 - alpha) + mark.data[src + c]! * alpha;
    }
  const lines: string[] = [];
  let current = "";
  for (const word of title.split(/\s+/).filter(Boolean)) {
    const candidate = current ? `${current} ${word}` : word;
    if (current && font.getAdvanceWidth(candidate, 60) > W - 140) {
      lines.push(current);
      current = word;
    } else current = candidate;
  }
  if (current) lines.push(current);
  if (lines.length > 5) {
    lines.length = 5;
    lines[4] += "…";
  }
  const bottom = H - (H > 1500 ? 260 : 140);
  lines.forEach((line, i) => text(image, font, line, 70, bottom - (lines.length - 1 - i) * 74, 60));
  for (let y = bottom + 40; y < bottom + 48; y++)
    for (let x = 70; x < 190; x++) {
      const i = (y * W + x) * 4;
      image.data[i] = 134;
      image.data[i + 1] = 31;
      image.data[i + 2] = 53;
    }
  return jpeg.encode(image, 88).data;
}

/** Upload both real JPEG designs; never approve guessed or nonexistent fallback paths. */
export async function composeSocialImages(
  db: any,
  pkgId: string,
  photoPath: string,
  title: string,
  site: string,
) {
  const bucket = db.storage.from(BUCKET);
  const done: string[] = [];
  try {
    let photo: Image;
    if (photoPath === "@neutral") {
      // Owned brand background when an article has no decodable, rights-confirmed original.
      const data = new Uint8Array(4 * 4 * 4);
      for (let i = 0; i < data.length; i += 4) {
        data[i] = 3;
        data[i + 1] = 57;
        data[i + 2] = 106;
        data[i + 3] = 255;
      }
      photo = { width: 4, height: 4, data };
    } else {
      const original = photoPath.startsWith("original:");
      const dl = await (original ? db.storage.from("media-originals") : bucket).download(
        original ? photoPath.slice(9) : photoPath,
      );
      if (dl.error || !dl.data)
        throw new Error(dl.error?.message ?? "Social cover download failed");
      photo = decode(new Uint8Array(await dl.data.arrayBuffer()));
    }
    const [logoResponse, fontResponse] = await Promise.all([
      fetch(new URL(logo.url, site), { signal: AbortSignal.timeout(15000) }),
      fetch(new URL("/fonts/roboto-latin-700.woff", site), { signal: AbortSignal.timeout(15000) }),
    ]);
    if (!logoResponse.ok || !fontResponse.ok)
      throw new Error(
        `Social assets unavailable: logo ${logoResponse.status}, font ${fontResponse.status}`,
      );
    const mark = decode(new Uint8Array(await logoResponse.arrayBuffer()));
    const font = parse(await fontResponse.arrayBuffer());
    // Latin headlines need no GSUB shaping; Roboto includes lookups unsupported by opentype.js.
    delete font.tables["gsub"];
    for (const [key, w, h] of [
      ["feed", 1080, 1350],
      ["story", 1080, 1920],
    ] as const) {
      const path = `social/${pkgId}/${key}.jpg`;
      const upload = await bucket.upload(path, renderSocial(photo, mark, font, w, h, title), {
        contentType: "image/jpeg",
        upsert: true,
      });
      if (upload.error) throw new Error(upload.error.message);
      done.push(path);
    }
    return { feed_path: done[0]!, story_path: done[1]! };
  } catch (e) {
    if (done.length) await bucket.remove(done);
    throw e;
  }
}
