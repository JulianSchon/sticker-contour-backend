import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { resolveTemplate } from '../templates';
import { generateTemplatePdf } from '../services/templatePdf';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 40 * 1024 * 1024 } });
const router = Router();

type ParsedDims =
  | { ok: true; widthMm?: number; heightMm?: number }
  | { ok: false };

/** Parse optional mm dimensions from query/body fields (absent fields stay undefined). */
function parseDims(widthRaw: unknown, heightRaw: unknown): ParsedDims {
  const one = (value: unknown): number | undefined | null => {
    if (value === undefined || value === null || value === '') return undefined;
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const widthMm = one(widthRaw);
  const heightMm = one(heightRaw);
  if (widthMm === null || heightMm === null) return { ok: false };
  return { ok: true, widthMm, heightMm };
}

router.get('/templates/:id', (req: Request, res: Response, next: NextFunction) => {
  try {
    const dims = parseDims(req.query.widthMm, req.query.heightMm);
    if (!dims.ok) {
      res.status(400).json({ error: 'widthMm/heightMm must be positive numbers' });
      return;
    }
    const r = resolveTemplate(req.params.id, dims.widthMm, dims.heightMm);
    if (!r.ok) {
      res.status(r.code === 'not_found' ? 404 : 400).json({ error: r.error });
      return;
    }
    res.json({ ...r.template, sizes: r.sizes, custom: r.custom });
  } catch (err) {
    next(err);
  }
});

function parseHex(hex: unknown): { r: number; g: number; b: number } {
  const m = typeof hex === 'string' && hex.match(/^#?([0-9a-f]{6})$/i);
  if (!m) return { r: 255, g: 255, b: 255 };
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

router.post(
  '/template-generate',
  upload.single('image'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.file) { res.status(400).json({ error: 'No image uploaded' }); return; }
      const dims = parseDims(req.body.widthMm, req.body.heightMm);
      if (!dims.ok) {
        res.status(400).json({ error: 'widthMm/heightMm must be positive numbers' });
        return;
      }
      const r = resolveTemplate(String(req.body.templateId), dims.widthMm, dims.heightMm);
      if (!r.ok) { res.status(400).json({ error: r.error }); return; }
      const bgColor = parseHex(req.body.bgColor);
      const pdf = await generateTemplatePdf(req.file.buffer, r.template, bgColor);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${r.template.id}.pdf"`);
      res.setHeader('Content-Length', pdf.length.toString());
      res.send(pdf);
    } catch (err) {
      next(err);
    }
  },
);

export default router;
