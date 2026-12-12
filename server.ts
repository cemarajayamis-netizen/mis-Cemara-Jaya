import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StaffAuthStore } from './server/authStore.ts';
import type { StaffUserDTO } from './src/types/sipas.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DIST_DIR = path.resolve(__dirname, 'dist');
const IS_PROD =
  process.env.NODE_ENV === 'production' ||
  (process.env.npm_lifecycle_event === 'start' && fs.existsSync(DIST_DIR));

const DATA_DIR = path.resolve(__dirname, 'data');
const AUTH_STORE_PATH = path.resolve(DATA_DIR, 'staff-users.json');

const authStore = new StaffAuthStore({
  filePath: AUTH_STORE_PATH,
});

// Simple in-memory rate limiter for auth login/setup endpoints
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
const MAX_ATTEMPTS = 20;
const WINDOW_MS = 10 * 60 * 1000;

function checkRateLimit(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip || 'local';
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(key, { count: 1, resetAt: now + WINDOW_MS });
    next();
    return;
  }
  entry.count += 1;
  if (entry.count > MAX_ATTEMPTS) {
    res.status(429).json({
      error: 'Terlalu banyak percobaan login. Silakan coba lagi beberapa menit kemudian.',
    });
    return;
  }
  next();
}

function extractBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return undefined;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : undefined;
}

interface AuthedRequest extends Request {
  staffUser?: StaffUserDTO;
  staffToken?: string;
}

function requireStaffAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  const user = authStore.authenticateToken(token);
  if (!user || !token) {
    res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir. Silakan login kembali.' });
    return;
  }
  req.staffUser = user;
  req.staffToken = token;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  requireStaffAuth(req, res, () => {
    if (req.staffUser?.role !== 'admin') {
      res.status(403).json({ error: 'Akses ditolak. Hanya Admin yang dapat mengelola pengguna.' });
      return;
    }
    next();
  });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '128kb' }));

  // Public auth status (tells client whether first-run setup is needed)
  app.get('/api/auth/status', (_req, res) => {
    res.json(authStore.getStatus());
  });

  // One-time initial admin/staff password setup (locks automatically once claimed or env set)
  app.post('/api/auth/setup', checkRateLimit, (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const result = authStore.completeInitialSetup({
      adminUsername: typeof body.adminUsername === 'string' ? body.adminUsername : undefined,
      adminNama: typeof body.adminNama === 'string' ? body.adminNama : undefined,
      adminPassword: typeof body.adminPassword === 'string' ? body.adminPassword : '',
      guruPassword: typeof body.guruPassword === 'string' ? body.guruPassword : undefined,
      kepsekPassword: typeof body.kepsekPassword === 'string' ? body.kepsekPassword : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json({ token: result.token, user: result.user });
  });

  // Username & password login for Admin, Guru/Wali Kelas, Kepala Sekolah
  app.post('/api/auth/login', checkRateLimit, (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const username = typeof body.username === 'string' ? body.username : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const result = authStore.login(username, password);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    // Reset rate limit counter on successful login
    loginAttempts.delete(req.ip || 'local');
    res.json({ token: result.token, user: result.user });
  });

  // Verify active Bearer session
  app.get('/api/auth/me', requireStaffAuth, (req: AuthedRequest, res) => {
    res.json({ user: req.staffUser });
  });

  // Logout & revoke active Bearer session
  app.post('/api/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) authStore.revokeSession(token);
    res.json({ ok: true });
  });

  // Admin-only user management routes
  app.get('/api/users', requireAdmin, (_req, res) => {
    res.json({ users: authStore.listUsers() });
  });

  app.post('/api/users', requireAdmin, (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const result = authStore.createUser({
      username: typeof body.username === 'string' ? body.username : '',
      namaLengkap: typeof body.namaLengkap === 'string' ? body.namaLengkap : '',
      role: body.role,
      password: typeof body.password === 'string' ? body.password : '',
      statusAktif: typeof body.statusAktif === 'boolean' ? body.statusAktif : true,
      allowedTabs: Array.isArray(body.allowedTabs) ? body.allowedTabs : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json({ user: result.user });
  });

  app.patch('/api/users/:id', requireAdmin, (req: AuthedRequest, res) => {
    const id = String(req.params.id || '');
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const result = authStore.updateUser(id, req.staffUser!.id, {
      namaLengkap: typeof body.namaLengkap === 'string' ? body.namaLengkap : undefined,
      role: body.role,
      statusAktif: typeof body.statusAktif === 'boolean' ? body.statusAktif : undefined,
      allowedTabs: Array.isArray(body.allowedTabs) ? body.allowedTabs : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ user: result.user });
  });

  app.patch('/api/users/:id/password', requireAdmin, (req, res) => {
    const id = String(req.params.id || '');
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const result = authStore.updateUserPassword(
      id,
      typeof body.password === 'string' ? body.password : ''
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ user: result.user });
  });

  app.delete('/api/users/:id', requireAdmin, (req: AuthedRequest, res) => {
    const id = String(req.params.id || '');
    const result = authStore.deleteUser(id, req.staffUser!.id);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    if (fs.existsSync(DIST_DIR)) {
      app.use(express.static(DIST_DIR));
      app.get('*', (_req, res) => {
        res.sendFile(path.resolve(DIST_DIR, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SIPAS server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
