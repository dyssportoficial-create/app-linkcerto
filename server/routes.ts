import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { db, logActivity, syncExpiredUsers } from './db.ts';
import {
  createSignedToken,
  hashPassword,
  hashToken,
  validateMediaUrl,
  verifyPassword,
  verifySignedTokenFormat,
} from './security.ts';

interface AuthenticatedRequest extends Request {
  authUser?: {
    id: number;
    name: string;
    username: string;
    created_at: string;
    expires_at: string;
    status: string;
    device_limit: number;
    notes: string;
    updated_at: string;
  };
  sessionId?: number;
  deviceId?: string;
  adminUsername?: string;
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function extractBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  if (!token || !verifySignedTokenFormat(token)) return null;
  return token;
}

function normalizeAdminIdentifier(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  const digitsOnly = trimmed.replace(/[.\-/\s]/g, '');
  if (/^\d{8,14}$/.test(digitsOnly)) {
    return digitsOnly;
  }
  return trimmed;
}

function getConfiguredAdminUsername(): string | null {
  const envUser = process.env.ADMIN_USERNAME?.trim();
  if (envUser && envUser.length > 0) {
    return normalizeAdminIdentifier(envUser);
  }
  const row = db.prepare("SELECT value FROM admin_config WHERE key = 'admin_username'").get() as
    | { value: string }
    | undefined;
  return row?.value ? normalizeAdminIdentifier(row.value) : null;
}

function hasAdminPasswordConfigured(): boolean {
  if (process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0) {
    return true;
  }
  const row = db.prepare("SELECT value FROM admin_config WHERE key = 'admin_password_hash'").get() as
    | { value: string }
    | undefined;
  return Boolean(row?.value);
}

function isAdminSetupRequired(): boolean {
  return !hasAdminPasswordConfigured() || !getConfiguredAdminUsername();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Sessão administrativa ausente ou inválida.' });
    return;
  }
  const tokenHash = hashToken(token);
  const now = new Date().toISOString();
  const session = db
    .prepare(
      "SELECT id, device_id, expires_at, revoked FROM sessions WHERE token_hash = ? AND subject_type = 'admin'"
    )
    .get(tokenHash) as { id: number; device_id: string; expires_at: string; revoked: number } | undefined;

  const authorizedAdmin = getConfiguredAdminUsername();
  if (
    !session ||
    session.revoked === 1 ||
    session.expires_at <= now ||
    !authorizedAdmin ||
    normalizeAdminIdentifier(session.device_id) !== authorizedAdmin
  ) {
    if (session && session.revoked === 0) {
      db.prepare('UPDATE sessions SET revoked = 1 WHERE id = ?').run(session.id);
    }
    res.status(401).json({ error: 'Sessão administrativa expirada ou não autorizada.' });
    return;
  }
  db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?').run(now, session.id);
  req.sessionId = session.id;
  req.adminUsername = authorizedAdmin;
  next();
}

function requireSubscriber(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  syncExpiredUsers();
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ code: 'UNAUTHORIZED', error: 'Autenticação necessária.' });
    return;
  }
  const tokenHash = hashToken(token);
  const now = new Date().toISOString();
  const session = db
    .prepare(
      "SELECT id, user_id, device_id, expires_at, revoked FROM sessions WHERE token_hash = ? AND subject_type = 'user'"
    )
    .get(tokenHash) as
    | { id: number; user_id: number; device_id: string; expires_at: string; revoked: number }
    | undefined;

  if (!session || session.revoked === 1 || session.expires_at <= now || !session.user_id) {
    res.status(401).json({ code: 'SESSION_REVOKED', error: 'Sessão expirada ou revogada pelo servidor.' });
    return;
  }

  const user = db
    .prepare(
      'SELECT id, name, username, created_at, expires_at, status, device_limit, notes, updated_at FROM users WHERE id = ?'
    )
    .get(session.user_id) as AuthenticatedRequest['authUser'] | undefined;

  if (!user) {
    res.status(401).json({ code: 'USER_NOT_FOUND', error: 'Usuário não encontrado.' });
    return;
  }

  if (user.status === 'blocked' || user.status === 'inactive') {
    db.prepare('UPDATE sessions SET revoked = 1 WHERE id = ?').run(session.id);
    res.status(403).json({
      code: 'ACCOUNT_BLOCKED',
      error: 'Acesso bloqueado pelo administrador. Entre em contato com o suporte.',
    });
    return;
  }

  if (user.status === 'expired' || user.expires_at <= now) {
    db.prepare("UPDATE users SET status = 'expired', updated_at = ? WHERE id = ?").run(now, user.id);
    db.prepare('UPDATE sessions SET revoked = 1 WHERE user_id = ?').run(user.id);
    res.status(403).json({
      code: 'ACCOUNT_EXPIRED',
      error: 'Sua assinatura expirou. Solicite a renovação ao administrador.',
    });
    return;
  }

  db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?').run(now, session.id);
  req.authUser = user;
  req.sessionId = session.id;
  req.deviceId = session.device_id;
  next();
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  // ==================== PUBLIC / SETUP STATUS ====================
  router.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'LINKCERTO TV HD API' });
  });

  router.get('/auth/setup-status', (_req, res) => {
    const userCount = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
    res.json({
      hasSubscribers: userCount > 0,
      adminSetupRequired: isAdminSetupRequired(),
    });
  });

  // ==================== ADMIN AUTHENTICATION ====================
  router.get('/admin/auth/status', (_req, res) => {
    res.json({
      setupRequired: isAdminSetupRequired(),
      envManaged: Boolean(
        (process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0) ||
        (process.env.ADMIN_USERNAME && process.env.ADMIN_USERNAME.trim().length > 0)
      ),
      requiresUsername: true,
    });
  });

  router.post('/admin/auth/setup', (req, res) => {
    if (!isAdminSetupRequired()) {
      res.status(409).json({ error: 'Administrador já configurado.' });
      return;
    }

    const rawUsername = typeof req.body?.username === 'string' ? req.body.username : '';
    const normalizedUsername = normalizeAdminIdentifier(rawUsername);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!getConfiguredAdminUsername() && normalizedUsername.length < 3) {
      res.status(400).json({ error: 'Informe o identificador/CPF autorizado do administrador (mínimo 3 caracteres).' });
      return;
    }
    if (!hasAdminPasswordConfigured() && (password.length < 6 || password.length > 128)) {
      res.status(400).json({ error: 'A senha deve ter entre 6 e 128 caracteres.' });
      return;
    }

    const finalUsername = getConfiguredAdminUsername() || normalizedUsername;
    if (!getConfiguredAdminUsername()) {
      db.prepare(
        "INSERT INTO admin_config (key, value) VALUES ('admin_username', ?) ON CONFLICT(key) DO NOTHING"
      ).run(finalUsername);
    }

    if (!hasAdminPasswordConfigured()) {
      const passwordHash = hashPassword(password);
      db.prepare(
        "INSERT INTO admin_config (key, value) VALUES ('admin_password_hash', ?) ON CONFLICT(key) DO NOTHING"
      ).run(passwordHash);
    }

    const { rawToken, tokenHash } = createSignedToken();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 12 * 60 * 60 * 1000).toISOString();
    const ip = getClientIp(req);
    db.prepare(
      "INSERT INTO sessions (token_hash, subject_type, user_id, device_id, device_name, ip, created_at, expires_at, last_seen_at, revoked) VALUES (?, 'admin', NULL, ?, 'Painel Administrativo Web', ?, ?, ?, ?, 0)"
    ).run(tokenHash, finalUsername, ip, now.toISOString(), expiresAt, now.toISOString());

    logActivity('admin', finalUsername, 'SETUP_ADMIN', 'Sistema', 'Administrador exclusivo configurado', ip);
    res.json({ token: rawToken, expiresAt, adminUsername: finalUsername });
  });

  router.post('/admin/auth/login', (req, res) => {
    const rawUsername = typeof req.body?.username === 'string' ? req.body.username : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!rawUsername.trim() || !password) {
      res.status(400).json({ error: 'Informe o usuário/CPF e a senha do administrador.' });
      return;
    }
    if (isAdminSetupRequired()) {
      res.status(403).json({ error: 'Configure o administrador exclusivo antes de entrar.' });
      return;
    }

    const ip = getClientIp(req);
    const configuredUsername = getConfiguredAdminUsername();
    const attemptedUsername = normalizeAdminIdentifier(rawUsername);

    if (!configuredUsername || hashToken(attemptedUsername) !== hashToken(configuredUsername)) {
      logActivity(
        'admin',
        attemptedUsername || 'Desconhecido',
        'ADMIN_LOGIN_NEGADO',
        'Painel Admin',
        'Identificador sem permissão administrativa',
        ip
      );
      res.status(403).json({
        error: 'Acesso restrito. Apenas o administrador autorizado pode acessar este painel.',
      });
      return;
    }

    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    let valid = false;

    if (envPasscode) {
      valid = hashToken(password) === hashToken(envPasscode);
    } else {
      const row = db
        .prepare("SELECT value FROM admin_config WHERE key = 'admin_password_hash'")
        .get() as { value: string } | undefined;
      if (row) {
        valid = verifyPassword(password, row.value);
      }
    }

    if (!valid) {
      logActivity('admin', configuredUsername, 'ADMIN_LOGIN_FALHA', 'Painel Admin', 'Senha incorreta', ip);
      res.status(401).json({ error: 'Credenciais administrativas inválidas.' });
      return;
    }

    const { rawToken, tokenHash } = createSignedToken();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 12 * 60 * 60 * 1000).toISOString();
    db.prepare(
      "INSERT INTO sessions (token_hash, subject_type, user_id, device_id, device_name, ip, created_at, expires_at, last_seen_at, revoked) VALUES (?, 'admin', NULL, ?, 'Painel Administrativo Web', ?, ?, ?, ?, 0)"
    ).run(tokenHash, configuredUsername, ip, now.toISOString(), expiresAt, now.toISOString());

    logActivity('admin', configuredUsername, 'ADMIN_LOGIN', 'Painel Admin', 'Acesso administrativo autenticado', ip);
    res.json({ token: rawToken, expiresAt, adminUsername: configuredUsername });
  });

  router.post('/admin/auth/logout', requireAdmin, (req: AuthenticatedRequest, res) => {
    if (req.sessionId) {
      db.prepare('UPDATE sessions SET revoked = 1 WHERE id = ?').run(req.sessionId);
    }
    res.json({ ok: true });
  });

  // ==================== SUBSCRIBER AUTHENTICATION ====================
  router.post('/auth/login', (req, res) => {
    syncExpiredUsers();
    const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const deviceId = typeof req.body?.deviceId === 'string' && req.body.deviceId.trim()
      ? req.body.deviceId.trim().slice(0, 80)
      : 'web-browser';
    const deviceName = typeof req.body?.deviceName === 'string' && req.body.deviceName.trim()
      ? req.body.deviceName.trim().slice(0, 80)
      : 'Navegador / Smart TV';

    if (!username || !password) {
      res.status(400).json({ code: 'INVALID_INPUT', error: 'Informe usuário e senha.' });
      return;
    }

    const ip = getClientIp(req);
    const userRow = db
      .prepare('SELECT * FROM users WHERE lower(username) = ?')
      .get(username) as
      | {
          id: number;
          name: string;
          username: string;
          password_hash: string;
          created_at: string;
          expires_at: string;
          status: string;
          device_limit: number;
          notes: string;
          updated_at: string;
        }
      | undefined;

    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      logActivity('user', username, 'LOGIN_FALHA', username, 'Usuário ou senha inválidos', ip);
      res.status(401).json({ code: 'INVALID_CREDENTIALS', error: 'Usuário ou senha inválidos.' });
      return;
    }

    const now = new Date();
    const nowIso = now.toISOString();

    if (userRow.status === 'blocked' || userRow.status === 'inactive') {
      logActivity('user', userRow.username, 'LOGIN_BLOQUEADO', userRow.username, 'Conta bloqueada ou inativa', ip);
      res.status(403).json({
        code: 'ACCOUNT_BLOCKED',
        error: 'Sua conta está bloqueada ou desativada. Entre em contato com o administrador.',
      });
      return;
    }

    if (userRow.status === 'expired' || userRow.expires_at <= nowIso) {
      db.prepare("UPDATE users SET status = 'expired', updated_at = ? WHERE id = ?").run(nowIso, userRow.id);
      db.prepare('UPDATE sessions SET revoked = 1 WHERE user_id = ?').run(userRow.id);
      logActivity('user', userRow.username, 'LOGIN_EXPIRADO', userRow.username, 'Validade expirada', ip);
      res.status(403).json({
        code: 'ACCOUNT_EXPIRED',
        error: 'Seu acesso expirou. Solicite a renovação ao administrador.',
      });
      return;
    }

    // Check simultaneous device limit
    const activeSessions = db
      .prepare(
        "SELECT id, device_id FROM sessions WHERE user_id = ? AND subject_type = 'user' AND revoked = 0 AND expires_at > ?"
      )
      .all(userRow.id, nowIso) as Array<{ id: number; device_id: string }>;

    const sameDevice = activeSessions.find((s) => s.device_id === deviceId);
    if (sameDevice) {
      db.prepare('UPDATE sessions SET revoked = 1 WHERE id = ?').run(sameDevice.id);
    } else if (activeSessions.length >= userRow.device_limit) {
      logActivity(
        'user',
        userRow.username,
        'LIMITE_DISPOSITIVOS',
        userRow.username,
        `Limite ${userRow.device_limit} atingido`,
        ip
      );
      res.status(403).json({
        code: 'DEVICE_LIMIT_REACHED',
        error: `Limite de dispositivos simultâneos (${userRow.device_limit}) atingido. Encerre outro acesso ou contate o administrador.`,
      });
      return;
    }

    const { rawToken, tokenHash } = createSignedToken();
    const max24h = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
    const sessionExpiry = userRow.expires_at < max24h ? userRow.expires_at : max24h;

    db.prepare(
      "INSERT INTO sessions (token_hash, subject_type, user_id, device_id, device_name, ip, created_at, expires_at, last_seen_at, revoked) VALUES (?, 'user', ?, ?, ?, ?, ?, ?, ?, 0)"
    ).run(tokenHash, userRow.id, deviceId, deviceName, ip, nowIso, sessionExpiry, nowIso);

    logActivity('user', userRow.username, 'USER_LOGIN', deviceName, 'Acesso liberado pelo servidor', ip);

    const { password_hash: _omitted, ...safeUser } = userRow;
    res.json({
      token: rawToken,
      user: safeUser,
      deviceId,
    });
  });

  router.get('/auth/session', requireSubscriber, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.authUser, deviceId: req.deviceId });
  });

  router.post('/auth/logout', requireSubscriber, (req: AuthenticatedRequest, res) => {
    if (req.sessionId) {
      db.prepare('UPDATE sessions SET revoked = 1 WHERE id = ?').run(req.sessionId);
    }
    if (req.authUser) {
      logActivity('user', req.authUser.username, 'USER_LOGOUT', req.deviceId || '', 'Sessão encerrada pelo usuário', getClientIp(req));
    }
    res.json({ ok: true });
  });

  // ==================== SUBSCRIBER CONTENT & PLAYBACK ====================
  router.get('/app/catalog', requireSubscriber, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const channels = db
      .prepare("SELECT * FROM channels WHERE status = 'active' ORDER BY sort_order ASC, id ASC")
      .all();
    const movies = db
      .prepare("SELECT * FROM movies WHERE status = 'active' ORDER BY featured DESC, id DESC")
      .all()
      .map((m: Record<string, unknown>) => ({ ...m, featured: Boolean(m.featured) }));

    const seriesRows = db
      .prepare("SELECT * FROM series WHERE status = 'active' ORDER BY featured DESC, id DESC")
      .all() as Array<Record<string, unknown>>;
    const seasonsRows = db.prepare('SELECT * FROM seasons ORDER BY season_number ASC').all() as Array<{
      id: number;
      series_id: number;
      season_number: number;
      title: string;
    }>;
    const episodesRows = db
      .prepare("SELECT * FROM episodes WHERE status = 'active' ORDER BY episode_number ASC")
      .all() as Array<{
      id: number;
      series_id: number;
      season_id: number;
      episode_number: number;
      title: string;
      description: string;
      duration_minutes: number;
      stream_url: string;
      status: string;
    }>;

    const series = seriesRows.map((s) => {
      const sSeasons = seasonsRows
        .filter((se) => se.series_id === s.id)
        .map((se) => ({
          ...se,
          episodes: episodesRows.filter((ep) => ep.season_id === se.id),
        }));
      return { ...s, featured: Boolean(s.featured), seasons: sSeasons };
    });

    const favorites = db
      .prepare('SELECT id, item_type, item_id, created_at FROM favorites WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId);

    const historyRows = db
      .prepare('SELECT * FROM watch_history WHERE user_id = ? ORDER BY updated_at DESC LIMIT 40')
      .all(userId) as Array<{
      id: number;
      item_type: 'channel' | 'movie' | 'episode';
      item_id: number;
      progress_seconds: number;
      duration_seconds: number;
      completed: number;
      updated_at: string;
    }>;

    const history = historyRows
      .map((h) => {
        if (h.item_type === 'movie') {
          const m = movies.find((x: Record<string, unknown>) => x.id === h.item_id) as
            | Record<string, unknown>
            | undefined;
          if (!m) return null;
          return {
            ...h,
            completed: Boolean(h.completed),
            title: m.title,
            subtitle: `${m.genre} · ${m.release_year}`,
            poster_url: m.poster_url,
            stream_url: m.stream_url,
          };
        }
        if (h.item_type === 'episode') {
          const ep = episodesRows.find((x) => x.id === h.item_id);
          if (!ep) return null;
          const ser = seriesRows.find((x) => x.id === ep.series_id);
          return {
            ...h,
            completed: Boolean(h.completed),
            title: ser ? `${ser.title}` : ep.title,
            subtitle: `Ep. ${ep.episode_number} · ${ep.title}`,
            poster_url: ser ? ser.poster_url : '',
            stream_url: ep.stream_url,
            series_id: ep.series_id,
            season_id: ep.season_id,
            episode_number: ep.episode_number,
          };
        }
        if (h.item_type === 'channel') {
          const ch = channels.find((x: Record<string, unknown>) => x.id === h.item_id) as
            | Record<string, unknown>
            | undefined;
          if (!ch) return null;
          return {
            ...h,
            completed: Boolean(h.completed),
            title: ch.name,
            subtitle: `Ao vivo · ${ch.category}`,
            poster_url: ch.logo_url,
            stream_url: ch.stream_url,
          };
        }
        return null;
      })
      .filter(Boolean);

    res.json({ channels, movies, series, favorites, history });
  });

  router.post('/playback/authorize', requireSubscriber, (req: AuthenticatedRequest, res) => {
    const itemType = req.body?.itemType;
    const itemId = Number(req.body?.itemId);
    if (!['channel', 'movie', 'episode'].includes(itemType) || !Number.isInteger(itemId) || itemId <= 0) {
      res.status(400).json({ error: 'Item de reprodução inválido.' });
      return;
    }

    let streamUrl = '';
    let title = '';
    let subtitle = '';

    if (itemType === 'channel') {
      const ch = db
        .prepare("SELECT name, category, stream_url FROM channels WHERE id = ? AND status = 'active'")
        .get(itemId) as { name: string; category: string; stream_url: string } | undefined;
      if (!ch) {
        res.status(404).json({ error: 'Canal indisponível ou desativado.' });
        return;
      }
      streamUrl = ch.stream_url;
      title = ch.name;
      subtitle = ch.category;
    } else if (itemType === 'movie') {
      const m = db
        .prepare("SELECT title, genre, release_year, stream_url FROM movies WHERE id = ? AND status = 'active'")
        .get(itemId) as { title: string; genre: string; release_year: number; stream_url: string } | undefined;
      if (!m) {
        res.status(404).json({ error: 'Filme indisponível ou desativado.' });
        return;
      }
      streamUrl = m.stream_url;
      title = m.title;
      subtitle = `${m.genre} · ${m.release_year}`;
    } else if (itemType === 'episode') {
      const ep = db
        .prepare("SELECT e.title, e.episode_number, e.stream_url, s.title as series_title FROM episodes e JOIN series s ON s.id = e.series_id WHERE e.id = ? AND e.status = 'active' AND s.status = 'active'")
        .get(itemId) as
        | { title: string; episode_number: number; stream_url: string; series_title: string }
        | undefined;
      if (!ep) {
        res.status(404).json({ error: 'Episódio indisponível ou desativado.' });
        return;
      }
      streamUrl = ep.stream_url;
      title = ep.series_title;
      subtitle = `Ep. ${ep.episode_number} — ${ep.title}`;
    }

    logActivity(
      'user',
      req.authUser!.username,
      'PLAY_AUTORIZADO',
      title,
      `${itemType}#${itemId}`,
      getClientIp(req)
    );

    res.json({
      authorized: true,
      streamUrl,
      title,
      subtitle,
    });
  });

  router.post('/app/favorites/toggle', requireSubscriber, (req: AuthenticatedRequest, res) => {
    const itemType = req.body?.itemType;
    const itemId = Number(req.body?.itemId);
    if (!['channel', 'movie', 'series'].includes(itemType) || !Number.isInteger(itemId) || itemId <= 0) {
      res.status(400).json({ error: 'Parâmetros inválidos.' });
      return;
    }

    const userId = req.authUser!.id;
    const existing = db
      .prepare('SELECT id FROM favorites WHERE user_id = ? AND item_type = ? AND item_id = ?')
      .get(userId, itemType, itemId) as { id: number } | undefined;

    if (existing) {
      db.prepare('DELETE FROM favorites WHERE id = ?').run(existing.id);
      res.json({ favorited: false });
    } else {
      db.prepare('INSERT INTO favorites (user_id, item_type, item_id, created_at) VALUES (?, ?, ?, ?)').run(
        userId,
        itemType,
        itemId,
        new Date().toISOString()
      );
      res.json({ favorited: true });
    }
  });

  router.post('/app/history', requireSubscriber, (req: AuthenticatedRequest, res) => {
    const itemType = req.body?.itemType;
    const itemId = Number(req.body?.itemId);
    const progressSeconds = Math.max(0, Math.floor(Number(req.body?.progressSeconds) || 0));
    const durationSeconds = Math.max(0, Math.floor(Number(req.body?.durationSeconds) || 0));
    const completed = Boolean(req.body?.completed) ? 1 : 0;

    if (!['channel', 'movie', 'episode'].includes(itemType) || !Number.isInteger(itemId) || itemId <= 0) {
      res.status(400).json({ error: 'Dados de histórico inválidos.' });
      return;
    }

    const userId = req.authUser!.id;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO watch_history (user_id, item_type, item_id, progress_seconds, duration_seconds, completed, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, item_type, item_id)
       DO UPDATE SET progress_seconds = excluded.progress_seconds, duration_seconds = excluded.duration_seconds, completed = excluded.completed, updated_at = excluded.updated_at`
    ).run(userId, itemType, itemId, progressSeconds, durationSeconds, completed, now);

    res.json({ ok: true });
  });

  router.get('/app/account', requireSubscriber, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const now = new Date().toISOString();
    const sessions = db
      .prepare(
        "SELECT id, device_id, device_name, ip, created_at, expires_at, last_seen_at FROM sessions WHERE user_id = ? AND subject_type = 'user' AND revoked = 0 AND expires_at > ? ORDER BY last_seen_at DESC"
      )
      .all(userId, now);

    res.json({
      user: req.authUser,
      currentSessionId: req.sessionId,
      sessions,
    });
  });

  router.post('/app/account/revoke-device', requireSubscriber, (req: AuthenticatedRequest, res) => {
    const sessionId = Number(req.body?.sessionId);
    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      res.status(400).json({ error: 'Sessão inválida.' });
      return;
    }
    db.prepare('UPDATE sessions SET revoked = 1 WHERE id = ? AND user_id = ?').run(
      sessionId,
      req.authUser!.id
    );
    res.json({ ok: true });
  });

  // ==================== ADMIN DASHBOARD & LOGS ====================
  router.get('/admin/dashboard', requireAdmin, (req: AuthenticatedRequest, res) => {
    syncExpiredUsers();
    const now = new Date().toISOString();
    const totalUsers = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
    const activeUsers = (db.prepare("SELECT COUNT(*) as c FROM users WHERE status = 'active'").get() as { c: number }).c;
    const blockedUsers = (db.prepare("SELECT COUNT(*) as c FROM users WHERE status IN ('blocked', 'inactive')").get() as { c: number }).c;
    const expiredUsers = (db.prepare("SELECT COUNT(*) as c FROM users WHERE status = 'expired'").get() as { c: number }).c;
    const totalChannels = (db.prepare('SELECT COUNT(*) as c FROM channels').get() as { c: number }).c;
    const totalMovies = (db.prepare('SELECT COUNT(*) as c FROM movies').get() as { c: number }).c;
    const totalSeries = (db.prepare('SELECT COUNT(*) as c FROM series').get() as { c: number }).c;
    const activeSessions = (
      db
        .prepare("SELECT COUNT(*) as c FROM sessions WHERE subject_type = 'user' AND revoked = 0 AND expires_at > ?")
        .get(now) as { c: number }
    ).c;

    const recentUsers = db
      .prepare(
        'SELECT id, name, username, created_at, expires_at, status, device_limit, notes, updated_at FROM users ORDER BY id DESC LIMIT 6'
      )
      .all();

    const channelCats = db
      .prepare('SELECT category as label, COUNT(*) as count FROM channels GROUP BY category')
      .all() as Array<{ label: string; count: number }>;

    const recentLogs = db
      .prepare('SELECT * FROM activity_logs ORDER BY id DESC LIMIT 25')
      .all();

    res.json({
      adminUsername: req.adminUsername || 'admin',
      totalUsers,
      activeUsers,
      blockedUsers,
      expiredUsers,
      totalChannels,
      totalMovies,
      totalSeries,
      activeSessions,
      recentUsers,
      usageByCategory: channelCats,
      recentLogs,
    });
  });

  router.get('/admin/logs', requireAdmin, (_req, res) => {
    const logs = db.prepare('SELECT * FROM activity_logs ORDER BY id DESC LIMIT 100').all();
    res.json({ logs });
  });

  // ==================== ADMIN USERS MANAGEMENT ====================
  router.get('/admin/users', requireAdmin, (req, res) => {
    syncExpiredUsers();
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const now = new Date().toISOString();

    let query =
      'SELECT u.id, u.name, u.username, u.created_at, u.expires_at, u.status, u.device_limit, u.notes, u.updated_at, (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.revoked = 0 AND s.expires_at > ?) as active_sessions FROM users u WHERE 1=1';
    const params: Array<string | number> = [now];

    if (search) {
      query += ' AND (lower(u.name) LIKE ? OR lower(u.username) LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }
    if (status && status !== 'all') {
      query += ' AND u.status = ?';
      params.push(status);
    }
    query += ' ORDER BY u.id DESC';

    const users = db.prepare(query).all(...params);
    res.json({ users });
  });

  router.post('/admin/users', requireAdmin, (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const deviceLimit = Math.max(1, Math.min(20, Number(req.body?.device_limit) || 2));
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 500) : '';
    const status = ['active', 'blocked', 'inactive'].includes(req.body?.status)
      ? req.body.status
      : 'active';

    let expiresAt = typeof req.body?.expires_at === 'string' ? req.body.expires_at.trim() : '';
    if (!expiresAt) {
      const days = Math.max(1, Number(req.body?.validity_days) || 30);
      expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
    } else {
      const parsedDate = new Date(expiresAt);
      if (Number.isNaN(parsedDate.getTime())) {
        res.status(400).json({ error: 'Data de validade inválida.' });
        return;
      }
      expiresAt = parsedDate.toISOString();
    }

    if (!name || !username || username.length < 3 || password.length < 4) {
      res.status(400).json({
        error: 'Informe nome, usuário (mínimo 3 caracteres) e senha (mínimo 4 caracteres).',
      });
      return;
    }

    const exists = db.prepare('SELECT id FROM users WHERE lower(username) = ?').get(username);
    if (exists) {
      res.status(409).json({ error: 'Este nome de usuário já está em uso.' });
      return;
    }

    const now = new Date().toISOString();
    const finalStatus = expiresAt <= now ? 'expired' : status;
    const passwordHash = hashPassword(password);

    const result = db
      .prepare(
        'INSERT INTO users (name, username, password_hash, created_at, expires_at, status, device_limit, notes, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(name, username, passwordHash, now, expiresAt, finalStatus, deviceLimit, notes, now);

    logActivity(
      'admin',
      'Administrador',
      'USUARIO_CRIADO',
      username,
      `Validade até ${expiresAt.slice(0, 10)} · ${deviceLimit} telas`,
      getClientIp(req)
    );

    const created = db
      .prepare(
        'SELECT id, name, username, created_at, expires_at, status, device_limit, notes, updated_at FROM users WHERE id = ?'
      )
      .get(Number(result.lastInsertRowid));
    res.status(201).json({ user: created });
  });

  router.put('/admin/users/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }

    const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as
      | { id: number; username: string; status: string; expires_at: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }

    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const newPassword = typeof req.body?.password === 'string' ? req.body.password : '';
    const deviceLimit = Math.max(1, Math.min(20, Number(req.body?.device_limit) || 2));
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 500) : '';
    const status = ['active', 'blocked', 'expired', 'inactive'].includes(req.body?.status)
      ? req.body.status
      : existing.status;

    const expiresDate = new Date(req.body?.expires_at || existing.expires_at);
    if (!name || !username || Number.isNaN(expiresDate.getTime())) {
      res.status(400).json({ error: 'Dados do usuário inválidos.' });
      return;
    }
    const expiresAt = expiresDate.toISOString();
    const now = new Date().toISOString();

    const duplicate = db
      .prepare('SELECT id FROM users WHERE lower(username) = ? AND id != ?')
      .get(username, id);
    if (duplicate) {
      res.status(409).json({ error: 'Outro usuário já usa este login.' });
      return;
    }

    if (newPassword && newPassword.length >= 4) {
      const passwordHash = hashPassword(newPassword);
      db.prepare(
        'UPDATE users SET name = ?, username = ?, password_hash = ?, expires_at = ?, status = ?, device_limit = ?, notes = ?, updated_at = ? WHERE id = ?'
      ).run(name, username, passwordHash, expiresAt, status, deviceLimit, notes, now, id);
    } else {
      db.prepare(
        'UPDATE users SET name = ?, username = ?, expires_at = ?, status = ?, device_limit = ?, notes = ?, updated_at = ? WHERE id = ?'
      ).run(name, username, expiresAt, status, deviceLimit, notes, now, id);
    }

    if (status !== 'active') {
      db.prepare('UPDATE sessions SET revoked = 1 WHERE user_id = ?').run(id);
    }

    logActivity('admin', 'Administrador', 'USUARIO_EDITADO', username, `Status: ${status}`, getClientIp(req));
    const updated = db
      .prepare(
        'SELECT id, name, username, created_at, expires_at, status, device_limit, notes, updated_at FROM users WHERE id = ?'
      )
      .get(id);
    res.json({ user: updated });
  });

  router.post('/admin/users/:id/action', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const action = req.body?.action;
    const days = Math.max(1, Math.min(3650, Number(req.body?.days) || 30));

    const user = db.prepare('SELECT id, username, expires_at, status FROM users WHERE id = ?').get(id) as
      | { id: number; username: string; expires_at: string; status: string }
      | undefined;
    if (!user) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const ip = getClientIp(req);

    if (action === 'block' || action === 'deactivate') {
      const nextStatus = action === 'block' ? 'blocked' : 'inactive';
      db.prepare('UPDATE users SET status = ?, updated_at = ? WHERE id = ?').run(nextStatus, nowIso, id);
      db.prepare('UPDATE sessions SET revoked = 1 WHERE user_id = ?').run(id);
      logActivity('admin', 'Administrador', 'ACESSO_BLOQUEADO', user.username, `Ação: ${action}`, ip);
    } else if (action === 'unblock' || action === 'activate') {
      const currentExp = new Date(user.expires_at);
      const nextExp = currentExp <= now ? new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString() : user.expires_at;
      db.prepare("UPDATE users SET status = 'active', expires_at = ?, updated_at = ? WHERE id = ?").run(nextExp, nowIso, id);
      logActivity('admin', 'Administrador', 'ACESSO_LIBERADO', user.username, 'Conta reativada', ip);
    } else if (action === 'renew') {
      const base = new Date(user.expires_at) > now ? new Date(user.expires_at) : now;
      const nextExp = new Date(base.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
      db.prepare("UPDATE users SET status = 'active', expires_at = ?, updated_at = ? WHERE id = ?").run(nextExp, nowIso, id);
      logActivity('admin', 'Administrador', 'ACESSO_RENOVADO', user.username, `+${days} dias`, ip);
    } else if (action === 'revoke_sessions') {
      db.prepare('UPDATE sessions SET revoked = 1 WHERE user_id = ?').run(id);
      logActivity('admin', 'Administrador', 'SESSOES_REVOGADAS', user.username, 'Sessões encerradas imediatamente', ip);
    } else {
      res.status(400).json({ error: 'Ação inválida.' });
      return;
    }

    const updated = db
      .prepare(
        'SELECT id, name, username, created_at, expires_at, status, device_limit, notes, updated_at FROM users WHERE id = ?'
      )
      .get(id);
    res.json({ user: updated });
  });

  router.delete('/admin/users/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const user = db.prepare('SELECT username FROM users WHERE id = ?').get(id) as
      | { username: string }
      | undefined;
    if (!user) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }
    db.prepare('DELETE FROM users WHERE id = ?').run(id);
    logActivity('admin', 'Administrador', 'USUARIO_EXCLUIDO', user.username, '', getClientIp(req));
    res.json({ ok: true });
  });

  // ==================== ADMIN CHANNELS ====================
  router.get('/admin/channels', requireAdmin, (_req, res) => {
    const channels = db.prepare('SELECT * FROM channels ORDER BY sort_order ASC, id ASC').all();
    res.json({ channels });
  });

  router.post('/admin/channels', requireAdmin, (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const category = typeof req.body?.category === 'string' ? req.body.category.trim() : 'Geral';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const status = req.body?.status === 'inactive' ? 'inactive' : 'active';
    const sortOrder = Number(req.body?.sort_order) || 0;

    const streamCheck = validateMediaUrl(req.body?.stream_url, { allowEmpty: false });
    if (!streamCheck.valid) {
      res.status(400).json({ error: `URL M3U8 inválida: ${streamCheck.error}` });
      return;
    }
    const logoCheck = validateMediaUrl(req.body?.logo_url, { allowEmpty: true, allowLocalAsset: true });
    if (!logoCheck.valid) {
      res.status(400).json({ error: `URL do logotipo inválida: ${logoCheck.error}` });
      return;
    }
    if (!name) {
      res.status(400).json({ error: 'Informe o nome do canal.' });
      return;
    }

    const now = new Date().toISOString();
    const result = db
      .prepare(
        'INSERT INTO channels (name, logo_url, stream_url, category, description, status, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(name, logoCheck.sanitized, streamCheck.sanitized, category, description, status, sortOrder, now);

    logActivity('admin', 'Administrador', 'CANAL_CRIADO', name, category, getClientIp(req));
    const channel = db.prepare('SELECT * FROM channels WHERE id = ?').get(Number(result.lastInsertRowid));
    res.status(201).json({ channel });
  });

  router.put('/admin/channels/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT id FROM channels WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Canal não encontrado.' });
      return;
    }

    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const category = typeof req.body?.category === 'string' ? req.body.category.trim() : 'Geral';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const status = req.body?.status === 'inactive' ? 'inactive' : 'active';
    const sortOrder = Number(req.body?.sort_order) || 0;

    const streamCheck = validateMediaUrl(req.body?.stream_url, { allowEmpty: false });
    if (!streamCheck.valid) {
      res.status(400).json({ error: `URL M3U8 inválida: ${streamCheck.error}` });
      return;
    }
    const logoCheck = validateMediaUrl(req.body?.logo_url, { allowEmpty: true, allowLocalAsset: true });
    if (!logoCheck.valid) {
      res.status(400).json({ error: `URL do logotipo inválida: ${logoCheck.error}` });
      return;
    }
    if (!name) {
      res.status(400).json({ error: 'Informe o nome do canal.' });
      return;
    }

    db.prepare(
      'UPDATE channels SET name = ?, logo_url = ?, stream_url = ?, category = ?, description = ?, status = ?, sort_order = ? WHERE id = ?'
    ).run(name, logoCheck.sanitized, streamCheck.sanitized, category, description, status, sortOrder, id);

    logActivity('admin', 'Administrador', 'CANAL_EDITADO', name, status, getClientIp(req));
    const channel = db.prepare('SELECT * FROM channels WHERE id = ?').get(id);
    res.json({ channel });
  });

  router.delete('/admin/channels/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const ch = db.prepare('SELECT name FROM channels WHERE id = ?').get(id) as { name: string } | undefined;
    if (!ch) {
      res.status(404).json({ error: 'Canal não encontrado.' });
      return;
    }
    db.prepare('DELETE FROM channels WHERE id = ?').run(id);
    logActivity('admin', 'Administrador', 'CANAL_EXCLUIDO', ch.name, '', getClientIp(req));
    res.json({ ok: true });
  });

  router.post('/admin/channels/test', requireAdmin, async (req, res) => {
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

  // ==================== ADMIN MOVIES ====================
  router.get('/admin/movies', requireAdmin, (_req, res) => {
    const movies = db
      .prepare('SELECT * FROM movies ORDER BY featured DESC, id DESC')
      .all()
      .map((m: Record<string, unknown>) => ({ ...m, featured: Boolean(m.featured) }));
    res.json({ movies });
  });

  router.post('/admin/movies', requireAdmin, (req, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const genre = typeof req.body?.genre === 'string' ? req.body.genre.trim() : 'Drama';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const releaseYear = Number(req.body?.release_year) || new Date().getFullYear();
    const rating = typeof req.body?.rating === 'string' ? req.body.rating.trim() : '12+';
    const durationMinutes = Math.max(1, Number(req.body?.duration_minutes) || 90);
    const featured = req.body?.featured ? 1 : 0;
    const status = req.body?.status === 'inactive' ? 'inactive' : 'active';

    const streamCheck = validateMediaUrl(req.body?.stream_url, { allowEmpty: false });
    if (!streamCheck.valid) {
      res.status(400).json({ error: `URL do filme inválida: ${streamCheck.error}` });
      return;
    }
    const posterCheck = validateMediaUrl(req.body?.poster_url, { allowEmpty: true, allowLocalAsset: true });
    const bannerCheck = validateMediaUrl(req.body?.banner_url, { allowEmpty: true, allowLocalAsset: true });
    const trailerCheck = validateMediaUrl(req.body?.trailer_url, { allowEmpty: true });

    if (!posterCheck.valid || !bannerCheck.valid || !trailerCheck.valid) {
      res.status(400).json({ error: 'Uma das URLs informadas (poster, banner ou trailer) é inválida.' });
      return;
    }
    if (!title) {
      res.status(400).json({ error: 'Informe o título do filme.' });
      return;
    }

    const now = new Date().toISOString();
    const result = db
      .prepare(
        'INSERT INTO movies (title, poster_url, banner_url, description, genre, release_year, rating, duration_minutes, stream_url, trailer_url, featured, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        title,
        posterCheck.sanitized,
        bannerCheck.sanitized,
        description,
        genre,
        releaseYear,
        rating,
        durationMinutes,
        streamCheck.sanitized,
        trailerCheck.sanitized,
        featured,
        status,
        now
      );

    logActivity('admin', 'Administrador', 'FILME_CRIADO', title, genre, getClientIp(req));
    const movie = db.prepare('SELECT * FROM movies WHERE id = ?').get(Number(result.lastInsertRowid)) as Record<
      string,
      unknown
    >;
    res.status(201).json({ movie: { ...movie, featured: Boolean(movie.featured) } });
  });

  router.put('/admin/movies/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT id FROM movies WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Filme não encontrado.' });
      return;
    }

    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const genre = typeof req.body?.genre === 'string' ? req.body.genre.trim() : 'Drama';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const releaseYear = Number(req.body?.release_year) || new Date().getFullYear();
    const rating = typeof req.body?.rating === 'string' ? req.body.rating.trim() : '12+';
    const durationMinutes = Math.max(1, Number(req.body?.duration_minutes) || 90);
    const featured = req.body?.featured ? 1 : 0;
    const status = req.body?.status === 'inactive' ? 'inactive' : 'active';

    const streamCheck = validateMediaUrl(req.body?.stream_url, { allowEmpty: false });
    if (!streamCheck.valid) {
      res.status(400).json({ error: `URL do filme inválida: ${streamCheck.error}` });
      return;
    }
    const posterCheck = validateMediaUrl(req.body?.poster_url, { allowEmpty: true, allowLocalAsset: true });
    const bannerCheck = validateMediaUrl(req.body?.banner_url, { allowEmpty: true, allowLocalAsset: true });
    const trailerCheck = validateMediaUrl(req.body?.trailer_url, { allowEmpty: true });

    if (!posterCheck.valid || !bannerCheck.valid || !trailerCheck.valid || !title) {
      res.status(400).json({ error: 'Dados ou URLs do filme inválidos.' });
      return;
    }

    db.prepare(
      'UPDATE movies SET title = ?, poster_url = ?, banner_url = ?, description = ?, genre = ?, release_year = ?, rating = ?, duration_minutes = ?, stream_url = ?, trailer_url = ?, featured = ?, status = ? WHERE id = ?'
    ).run(
      title,
      posterCheck.sanitized,
      bannerCheck.sanitized,
      description,
      genre,
      releaseYear,
      rating,
      durationMinutes,
      streamCheck.sanitized,
      trailerCheck.sanitized,
      featured,
      status,
      id
    );

    logActivity('admin', 'Administrador', 'FILME_EDITADO', title, status, getClientIp(req));
    const movie = db.prepare('SELECT * FROM movies WHERE id = ?').get(id) as Record<string, unknown>;
    res.json({ movie: { ...movie, featured: Boolean(movie.featured) } });
  });

  router.delete('/admin/movies/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const m = db.prepare('SELECT title FROM movies WHERE id = ?').get(id) as { title: string } | undefined;
    if (!m) {
      res.status(404).json({ error: 'Filme não encontrado.' });
      return;
    }
    db.prepare('DELETE FROM movies WHERE id = ?').run(id);
    logActivity('admin', 'Administrador', 'FILME_EXCLUIDO', m.title, '', getClientIp(req));
    res.json({ ok: true });
  });

  // ==================== ADMIN SERIES, SEASONS & EPISODES ====================
  router.get('/admin/series', requireAdmin, (_req, res) => {
    const seriesRows = db.prepare('SELECT * FROM series ORDER BY featured DESC, id DESC').all() as Array<
      Record<string, unknown>
    >;
    const seasonsRows = db.prepare('SELECT * FROM seasons ORDER BY season_number ASC').all() as Array<{
      id: number;
      series_id: number;
      season_number: number;
      title: string;
    }>;
    const episodesRows = db.prepare('SELECT * FROM episodes ORDER BY episode_number ASC').all() as Array<{
      id: number;
      series_id: number;
      season_id: number;
      episode_number: number;
      title: string;
      description: string;
      duration_minutes: number;
      stream_url: string;
      status: string;
    }>;

    const series = seriesRows.map((s) => ({
      ...s,
      featured: Boolean(s.featured),
      seasons: seasonsRows
        .filter((se) => se.series_id === s.id)
        .map((se) => ({
          ...se,
          episodes: episodesRows.filter((ep) => ep.season_id === se.id),
        })),
    }));

    res.json({ series });
  });

  router.post('/admin/series', requireAdmin, (req, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const genre = typeof req.body?.genre === 'string' ? req.body.genre.trim() : 'Drama';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const releaseYear = Number(req.body?.release_year) || new Date().getFullYear();
    const rating = typeof req.body?.rating === 'string' ? req.body.rating.trim() : '14+';
    const featured = req.body?.featured ? 1 : 0;
    const status = req.body?.status === 'inactive' ? 'inactive' : 'active';

    const posterCheck = validateMediaUrl(req.body?.poster_url, { allowEmpty: true, allowLocalAsset: true });
    const bannerCheck = validateMediaUrl(req.body?.banner_url, { allowEmpty: true, allowLocalAsset: true });
    if (!posterCheck.valid || !bannerCheck.valid || !title) {
      res.status(400).json({ error: 'Dados ou URLs da série inválidos.' });
      return;
    }

    const now = new Date().toISOString();
    const result = db
      .prepare(
        'INSERT INTO series (title, poster_url, banner_url, description, genre, release_year, rating, featured, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(title, posterCheck.sanitized, bannerCheck.sanitized, description, genre, releaseYear, rating, featured, status, now);

    const seriesId = Number(result.lastInsertRowid);
    db.prepare('INSERT INTO seasons (series_id, season_number, title) VALUES (?, 1, ?)').run(
      seriesId,
      'Temporada 1'
    );

    logActivity('admin', 'Administrador', 'SERIE_CRIADA', title, genre, getClientIp(req));
    res.status(201).json({ id: seriesId });
  });

  router.put('/admin/series/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT id FROM series WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Série não encontrada.' });
      return;
    }
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const genre = typeof req.body?.genre === 'string' ? req.body.genre.trim() : 'Drama';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const releaseYear = Number(req.body?.release_year) || new Date().getFullYear();
    const rating = typeof req.body?.rating === 'string' ? req.body.rating.trim() : '14+';
    const featured = req.body?.featured ? 1 : 0;
    const status = req.body?.status === 'inactive' ? 'inactive' : 'active';

    const posterCheck = validateMediaUrl(req.body?.poster_url, { allowEmpty: true, allowLocalAsset: true });
    const bannerCheck = validateMediaUrl(req.body?.banner_url, { allowEmpty: true, allowLocalAsset: true });
    if (!posterCheck.valid || !bannerCheck.valid || !title) {
      res.status(400).json({ error: 'Dados ou URLs da série inválidos.' });
      return;
    }

    db.prepare(
      'UPDATE series SET title = ?, poster_url = ?, banner_url = ?, description = ?, genre = ?, release_year = ?, rating = ?, featured = ?, status = ? WHERE id = ?'
    ).run(title, posterCheck.sanitized, bannerCheck.sanitized, description, genre, releaseYear, rating, featured, status, id);

    logActivity('admin', 'Administrador', 'SERIE_EDITADA', title, status, getClientIp(req));
    res.json({ ok: true });
  });

  router.delete('/admin/series/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const ser = db.prepare('SELECT title FROM series WHERE id = ?').get(id) as { title: string } | undefined;
    if (!ser) {
      res.status(404).json({ error: 'Série não encontrada.' });
      return;
    }
    db.prepare('DELETE FROM series WHERE id = ?').run(id);
    logActivity('admin', 'Administrador', 'SERIE_EXCLUIDA', ser.title, '', getClientIp(req));
    res.json({ ok: true });
  });

  router.post('/admin/series/:id/seasons', requireAdmin, (req, res) => {
    const seriesId = Number(req.params.id);
    const existing = db.prepare('SELECT id FROM series WHERE id = ?').get(seriesId);
    if (!existing) {
      res.status(404).json({ error: 'Série não encontrada.' });
      return;
    }
    const maxSeason = (
      db.prepare('SELECT COALESCE(MAX(season_number), 0) as m FROM seasons WHERE series_id = ?').get(seriesId) as {
        m: number;
      }
    ).m;
    const seasonNumber = Number(req.body?.season_number) || maxSeason + 1;
    const title = typeof req.body?.title === 'string' && req.body.title.trim()
      ? req.body.title.trim()
      : `Temporada ${seasonNumber}`;

    const result = db
      .prepare('INSERT INTO seasons (series_id, season_number, title) VALUES (?, ?, ?)')
      .run(seriesId, seasonNumber, title);
    res.status(201).json({ id: Number(result.lastInsertRowid), season_number: seasonNumber, title });
  });

  router.delete('/admin/seasons/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM seasons WHERE id = ?').run(id);
    res.json({ ok: true });
  });

  router.post('/admin/seasons/:id/episodes', requireAdmin, (req, res) => {
    const seasonId = Number(req.params.id);
    const season = db.prepare('SELECT id, series_id FROM seasons WHERE id = ?').get(seasonId) as
      | { id: number; series_id: number }
      | undefined;
    if (!season) {
      res.status(404).json({ error: 'Temporada não encontrada.' });
      return;
    }

    const episodeNumber = Math.max(1, Number(req.body?.episode_number) || 1);
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const durationMinutes = Math.max(1, Number(req.body?.duration_minutes) || 42);
    const status = req.body?.status === 'inactive' ? 'inactive' : 'active';
    const streamCheck = validateMediaUrl(req.body?.stream_url, { allowEmpty: false });

    if (!title || !streamCheck.valid) {
      res.status(400).json({ error: streamCheck.valid ? 'Informe o título do episódio.' : streamCheck.error });
      return;
    }

    const result = db
      .prepare(
        'INSERT INTO episodes (series_id, season_id, episode_number, title, description, duration_minutes, stream_url, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        season.series_id,
        seasonId,
        episodeNumber,
        title,
        description,
        durationMinutes,
        streamCheck.sanitized,
        status
      );

    logActivity('admin', 'Administrador', 'EPISODIO_CRIADO', title, `Ep. ${episodeNumber}`, getClientIp(req));
    res.status(201).json({ id: Number(result.lastInsertRowid) });
  });

  router.put('/admin/episodes/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT id FROM episodes WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Episódio não encontrado.' });
      return;
    }

    const episodeNumber = Math.max(1, Number(req.body?.episode_number) || 1);
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const durationMinutes = Math.max(1, Number(req.body?.duration_minutes) || 42);
    const status = req.body?.status === 'inactive' ? 'inactive' : 'active';
    const streamCheck = validateMediaUrl(req.body?.stream_url, { allowEmpty: false });

    if (!title || !streamCheck.valid) {
      res.status(400).json({ error: streamCheck.valid ? 'Informe o título do episódio.' : streamCheck.error });
      return;
    }

    db.prepare(
      'UPDATE episodes SET episode_number = ?, title = ?, description = ?, duration_minutes = ?, stream_url = ?, status = ? WHERE id = ?'
    ).run(episodeNumber, title, description, durationMinutes, streamCheck.sanitized, status, id);

    logActivity('admin', req.adminUsername || 'Administrador', 'EPISODIO_EDITADO', title, `Ep. ${episodeNumber}`, getClientIp(req));
    res.json({ ok: true });
  });

  router.delete('/admin/episodes/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM episodes WHERE id = ?').run(id);
    res.json({ ok: true });
  });

  // ==================== ANDROID SOURCE BUNDLE EXPORT ====================
  router.get('/admin/android-bundle', requireAdmin, (_req, res) => {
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
