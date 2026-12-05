import { PDFDocument, PDFPage, PDFName, PDFDict } from 'pdf-lib';

/**
 * Sheet perforation cut for kiss-cut sticker sheets (the website's
 * "Klistermärkesark"): the stickers carry their own CutContour kiss cuts; this
 * adds the sheet outline as a PerfCutContour cut (through the backing), with
 * slightly rounded corners so the blade doesn't snag. Mirrors templatePdf.ts
 * (Peltor): a small margin around the sheet, TrimBox = the sheet.
 */

export const SHEET_MARGIN_MM = 2;
export const DEFAULT_SHEET_RADIUS_MM = 3;
const MAX_SHEET_RADIUS_MM = 20;
const KAPPA = 0.5522847498; // cubic Bézier approximation of a quarter circle

export interface SheetCutGeometry {
  sheetWidthMm: number;
  sheetHeightMm: number;
  marginMm: number;
  radiusMm: number;
  pageWidthMm: number;
  pageHeightMm: number;
}

export function sheetCutGeometry(sheetWidthMm: number, sheetHeightMm: number, radiusMm: number): SheetCutGeometry {
  const r = Number.isFinite(radiusMm) ? Math.min(MAX_SHEET_RADIUS_MM, Math.max(0, radiusMm)) : DEFAULT_SHEET_RADIUS_MM;
  return {
    sheetWidthMm,
    sheetHeightMm,
    marginMm: SHEET_MARGIN_MM,
    radiusMm: r,
    pageWidthMm: sheetWidthMm + 2 * SHEET_MARGIN_MM,
    pageHeightMm: sheetHeightMm + 2 * SHEET_MARGIN_MM,
  };
}

const fmt = (n: number) => String(+n.toFixed(4));

/** PDF path operators (m/l/c/h) for a rounded rectangle; radius clamps to half the short side. */
export function roundedRectPathOps(x: number, y: number, w: number, h: number, radius: number): string {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  const k = r * KAPPA;
  const x1 = x + w, y1 = y + h;
  const ops = [`${fmt(x + r)} ${fmt(y)} m`, `${fmt(x1 - r)} ${fmt(y)} l`];
  if (r > 0) ops.push(`${fmt(x1 - r + k)} ${fmt(y)} ${fmt(x1)} ${fmt(y + r - k)} ${fmt(x1)} ${fmt(y + r)} c`);
  ops.push(`${fmt(x1)} ${fmt(y1 - r)} l`);
  if (r > 0) ops.push(`${fmt(x1)} ${fmt(y1 - r + k)} ${fmt(x1 - r + k)} ${fmt(y1)} ${fmt(x1 - r)} ${fmt(y1)} c`);
  ops.push(`${fmt(x + r)} ${fmt(y1)} l`);
  if (r > 0) ops.push(`${fmt(x + r - k)} ${fmt(y1)} ${fmt(x)} ${fmt(y1 - r + k)} ${fmt(x)} ${fmt(y1 - r)} c`);
  ops.push(`${fmt(x)} ${fmt(y + r)} l`);
  if (r > 0) ops.push(`${fmt(x)} ${fmt(y + r - k)} ${fmt(x + r - k)} ${fmt(y)} ${fmt(x + r)} ${fmt(y)} c`);
  ops.push('h');
  return ops.join('\n');
}

/** Register `[/Separation /PerfCutContour /DeviceCMYK {tint → C=tint}]` on the page (matches pdfkit's addSpotColor('PerfCutContour', 100, 0, 0, 0)). */
function registerPerfCutColorSpace(doc: PDFDocument, page: PDFPage): string {
  const ctx = doc.context;
  const tint = ctx.stream('{ 0 0 0 }', {
    FunctionType: 4,
    Domain: ctx.obj([0, 1]),
    Range: ctx.obj([0, 1, 0, 1, 0, 1, 0, 1]),
  });
  const cs = ctx.obj([PDFName.of('Separation'), PDFName.of('PerfCutContour'), PDFName.of('DeviceCMYK'), ctx.register(tint)]);

  if (!page.node.Resources()) page.node.set(PDFName.of('Resources'), ctx.obj({}));
  const resources = page.node.Resources()!;
  let csDict = resources.lookup(PDFName.of('ColorSpace')) as PDFDict | undefined;
  if (!csDict) {
    csDict = ctx.obj({}) as PDFDict;
    resources.set(PDFName.of('ColorSpace'), csDict);
  }
  const name = 'CS_PerfCutContour';
  csDict.set(PDFName.of(name), ctx.register(cs));
  return name;
}

/** Stroke the sheet outline as a PerfCutContour hairline and set TrimBox to the sheet. */
export function drawSheetPerfCut(doc: PDFDocument, page: PDFPage, g: SheetCutGeometry, mmToPt: number): void {
  const x = g.marginMm * mmToPt;
  const y = g.marginMm * mmToPt;
  const w = g.sheetWidthMm * mmToPt;
  const h = g.sheetHeightMm * mmToPt;
  const cs = registerPerfCutColorSpace(doc, page);
  const content = [
    'q',
    `/${cs} CS`,
    '1 SCN',
    '0.25 w',
    '[] 0 d',
    roundedRectPathOps(x, y, w, h, g.radiusMm * mmToPt),
    'S',
    'Q',
  ].join('\n');
  page.node.addContentStream(doc.context.register(doc.context.stream(content)));
  page.setTrimBox(x, y, w, h);
}
