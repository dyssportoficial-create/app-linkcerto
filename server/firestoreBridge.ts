import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyPassword } from './security';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

interface FirebaseClientConfig {
  projectId: string;
  firestoreDatabaseId: string;
  apiKey: string;
}

type FsValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { timestampValue: string }
  | { nullValue: null }
  | { arrayValue: { values?: FsValue[] } }
  | { mapValue: { fields?: Record<string, FsValue> } };

interface FsDocument {
  name?: string;
  fields?: Record<string, FsValue>;
  createTime?: string;
  updateTime?: string;
}

let cachedConfig: FirebaseClientConfig | null = null;

function resolveFirebaseClientConfig(): FirebaseClientConfig {
  if (cachedConfig) return cachedConfig;

  let fileCfg: Partial<FirebaseClientConfig> = {};
  try {
    fileCfg = require('../firebase-applet-config.json') as Partial<FirebaseClientConfig>;
  } catch {
    const candidates = [
      path.resolve(process.cwd(), 'firebase-applet-config.json'),
      path.resolve(__dirname, '../firebase-applet-config.json'),
    ];
    for (const p of candidates) {
      if (fs.existsSync(p)) {
        try {
          fileCfg = JSON.parse(fs.readFileSync(p, 'utf8')) as Partial<FirebaseClientConfig>;
          break;
        } catch {
          // ignore
        }
      }
    }
  }

  const projectId =
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.VITE_FIREBASE_PROJECT_ID?.trim() ||
    fileCfg.projectId?.trim() ||
    '';
  const firestoreDatabaseId =
    process.env.FIREBASE_DATABASE_ID?.trim() ||
    process.env.VITE_FIREBASE_DATABASE_ID?.trim() ||
    fileCfg.firestoreDatabaseId?.trim() ||
    '(default)';
  const apiKey =
    process.env.FIREBASE_API_KEY?.trim() ||
    process.env.VITE_FIREBASE_API_KEY?.trim() ||
    fileCfg.apiKey?.trim() ||
    '';

  if (!projectId || !apiKey) {
    throw new Error('Configuração Firebase ausente para API de TV.');
  }

  cachedConfig = { projectId, firestoreDatabaseId, apiKey };
  return cachedConfig;
}

function getDocsBaseUrl(): { baseUrl: string; docRootPath: string; apiKey: string } {
  const cfg = resolveFirebaseClientConfig();
  const docRootPath = `projects/${cfg.projectId}/databases/${cfg.firestoreDatabaseId}/documents`;
  const baseUrl = `https://firestore.googleapis.com/v1/${docRootPath}`;
  return { baseUrl, docRootPath, apiKey: cfg.apiKey };
}

function fromFsValue(val: FsValue | undefined): unknown {
  if (!val) return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) return (val.arrayValue.values || []).map((v) => fromFsValue(v));
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue.fields || {})) {
      out[k] = fromFsValue(v);
    }
    return out;
  }
  return undefined;
}

function decodeDoc(doc: FsDocument): { id: string; data: Record<string, unknown> } {
  const fullName = doc.name || '';
  const id = fullName.split('/').pop() || '';
  const data: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc.fields || {})) {
    data[k] = fromFsValue(v);
  }
  return { id, data };
}

function toFsValue(val: unknown): FsValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => toFsValue(item)) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FsValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      fields[k] = toFsValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

async function fsGetDoc(
  docPath: string,
  options?: { treatPermissionDeniedAsNull?: boolean }
): Promise<{ id: string; data: Record<string, unknown> } | null> {
  const { baseUrl, apiKey } = getDocsBaseUrl();
  const res = await fetch(`${baseUrl}/${docPath}?key=${encodeURIComponent(apiKey)}`);
  if (res.status === 404) return null;
  if (res.status === 403 && options?.treatPermissionDeniedAsNull) return null;
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Firestore GET ${docPath} failed (${res.status}): ${txt}`);
  }
  const doc = (await res.json()) as FsDocument;
  return decodeDoc(doc);
}

async function fsRunQuery(
  parentDocPath: string | null,
  structuredQuery: Record<string, unknown>
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const { baseUrl, apiKey } = getDocsBaseUrl();
  const endpoint = parentDocPath
    ? `${baseUrl}/${parentDocPath}:runQuery?key=${encodeURIComponent(apiKey)}`
    : `${baseUrl}:runQuery?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ structuredQuery }),
  });

  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Firestore runQuery failed (${res.status}): ${txt}`);
  }

  const rows = (await res.json()) as Array<{ document?: FsDocument }>;
  const items: Array<{ id: string; data: Record<string, unknown> }> = [];
  for (const row of rows) {
    if (row.document) {
      items.push(decodeDoc(row.document));
    }
  }
  return items;
}

async function fsCommitWrite(
  docPath: string,
  fields: Record<string, unknown>,
  serverTimeFields: string[],
  updateMaskFields?: string[]
): Promise<void> {
  const { baseUrl, docRootPath, apiKey } = getDocsBaseUrl();
  const fullDocName = `${docRootPath}/${docPath}`;

  const fsFields: Record<string, FsValue> = {};
  for (const [k, v] of Object.entries(fields)) {
    fsFields[k] = toFsValue(v);
  }

  const updateWrite: Record<string, unknown> = {
    update: {
      name: fullDocName,
      fields: fsFields,
    },
  };
  if (updateMaskFields && updateMaskFields.length > 0) {
    updateWrite.updateMask = { fieldPaths: updateMaskFields };
  }

  const writes: Array<Record<string, unknown>> = [updateWrite];
  if (serverTimeFields.length > 0) {
    writes.push({
      transform: {
        document: fullDocName,
        fieldTransforms: serverTimeFields.map((fieldPath) => ({
          fieldPath,
          setToServerValue: 'REQUEST_TIME',
        })),
      },
    });
  }

  const res = await fetch(`${baseUrl}:commit?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ writes }),
  });

  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Firestore commit ${docPath} failed (${res.status}): ${txt}`);
  }
}

async function fsDeleteDoc(docPath: string): Promise<void> {
  const { baseUrl, apiKey } = getDocsBaseUrl();
  await fetch(`${baseUrl}/${docPath}?key=${encodeURIComponent(apiKey)}`, {
    method: 'DELETE',
  });
}

function normalizeSubscriberUsername(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function isValidId(val: string): boolean {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(val);
}

export interface TvAuthTokenPayload {
  sid: string;
  sess: string;
  dev: string;
}

export function encodeTvToken(payload: TvAuthTokenPayload): string {
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

export function decodeTvToken(raw: string): TvAuthTokenPayload | null {
  try {
    const json = Buffer.from(raw.trim(), 'base64url').toString('utf8');
    const parsed = JSON.parse(json) as Partial<TvAuthTokenPayload>;
    if (!parsed.sid || !parsed.sess || !parsed.dev) return null;
    if (!isValidId(parsed.sid) || !isValidId(parsed.sess)) return null;
    return {
      sid: parsed.sid,
      sess: parsed.sess,
      dev: String(parsed.dev).slice(0, 64),
    };
  } catch {
    return null;
  }
}

export class TvApiError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

async function authenticateSubscriberCredentials(rawUsername: string, password: string) {
  const username = normalizeSubscriberUsername(rawUsername);
  if (username.length < 3 || !password) {
    throw new TvApiError(400, 'Informe usuário e senha válidos.');
  }

  const claimDoc = await fsGetDoc(`access_claims/${username}`, {
    treatPermissionDeniedAsNull: true,
  });
  if (!claimDoc) {
    throw new TvApiError(401, 'Usuário ou senha inválidos.');
  }

  const passwordValid = verifyPassword(password, String(claimDoc.data.passwordHash || ''));
  if (!passwordValid) {
    throw new TvApiError(401, 'Usuário ou senha inválidos.');
  }

  const claimStatus = String(claimDoc.data.status || 'active');
  if (claimStatus === 'blocked' || claimStatus === 'inactive') {
    throw new TvApiError(403, 'Sua conta está bloqueada ou desativada.');
  }
  if (claimStatus === 'expired') {
    throw new TvApiError(403, 'Seu acesso expirou. Solicite a renovação ao administrador.');
  }

  const subscriberId = String(claimDoc.data.subscriberId || '');
  if (!isValidId(subscriberId)) {
    throw new TvApiError(404, 'Assinatura não encontrada.');
  }

  const subDoc = await fsGetDoc(`subscribers/${subscriberId}`, {
    treatPermissionDeniedAsNull: true,
  });
  if (!subDoc) {
    throw new TvApiError(404, 'Assinatura não encontrada.');
  }

  const subStatus = String(subDoc.data.status || 'active');
  const expiresAt = String(subDoc.data.expiresAt || '');
  const nowIso = new Date().toISOString();

  if (subStatus === 'blocked' || subStatus === 'inactive') {
    throw new TvApiError(403, 'Sua conta está bloqueada ou desativada.');
  }
  if (subStatus === 'expired' || !expiresAt || expiresAt <= nowIso) {
    throw new TvApiError(403, 'Seu acesso expirou. Solicite a renovação ao administrador.');
  }

  return {
    id: subDoc.id,
    name: String(subDoc.data.name || ''),
    username: String(subDoc.data.username || username),
    status: subStatus,
    expires_at: expiresAt,
    device_limit: Number(subDoc.data.deviceLimit) || 2,
  };
}

export async function tvLoginSubscriber(
  rawUsername: string,
  password: string,
  rawDeviceId: string,
  rawDeviceName: string
) {
  const user = await authenticateSubscriberCredentials(rawUsername, password);
  const nowIso = new Date().toISOString();
  const cleanDeviceId =
    (rawDeviceId || 'tv_device').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'tv_device';
  const sessionDocId = `sess_${cleanDeviceId}`;
  const safeDeviceName = (rawDeviceName || 'Smart TV / Roku').trim().slice(0, 80) || 'Smart TV / Roku';

  const activeSessions = await fsRunQuery(`users/${user.id}`, {
    from: [{ collectionId: 'sessions' }],
    where: {
      compositeFilter: {
        op: 'AND',
        filters: [
          { fieldFilter: { field: { fieldPath: 'userId' }, op: 'EQUAL', value: { stringValue: user.id } } },
          { fieldFilter: { field: { fieldPath: 'active' }, op: 'EQUAL', value: { booleanValue: true } } },
        ],
      },
    },
    limit: 25,
  });

  const activeOther = activeSessions.filter(
    (s) => s.id !== sessionDocId && String(s.data.expiresAt || '') > nowIso
  );
  if (activeOther.length >= user.device_limit) {
    throw new TvApiError(
      403,
      `Limite de dispositivos simultâneos (${user.device_limit}) atingido. Encerre outro acesso ou contate o administrador.`
    );
  }

  const max24h = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const sessionExpiry = (user.expires_at < max24h ? user.expires_at : max24h).slice(0, 40);
  const sessionPath = `users/${user.id}/sessions/${sessionDocId}`;
  const existing = await fsGetDoc(sessionPath);

  if (existing && existing.data.subscriberId === user.id && existing.data.deviceId === cleanDeviceId) {
    await fsCommitWrite(
      sessionPath,
      {
        deviceName: safeDeviceName,
        active: true,
        expiresAt: sessionExpiry,
      },
      ['lastSeenAt'],
      ['deviceName', 'active', 'expiresAt']
    );
  } else {
    if (existing) {
      await fsDeleteDoc(sessionPath);
    }
    await fsCommitWrite(
      sessionPath,
      {
        userId: user.id,
        subscriberId: user.id,
        deviceId: cleanDeviceId,
        deviceName: safeDeviceName,
        active: true,
        expiresAt: sessionExpiry,
      },
      ['createdAt', 'lastSeenAt']
    );
  }

  try {
    await fsCommitWrite(
      `activity_logs/${makeDocId('log')}`,
      {
        actorType: 'user',
        actorUid: user.id,
        actorLabel: user.username.slice(0, 80),
        action: 'TV_LOGIN',
        target: safeDeviceName,
        details: 'Acesso liberado via API para TV',
      },
      ['createdAt']
    );
  } catch {
    // non-fatal log error
  }

  const token = encodeTvToken({
    sid: user.id,
    sess: sessionDocId,
    dev: cleanDeviceId,
  });

  return {
    token,
    session_id: sessionDocId,
    device_id: cleanDeviceId,
    user,
  };
}

export async function validateTvBearerSession(authHeader?: string) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new TvApiError(401, 'Sessão ausente.');
  }
  const payload = decodeTvToken(authHeader.slice(7));
  if (!payload) {
    throw new TvApiError(401, 'Token de sessão inválido.');
  }

  const [subDoc, sessDoc] = await Promise.all([
    fsGetDoc(`subscribers/${payload.sid}`, { treatPermissionDeniedAsNull: true }),
    fsGetDoc(`users/${payload.sid}/sessions/${payload.sess}`, { treatPermissionDeniedAsNull: true }),
  ]);

  const nowIso = new Date().toISOString();
  if (!subDoc || String(subDoc.data.status || '') !== 'active' || String(subDoc.data.expiresAt || '') <= nowIso) {
    throw new TvApiError(401, 'Assinatura expirada ou bloqueada.');
  }
  if (!sessDoc || sessDoc.data.active !== true || String(sessDoc.data.expiresAt || '') <= nowIso) {
    throw new TvApiError(401, 'Sessão da TV encerrada ou expirada. Faça login novamente.');
  }

  return {
    subscriberId: subDoc.id,
    username: String(subDoc.data.username || ''),
    sessionId: sessDoc.id,
    deviceId: payload.dev,
    deviceName: String(sessDoc.data.deviceName || 'Smart TV'),
  };
}

export async function tvLogoutSession(authHeader?: string): Promise<void> {
  try {
    const sess = await validateTvBearerSession(authHeader);
    await fsCommitWrite(
      `users/${sess.subscriberId}/sessions/${sess.sessionId}`,
      {
        deviceName: sess.deviceName,
        active: false,
        expiresAt: new Date().toISOString(),
      },
      ['lastSeenAt'],
      ['deviceName', 'active', 'expiresAt']
    );
  } catch {
    // Ignore on logout
  }
}

export async function tvFetchCatalog(subscriberId: string) {
  const [chDocs, mvDocs, serDocs, favDocs, histDocs] = await Promise.all([
    fsRunQuery(null, {
      from: [{ collectionId: 'channels' }],
      where: { fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL', value: { stringValue: 'active' } } },
      limit: 150,
    }),
    fsRunQuery(null, {
      from: [{ collectionId: 'movies' }],
      where: { fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL', value: { stringValue: 'active' } } },
      limit: 150,
    }),
    fsRunQuery(null, {
      from: [{ collectionId: 'series' }],
      where: { fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL', value: { stringValue: 'active' } } },
      limit: 80,
    }),
    fsRunQuery(`users/${subscriberId}`, {
      from: [{ collectionId: 'favorites' }],
      where: { fieldFilter: { field: { fieldPath: 'userId' }, op: 'EQUAL', value: { stringValue: subscriberId } } },
      limit: 100,
    }),
    fsRunQuery(`users/${subscriberId}`, {
      from: [{ collectionId: 'watch_history' }],
      where: { fieldFilter: { field: { fieldPath: 'userId' }, op: 'EQUAL', value: { stringValue: subscriberId } } },
      limit: 40,
    }),
  ]);

  const channels = chDocs
    .map((d) => ({
      id: d.id,
      name: String(d.data.name || ''),
      logo_url: String(d.data.logoUrl || ''),
      stream_url: String(d.data.streamUrl || ''),
      category: String(d.data.category || 'Geral'),
      description: String(d.data.description || ''),
      status: String(d.data.status || 'active'),
      sort_order: Number(d.data.sortOrder) || 0,
      is_adult: Boolean(d.data.isAdult),
      has_password: Boolean(d.data.passwordHash),
      created_at: String(d.data.createdAt || ''),
    }))
    .sort((a, b) => a.sort_order - b.sort_order);

  const movies = mvDocs
    .map((d) => ({
      id: d.id,
      title: String(d.data.title || ''),
      poster_url: String(d.data.posterUrl || ''),
      banner_url: String(d.data.bannerUrl || ''),
      description: String(d.data.description || ''),
      genre: String(d.data.genre || ''),
      release_year: Number(d.data.releaseYear) || 2025,
      rating: String(d.data.rating || '12+'),
      duration_minutes: Number(d.data.durationMinutes) || 90,
      stream_url: String(d.data.streamUrl || ''),
      trailer_url: String(d.data.trailerUrl || ''),
      featured: Boolean(d.data.featured),
      status: String(d.data.status || 'active'),
      created_at: String(d.data.createdAt || ''),
    }))
    .sort((a, b) => Number(b.featured) - Number(a.featured));

  const series = await Promise.all(
    serDocs.map(async (sDoc) => {
      const seasonDocs = await fsRunQuery(`series/${sDoc.id}`, {
        from: [{ collectionId: 'seasons' }],
        limit: 20,
      });

      const seasons = (
        await Promise.all(
          seasonDocs.map(async (seaDoc) => {
            const epDocs = await fsRunQuery(`series/${sDoc.id}/seasons/${seaDoc.id}`, {
              from: [{ collectionId: 'episodes' }],
              where: { fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL', value: { stringValue: 'active' } } },
              limit: 60,
            });
            const episodes = epDocs
              .map((ep) => ({
                id: ep.id,
                series_id: sDoc.id,
                season_id: seaDoc.id,
                episode_number: Number(ep.data.episodeNumber) || 1,
                title: String(ep.data.title || ''),
                description: String(ep.data.description || ''),
                duration_minutes: Number(ep.data.durationMinutes) || 40,
                stream_url: String(ep.data.streamUrl || ''),
                status: String(ep.data.status || 'active'),
                created_at: String(ep.data.createdAt || ''),
              }))
              .sort((a, b) => a.episode_number - b.episode_number);

            return {
              id: seaDoc.id,
              series_id: sDoc.id,
              season_number: Number(seaDoc.data.seasonNumber) || 1,
              title: String(seaDoc.data.title || 'Temporada 1'),
              episodes,
            };
          })
        )
      ).sort((a, b) => a.season_number - b.season_number);

      return {
        id: sDoc.id,
        title: String(sDoc.data.title || ''),
        poster_url: String(sDoc.data.posterUrl || ''),
        banner_url: String(sDoc.data.bannerUrl || ''),
        description: String(sDoc.data.description || ''),
        genre: String(sDoc.data.genre || ''),
        release_year: Number(sDoc.data.releaseYear) || 2025,
        rating: String(sDoc.data.rating || '14+'),
        featured: Boolean(sDoc.data.featured),
        status: String(sDoc.data.status || 'active'),
        created_at: String(sDoc.data.createdAt || ''),
        seasons,
      };
    })
  );

  const favorites = favDocs.map((f) => ({
    item_type: String(f.data.itemType || 'channel'),
    item_id: String(f.data.itemId || ''),
    created_at: String(f.data.createdAt || ''),
  }));

  const history = histDocs
    .map((h) => ({
      id: h.id,
      item_type: String(h.data.itemType || 'movie'),
      item_id: String(h.data.itemId || ''),
      title: String(h.data.title || ''),
      subtitle: String(h.data.subtitle || ''),
      poster_url: String(h.data.posterUrl || ''),
      stream_url: String(h.data.streamUrl || ''),
      series_id: h.data.seriesId ? String(h.data.seriesId) : undefined,
      season_id: h.data.seasonId ? String(h.data.seasonId) : undefined,
      episode_number: Number(h.data.episodeNumber) || 0,
      progress_seconds: Number(h.data.progressSeconds) || 0,
      duration_seconds: Number(h.data.durationSeconds) || 0,
      completed: Boolean(h.data.completed),
      updated_at: String(h.data.updatedAt || ''),
    }))
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));

  return { channels, movies, series, favorites, history };
}

export async function tvAuthorizePlayback(
  sess: { subscriberId: string; sessionId: string; deviceName: string; username: string },
  params: {
    item_type: 'channel' | 'movie' | 'episode';
    item_id: string;
    series_id?: string;
    season_id?: string;
    channel_password?: string;
  }
) {
  let streamUrl = '';
  let title = '';
  const isLive = params.item_type === 'channel';

  if (params.item_type === 'channel') {
    if (!isValidId(params.item_id)) throw new TvApiError(400, 'Canal inválido.');
    const doc = await fsGetDoc(`channels/${params.item_id}`, {
      treatPermissionDeniedAsNull: true,
    });
    if (!doc || String(doc.data.status || '') !== 'active') {
      throw new TvApiError(404, 'Canal indisponível.');
    }
    const passwordHash = String(doc.data.passwordHash || '');
    if (passwordHash) {
      if (!params.channel_password) {
        throw new TvApiError(403, 'CANAL_SENHA_NECESSARIA');
      }
      if (!verifyPassword(params.channel_password, passwordHash)) {
        throw new TvApiError(403, 'CANAL_SENHA_INCORRETA');
      }
    }
    streamUrl = String(doc.data.streamUrl || '');
    title = String(doc.data.name || '');
  } else if (params.item_type === 'movie') {
    if (!isValidId(params.item_id)) throw new TvApiError(400, 'Filme inválido.');
    const doc = await fsGetDoc(`movies/${params.item_id}`, {
      treatPermissionDeniedAsNull: true,
    });
    if (!doc || String(doc.data.status || '') !== 'active') {
      throw new TvApiError(404, 'Filme indisponível.');
    }
    streamUrl = String(doc.data.streamUrl || '');
    title = String(doc.data.title || '');
  } else {
    if (!params.series_id || !params.season_id || !isValidId(params.series_id) || !isValidId(params.season_id) || !isValidId(params.item_id)) {
      throw new TvApiError(400, 'Episódio inválido.');
    }
    const doc = await fsGetDoc(
      `series/${params.series_id}/seasons/${params.season_id}/episodes/${params.item_id}`,
      { treatPermissionDeniedAsNull: true }
    );
    if (!doc || String(doc.data.status || '') !== 'active') {
      throw new TvApiError(404, 'Episódio indisponível.');
    }
    streamUrl = String(doc.data.streamUrl || '');
    title = String(doc.data.title || '');
  }

  try {
    await fsCommitWrite(
      `users/${sess.subscriberId}/sessions/${sess.sessionId}`,
      {
        deviceName: sess.deviceName,
        active: true,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      },
      ['lastSeenAt'],
      ['deviceName', 'active', 'expiresAt']
    );
  } catch {
    // non-fatal
  }

  return {
    authorized: true,
    stream_url: streamUrl,
    title,
    item_type: params.item_type,
    item_id: params.item_id,
    is_live: isLive,
  };
}

export async function tvSaveWatchHistory(
  subscriberId: string,
  item: {
    item_type: 'channel' | 'movie' | 'episode';
    item_id: string;
    title: string;
    subtitle?: string;
    poster_url?: string;
    stream_url: string;
    series_id?: string;
    season_id?: string;
    episode_number?: number;
    progress_seconds?: number;
    duration_seconds?: number;
    completed?: boolean;
  }
) {
  if (!isValidId(item.item_id)) return;
  const docId = `${item.item_type}_${item.item_id}`.slice(0, 128);
  const docPath = `users/${subscriberId}/watch_history/${docId}`;
  const updatableFields = {
    title: (item.title || '').slice(0, 160),
    subtitle: (item.subtitle || '').slice(0, 200),
    posterUrl: (item.poster_url || '').slice(0, 1000),
    streamUrl: (item.stream_url || '').slice(0, 1000),
    seriesId: (item.series_id || '').slice(0, 128),
    seasonId: (item.season_id || '').slice(0, 128),
    episodeNumber: Math.max(0, Math.min(5000, Math.round(item.episode_number || 0))),
    progressSeconds: Math.max(0, Math.min(86400, Math.round(item.progress_seconds || 0))),
    durationSeconds: Math.max(0, Math.min(86400, Math.round(item.duration_seconds || 0))),
    completed: Boolean(item.completed),
  };

  const existing = await fsGetDoc(docPath);
  if (existing) {
    await fsCommitWrite(
      docPath,
      updatableFields,
      ['updatedAt'],
      Object.keys(updatableFields)
    );
  } else {
    await fsCommitWrite(
      docPath,
      {
        userId: subscriberId,
        itemType: item.item_type,
        itemId: item.item_id,
        ...updatableFields,
      },
      ['updatedAt']
    );
  }
}

export async function tvGenerateM3uPlaylist(
  rawUsername: string,
  password: string,
  channelPassword = ''
): Promise<string> {
  const user = await authenticateSubscriberCredentials(rawUsername, password);
  const catalog = await tvFetchCatalog(user.id);

  // Check if password-protected channels need verification or skipping
  const unlockedChannelIds = new Set<string>();
  if (channelPassword) {
    const chDocs = await fsRunQuery(null, {
      from: [{ collectionId: 'channels' }],
      where: { fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL', value: { stringValue: 'active' } } },
      limit: 150,
    });
    for (const doc of chDocs) {
      const hash = String(doc.data.passwordHash || '');
      if (!hash || verifyPassword(channelPassword, hash)) {
        unlockedChannelIds.add(doc.id);
      }
    }
  }

  const lines: string[] = ['#EXTM3U'];

  const vlcOpt = '#EXTVLCOPT:http-user-agent=VLC/3.0.0-git LibVLC/3.0.0-git';

  for (const ch of catalog.channels) {
    if (ch.has_password && !unlockedChannelIds.has(ch.id)) {
      continue;
    }
    const group = ch.category || 'Canais ao Vivo';
    const logo = ch.logo_url || '';
    lines.push(
      `#EXTINF:-1 tvg-id="${ch.id}" tvg-name="${ch.name.replace(/"/g, '')}" tvg-logo="${logo}" group-title="${group.replace(/"/g, '')}",${ch.name}`
    );
    lines.push(vlcOpt);
    lines.push(ch.stream_url);
  }

  for (const mv of catalog.movies) {
    const group = `Filmes - ${mv.genre || 'Catálogo'}`;
    lines.push(
      `#EXTINF:-1 tvg-id="${mv.id}" tvg-name="${mv.title.replace(/"/g, '')}" tvg-logo="${mv.poster_url}" group-title="${group.replace(/"/g, '')}",${mv.title}`
    );
    lines.push(vlcOpt);
    lines.push(mv.stream_url);
  }

  for (const ser of catalog.series) {
    for (const sea of ser.seasons) {
      for (const ep of sea.episodes) {
        const epTitle = `${ser.title} T${sea.season_number}E${ep.episode_number} - ${ep.title}`;
        lines.push(
          `#EXTINF:-1 tvg-id="${ep.id}" tvg-name="${epTitle.replace(/"/g, '')}" tvg-logo="${ser.poster_url}" group-title="Séries - ${ser.title.replace(/"/g, '')}",${epTitle}`
        );
        lines.push(vlcOpt);
        lines.push(ep.stream_url);
      }
    }
  }

  return `${lines.join('\n')}\n`;
}
