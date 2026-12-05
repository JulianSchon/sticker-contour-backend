import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { buildCirclePairTemplate, circlePath } from './circlePair';
import { resolveTemplate } from './index';
import { generateTemplatePdf } from '../services/templatePdf';

const NOVA = buildCirclePairTemplate({ id: 'arctis-nova', name: 'SteelSeries Arctis Nova', cutDiameterMm: 44 });

/** Parse "M x,y A r,r ..." circle paths back to centre + radius. */
function circleOf(d: string) {
  const m = /^M(-?[\d.]+),(-?[\d.]+) A([\d.]+),([\d.]+)/.exec(d);
  assert.ok(m, `not a circle path: ${d}`);
  const r = Number(m[3]);
  return { cx: Number(m[1]) + r, cy: Number(m[2]), r };
}

test('circle path is two half arcs, closed', () => {
  assert.equal(circlePath(10, 20, 5), 'M5,20 A5,5 0 1 0 15,20 A5,5 0 1 0 5,20 Z');
});

test('Arctis Nova: two Ø44 mm cuts, printed 2 mm past each cut', () => {
  assert.equal(NOVA.shields.length, 2);
  for (const s of NOVA.shields) {
    assert.equal(circleOf(s.cutPath).r, 22);
    assert.equal(circleOf(s.clipPath).r, 24);
    assert.deepEqual([circleOf(s.cutPath).cx, circleOf(s.cutPath).cy], [circleOf(s.clipPath).cx, circleOf(s.clipPath).cy]);
  }
});

test('Arctis Nova: printed circles do not overlap; left shield first', () => {
  const [a, b] = NOVA.shields.map(s => circleOf(s.clipPath));
  assert.ok(a.cx < b.cx);
  assert.equal(+(b.cx - a.cx - a.r - b.r).toFixed(3), 2); // 2 mm between printed extents
  assert.equal(a.cy, b.cy);
});

test('Arctis Nova: sheet wraps both prints with a 1 mm gap; artboard has a 3 mm margin', () => {
  const sb = NOVA.sheetBBoxMm;
  const [a, b] = NOVA.shields.map(s => circleOf(s.clipPath));
  assert.equal(+(a.cx - a.r - sb.x).toFixed(3), 1);
  assert.equal(+(sb.x + sb.w - (b.cx + b.r)).toFixed(3), 1);
  assert.equal(+(a.cy - a.r - sb.y).toFixed(3), 1);
  assert.deepEqual([sb.w, sb.h], [100, 50]);
  assert.deepEqual([NOVA.widthMm, NOVA.heightMm], [106, 56]);
  assert.deepEqual([sb.x, sb.y], [3, 3]);
});

test('registered as a fixed template', () => {
  const r = resolveTemplate('arctis-nova');
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual(r.template, NOVA);
  assert.equal(resolveTemplate('arctis-nova', 50, 50).ok, false);
});

test('generateTemplatePdf renders the circle template (arc paths) to a PDF', async () => {
  const png = await sharp({ create: { width: 1252, height: 661, channels: 4, background: { r: 200, g: 30, b: 30, alpha: 1 } } }).png().toBuffer();
  const pdf = await generateTemplatePdf(png, NOVA, { r: 0, g: 0, b: 0 });
  assert.equal(pdf.subarray(0, 4).toString(), '%PDF');
});
