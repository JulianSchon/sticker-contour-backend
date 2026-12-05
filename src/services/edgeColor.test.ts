import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { sampleArtworkEdgeColor } from './edgeColor';

async function rgbaOf(png: Buffer) {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}

const CIRCLE = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><circle cx="200" cy="200" r="150" fill="#c00"/></svg>');

test('crisp anti-aliased subject on transparency → subject colour', async () => {
  const { data, w, h } = await rgbaOf(await sharp(CIRCLE).png().toBuffer());
  assert.deepEqual(sampleArtworkEdgeColor(data, w, h), { r: 204, g: 0, b: 0 });
});

test('upscaled subject (soft multi-pixel edge, as /api/generate resizes) → subject colour, not white', async () => {
  const small = await sharp(CIRCLE).png().toBuffer();
  for (const target of [600, 1181, 2362]) {
    const png = await sharp(small).rotate().resize(target, target, { fit: 'fill' }).png().toBuffer();
    const { data, w, h } = await rgbaOf(png);
    const c = sampleArtworkEdgeColor(data, w, h);
    // Resampling can shift the edge average by a level or two — but never toward white.
    assert.ok(Math.abs(c.r - 204) <= 3 && c.g <= 3 && c.b <= 3, `at ${target}px got ${JSON.stringify(c)}`);
  }
});

test('fully opaque image → its outer border colour', () => {
  const w = 10, h = 10, px = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) px.set([0, 0, 255, 255], i * 4);   // blue everywhere
  for (let y = 3; y < 7; y++) for (let x = 3; x < 7; x++) px.set([255, 0, 0, 255], (y * w + x) * 4); // red centre
  assert.deepEqual(sampleArtworkEdgeColor(px, w, h), { r: 0, g: 0, b: 255 });
});

test('holes inside the artwork are not the outer edge', () => {
  // Green ring (outer edge) with a transparent hole lined in yellow.
  const w = 20, h = 20, px = Buffer.alloc(w * h * 4);
  for (let y = 2; y < 18; y++) for (let x = 2; x < 18; x++) px.set([0, 200, 0, 255], (y * w + x) * 4);
  for (let y = 7; y < 13; y++) for (let x = 7; x < 13; x++) px.set([255, 255, 0, 255], (y * w + x) * 4);
  for (let y = 8; y < 12; y++) for (let x = 8; x < 12; x++) px.set([0, 0, 0, 0], (y * w + x) * 4);
  assert.deepEqual(sampleArtworkEdgeColor(px, w, h), { r: 0, g: 200, b: 0 });
});

test('fully transparent or empty → white fallback', () => {
  assert.deepEqual(sampleArtworkEdgeColor(Buffer.alloc(4 * 4 * 4), 4, 4), { r: 255, g: 255, b: 255 });
  assert.deepEqual(sampleArtworkEdgeColor(Buffer.alloc(0), 0, 0), { r: 255, g: 255, b: 255 });
});
