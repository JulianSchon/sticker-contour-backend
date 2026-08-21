// Run: npx tsx tests/parametric-templates.test.mjs
import sharp from 'sharp';
import { readFileSync } from 'fs';
import { resolveTemplate } from '../src/templates/index.ts';
import { generateTemplatePdf } from '../src/services/templatePdf.ts';

let fail = 0;
const check = (label, cond) => { console.log((cond ? 'ok   - ' : 'FAIL - ') + label); if (!cond) fail++; };
const near = (a, b, eps = 0.001) => Math.abs(a - b) < eps;

// ---- unknown id / bad input ----
check('unknown id → not ok', resolveTemplate('nope').ok === false);
check('unknown id → code not_found', resolveTemplate('nope').code === 'not_found');
check('__proto__ id → not_found', resolveTemplate('__proto__').code === 'not_found');
check('single dimension rejected', resolveTemplate('olburk', 204, undefined).ok === false);
check('out-of-range → code invalid_size', resolveTemplate('olburk', 204, 999).code === 'invalid_size');
check('unknown id + single dim → still not_found', resolveTemplate('nope', 100, undefined).code === 'not_found');
check('peltor + single dim → fixed-size error', resolveTemplate('peltor', 100, undefined).error.includes('fixed size'));

// ---- custom-range boundaries (inclusive min/max, ±0.001mm epsilon) ----
check('olburk height exactly min (30) ok', resolveTemplate('olburk', 204, 30).ok === true);
check('olburk height exactly max (150) ok', resolveTemplate('olburk', 204, 150).ok === true);
check('olburk just inside epsilon (150.001) ok', resolveTemplate('olburk', 204, 150.001).ok === true);
check('olburk just outside epsilon (150.002) rejected', resolveTemplate('olburk', 204, 150.002).ok === false);
check('vinflaska exactly 40×40 ok', resolveTemplate('vinflaska', 40, 40).ok === true);
check('vinflaska exactly 130×180 ok', resolveTemplate('vinflaska', 130, 180).ok === true);

// ---- fractional custom sizes come back rounded to 3 decimals ----
{
  const r = resolveTemplate('vinflaska', 87.65, 123.456789);
  check('fractional size resolves', r.ok === true);
  check('artboard mm rounded to 3 decimals', r.ok && r.template.heightMm === 135.457 && r.template.widthMm === 99.65);
  check('sheetBBox rounded to 3 decimals', r.ok && r.template.sheetBBoxMm.h === 129.457);
}

// ---- peltor (fixed template) stays byte-identical to its JSON ----
{
  const json = JSON.parse(readFileSync('./src/templates/peltor.json', 'utf8'));
  const r = resolveTemplate('peltor');
  check('peltor resolves', r.ok === true);
  check('peltor template unchanged', r.ok && JSON.stringify(r.template) === JSON.stringify(json));
  check('peltor has no size options', r.ok && r.sizes === undefined && r.custom === undefined);
  check('peltor rejects explicit dims', resolveTemplate('peltor', 100, 100).ok === false);
}

// ---- olburk (full-wrap beer can label) ----
{
  const r = resolveTemplate('olburk');
  check('olburk resolves default (33cl)', r.ok === true);
  if (r.ok) {
    const t = r.template;
    // label 204×90, bleed 2 + sheet gap 1 + outer 3 = 6mm margin per side
    check('olburk artboard = label + 12mm', near(t.widthMm, 216) && near(t.heightMm, 102));
    check('olburk sheetBBox = label + 6mm', near(t.sheetBBoxMm.x, 3) && near(t.sheetBBoxMm.y, 3) && near(t.sheetBBoxMm.w, 210) && near(t.sheetBBoxMm.h, 96));
    check('olburk one shield', t.shields.length === 1);
    check('olburk paths present', t.shields[0].cutPath.startsWith('M') && t.shields[0].clipPath.startsWith('M') && t.sheetCutPath.startsWith('M'));
    check('olburk clip differs from cut', t.shields[0].clipPath !== t.shields[0].cutPath);
    check('olburk exposes sizes + custom', r.sizes.length === 2 && r.custom !== null);
  }
  const r50 = resolveTemplate('olburk', 204, 130);
  check('olburk 50cl standard ok', r50.ok === true && near(r50.template.heightMm, 142));
  check('olburk custom height in range ok', resolveTemplate('olburk', 204, 110).ok === true);
  check('olburk height above range rejected', resolveTemplate('olburk', 204, 160).ok === false);
  check('olburk height below range rejected', resolveTemplate('olburk', 204, 20).ok === false);
  check('olburk width must stay full-wrap 204', resolveTemplate('olburk', 100, 90).ok === false);
}

// ---- vinflaska (wine bottle label) ----
{
  const r = resolveTemplate('vinflaska');
  check('vinflaska default 95×120', r.ok === true && near(r.template.widthMm, 107) && near(r.template.heightMm, 132));
  check('vinflaska square standard ok', resolveTemplate('vinflaska', 90, 90).ok === true);
  check('vinflaska custom in range ok', resolveTemplate('vinflaska', 100, 150).ok === true);
  check('vinflaska too small rejected', resolveTemplate('vinflaska', 30, 90).ok === false);
  check('vinflaska too tall rejected', resolveTemplate('vinflaska', 95, 200).ok === false);
}

// ---- barfront (fixed 1700×878) ----
{
  const r = resolveTemplate('barfront');
  check('barfront resolves', r.ok === true && near(r.template.widthMm, 1712) && near(r.template.heightMm, 890));
  check('barfront explicit standard dims ok', resolveTemplate('barfront', 1700, 878).ok === true);
  check('barfront custom dims rejected', resolveTemplate('barfront', 1000, 500).ok === false);
  check('barfront has no custom ranges', r.ok && r.custom === null);
}

// ---- resolved template renders through the existing PDF service ----
{
  const r = resolveTemplate('olburk', 204, 90);
  const w = 940, h = Math.round(940 * r.template.heightMm / r.template.widthMm);
  const design = await sharp({ create: { width: w, height: h, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } } }).png().toBuffer();
  const pdf = await generateTemplatePdf(design, r.template, { r: 243, g: 230, b: 39 });
  check('olburk PDF valid', pdf.slice(0, 5).toString() === '%PDF-');
  const mb = pdf.toString('latin1').match(/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)/);
  const MM2PT = 72 / 25.4;
  check('olburk PDF MediaBox ~ artboard', mb && near(parseFloat(mb[1]), 216 * MM2PT, 2) && near(parseFloat(mb[2]), 102 * MM2PT, 2));
  check('olburk PDF declares TrimBox', pdf.toString('latin1').includes('TrimBox'));
}

console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
process.exit(fail ? 1 : 0);
