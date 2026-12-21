import express, { type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashPassword, hashToken, validateMediaUrl, verifyPassword } from './security';
import {
  TvApiError,
  tvAuthorizePlayback,
  tvFetchCatalog,
  tvGenerateM3uPlaylist,
  tvLoginSubscriber,
  tvLogoutSession,
  tvSaveWatchHistory,
  validateTvBearerSession,
} from './firestoreBridge';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

function resolveProjectRoot(): string {
  if (fs.existsSync(path.resolve(process.cwd(), 'firebase-applet-config.json'))) {
    return process.cwd();
  }
  return path.resolve(__dirname, '..');
}

function resolveFirebaseProjectId(): string | undefined {
  const fromEnv =
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.VITE_FIREBASE_PROJECT_ID?.trim() ||
    process.env.GOOGLE_CLOUD_PROJECT?.trim();
  if (fromEnv && fromEnv !== 'remixed-project-id') {
    return fromEnv;
  }

  try {
    const staticCfg = require('../firebase-applet-config.json') as { projectId?: string };
    if (staticCfg?.projectId && staticCfg.projectId !== 'remixed-project-id') {
      return staticCfg.projectId.trim();
    }
  } catch {
    // Fallback to filesystem lookup
  }

  const candidatePaths = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(__dirname, '../firebase-applet-config.json'),
  ];
  for (const cfgPath of candidatePaths) {
    if (fs.existsSync(cfgPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
        if (parsed.projectId && parsed.projectId !== 'remixed-project-id') {
          return parsed.projectId.trim();
        }
      } catch {
        // Ignore parse errors and try next candidate
      }
    }
  }
  return undefined;
}

function getFirebaseAdminAuth() {
  const firebaseProjectId = resolveFirebaseProjectId();
  if (!firebaseProjectId) {
    throw new Error('Firebase projectId não configurado no servidor.');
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

  let adminAuth: ReturnType<typeof getAuth>;
  try {
    adminAuth = getFirebaseAdminAuth();
  } catch (err) {
    console.error('Firebase Admin config error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro de configuração Firebase no servidor.',
    });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    if (!decoded.email_verified) {
      res.status(403).json({ error: 'E-mail não verificado no Firebase Auth.' });
      return;
    }
    req.firebaseToken = decoded;
    next();
  } catch (err) {
    console.warn('Firebase verifyIdToken failed:', err instanceof Error ? err.message : err);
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
    res.json({
      ok: true,
      service: 'LINKCERTO TV HD API',
      database: 'firestore',
      firebaseConfigured: Boolean(resolveFirebaseProjectId()),
    });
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
        headers: { 'User-Agent': 'VLC/3.0.0-git LibVLC/3.0.0-git', Range: 'bytes=0-4095' },
        redirect: 'follow',
      });
      const finalCheck = validateMediaUrl(response.url || check.sanitized, { allowEmpty: false });
      if (!finalCheck.valid) {
        res.json({ ok: false, error: 'Redirecionamento bloqueado por segurança.' });
        return;
      }

      let sample = '';
      if (response.body) {
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let total = 0;
        while (total < 4096) {
          const { done, value } = await reader.read();
          if (done || !value) break;
          chunks.push(value);
          total += value.byteLength;
        }
        await reader.cancel().catch(() => {});
        sample = Buffer.concat(chunks).subarray(0, 4096).toString('utf8');
      }

      const isHlsManifest = sample.includes('#EXTM3U');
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
    const rootDir = resolveProjectRoot();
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

  // ==================== ROKU TV & ANDROID TV API (FIRESTORE BRIDGE) ====================
  function sendTvError(res: Response, err: unknown) {
    if (err instanceof TvApiError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error('TV API error:', err);
    res.status(500).json({ error: 'Erro interno ao processar requisição da TV.' });
  }

  router.post('/auth/login', async (req, res) => {
    try {
      const username = typeof req.body?.username === 'string' ? req.body.username : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const deviceId = typeof req.body?.device_id === 'string' ? req.body.device_id : 'roku_tv';
      const deviceName = typeof req.body?.device_name === 'string' ? req.body.device_name : 'Roku TV';
      const payload = await tvLoginSubscriber(username, password, deviceId, deviceName);
      res.json(payload);
    } catch (err) {
      sendTvError(res, err);
    }
  });

  router.post('/auth/logout', async (req, res) => {
    await tvLogoutSession(req.headers.authorization);
    res.json({ ok: true });
  });

  router.get('/app/catalog', async (req, res) => {
    try {
      const sess = await validateTvBearerSession(req.headers.authorization);
      const catalog = await tvFetchCatalog(sess.subscriberId);
      res.json(catalog);
    } catch (err) {
      sendTvError(res, err);
    }
  });

  router.post('/playback/authorize', async (req, res) => {
    try {
      const sess = await validateTvBearerSession(req.headers.authorization);
      const itemType = req.body?.item_type;
      const itemId = typeof req.body?.item_id === 'string' ? req.body.item_id : '';
      if (itemType !== 'channel' && itemType !== 'movie' && itemType !== 'episode') {
        res.status(400).json({ error: 'Tipo de mídia inválido.' });
        return;
      }
      const result = await tvAuthorizePlayback(sess, {
        item_type: itemType,
        item_id: itemId,
        series_id: typeof req.body?.series_id === 'string' ? req.body.series_id : undefined,
        season_id: typeof req.body?.season_id === 'string' ? req.body.season_id : undefined,
        channel_password:
          typeof req.body?.channel_password === 'string' ? req.body.channel_password : undefined,
      });
      res.json(result);
    } catch (err) {
      sendTvError(res, err);
    }
  });

  router.post('/app/history', async (req, res) => {
    try {
      const sess = await validateTvBearerSession(req.headers.authorization);
      const itemType = req.body?.item_type;
      const itemId = typeof req.body?.item_id === 'string' ? req.body.item_id : '';
      if ((itemType !== 'channel' && itemType !== 'movie' && itemType !== 'episode') || !itemId) {
        res.status(400).json({ error: 'Dados de histórico inválidos.' });
        return;
      }
      await tvSaveWatchHistory(sess.subscriberId, {
        item_type: itemType,
        item_id: itemId,
        title: typeof req.body?.title === 'string' ? req.body.title : '',
        subtitle: typeof req.body?.subtitle === 'string' ? req.body.subtitle : '',
        poster_url: typeof req.body?.poster_url === 'string' ? req.body.poster_url : '',
        stream_url: typeof req.body?.stream_url === 'string' ? req.body.stream_url : '',
        series_id: typeof req.body?.series_id === 'string' ? req.body.series_id : '',
        season_id: typeof req.body?.season_id === 'string' ? req.body.season_id : '',
        episode_number: Number(req.body?.episode_number) || 0,
        progress_seconds: Number(req.body?.progress_seconds) || 0,
        duration_seconds: Number(req.body?.duration_seconds) || 0,
        completed: Boolean(req.body?.completed),
      });
      res.json({ ok: true });
    } catch (err) {
      sendTvError(res, err);
    }
  });

  async function handleM3uRequest(req: Request, res: Response) {
    try {
      const username = typeof req.query.username === 'string' ? req.query.username : '';
      const password = typeof req.query.password === 'string' ? req.query.password : '';
      const channelPassword =
        typeof req.query.channel_password === 'string' ? req.query.channel_password : '';
      const playlist = await tvGenerateM3uPlaylist(username, password, channelPassword);
      res.setHeader('Content-Type', 'audio/x-mpegurl; charset=utf-8');
      res.setHeader('Content-Disposition', 'inline; filename="linkcerto-tv.m3u"');
      res.send(playlist);
    } catch (err) {
      if (err instanceof TvApiError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Falha ao gerar lista M3U para TV.' });
    }
  }

  router.get('/tv/m3u', handleM3uRequest);
  router.get('/tv/playlist.m3u', handleM3uRequest);

  // ==================== ROKU TV SOURCE BUNDLE EXPORT ====================
  router.get('/admin/roku-bundle', requireFirebaseAdmin, (_req, res) => {
    const rootDir = resolveProjectRoot();
    const rokuDir = path.resolve(rootDir, 'roku-app');
    const files: Array<{ path: string; content: string; encoding: 'utf8' | 'base64' }> = [];

    function walk(currentDir: string) {
      if (!fs.existsSync(currentDir)) return;
      const entries = fs.readdirSync(currentDir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(currentDir, entry.name);
        if (entry.isDirectory()) {
          walk(fullPath);
        } else if (entry.isFile()) {
          // Roku sideloading requires manifest, source/, components/, images/ directly at ZIP root
          const relPath = path.relative(rokuDir, fullPath).replace(/\\/g, '/');
          const isBinary = /\.(png|jpg|jpeg|webp)$/i.test(entry.name);
          files.push({
            path: relPath,
            content: fs.readFileSync(fullPath, isBinary ? 'base64' : 'utf8'),
            encoding: isBinary ? 'base64' : 'utf8',
          });
        }
      }
    }

    walk(rokuDir);
    res.json({ files });
  });

  // ==================== STREAM PROXY WITH VLC USER-AGENT ====================
  const PLAYER_USER_AGENT = 'VLC/3.0.0-git LibVLC/3.0.0-git';

  router.get('/stream/proxy', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const check = validateMediaUrl(rawUrl, { allowEmpty: false });
    if (!check.valid) {
      res.status(400).json({ error: check.error || 'URL de stream inválida.' });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const forwardHeaders: Record<string, string> = {
        'User-Agent': PLAYER_USER_AGENT,
        Accept: '*/*',
      };
      if (typeof req.headers.range === 'string' && req.headers.range) {
        forwardHeaders.Range = req.headers.range;
      }

      const upstream = await fetch(check.sanitized, {
        method: 'GET',
        signal: controller.signal,
        headers: forwardHeaders,
        redirect: 'follow',
      });

      const finalUrl = upstream.url || check.sanitized;
      const finalCheck = validateMediaUrl(finalUrl, { allowEmpty: false });
      if (!finalCheck.valid) {
        res.status(403).json({ error: 'Redirecionamento bloqueado por segurança.' });
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
      const lowerType = contentType.toLowerCase();
      const isPlaylist =
        lowerType.includes('mpegurl') ||
        finalUrl.toLowerCase().split('?')[0].endsWith('.m3u8');

      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'no-store');

      if (isPlaylist) {
        const text = await upstream.text();
        if (!upstream.ok && !text.includes('#EXTM3U')) {
          res.status(upstream.status).send(text);
          return;
        }
        const rewritten = text
          .split(/\r?\n/)
          .map((line) => {
            const trimmed = line.trim();
            if (!trimmed) return line;
            if (trimmed.startsWith('#')) {
              return line.replace(/URI="([^"]+)"/g, (_m, uri: string) => {
                try {
                  const abs = new URL(uri, finalUrl).toString();
                  return `URI="/api/stream/proxy?url=${encodeURIComponent(abs)}"`;
                } catch {
                  return `URI="${uri}"`;
                }
              });
            }
            try {
              const abs = new URL(trimmed, finalUrl).toString();
              return `/api/stream/proxy?url=${encodeURIComponent(abs)}`;
            } catch {
              return line;
            }
          })
          .join('\n');

        res.status(upstream.status);
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
        res.send(rewritten);
        return;
      }

      const arrBuf = await upstream.arrayBuffer();
      const buffer = Buffer.from(arrBuf);

      // Detect playlist even when upstream omits MIME type
      if (buffer.subarray(0, 7).toString('utf8') === '#EXTM3U') {
        const text = buffer.toString('utf8');
        const rewritten = text
          .split(/\r?\n/)
          .map((line) => {
            const trimmed = line.trim();
            if (!trimmed) return line;
            if (trimmed.startsWith('#')) {
              return line.replace(/URI="([^"]+)"/g, (_m, uri: string) => {
                try {
                  const abs = new URL(uri, finalUrl).toString();
                  return `URI="/api/stream/proxy?url=${encodeURIComponent(abs)}"`;
                } catch {
                  return `URI="${uri}"`;
                }
              });
            }
            try {
              const abs = new URL(trimmed, finalUrl).toString();
              return `/api/stream/proxy?url=${encodeURIComponent(abs)}`;
            } catch {
              return line;
            }
          })
          .join('\n');
        res.status(upstream.status);
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
        res.send(rewritten);
        return;
      }

      if (upstream.status === 204 || upstream.status === 304) {
        res.status(upstream.status).end();
        return;
      }

      res.status(upstream.status);
      res.setHeader('Content-Type', contentType);
      const acceptRanges = upstream.headers.get('accept-ranges');
      if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
      const contentRange = upstream.headers.get('content-range');
      if (contentRange) res.setHeader('Content-Range', contentRange);
      res.setHeader('Content-Length', String(buffer.length));
      res.send(buffer);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha ao buscar stream.';
      res.status(502).json({ error: msg });
    } finally {
      clearTimeout(timer);
    }
  });

  return router;
}
