import express, { type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import fs from 'node:fs';
import path from 'node:path';
import { hashPassword, hashToken, validateMediaUrl, verifyPassword } from './security.ts';

const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseProjectId = fs.existsSync(firebaseConfigPath)
  ? (JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8')) as { projectId?: string }).projectId
  : undefined;

function getFirebaseAdminAuth() {
  if (!firebaseProjectId || firebaseProjectId === 'remixed-project-id') {
    throw new Error('Firebase projectId não configurado.');
  }
  const app = getApps().length ? getApp() : initializeApp({ projectId: firebaseProjectId });
  return getAuth(app);
}

interface FirebaseAuthRequest extends Request {
  firebaseToken?: DecodedIdToken;
}

const BOOTSTRAPPED_ADMIN_EMAIL = 'dyssportoficial@gmail.com';

function normalizeAdminIdentifier(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  const digitsOnly = trimmed.replace(/[.\-/\s]/g, '');
  if (/^\d{8,14}$/.test(digitsOnly)) {
    return digitsOnly;
  }
  return trimmed;
}

async function requireFirebaseUser(
  req: FirebaseAuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Token Firebase ausente.' });
    return;
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    res.status(401).json({ error: 'Token Firebase inválido.' });
    return;
  }

  try {
    const decoded = await getFirebaseAdminAuth().verifyIdToken(idToken);
    if (!decoded.email_verified) {
      res.status(403).json({ error: 'E-mail não verificado no Firebase Auth.' });
      return;
    }
    req.firebaseToken = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Sessão Firebase expirada ou inválida.' });
  }
}

async function requireFirebaseAdmin(
  req: FirebaseAuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  await requireFirebaseUser(req, res, () => {
    const email = req.firebaseToken?.email?.toLowerCase();
    if (email !== BOOTSTRAPPED_ADMIN_EMAIL) {
      res.status(403).json({ error: 'Conta Google sem permissão administrativa.' });
      return;
    }
    next();
  });
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  router.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'LINKCERTO TV HD API', database: 'firestore' });
  });

  // ==================== SERVER-SIDE SCRYPT CRYPTO ====================
  router.post('/crypto/hash-password', requireFirebaseUser, (req, res) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 4 || password.length > 128) {
      res.status(400).json({ error: 'A senha deve ter entre 4 e 128 caracteres.' });
      return;
    }
    const hash = hashPassword(password);
    res.json({ hash });
  });

  router.post('/crypto/verify-password', requireFirebaseUser, (req, res) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const storedHash = typeof req.body?.hash === 'string' ? req.body.hash : '';
    if (!password || !storedHash) {
      res.status(400).json({ valid: false, error: 'Parâmetros inválidos.' });
      return;
    }
    const valid = verifyPassword(password, storedHash);
    res.json({ valid });
  });

  // ==================== ADMIN AUTH STATUS & CREDENTIAL VERIFICATION ====================
  router.get('/admin/auth/status', requireFirebaseAdmin, (_req, res) => {
    const envUsername = process.env.ADMIN_USERNAME?.trim();
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    res.json({
      envConfigured: Boolean(envUsername && envPasscode),
      hasEnvUsername: Boolean(envUsername),
      hasEnvPasscode: Boolean(envPasscode),
    });
  });

  router.post('/admin/auth/verify', requireFirebaseAdmin, (req, res) => {
    const rawUsername = typeof req.body?.username === 'string' ? req.body.username : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const storedUsername = typeof req.body?.storedUsername === 'string' ? req.body.storedUsername : '';
    const storedPasswordHash =
      typeof req.body?.storedPasswordHash === 'string' ? req.body.storedPasswordHash : '';

    const envUsername = process.env.ADMIN_USERNAME?.trim();
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();

    const expectedUsername = envUsername
      ? normalizeAdminIdentifier(envUsername)
      : storedUsername
      ? normalizeAdminIdentifier(storedUsername)
      : '';

    const attemptedUsername = normalizeAdminIdentifier(rawUsername);
    if (!expectedUsername || !attemptedUsername) {
      res.status(400).json({ error: 'Informe o identificador e a senha do administrador.' });
      return;
    }

    if (hashToken(attemptedUsername) !== hashToken(expectedUsername)) {
      res.status(403).json({
        error: 'Acesso restrito. Apenas o administrador autorizado pode acessar este painel.',
      });
      return;
    }

    let validPassword = false;
    if (envPasscode) {
      validPassword = hashToken(password) === hashToken(envPasscode);
    } else if (storedPasswordHash) {
      validPassword = verifyPassword(password, storedPasswordHash);
    }

    if (!validPassword) {
      res.status(401).json({ error: 'Credenciais administrativas inválidas.' });
      return;
    }

    res.json({ ok: true, adminUsername: expectedUsername });
  });

  // ==================== ADMIN M3U8 STREAM TEST ====================
  router.post('/admin/channels/test', requireFirebaseAdmin, async (req, res) => {
    const check = validateMediaUrl(req.body?.stream_url, { allowEmpty: false });
    if (!check.valid) {
      res.status(400).json({ ok: false, error: check.error });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(check.sanitized, {
        method: 'GET',
        signal: controller.signal,
        headers: { 'User-Agent': 'LINKCERTO-TV-HD-Validator/1.0' },
      });
      const text = await response.text();
      const isHlsManifest = text.includes('#EXTM3U');
      res.json({
        ok: response.ok,
        status: response.status,
        isHlsManifest,
        contentType: response.headers.get('content-type') || '',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha na conexão';
      res.json({ ok: false, error: msg });
    } finally {
      clearTimeout(timer);
    }
  });

  // ==================== ANDROID SOURCE BUNDLE EXPORT ====================
  router.get('/admin/android-bundle', requireFirebaseAdmin, (_req, res) => {
    const rootDir = process.cwd();
    const androidDir = path.resolve(rootDir, 'android-app');
    const files: Array<{ path: string; content: string }> = [];

    function walk(currentDir: string) {
      if (!fs.existsSync(currentDir)) return;
      const entries = fs.readdirSync(currentDir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(currentDir, entry.name);
        if (entry.isDirectory()) {
          walk(fullPath);
        } else if (entry.isFile()) {
          const relPath = path.relative(rootDir, fullPath).replace(/\\/g, '/');
          files.push({ path: relPath, content: fs.readFileSync(fullPath, 'utf8') });
        }
      }
    }

    walk(androidDir);
    for (const manual of ['MANUAL_INSTALACAO.md', 'MANUAL_ADMIN.md']) {
      const mPath = path.resolve(rootDir, manual);
      if (fs.existsSync(mPath)) {
        files.push({ path: manual, content: fs.readFileSync(mPath, 'utf8') });
      }
    }

    res.json({ files });
  });

  return router;
}
