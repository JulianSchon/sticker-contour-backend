import peltor from './peltor.json';
import { buildCirclePairTemplate } from './circlePair';
import {
  PARAMETRIC_TEMPLATES,
  buildParametricTemplate,
  isAllowedSize,
  type CustomSizeMm,
  type SizeOptionMm,
} from './parametric';

export interface StickerTemplate {
  id: string;
  name: string;
  widthMm: number;
  heightMm: number;
  sheetCutPath: string;
  sheetBBoxMm: { x: number; y: number; w: number; h: number };
  shields: Array<{ clipPath: string; cutPath: string }>;
}

const FIXED_TEMPLATES: Record<string, StickerTemplate> = {
  peltor: peltor as StickerTemplate,
  // SteelSeries Arctis Nova headset plates: two Ø44 mm round stickers.
  'arctis-nova': buildCirclePairTemplate({ id: 'arctis-nova', name: 'SteelSeries Arctis Nova', cutDiameterMm: 44 }),
};

export type TemplateResolution =
  | { ok: true; template: StickerTemplate; sizes?: SizeOptionMm[]; custom?: CustomSizeMm | null }
  | { ok: false; code: 'not_found' | 'invalid_size'; error: string };

const has = (map: Record<string, unknown>, id: string): boolean =>
  Object.prototype.hasOwnProperty.call(map, id);

/**
 * Resolve a template id (+ optional requested label size in mm) to concrete
 * geometry. Fixed templates (Peltor) take no size; parametric templates
 * default to their first standard size and validate explicit dimensions
 * against the standards / custom range. Dimensions must be given together
 * or not at all.
 */
export function resolveTemplate(id: string, widthMm?: number, heightMm?: number): TemplateResolution {
  if (has(FIXED_TEMPLATES, id)) {
    if (widthMm !== undefined || heightMm !== undefined) {
      return { ok: false, code: 'invalid_size', error: `Template "${id}" has a fixed size` };
    }
    return { ok: true, template: FIXED_TEMPLATES[id] };
  }

  if (!has(PARAMETRIC_TEMPLATES, id)) {
    return { ok: false, code: 'not_found', error: 'Unknown template' };
  }
  const def = PARAMETRIC_TEMPLATES[id];

  if ((widthMm === undefined) !== (heightMm === undefined)) {
    return { ok: false, code: 'invalid_size', error: 'widthMm and heightMm must be given together' };
  }

  const w = widthMm ?? def.sizes[0].widthMm;
  const h = heightMm ?? def.sizes[0].heightMm;
  if (!Number.isFinite(w) || !Number.isFinite(h) || !isAllowedSize(def, w, h)) {
    return { ok: false, code: 'invalid_size', error: `Size ${w} × ${h} mm is not available for "${def.name}"` };
  }
  return { ok: true, template: buildParametricTemplate(def, w, h), sizes: def.sizes, custom: def.custom };
}

/** @deprecated kept for callers that only know fixed templates. */
export function getTemplate(id: string): StickerTemplate | null {
  const r = resolveTemplate(id);
  return r.ok ? r.template : null;
}
