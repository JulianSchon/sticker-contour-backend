import type { StickerTemplate } from './index';
import { BLEED_MM, SHEET_GAP_MM, OUTER_MM, roundedRectPath } from './parametric';

/** Space between the two printed circles (mm). */
const PAIR_GAP_MM = 2;
/** Corner radius of the sheet perf cut (mm). */
const SHEET_CORNER_MM = 3;

export interface CirclePairDef {
  id: string;
  name: string;
  /** Diameter of each sticker's cut line (the finished sticker). */
  cutDiameterMm: number;
}

const round3 = (v: number): number => Math.round(v * 1000) / 1000;
const fmt = (v: number): string => String(round3(v));

/** SVG circle as two half arcs, starting at the leftmost point. */
export function circlePath(cx: number, cy: number, r: number): string {
  const a = `A${fmt(r)},${fmt(r)} 0 1 0`;
  return `M${fmt(cx - r)},${fmt(cy)} ${a} ${fmt(cx + r)},${fmt(cy)} ${a} ${fmt(cx - r)},${fmt(cy)} Z`;
}

/**
 * Two round stickers side by side on one perf-cut sheet — the round sibling of
 * the Peltor pair (same pair modes in the editor). Layout matches the parametric
 * templates: print extends BLEED_MM past each cut, the sheet cut runs
 * SHEET_GAP_MM outside the prints, and the artboard adds OUTER_MM around it.
 */
export function buildCirclePairTemplate(def: CirclePairDef): StickerTemplate {
  if (!Number.isFinite(def.cutDiameterMm) || def.cutDiameterMm <= 0) {
    throw new Error(`Invalid cut diameter for template "${def.id}"`);
  }
  const cutR = def.cutDiameterMm / 2;
  const clipR = cutR + BLEED_MM;
  const sheetX = OUTER_MM;
  const sheetY = OUTER_MM;
  const sheetW = 4 * clipR + PAIR_GAP_MM + 2 * SHEET_GAP_MM;
  const sheetH = 2 * clipR + 2 * SHEET_GAP_MM;
  const cy = sheetY + SHEET_GAP_MM + clipR;
  const centres = [sheetX + SHEET_GAP_MM + clipR, sheetX + SHEET_GAP_MM + 3 * clipR + PAIR_GAP_MM];

  return {
    id: def.id,
    name: def.name,
    widthMm: round3(sheetW + 2 * OUTER_MM),
    heightMm: round3(sheetH + 2 * OUTER_MM),
    sheetCutPath: roundedRectPath(sheetX, sheetY, sheetW, sheetH, SHEET_CORNER_MM),
    sheetBBoxMm: { x: round3(sheetX), y: round3(sheetY), w: round3(sheetW), h: round3(sheetH) },
    shields: centres.map(cx => ({ clipPath: circlePath(cx, cy, clipR), cutPath: circlePath(cx, cy, cutR) })),
  };
}
