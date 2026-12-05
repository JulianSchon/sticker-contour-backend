import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { buildToneLut, compensateColor, compensatePng, readToneConfig } from './printTone';

// Curve "E" from the 2026-12-05 test print (Roland XR-640, VersaWorks Perceptual).
const E = { gamma: 0.7, lift: 0.08 };

test('LUT keeps white white and lifts shadows (curve E)', () => {
  const lut = buildToneLut(E.gamma, E.lift);
  assert.equal(lut[255], 255);
  assert.equal(lut[0], 20);        // pure black → 0.08 (still prints black on the XR-640)
  assert.equal(lut[64], 102);      // values ≤64 printed as solid black before
  assert.ok(lut[128] > 128);       // midtones brighten
});

test('LUT is monotonic (no tone reversals)', () => {
  const lut = buildToneLut(E.gamma, E.lift);
  for (let i = 1; i < 256; i++) assert.ok(lut[i] >= lut[i - 1], `lut[${i}] < lut[${i - 1}]`);
});

test('identity settings leave values unchanged', () => {
  const lut = buildToneLut(1, 0);
  for (let i = 0; i < 256; i++) assert.equal(lut[i], i);
});

test('config: defaults to curve E, env overrides, off switch, bad values ignored', () => {
  assert.deepEqual(readToneConfig({}), { enabled: true, gamma: 0.7, lift: 0.08 });
  assert.deepEqual(readToneConfig({ PRINT_GAMMA: '0.8', PRINT_SHADOW_LIFT: '0.06' }), { enabled: true, gamma: 0.8, lift: 0.06 });
  assert.equal(readToneConfig({ PRINT_TONE: 'off' }).enabled, false);
  assert.deepEqual(readToneConfig({ PRINT_GAMMA: 'abc', PRINT_SHADOW_LIFT: '-1' }), { enabled: true, gamma: 0.7, lift: 0.08 });
});

test('compensateColor maps each channel through the LUT', () => {
  const lut = buildToneLut(E.gamma, E.lift);
  assert.deepEqual(compensateColor({ r: 0, g: 64, b: 255 }, { enabled: true, ...E }), { r: lut[0], g: lut[64], b: 255 });
  assert.deepEqual(compensateColor({ r: 10, g: 20, b: 30 }, { enabled: false, ...E }), { r: 10, g: 20, b: 30 });
});

test('compensatePng changes RGB, preserves alpha and size', async () => {
  // 2×1 RGBA: opaque dark grey, half-transparent black.
  const src = await sharp(Buffer.from([40, 40, 40, 255, 0, 0, 0, 128]), { raw: { width: 2, height: 1, channels: 4 } }).png().toBuffer();
  const out = await compensatePng(src, { enabled: true, ...E });
  const { data, info } = await sharp(out).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const lut = buildToneLut(E.gamma, E.lift);
  assert.deepEqual([info.width, info.height], [2, 1]);
  assert.deepEqual([...data], [lut[40], lut[40], lut[40], 255, lut[0], lut[0], lut[0], 128]);
});

test('compensatePng is a no-op when disabled', async () => {
  const src = await sharp(Buffer.from([40, 40, 40, 255]), { raw: { width: 1, height: 1, channels: 4 } }).png().toBuffer();
  assert.equal(await compensatePng(src, { enabled: false, ...E }), src);
});
