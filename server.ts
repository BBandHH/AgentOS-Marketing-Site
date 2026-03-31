import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { fileURLToPath, pathToFileURL } from 'url';
import { getDb } from './src/lib/db.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const json = express.json();

type AdminTokenPayload = { sub: string; exp: number };

const base64UrlEncode = (buf: Buffer) =>
  buf
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

const base64UrlDecode = (input: string) => {
  const pad = 4 - (input.length % 4 || 4);
  const b64 = (input + '='.repeat(pad)).replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(b64, 'base64');
};

const signToken = (payload: AdminTokenPayload, secret: string) => {
  const body = base64UrlEncode(Buffer.from(JSON.stringify(payload)));
  const sig = base64UrlEncode(crypto.createHmac('sha256', secret).update(body).digest());
  return `${body}.${sig}`;
};

const verifyToken = (token: string, secret: string) => {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = base64UrlEncode(crypto.createHmac('sha256', secret).update(body).digest());
  if (sig !== expected) return null;
  const payload = JSON.parse(base64UrlDecode(body).toString('utf8')) as AdminTokenPayload;
  if (!payload?.exp || Date.now() > payload.exp) return null;
  return payload;
};

export async function startServer(options?: { port?: number; apiOnly?: boolean }) {
  const app = express();
  const PORT = Number(options?.port ?? process.env.PORT ?? 3006);
  const apiOnly = Boolean(options?.apiOnly ?? process.env.API_ONLY === '1');

  const db = getDb();

  app.use(json);
  if (process.env.NODE_ENV !== 'production') {
    app.use((req, res, next) => {
      const origin = String(req.headers.origin || '*');
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
      if (req.method === 'OPTIONS') return res.status(204).end();
      next();
    });
  }

  const uploadDir = path.resolve(process.cwd(), 'uploads');
  try {
    fs.mkdirSync(uploadDir, { recursive: true });
  } catch {}
  app.use('/uploads', express.static(uploadDir));

  const adminPassword = String(process.env.ADMIN_PASSWORD || 'admin').trim();
  const adminSecret = String(process.env.ADMIN_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');

  const requireAdmin = (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const auth = String(req.headers.authorization || '');
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    const payload = token ? verifyToken(token, adminSecret) : null;
    if (!payload) return res.status(401).json({ ok: false, error: 'unauthorized' });
    (req as any).admin = payload;
    next();
  };

  app.get('/api/health', (req, res) => res.json({ ok: true, ts: new Date().toISOString() }));

  app.post('/api/public/leads', (req, res) => {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim();
    const company = String(req.body?.company || '').trim();
    const country = String(req.body?.country || '').trim();
    const website = String(req.body?.website || '').trim();
    const message = String(req.body?.message || '').trim();
    if (!email || !company) return res.status(400).json({ ok: false, error: 'email/company required' });
    const id = `lead_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO public_leads (id, name, email, company, country, website, message, source, status, tags, notes, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, name, email, company, country, website, message, 'website', 'new', '[]', '', now, now);
    res.json({ ok: true, data: { id } });
  });

  app.post('/api/admin/login', (req, res) => {
    const password = String(req.body?.password || '').trim();
    if (!password || password !== adminPassword) return res.status(401).json({ ok: false, error: 'invalid_password' });
    const payload: AdminTokenPayload = { sub: 'admin', exp: Date.now() + 1000 * 60 * 60 * 24 * 7 };
    const token = signToken(payload, adminSecret);
    res.json({ ok: true, data: { token } });
  });

  app.get('/api/admin/me', requireAdmin, (req, res) => {
    res.json({ ok: true, data: { sub: (req as any).admin?.sub || 'admin' } });
  });

  app.get('/api/admin/leads', requireAdmin, (req, res) => {
    const q = String(req.query?.q || '').trim().toLowerCase();
    const status = String(req.query?.status || '').trim().toLowerCase();
    const rows = db.prepare('SELECT * FROM public_leads ORDER BY createdAt DESC LIMIT 500').all();
    const filtered = rows.filter((r: any) => {
      const hay = `${r.name || ''} ${r.email || ''} ${r.company || ''} ${r.country || ''} ${r.website || ''} ${r.message || ''}`.toLowerCase();
      if (q && !hay.includes(q)) return false;
      if (status && String(r.status || '').toLowerCase() !== status) return false;
      return true;
    });
    res.json({ ok: true, data: filtered });
  });

  app.get('/api/admin/leads/:id', requireAdmin, (req, res) => {
    const id = String(req.params.id || '').trim();
    const row = db.prepare('SELECT * FROM public_leads WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ ok: false, error: 'not_found' });
    res.json({ ok: true, data: row });
  });

  app.patch('/api/admin/leads/:id', requireAdmin, (req, res) => {
    const id = String(req.params.id || '').trim();
    const current = db.prepare('SELECT * FROM public_leads WHERE id = ?').get(id) as any;
    if (!current) return res.status(404).json({ ok: false, error: 'not_found' });
    const status = req.body?.status !== undefined ? String(req.body.status) : String(current.status || 'new');
    const notes = req.body?.notes !== undefined ? String(req.body.notes) : String(current.notes || '');
    const tags = req.body?.tags !== undefined ? JSON.stringify(req.body.tags) : String(current.tags || '[]');
    const now = new Date().toISOString();
    db.prepare('UPDATE public_leads SET status=?, notes=?, tags=?, updatedAt=? WHERE id=?').run(status, notes, tags, now, id);
    const row = db.prepare('SELECT * FROM public_leads WHERE id = ?').get(id);
    res.json({ ok: true, data: row });
  });

  app.get('/api/admin/settings', requireAdmin, (req, res) => {
    const rows = db.prepare('SELECT key, value, updatedAt FROM settings').all();
    const map: Record<string, any> = {};
    rows.forEach((r: any) => {
      try {
        map[r.key] = JSON.parse(String(r.value || 'null'));
      } catch {
        map[r.key] = r.value;
      }
    });
    res.json({ ok: true, data: map });
  });

  app.put('/api/admin/settings', requireAdmin, (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const now = new Date().toISOString();
    for (const k of Object.keys(body)) {
      db.prepare(
        'INSERT INTO settings (key, value, updatedAt) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updatedAt=excluded.updatedAt'
      ).run(k, JSON.stringify(body[k]), now);
    }
    res.json({ ok: true });
  });

  if (!apiOnly && process.env.NODE_ENV !== 'production') {
    const hmrPort = Number(process.env.VITE_HMR_PORT || process.env.HMR_PORT || (PORT + 1));
    const vite = await createViteServer({
      configFile: path.join(__dirname, 'vite.config.ts'),
      server: { middlewareMode: true, hmr: { port: hmrPort, clientPort: hmrPort } },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (!apiOnly) {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server: any = await new Promise((resolve) => {
    const s = app.listen(PORT, '0.0.0.0', () => resolve(s));
  });
  return server as any;
}

const isDirectRun = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (isDirectRun) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
