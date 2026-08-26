// Run: npx tsx tests/size-scaling.test.mjs
import { cmToTargetPx, geometricImageScale, MAX_TARGET_PX } from '../src/services/sizeScaling.ts';
import { buildGeometricPath } from '../src/services/geometricPaths.ts';
import { computePathBBox } from '../src/services/pdfGenerator.ts';

let fail = 0;
const check = (label, cond) => { console.log((cond ? 'ok   - ' : 'FAIL - ') + label); if (!cond) fail++; };
const near = (a, b, eps = 2) => Math.abs(a - b) <= eps;
const bboxDims = (p) => { const b = computePathBBox(p); return { w: b.maxX - b.minX, h: b.maxY - b.minY }; };

const t = cmToTargetPx(10, 10);
check('cmToTargetPx(10,10) ~ 1181x1181', near(t.w, 1181) && near(t.h, 1181));
const big = cmToTargetPx(100, 100);
check('cmToTargetPx clamps to MAX_TARGET_PX', big.w === MAX_TARGET_PX && big.h === MAX_TARGET_PX);

const nativeW = 800, nativeH = 800, o = 24, sizePct = 54;
const target = cmToTargetPx(10, 10);
const withO = bboxDims(buildGeometricPath(nativeW, nativeH, 'circle', o, sizePct, 0, 0));
const noO   = bboxDims(buildGeometricPath(nativeW, nativeH, 'circle', 0, sizePct, 0, 0));
let { sx, sy } = geometricImageScale(withO, noO, target);
const s = Math.min(sx, sy);
const rw = Math.round(nativeW * s), rh = Math.round(nativeH * s);
const rebuilt = bboxDims(buildGeometricPath(rw, rh, 'circle', o, sizePct, 0, 0));
check('geometric circle outline hits target (+/-2px)', near(rebuilt.w, target.w) && near(rebuilt.h, target.h));
check('offset stayed fixed (bbox = shape + 2*o)', near(rebuilt.w, sizePct/100*rw + 2*o));

const ovWithO = bboxDims(buildGeometricPath(nativeW, nativeH, 'oval', o, sizePct, 0, 0));
const ovNoO   = bboxDims(buildGeometricPath(nativeW, nativeH, 'oval', 0, sizePct, 0, 0));
const ovScale = geometricImageScale(ovWithO, ovNoO, target);
const orw = Math.round(nativeW * ovScale.sx);
const ovRebuilt = bboxDims(buildGeometricPath(orw, Math.round(nativeH * ovScale.sy), 'oval', o, sizePct, 0, 0));
check('oval outline width hits target (+/-2px)', near(ovRebuilt.w, target.w));

check('geometricImageScale guards w0<=0', geometricImageScale({w:10,h:10},{w:0,h:0},{w:100,h:100}).sx === 1);

// ── Large sizes: uniform downscale + floating DPI (no physical size cap) ──────
import { resolveTargetSize, BASE_DPI, scalePx300 } from "../src/services/sizeScaling.ts";
const fit = resolveTargetSize(10, 10);
check("resolveTargetSize small: scale 1, dpi 300", fit.scale === 1 && fit.dpi === BASE_DPI && near(fit.w, 1181));
const wide = resolveTargetSize(50, 25);
check("resolveTargetSize 50x25 caps longest side at MAX_TARGET_PX", wide.w === MAX_TARGET_PX);
check("resolveTargetSize 50x25 keeps aspect ratio (h = 2000)", near(wide.h, 2000));
const physW = (wide.w / wide.dpi) * 2.54, physH = (wide.h / wide.dpi) * 2.54;
check("px / dpi reproduces requested cm (50 x 25)", Math.abs(physW - 50) < 0.05 && Math.abs(physH - 25) < 0.05);
check("cmToTargetPx keeps aspect ratio for oversize non-square", (() => { const t = cmToTargetPx(40, 20); return t.w === MAX_TARGET_PX && near(t.h, 2000); })());
check("scalePx300 rescales a 300-DPI px quantity", scalePx300(71, 0.5) === 36 && scalePx300(71, 1) === 71);
import { cmToPx300, fitWorkingCanvas, toCanvasPx } from "../src/services/sizeScaling.ts";
check("cmToPx300 is unclamped", near(cmToPx300(100, 50).w, 11811) && near(cmToPx300(100, 50).h, 5906));
check("fitWorkingCanvas: canvas within cap → scale 1 / 300 dpi", fitWorkingCanvas({ w: 4000, h: 3000 }).scale === 1);
const fitBig = fitWorkingCanvas({ w: 8000, h: 2000 });
check("fitWorkingCanvas: 8000px canvas → scale 0.5 / 150 dpi", fitBig.scale === 0.5 && fitBig.dpi === 150);
check("toCanvasPx applies the scale and stays within [1, MAX]", toCanvasPx(8000, 0.5) === 4000 && toCanvasPx(0.2, 1) === 1);
// Geometric case from the review: a 60 cm outline at shapeSize 90% needs a ~7874px canvas @300dpi.
const outline300 = cmToPx300(60, 60).w, canvasW = outline300 / 0.9;
const geoFit = fitWorkingCanvas({ w: canvasW, h: canvasW });
check("geometric 60cm @90%: canvas fits at 4000px and outline still = 60 cm", toCanvasPx(canvasW, geoFit.scale) === 4000 && Math.abs((outline300 * geoFit.scale / geoFit.dpi) * 2.54 - 60) < 0.01);

console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
process.exit(fail ? 1 : 0);
