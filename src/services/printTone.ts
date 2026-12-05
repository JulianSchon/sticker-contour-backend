import sharp from 'sharp';
import type { EdgeColor } from './edgeColor';

/**
 * Print tone compensation for the shop's Roland XR-640 / VersaWorks 7.
 *
 * Even with Perceptual rendering, the printer turns every RGB value ≤ ~64 into
 * solid black, so dark artwork prints murky. A test print (2026-12-05) picked
 * curve "E": midtone gamma 0.70 plus a shadow lift of 0.08, which maps black to
 * 20 and leaves white at 255. Applied only to what goes into the print PDF —
 * the on-screen preview and the contour tracing see the original image.
 *
 * Tunable on Railway without a deploy: PRINT_GAMMA, PRINT_SHADOW_LIFT, and
 * PRINT_TONE=off to disable.
 */

export interface ToneConfig {
  enabled: boolean;
  gamma: number;
  lift: number;
}

const DEFAULT_GAMMA = 0.7;
const DEFAULT_LIFT = 0.08;

function parseInRange(v: string | undefined, min: number, max: number, fallback: number): number {
  const n = v === undefined || v.trim() === '' ? NaN : Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
}

export function readToneConfig(env: Record<string, string | undefined> = process.env): ToneConfig {
  return {
    enabled: (env.PRINT_TONE ?? '').toLowerCase() !== 'off',
    gamma: parseInRange(env.PRINT_GAMMA, 0.3, 2, DEFAULT_GAMMA),
    lift: parseInRange(env.PRINT_SHADOW_LIFT, 0, 0.3, DEFAULT_LIFT),
  };
}

/** 256-entry lookup: out = v^gamma, then add lift·(1−out)³ (fades to 0 at white). */
export function buildToneLut(gamma: number, lift: number): Uint8Array {
  const lut = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    const g = Math.pow(i / 255, gamma);
    const out = g + lift * Math.pow(1 - g, 3);
    lut[i] = Math.round(Math.min(1, Math.max(0, out)) * 255);
  }
  return lut;
}

export function compensateColor(c: EdgeColor, cfg: ToneConfig = readToneConfig()): EdgeColor {
  if (!cfg.enabled) return c;
  const lut = buildToneLut(cfg.gamma, cfg.lift);
  return { r: lut[c.r], g: lut[c.g], b: lut[c.b] };
}

/** Apply the tone curve to a PNG's RGB channels; alpha (and so the cut shape) is untouched. */
export async function compensatePng(png: Buffer, cfg: ToneConfig = readToneConfig()): Promise<Buffer> {
  if (!cfg.enabled) return png;
  const lut = buildToneLut(cfg.gamma, cfg.lift);
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const out = Buffer.from(data); // copy — never mutate sharp's buffer
  for (let p = 0; p < out.length; p += 4) {
    out[p] = lut[out[p]];
    out[p + 1] = lut[out[p + 1]];
    out[p + 2] = lut[out[p + 2]];
  }
  return sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
}
