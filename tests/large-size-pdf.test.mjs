// Run: npx tsx tests/large-size-pdf.test.mjs
// End-to-end: POST /generate with a size above the 4000px working cap must
// still produce a PDF whose TrimBox (the cut) is the requested physical size.
import express from 'express';
import sharp from 'sharp';
import { PDFDocument } from 'pdf-lib';
import generateRouterModule from '../src/routes/generate.ts';
const generateRouter = generateRouterModule.default ?? generateRouterModule;

let fail = 0;
const check = (label, cond) => { console.log((cond ? 'ok   - ' : 'FAIL - ') + label); if (!cond) fail++; };
const ptToMm = (pt) => (pt / 72) * 25.4;

const app = express();
app.use('/api', generateRouter);
app.use((err, _req, res, _next) => res.status(500).json({ error: err.message }));
const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
const base = `http://127.0.0.1:${server.address().port}/api`;

// Transparent canvas with an opaque red rectangle covering 90% × 80% of it, so
// contour mode has a silhouette to trace and geometric shapes have a body.
async function artwork(w, h) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect x="${w * 0.05}" y="${h * 0.1}" width="${w * 0.9}" height="${h * 0.8}" fill="#c81e1e"/></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function generate({ widthCm, heightCm, shapeType, imgW = 800, imgH = 400, cutMode = 'kiss', kissOffset = 24, shapeSize = 100 }) {
  const png = await artwork(imgW, imgH);
  const fd = new FormData();
  fd.append('image', new Blob([png], { type: 'image/png' }), 'art.png');
  fd.append('threshold', '128'); fd.append('kissOffset', String(kissOffset)); fd.append('perfOffset', '48');
  fd.append('smoothing', '1'); fd.append('enclose', 'true'); fd.append('cutMode', cutMode);
  fd.append('shapeType', shapeType); fd.append('shapeSize', String(shapeSize)); fd.append('shapeOffsetX', '0'); fd.append('shapeOffsetY', '0');
  fd.append('widthCm', String(widthCm)); fd.append('heightCm', String(heightCm));
  const res = await fetch(`${base}/generate`, { method: 'POST', body: fd });
  if (!res.ok) throw new Error(`/generate ${res.status}: ${await res.text()}`);
  const pdf = await PDFDocument.load(Buffer.from(await res.arrayBuffer()));
  const page = pdf.getPage(0);
  const trim = page.getTrimBox();
  return { trimWmm: ptToMm(trim.width), trimHmm: ptToMm(trim.height), pageWmm: ptToMm(page.getWidth()) };
}

try {
  // Below the cap: unchanged behaviour (regression guard). Square = isotropic → square image.
  const small = await generate({ widthCm: 10, heightCm: 10, shapeType: 'square', imgW: 800, imgH: 800 });
  check(`10x10 cm square → TrimBox ≈ 100x100 mm (got ${small.trimWmm.toFixed(1)}x${small.trimHmm.toFixed(1)})`,
    Math.abs(small.trimWmm - 100) < 1.5 && Math.abs(small.trimHmm - 100) < 1.5);
  check('10x10: page = trim + 3 mm bleed each side', Math.abs(small.pageWmm - small.trimWmm - 6) < 0.5);

  // Above the cap (50 cm > 33.9 cm): must NOT shrink.
  const big = await generate({ widthCm: 50, heightCm: 50, shapeType: 'square', imgW: 800, imgH: 800 });
  check(`50x50 cm square → TrimBox ≈ 500x500 mm (got ${big.trimWmm.toFixed(1)}x${big.trimHmm.toFixed(1)})`,
    Math.abs(big.trimWmm - 500) < 2 && Math.abs(big.trimHmm - 500) < 2);
  check('50x50: bleed still 3 mm each side at the lower effective DPI', Math.abs(big.pageWmm - big.trimWmm - 6) < 0.5);

  // Geometric with shapeSize < 100 (the app default is 90): the canvas is larger
  // than the outline, so the fit must be computed on the canvas — otherwise the
  // outline is re-clamped and shrinks (caught in review: 60x60 @90% came out 548 mm).
  for (const [cm, shapeSize, shape] of [[60, 90, 'square'], [50, 60, 'circle'], [40, 90, 'square']]) {
    const r = await generate({ widthCm: cm, heightCm: cm, shapeType: shape, imgW: 800, imgH: 800, shapeSize });
    check(`${cm}x${cm} cm ${shape} @ shapeSize ${shapeSize}% → TrimBox ≈ ${cm * 10} mm (got ${r.trimWmm.toFixed(1)}x${r.trimHmm.toFixed(1)})`,
      Math.abs(r.trimWmm - cm * 10) < 2 && Math.abs(r.trimHmm - cm * 10) < 2);
  }

  // Oversize non-square, contour mode: the ARTWORK is 60x30 cm, the red body
  // covers 90%x80% of it (54x24 cm) and the cut adds the 24px@300dpi ≈ 2 mm offset.
  const contour = await generate({ widthCm: 60, heightCm: 30, shapeType: 'contour' });
  check(`60x30 cm contour → TrimBox ≈ 544x244 mm (got ${contour.trimWmm.toFixed(1)}x${contour.trimHmm.toFixed(1)})`,
    Math.abs(contour.trimWmm - 544) < 4 && Math.abs(contour.trimHmm - 244) < 4);
  check('60x30 contour: bleed still 3 mm each side', Math.abs(contour.pageWmm - contour.trimWmm - 6) < 0.5);
} catch (e) {
  check(`request failed: ${e.message}`, false);
} finally {
  server.close();
}

console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
process.exit(fail ? 1 : 0);
