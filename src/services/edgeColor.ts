export interface EdgeColor { r: number; g: number; b: number; }

const ALPHA_MIN = 8;
const WHITE: EdgeColor = { r: 255, g: 255, b: 255 };

/**
 * Average of the opaque border pixels of an RGBA buffer (row-major, width*height*4).
 * Falls back to white when the border is fully transparent or the image is empty.
 */
export function sampleEdgeColor(
  rgba: Buffer | Uint8Array,
  width: number,
  height: number,
): EdgeColor {
  if (width < 1 || height < 1) return WHITE;

  let sr = 0, sg = 0, sb = 0, n = 0;
  const at = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    if (rgba[i + 3] >= ALPHA_MIN) { sr += rgba[i]; sg += rgba[i + 1]; sb += rgba[i + 2]; n++; }
  };

  for (let x = 0; x < width; x++) { at(x, 0); at(x, height - 1); }
  for (let y = 1; y < height - 1; y++) { at(0, y); at(width - 1, y); }

  if (n === 0) return WHITE;
  return { r: Math.round(sr / n), g: Math.round(sg / n), b: Math.round(sb / n) };
}

/**
 * Average RGB of the artwork's opaque pixels on its OUTER silhouette: an opaque
 * pixel (alpha ≥ 200) that borders the background, or sits on the image edge.
 * "Background" = every non-solid pixel (alpha < 200) reachable from the image
 * border, found by flood fill — so a soft edge of any width (upscaled artwork
 * has a multi-pixel alpha ramp) still counts, while holes inside the artwork
 * do not. For a transparent-background subject this yields the subject's edge
 * colour (never white); for a fully-opaque image it reduces to the outer border
 * average. Falls back to white when there are no opaque pixels.
 * Used for the bleed band (and the geometric body fill).
 */
export function sampleArtworkEdgeColor(
  rgba: Buffer | Uint8Array,
  width: number,
  height: number,
): EdgeColor {
  if (width < 1 || height < 1) return WHITE;
  const OPAQUE = 200;
  const total = width * height;
  const solid = (p: number) => rgba[p * 4 + 3] >= OPAQUE;

  // Flood-fill the background from every non-solid border pixel.
  // Each pixel is pushed at most once, so a fixed typed stack suffices (print
  // images reach ~4000² px; a plain array would balloon).
  const outside = new Uint8Array(total);
  const stack = new Int32Array(total);
  let top = 0;
  const seed = (p: number) => { if (!outside[p] && !solid(p)) { outside[p] = 1; stack[top++] = p; } };
  for (let x = 0; x < width; x++) { seed(x); seed((height - 1) * width + x); }
  for (let y = 0; y < height; y++) { seed(y * width); seed(y * width + width - 1); }
  while (top > 0) {
    const p = stack[--top];
    const x = p % width;
    if (x > 0) seed(p - 1);
    if (x < width - 1) seed(p + 1);
    if (p >= width) seed(p - width);
    if (p < total - width) seed(p + width);
  }

  let sr = 0, sg = 0, sb = 0, n = 0;
  for (let p = 0; p < total; p++) {
    if (!solid(p)) continue;
    const x = p % width, y = (p - x) / width;
    const onEdge = x === 0 || y === 0 || x === width - 1 || y === height - 1;
    const touchesOutside =
      (x > 0 && outside[p - 1] === 1) ||
      (x < width - 1 && outside[p + 1] === 1) ||
      (y > 0 && outside[p - width] === 1) ||
      (y < height - 1 && outside[p + width] === 1);
    if (onEdge || touchesOutside) { const i = p * 4; sr += rgba[i]; sg += rgba[i + 1]; sb += rgba[i + 2]; n++; }
  }
  if (n === 0) return WHITE;
  return { r: Math.round(sr / n), g: Math.round(sg / n), b: Math.round(sb / n) };
}
