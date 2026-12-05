import type { StickerTemplate } from './index';

/** Colour bleed painted past the label cut (mm). */
export const BLEED_MM = 2;
/** Gap between the printed extent (clip) and the sheet perf cut (mm). */
export const SHEET_GAP_MM = 1;
/** Artboard margin outside the sheet perf cut (mm). */
export const OUTER_MM = 3;
/** Total artboard margin per side around the label cut (mm). */
export const MARGIN_MM = BLEED_MM + SHEET_GAP_MM + OUTER_MM;

export interface SizeOptionMm {
  id: string;
  name: string;
  widthMm: number;
  heightMm: number;
}

export interface RangeMm {
  min: number;
  max: number;
}

export interface CustomSizeMm {
  widthMm: RangeMm;
  heightMm: RangeMm;
}

/**
 * A template whose geometry is a rounded rectangle generated from a requested
 * label size, instead of fixed die paths like Peltor. `sizes` are the standard
 * options (first = default); `custom` is the allowed free-size range, or null
 * when only the listed sizes are valid.
 */
export interface ParametricTemplateDef {
  id: string;
  name: string;
  cornerRadiusMm: number;
  sizes: SizeOptionMm[];
  custom: CustomSizeMm | null;
}

const PARAMETRIC_TEMPLATE_DEFS: Record<string, ParametricTemplateDef> = {
  olburk: {
    id: 'olburk',
    name: 'Ölburksetikett',
    cornerRadiusMm: 2,
    sizes: [
      { id: '33cl', name: '33 cl — helt varv (204 × 90 mm)', widthMm: 204, heightMm: 90 },
      { id: '50cl', name: '50 cl — helt varv (204 × 130 mm)', widthMm: 204, heightMm: 130 },
    ],
    custom: { widthMm: { min: 204, max: 204 }, heightMm: { min: 30, max: 150 } },
  },
  vinflaska: {
    id: 'vinflaska',
    name: 'Vinflasketikett',
    cornerRadiusMm: 2,
    sizes: [
      { id: 'standard', name: 'Standard (95 × 120 mm)', widthMm: 95, heightMm: 120 },
      { id: 'kvadrat', name: 'Kvadrat (90 × 90 mm)', widthMm: 90, heightMm: 90 },
    ],
    custom: { widthMm: { min: 40, max: 130 }, heightMm: { min: 40, max: 180 } },
  },
  barfront: {
    id: 'barfront',
    name: 'Barfront',
    cornerRadiusMm: 2,
    sizes: [
      { id: 'standard', name: '170 × 87,8 cm', widthMm: 1700, heightMm: 878 },
    ],
    custom: null,
  },
};

/** Fail fast at module load on misconfigured definitions. */
function validateDefs(defs: Record<string, ParametricTemplateDef>): Record<string, ParametricTemplateDef> {
  for (const def of Object.values(defs)) {
    if (def.sizes.length === 0) {
      throw new Error(`Template "${def.id}" must define at least one standard size`);
    }
    const dims = def.sizes.flatMap((s) => [s.widthMm, s.heightMm]);
    if (def.custom) dims.push(def.custom.widthMm.min, def.custom.heightMm.min);
    if (def.cornerRadiusMm > Math.min(...dims) / 2) {
      throw new Error(`Template "${def.id}" corner radius ${def.cornerRadiusMm}mm exceeds half its smallest allowed dimension`);
    }
  }
  return defs;
}

export const PARAMETRIC_TEMPLATES = validateDefs(PARAMETRIC_TEMPLATE_DEFS);

const round3 = (v: number): number => Math.round(v * 1000) / 1000;
const fmt = (v: number): string => String(round3(v));

/** SVG rounded-rect path (clockwise, y-down), radius clamped to fit. */
export function roundedRectPath(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  const [x0, y0, x1, y1, rs] = [fmt(x), fmt(y), fmt(x + w), fmt(y + h), fmt(rr)];
  const a = `A${rs},${rs} 0 0 1`;
  return (
    `M${fmt(x + rr)},${y0} H${fmt(x + w - rr)} ${a} ${x1},${fmt(y + rr)} ` +
    `V${fmt(y + h - rr)} ${a} ${fmt(x + w - rr)},${y1} H${fmt(x + rr)} ` +
    `${a} ${x0},${fmt(y + h - rr)} V${fmt(y + rr)} ${a} ${fmt(x + rr)},${y0} Z`
  );
}

const inRange = (v: number, r: RangeMm): boolean => v >= r.min - 0.001 && v <= r.max + 0.001;

/** True when the requested label size is a listed standard or inside the custom range. */
export function isAllowedSize(def: ParametricTemplateDef, widthMm: number, heightMm: number): boolean {
  const matchesStandard = def.sizes.some(
    (s) => Math.abs(s.widthMm - widthMm) < 0.001 && Math.abs(s.heightMm - heightMm) < 0.001,
  );
  if (matchesStandard) return true;
  if (!def.custom) return false;
  return inRange(widthMm, def.custom.widthMm) && inRange(heightMm, def.custom.heightMm);
}

/**
 * Build the fixed StickerTemplate for a label of widthMm × heightMm: the label
 * cut sits MARGIN_MM inside the artboard, the clip extends BLEED_MM past the
 * cut, and the sheet perf cut runs SHEET_GAP_MM outside the clip.
 */
export function buildParametricTemplate(
  def: ParametricTemplateDef,
  widthMm: number,
  heightMm: number,
): StickerTemplate {
  if (!Number.isFinite(widthMm) || !Number.isFinite(heightMm) || widthMm <= 0 || heightMm <= 0) {
    throw new Error(`Invalid label size ${widthMm} × ${heightMm} mm for template "${def.id}"`);
  }
  const r = def.cornerRadiusMm;
  const cutX = MARGIN_MM;
  const cutY = MARGIN_MM;
  const clipX = cutX - BLEED_MM;
  const clipY = cutY - BLEED_MM;
  const sheetX = clipX - SHEET_GAP_MM;
  const sheetY = clipY - SHEET_GAP_MM;
  const sheetW = widthMm + 2 * (BLEED_MM + SHEET_GAP_MM);
  const sheetH = heightMm + 2 * (BLEED_MM + SHEET_GAP_MM);
  return {
    id: def.id,
    name: def.name,
    widthMm: round3(widthMm + 2 * MARGIN_MM),
    heightMm: round3(heightMm + 2 * MARGIN_MM),
    sheetCutPath: roundedRectPath(sheetX, sheetY, sheetW, sheetH, r + BLEED_MM + SHEET_GAP_MM),
    sheetBBoxMm: { x: round3(sheetX), y: round3(sheetY), w: round3(sheetW), h: round3(sheetH) },
    shields: [
      {
        clipPath: roundedRectPath(clipX, clipY, widthMm + 2 * BLEED_MM, heightMm + 2 * BLEED_MM, r + BLEED_MM),
        cutPath: roundedRectPath(cutX, cutY, widthMm, heightMm, r),
      },
    ],
  };
}
