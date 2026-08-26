export const BASE_DPI = 300;
export const CM_TO_PX_300 = BASE_DPI / 2.54; // px per cm at 300 DPI
export const MAX_TARGET_PX = 4000;           // cap so we never build a huge buffer

export interface Dims { w: number; h: number; }

export interface TargetSize extends Dims {
  /** Uniform pixel scale vs. 300 DPI: 1 when the size fits, <1 when the longest side hit MAX_TARGET_PX. */
  scale: number;
  /** DPI of the working image such that px / dpi always equals the requested physical size. */
  dpi: number;
}

export interface WorkingFit {
  /** Uniform pixel scale vs. 300 DPI: 1 when the canvas fits, <1 when its longest side hit MAX_TARGET_PX. */
  scale: number;
  /** DPI of the working image such that px / dpi always equals the physical size. */
  dpi: number;
}

/** Physical size in cm → pixels at 300 DPI, unclamped (may exceed MAX_TARGET_PX). */
export function cmToPx300(widthCm: number, heightCm: number): Dims {
  return { w: widthCm * CM_TO_PX_300, h: heightCm * CM_TO_PX_300 };
}

/**
 * Uniform scale that fits a 300-DPI working CANVAS inside MAX_TARGET_PX. The
 * canvas is the whole image we rasterise — for geometric shapes it is larger
 * than the cut outline (shapeSize < 100%), so the fit must be computed on the
 * canvas, not on the requested sticker size, or oversize orders get re-clamped.
 * There is NO physical cap: the DPI simply drops with the scale.
 */
export function fitWorkingCanvas(canvas300: Dims): WorkingFit {
  const longest = Math.max(canvas300.w, canvas300.h);
  const scale = longest > MAX_TARGET_PX ? MAX_TARGET_PX / longest : 1;
  return { scale, dpi: BASE_DPI * scale };
}

/** Clamp a scaled canvas dimension to a valid pixel size (the MAX clamp is a no-op after fitWorkingCanvas). */
export function toCanvasPx(px300: number, scale: number): number {
  return Math.max(1, Math.min(MAX_TARGET_PX, Math.round(px300 * scale)));
}

/**
 * Working-image size when the ARTWORK itself is the physical size (contour
 * mode). Up to MAX_TARGET_PX the image is 300 DPI; beyond that the pixels are
 * scaled down uniformly (aspect ratio kept) and the DPI drops to match, so the
 * PDF still comes out at the requested cm — just at a lower raster resolution.
 */
export function resolveTargetSize(widthCm: number, heightCm: number): TargetSize {
  const px = cmToPx300(widthCm, heightCm);
  const fit = fitWorkingCanvas(px);
  return { w: toCanvasPx(px.w, fit.scale), h: toCanvasPx(px.h, fit.scale), ...fit };
}

/** Target pixel dimensions for a physical size in cm (see resolveTargetSize). */
export function cmToTargetPx(widthCm: number, heightCm: number): Dims {
  const { w, h } = resolveTargetSize(widthCm, heightCm);
  return { w, h };
}

/** Rescale a pixel quantity expressed at 300 DPI (offsets, bleed) to a working image at 300 × scale DPI. */
export function scalePx300(px: number, scale: number): number {
  return Math.round(px * scale);
}

/**
 * Per-axis image scale so a geometric cut path's outline bbox becomes `targetPx`,
 * keeping the offset's fixed pixel contribution. Given the outline bbox WITH the
 * offset and WITHOUT it (both at the current image size):
 *   C = w1 - w0   (fixed offset contribution)
 *   scale = (target - C) / w0
 * Returns 1 for a degenerate/non-positive axis (leave that axis unscaled).
 */
export function geometricImageScale(bboxWithOffset: Dims, bboxNoOffset: Dims, targetPx: Dims): { sx: number; sy: number } {
  const axis = (w1: number, w0: number, target: number) => {
    if (w0 <= 0) return 1;
    const c = w1 - w0;
    const s = (target - c) / w0;
    return s > 0 && Number.isFinite(s) ? s : 1;
  };
  return {
    sx: axis(bboxWithOffset.w, bboxNoOffset.w, targetPx.w),
    sy: axis(bboxWithOffset.h, bboxNoOffset.h, targetPx.h),
  };
}
