import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, PDFName, PDFArray } from 'pdf-lib';
import { roundedRectPathOps, sheetCutGeometry, drawSheetPerfCut } from './sheetCut';

const MM = 72 / 25.4;

test('rounded rect path: starts after the corner, 4 lines + 4 curves, closed', () => {
  const ops = roundedRectPathOps(0, 0, 100, 50, 5).trim().split('\n');
  assert.equal(ops[0], '5 0 m');
  assert.equal(ops.filter(o => o.endsWith(' l')).length, 4);
  assert.equal(ops.filter(o => o.endsWith(' c')).length, 4);
  assert.equal(ops[ops.length - 1], 'h');
});

test('rounded rect: radius clamps to half the short side; zero radius is a plain rectangle', () => {
  assert.equal(roundedRectPathOps(0, 0, 10, 4, 99).split('\n')[0], '2 0 m');
  const square = roundedRectPathOps(0, 0, 10, 4, 0).trim().split('\n');
  assert.equal(square.filter(o => o.endsWith(' c')).length, 0);
});

test('geometry: page grows by the margin, sheet sits inset, radius validated', () => {
  const g = sheetCutGeometry(210, 297, 3);
  assert.equal(g.marginMm, 2);
  assert.equal(g.radiusMm, 3);
  assert.equal(g.pageWidthMm, 214);
  assert.equal(g.pageHeightMm, 301);
  assert.equal(sheetCutGeometry(210, 297, -4).radiusMm, 0);
  assert.equal(sheetCutGeometry(210, 297, 500).radiusMm, 20);
  assert.equal(sheetCutGeometry(210, 297, Number.NaN).radiusMm, 3);
});

test('rounded corner stays clear of stickers packed 4 mm from the edge', () => {
  // The arc's deepest point into the corner is r·(1 − 1/√2) on each axis.
  const { radiusMm } = sheetCutGeometry(210, 297, 3);
  assert.ok(radiusMm * (1 - Math.SQRT1_2) < 4);
});

test('drawSheetPerfCut: PerfCutContour Separation on the page + TrimBox = sheet', async () => {
  const doc = await PDFDocument.create();
  const g = sheetCutGeometry(148, 210, 3);
  const page = doc.addPage([g.pageWidthMm * MM, g.pageHeightMm * MM]);
  drawSheetPerfCut(doc, page, g, MM);

  const cs = page.node.Resources()!.lookup(PDFName.of('ColorSpace')) as unknown as { get(n: PDFName): unknown };
  const sep = doc.context.lookup(cs.get(PDFName.of('CS_PerfCutContour')) as never) as PDFArray;
  assert.equal(sep.get(0).toString(), '/Separation');
  assert.equal(sep.get(1).toString(), '/PerfCutContour');

  const trim = page.getTrimBox();
  assert.deepEqual([trim.x, trim.y, trim.width, trim.height].map(v => +v.toFixed(3)),
    [2 * MM, 2 * MM, 148 * MM, 210 * MM].map(v => +v.toFixed(3)));

  const saved = await PDFDocument.load(await doc.save());
  assert.equal(saved.getPageCount(), 1);
});
