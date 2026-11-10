/** Detect flat/linear backgrounds in legacy raster covers; this never generates or substitutes an image. */
export function simpleBackground(data: ArrayLike<number>, width: number, height: number, channels: number) {
  let total = 0, textured = 0, count = 0;
  const value = (x: number, y: number, channel: number) => Number(data[(y * width + x) * channels + Math.min(channel, channels - 1)] ?? 0);
  const dx = Math.max(1, Math.floor(width / 48)), dy = Math.max(1, Math.floor(height / 48));
  for (let y = dy; y < height - dy; y += dy) for (let x = dx; x < width - dx; x += dx) {
    let curvature = 0;
    for (let c = 0; c < Math.min(channels, 3); c++) {
      const center = value(x,y,c);
      curvature += Math.abs(value(x-dx,y,c)-2*center+value(x+dx,y,c)) + Math.abs(value(x,y-dy,c)-2*center+value(x,y+dy,c));
    }
    curvature /= Math.min(channels,3);
    total += curvature; if(curvature>20) textured++; count++;
  }
  return count > 0 && total / count < 6 && textured / count < 0.04;
}
