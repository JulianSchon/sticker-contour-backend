// Run: npx tsx tests/template-route.test.mjs
import express from 'express';
import sharp from 'sharp';
import templateRouterModule from '../src/routes/template.ts';

const templateRouter = templateRouterModule.default ?? templateRouterModule;

let fail = 0;
const check = (label, cond) => { console.log((cond ? 'ok   - ' : 'FAIL - ') + label); if (!cond) fail++; };

const app = express();
app.use(templateRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${server.address().port}`;

// ---- GET /templates/:id ----
{
  const r = await fetch(`${base}/templates/peltor`);
  const body = await r.json();
  check('GET peltor → 200', r.status === 200);
  check('GET peltor has no sizes/custom keys', !('sizes' in body) && !('custom' in body));

  const r2 = await fetch(`${base}/templates/olburk`);
  const b2 = await r2.json();
  check('GET olburk → 200 with sizes + custom', r2.status === 200 && b2.sizes.length === 2 && b2.custom !== null);

  const r3 = await fetch(`${base}/templates/olburk?widthMm=204&heightMm=110`);
  const b3 = await r3.json();
  check('GET olburk custom size → 200', r3.status === 200 && Math.abs(b3.widthMm - 216) < 0.001 && Math.abs(b3.heightMm - 122) < 0.001);

  check('GET unknown id → 404', (await fetch(`${base}/templates/nope`)).status === 404);
  check('GET __proto__ → 404', (await fetch(`${base}/templates/__proto__`)).status === 404);
  check('GET constructor → 404', (await fetch(`${base}/templates/constructor`)).status === 404);
  check('GET only heightMm → 400', (await fetch(`${base}/templates/olburk?heightMm=110`)).status === 400);
  check('GET non-numeric dim → 400', (await fetch(`${base}/templates/olburk?widthMm=abc&heightMm=110`)).status === 400);
  check('GET negative dim → 400', (await fetch(`${base}/templates/olburk?widthMm=-5&heightMm=110`)).status === 400);
  check('GET zero dim → 400', (await fetch(`${base}/templates/olburk?widthMm=0&heightMm=110`)).status === 400);
  check('GET out-of-range size → 400', (await fetch(`${base}/templates/olburk?widthMm=204&heightMm=999`)).status === 400);
  check('GET dims on fixed peltor → 400', (await fetch(`${base}/templates/peltor?widthMm=100&heightMm=100`)).status === 400);
}

// ---- POST /template-generate ----
{
  const png = await sharp({ create: { width: 100, height: 60, channels: 4, background: { r: 200, g: 40, b: 120, alpha: 1 } } }).png().toBuffer();
  const form = (fields) => {
    const fd = new FormData();
    fd.append('image', new Blob([png], { type: 'image/png' }), 'design.png');
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    return fd;
  };

  const ok = await fetch(`${base}/template-generate`, { method: 'POST', body: form({ templateId: 'olburk', widthMm: '204', heightMm: '110', bgColor: '#f3e627' }) });
  const pdf = Buffer.from(await ok.arrayBuffer());
  check('POST olburk custom size → 200 PDF', ok.status === 200 && pdf.slice(0, 5).toString() === '%PDF-');
  check('POST filename from template id', (ok.headers.get('content-disposition') || '').includes('olburk.pdf'));

  const noImg = await fetch(`${base}/template-generate`, { method: 'POST', body: (() => { const fd = new FormData(); fd.append('templateId', 'olburk'); return fd; })() });
  check('POST without image → 400', noImg.status === 400);

  check('POST unknown template → 400',
    (await fetch(`${base}/template-generate`, { method: 'POST', body: form({ templateId: 'nope' }) })).status === 400);
  check('POST out-of-range size → 400',
    (await fetch(`${base}/template-generate`, { method: 'POST', body: form({ templateId: 'olburk', widthMm: '204', heightMm: '999' }) })).status === 400);
  check('POST single dim → 400',
    (await fetch(`${base}/template-generate`, { method: 'POST', body: form({ templateId: 'olburk', heightMm: '110' }) })).status === 400);
  check('POST peltor without dims still works',
    (await fetch(`${base}/template-generate`, { method: 'POST', body: form({ templateId: 'peltor', bgColor: '#f3e627' }) })).status === 200);
}

server.close();
console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
process.exit(fail ? 1 : 0);
