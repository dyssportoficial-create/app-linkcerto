import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  clientHashPassword,
  clientVerifyPbkdf2Password,
  clientVerifyScryptPassword,
  isClientPbkdf2Hash,
} from './clientCrypto';
import type {
  ActivityLog,
  AdminDashboardStats,
  Channel,
  Episode,
  FavoriteItem,
  Movie,
  PlaybackSessionPayload,
  Season,
  Series,
  SubscriberUser,
  UserStatus,
  WatchHistoryItem,
} from '../types';

export interface AdminSecurityConfig {
  adminUsername: string;
  adminPasswordHash: string;
}

export interface UserSessionRow {
  id: string;
  device_id: string;
  device_name: string;
  active: boolean;
  created_at: string;
  expires_at: string;
  last_seen_at: string;
}

function toIsoString(val: unknown): string {
  if (val && typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string' && val.length > 0) return val;
  return new Date().toISOString();
}

function isFirestorePermissionDenied(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const message = 'message' in err ? String((err as { message?: unknown }).message || '') : '';
  return (
    code === 'permission-denied' ||
    /permission[- ]denied|missing or insufficient permissions/i.test(message)
  );
}

export function normalizeSubscriberUsername(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
}

export function normalizeAdminUsername(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  const digits = trimmed.replace(/[.\-/\s]/g, '');
  if (/^\d{8,14}$/.test(digits)) return digits;
  return trimmed;
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function sanitizeOptionalUrl(raw: string, allowLocalAsset = false): string {
  const trimmed = (raw || '').trim().slice(0, 1000);
  if (!trimmed) return '';
  if (allowLocalAsset && trimmed.startsWith('/src/assets/images/') && !trimmed.includes('..')) {
    return trimmed;
  }
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  throw new Error('URL inválida. Informe um endereço HTTP ou HTTPS válido.');
}

function sanitizeRequiredStreamUrl(raw: string): string {
  const trimmed = (raw || '').trim().slice(0, 1000);
  if (trimmed.length < 8 || (!trimmed.startsWith('http://') && !trimmed.startsWith('https://'))) {
    throw new Error('A URL do stream deve começar com http:// ou https://.');
  }
  return trimmed;
}

async function getAuthHeader(): Promise<{ Authorization: string; 'Content-Type': string }> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    throw new Error('Autenticação Google necessária.');
  }
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

export async function serverHashPassword(password: string): Promise<string> {
  if (password.length < 4 || password.length > 128) {
    throw new Error('A senha deve ter entre 4 e 128 caracteres.');
  }

  try {
    const headers = await getAuthHeader();
    const res = await fetch('/api/crypto/hash-password', {
      method: 'POST',
      headers,
      body: JSON.stringify({ password }),
    });
    if (res.status === 404 || res.status === 405 || res.status >= 500) {
      return await clientHashPassword(password);
    }
    const text = await res.text();
    let data: { hash?: string; error?: string } = {};
    try {
      data = text ? (JSON.parse(text) as { hash?: string; error?: string }) : {};
    } catch {
      return await clientHashPassword(password);
    }
    if (res.ok && data.hash) {
      return data.hash;
    }
    if (res.status >= 400 && res.status < 500 && data.error) {
      throw new Error(data.error);
    }
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Autenticação Google') ||
        err.message.includes('caracteres') ||
        err.message.includes('E-mail não verificado') ||
        err.message.includes('Sessão Firebase'))
    ) {
      throw err;
    }
  }

  return await clientHashPassword(password);
}

export async function serverVerifyPassword(password: string, hash: string): Promise<boolean> {
  if (!password || !hash) return false;
  if (isClientPbkdf2Hash(hash)) {
    return await clientVerifyPbkdf2Password(password, hash);
  }

  // Assinantes autenticam apenas por usuário/senha sem Google Sign-In;
  // sem sessão Google, valida scrypt diretamente no navegador.
  if (!auth.currentUser) {
    return await clientVerifyScryptPassword(password, hash);
  }

  try {
    const headers = await getAuthHeader();
    const res = await fetch('/api/crypto/verify-password', {
      method: 'POST',
      headers,
      body: JSON.stringify({ password, hash }),
    });
    if (res.status === 404 || res.status === 405 || res.status >= 500) {
      return await clientVerifyScryptPassword(password, hash);
    }
    const text = await res.text();
    let data: { valid?: boolean; error?: string } = {};
    try {
      data = text ? (JSON.parse(text) as { valid?: boolean; error?: string }) : {};
    } catch {
      return await clientVerifyScryptPassword(password, hash);
    }
    if (res.ok) {
      return Boolean(data.valid);
    }
    if (res.status >= 400 && res.status < 500 && data.error) {
      throw new Error(data.error);
    }
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Autenticação Google') ||
        err.message.includes('E-mail não verificado') ||
        err.message.includes('Sessão Firebase') ||
        err.message.includes('Parâmetros inválidos'))
    ) {
      throw err;
    }
  }

  return await clientVerifyScryptPassword(password, hash);
}

export async function logFirestoreActivity(
  actorType: 'admin' | 'user' | 'system',
  actorLabel: string,
  action: string,
  target = '',
  details = '',
  explicitActorUid?: string
): Promise<void> {
  const actorUid = explicitActorUid || auth.currentUser?.uid || '';
  const path = 'activity_logs';
  try {
    const id = makeDocId('log');
    await setDoc(doc(db, path, id), {
      actorType,
      actorUid: actorUid.slice(0, 128),
      actorLabel: (actorLabel || 'Sistema').slice(0, 80),
      action: action.slice(0, 64),
      target: target.slice(0, 150),
      details: details.slice(0, 300),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// ==================== ADMIN AUTH CONFIG ====================
export async function fetchAdminSecurityConfig(): Promise<AdminSecurityConfig | null> {
  const path = 'admin_config/security';
  try {
    const snap = await getDoc(doc(db, 'admin_config', 'security'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      adminUsername: String(d.adminUsername || ''),
      adminPasswordHash: String(d.adminPasswordHash || ''),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function setupAdminSecurityConfig(
  username: string,
  password: string
): Promise<{ adminUsername: string }> {
  const normalizedUsername = normalizeAdminUsername(username);
  if (!/^[a-zA-Z0-9._-]{3,64}$/.test(normalizedUsername)) {
    throw new Error('Identificador inválido (mínimo 3 caracteres alfanuméricos).');
  }
  if (password.length < 6 || password.length > 128) {
    throw new Error('A senha deve ter entre 6 e 128 caracteres.');
  }

  const passwordHash = await serverHashPassword(password);
  const path = 'admin_config/security';
  try {
    await setDoc(doc(db, 'admin_config', 'security'), {
      adminUsername: normalizedUsername,
      adminPasswordHash: passwordHash,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }

  await seedInitialCatalogOnce();
  await logFirestoreActivity('admin', normalizedUsername, 'SETUP_ADMIN', 'Firestore', 'Administrador exclusivo configurado');
  return { adminUsername: normalizedUsername };
}

export async function fetchAdminEnvStatus(): Promise<{
  envConfigured: boolean;
  hasEnvUsername: boolean;
  hasEnvPasscode: boolean;
}> {
  try {
    const headers = await getAuthHeader();
    const res = await fetch('/api/admin/auth/status', { headers });
    if (!res.ok) {
      return { envConfigured: false, hasEnvUsername: false, hasEnvPasscode: false };
    }
    const text = await res.text();
    const data = JSON.parse(text) as {
      envConfigured?: boolean;
      hasEnvUsername?: boolean;
      hasEnvPasscode?: boolean;
    };
    return {
      envConfigured: Boolean(data.envConfigured),
      hasEnvUsername: Boolean(data.hasEnvUsername),
      hasEnvPasscode: Boolean(data.hasEnvPasscode),
    };
  } catch {
    return { envConfigured: false, hasEnvUsername: false, hasEnvPasscode: false };
  }
}

export async function verifyAdminCredentials(
  username: string,
  password: string,
  config: AdminSecurityConfig | null
): Promise<string> {
  let adminUsername: string | null = null;
  let shouldFallbackToFirestoreConfig = false;

  try {
    const headers = await getAuthHeader();
    const res = await fetch('/api/admin/auth/verify', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        username,
        password,
        storedUsername: config?.adminUsername || '',
        storedPasswordHash: config?.adminPasswordHash || '',
      }),
    });

    if (res.status === 404 || res.status === 405 || res.status >= 500) {
      shouldFallbackToFirestoreConfig = true;
    } else {
      const text = await res.text();
      let data: { adminUsername?: string; error?: string } = {};
      try {
        data = text ? (JSON.parse(text) as { adminUsername?: string; error?: string }) : {};
      } catch {
        shouldFallbackToFirestoreConfig = true;
      }

      if (!shouldFallbackToFirestoreConfig) {
        if (!res.ok) {
          throw new Error(data.error || 'Credenciais administrativas inválidas.');
        }
        adminUsername = String(data.adminUsername || normalizeAdminUsername(username));
      }
    }
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Credenciais') ||
        err.message.includes('Acesso restrito') ||
        err.message.includes('Informe o identificador') ||
        err.message.includes('Autenticação Google') ||
        err.message.includes('Conta Google'))
    ) {
      throw err;
    }
    shouldFallbackToFirestoreConfig = true;
  }

  if (shouldFallbackToFirestoreConfig) {
    if (!config || !config.adminUsername || !config.adminPasswordHash) {
      throw new Error('Configuração administrativa não encontrada no Firestore.');
    }
    const expectedUsername = normalizeAdminUsername(config.adminUsername);
    const attemptedUsername = normalizeAdminUsername(username);
    if (!attemptedUsername || attemptedUsername !== expectedUsername) {
      throw new Error('Acesso restrito. Apenas o administrador autorizado pode acessar este painel.');
    }
    const valid = await serverVerifyPassword(password, config.adminPasswordHash);
    if (!valid) {
      throw new Error('Credenciais administrativas inválidas.');
    }
    adminUsername = expectedUsername;
  }

  const finalAdmin = adminUsername || normalizeAdminUsername(username);
  if (!config) {
    await seedInitialCatalogOnce().catch(() => false);
  }
  await logFirestoreActivity('admin', finalAdmin, 'ADMIN_LOGIN', 'Painel Admin', 'Acesso autenticado no Firestore');
  return finalAdmin;
}

// ==================== ONE-TIME DEMO CATALOG SEED (<= 10 DOCS) ====================
export async function seedInitialCatalogOnce(): Promise<boolean> {
  const metaRef = doc(db, 'app_meta', 'seed_status');
  try {
    const metaSnap = await getDoc(metaRef);
    if (metaSnap.exists() && metaSnap.data().seeded === true) {
      return false;
    }

    const batch = writeBatch(db);
    const mv1 = doc(db, 'movies', 'mv_horizonte_submerso');
    batch.set(mv1, {
      title: 'Horizonte Submerso',
      posterUrl: '/src/assets/images/poster_oceano_profundo_1796344803923.jpg',
      bannerUrl: '/src/assets/images/hero_horizon_cinema_1796344804001.jpg',
      description: 'Uma expedição oceanográfica enfrenta tempestades no Atlântico Sul em busca das fossas mais profundas.',
      genre: 'Documentário',
      releaseYear: 2025,
      rating: '12+',
      durationMinutes: 108,
      streamUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
      trailerUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
      featured: true,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const mv2 = doc(db, 'movies', 'mv_codigo_aurora');
    batch.set(mv2, {
      title: 'Código Aurora',
      posterUrl: '/src/assets/images/poster_codigo_aurora_1796344804542.jpg',
      bannerUrl: '/src/assets/images/hero_horizon_cinema_1796344804001.jpg',
      description: 'Em uma estação orbital polar, uma engenheira descobre uma transmissão criptografada decisiva.',
      genre: 'Ficção Científica',
      releaseYear: 2026,
      rating: '14+',
      durationMinutes: 124,
      streamUrl: 'https://test-streams.mux.dev/tos_ismc/main.m3u8',
      trailerUrl: 'https://test-streams.mux.dev/tos_ismc/main.m3u8',
      featured: true,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const mv3 = doc(db, 'movies', 'mv_cidade_eletrica');
    batch.set(mv3, {
      title: 'Cidade Elétrica',
      posterUrl: '/src/assets/images/poster_cidade_eletrica_1796344805669.jpg',
      bannerUrl: '/src/assets/images/hero_horizon_cinema_1796344804001.jpg',
      description: 'Sob chuva constante na orla metropolitana, um inspetor investiga o sumiço de um arquiteto.',
      genre: 'Suspense',
      releaseYear: 2025,
      rating: '16+',
      durationMinutes: 115,
      streamUrl: 'https://test-streams.mux.dev/pts_shift/master.m3u8',
      trailerUrl: '',
      featured: false,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const ser1 = doc(db, 'series', 'ser_observatorio');
    batch.set(ser1, {
      title: 'Crônicas do Observatório',
      posterUrl: '/src/assets/images/poster_cronicas_tempo_1796344805481.jpg',
      bannerUrl: '/src/assets/images/hero_horizon_cinema_1796344804001.jpg',
      description: 'Astrônomos isolados registram anomalias no céu austral que conectam dois séculos.',
      genre: 'Mistério',
      releaseYear: 2026,
      rating: '14+',
      featured: true,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(metaRef, {
      seeded: true,
      seededBy: auth.currentUser?.uid || 'admin',
      seededAt: serverTimestamp(),
    });

    await batch.commit();

    // Add initial season and episode sequentially after series document exists (satisfies exists() rule)
    const sea1 = doc(db, 'series', 'ser_observatorio', 'seasons', 'sea_1');
    await setDoc(sea1, {
      seriesId: 'ser_observatorio',
      seasonNumber: 1,
      title: 'Temporada 1',
      createdAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'series', 'ser_observatorio', 'seasons', 'sea_1', 'episodes', 'ep_1'), {
      seriesId: 'ser_observatorio',
      seasonId: 'sea_1',
      episodeNumber: 1,
      title: 'A Primeira Lente',
      description: 'A equipe restaura o telescópio de latão e capta o primeiro sinal anômalo.',
      durationMinutes: 44,
      streamUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'app_meta/seed_status');
  }
}

// ==================== SUBSCRIBER LOGIN & SESSION ====================
function mapSubscriberDoc(id: string, d: Record<string, unknown>): SubscriberUser {
  return {
    id,
    name: String(d.name || ''),
    username: String(d.username || ''),
    created_at: toIsoString(d.createdAt),
    expires_at: String(d.expiresAt || ''),
    status: (d.status as UserStatus) || 'active',
    device_limit: Number(d.deviceLimit) || 2,
    notes: String(d.notes || ''),
    claimed_uid: String(d.claimedUid || ''),
    updated_at: toIsoString(d.updatedAt),
  };
}

export async function loginSubscriberWithFirestore(
  rawUsername: string,
  password: string,
  deviceId: string,
  deviceName: string
): Promise<PlaybackSessionPayload> {
  const username = normalizeSubscriberUsername(rawUsername);
  if (username.length < 3 || !password) {
    throw new Error('Informe usuário e senha válidos.');
  }

  let claimData: Record<string, unknown> | null = null;
  try {
    const claimSnap = await getDoc(doc(db, 'access_claims', username));
    if (claimSnap.exists()) {
      claimData = claimSnap.data();
    }
  } catch (err) {
    if (isFirestorePermissionDenied(err)) {
      claimData = null;
    } else {
      handleFirestoreError(err, OperationType.GET, `access_claims/${username}`);
    }
  }

  if (!claimData) {
    throw new Error('Usuário ou senha inválidos.');
  }

  const passwordValid = await serverVerifyPassword(password, String(claimData.passwordHash || ''));
  if (!passwordValid) {
    throw new Error('Usuário ou senha inválidos.');
  }

  const claimStatus = String(claimData.status || 'active');
  if (claimStatus === 'blocked' || claimStatus === 'inactive') {
    throw new Error('Sua conta está bloqueada ou desativada. Entre em contato com o administrador.');
  }
  if (claimStatus === 'expired') {
    throw new Error('Seu acesso expirou. Solicite a renovação ao administrador.');
  }

  const subscriberId = String(claimData.subscriberId || '');
  if (!subscriberId) {
    throw new Error('Assinatura não encontrada.');
  }
  const nowIso = new Date().toISOString();

  let subUser: SubscriberUser;
  try {
    const subSnap = await getDoc(doc(db, 'subscribers', subscriberId));
    if (!subSnap.exists()) {
      throw new Error('Assinatura não encontrada.');
    }
    subUser = mapSubscriberDoc(subSnap.id, subSnap.data());
  } catch (err) {
    if (err instanceof Error && err.message === 'Assinatura não encontrada.') throw err;
    if (isFirestorePermissionDenied(err)) {
      throw new Error('Assinatura não encontrada.');
    }
    handleFirestoreError(err, OperationType.GET, `subscribers/${subscriberId}`);
  }

  if (subUser.status === 'blocked' || subUser.status === 'inactive') {
    throw new Error('Sua conta está bloqueada ou desativada.');
  }
  if (subUser.status === 'expired' || subUser.expires_at <= nowIso) {
    throw new Error('Seu acesso expirou. Solicite a renovação ao administrador.');
  }

  // Gerenciamento de dispositivos sob /users/{subscriberId}/sessions
  const sessionsPath = `users/${subUser.id}/sessions`;
  const cleanDeviceId = deviceId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'web_client';
  const sessionDocId = `sess_${cleanDeviceId}`;
  try {
    const sessQ = query(
      collection(db, sessionsPath),
      where('userId', '==', subUser.id),
      where('active', '==', true),
      limit(25)
    );
    const sessSnap = await getDocs(sessQ);
    const activeOther = sessSnap.docs.filter((d) => {
      const data = d.data();
      return d.id !== sessionDocId && String(data.expiresAt || '') > nowIso;
    });
    if (activeOther.length >= subUser.device_limit) {
      throw new Error(
        `Limite de dispositivos simultâneos (${subUser.device_limit}) atingido. Encerre outro acesso ou contate o administrador.`
      );
    }

    const max24h = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const sessionExpiry = (subUser.expires_at < max24h ? subUser.expires_at : max24h).slice(0, 40);
    const safeDeviceName = (deviceName || 'Dispositivo').trim().slice(0, 80) || 'Dispositivo';
    const sessionRef = doc(db, sessionsPath, sessionDocId);
    const existingSessionSnap = await getDoc(sessionRef);

    if (existingSessionSnap.exists()) {
      const prevData = existingSessionSnap.data();
      if (prevData.subscriberId === subUser.id && prevData.deviceId === cleanDeviceId) {
        await updateDoc(sessionRef, {
          deviceName: safeDeviceName,
          active: true,
          expiresAt: sessionExpiry,
          lastSeenAt: serverTimestamp(),
        });
      } else {
        await deleteDoc(sessionRef);
        await setDoc(sessionRef, {
          userId: subUser.id,
          subscriberId: subUser.id,
          deviceId: cleanDeviceId,
          deviceName: safeDeviceName,
          active: true,
          createdAt: serverTimestamp(),
          expiresAt: sessionExpiry,
          lastSeenAt: serverTimestamp(),
        });
      }
    } else {
      await setDoc(sessionRef, {
        userId: subUser.id,
        subscriberId: subUser.id,
        deviceId: cleanDeviceId,
        deviceName: safeDeviceName,
        active: true,
        createdAt: serverTimestamp(),
        expiresAt: sessionExpiry,
        lastSeenAt: serverTimestamp(),
      });
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('Limite de dispositivos')) throw err;
    handleFirestoreError(err, OperationType.WRITE, sessionsPath);
  }

  await logFirestoreActivity(
    'user',
    subUser.username,
    'USER_LOGIN',
    deviceName,
    'Acesso liberado por usuário e senha',
    subUser.id
  );

  return {
    token: subUser.id,
    sessionId: sessionDocId,
    user: subUser,
    deviceId: cleanDeviceId,
  };
}

export async function logoutSubscriberSession(
  subscriberId: string,
  sessionId: string
): Promise<void> {
  if (!subscriberId || !sessionId) return;
  try {
    await updateDoc(doc(db, 'users', subscriberId, 'sessions', sessionId), {
      active: false,
      lastSeenAt: serverTimestamp(),
    });
  } catch {
    // Ignore on logout
  }
}

// ==================== SUBSCRIBER CATALOG & PLAYBACK ====================
export async function fetchSubscriberCatalog(subscriberId: string): Promise<{
  channels: Channel[];
  movies: Movie[];
  series: Series[];
  favorites: FavoriteItem[];
  history: WatchHistoryItem[];
}> {
  if (!subscriberId) throw new Error('Sessão expirada.');

  let subData: Record<string, unknown>;
  try {
    const subSnap = await getDoc(doc(db, 'subscribers', subscriberId));
    if (!subSnap.exists()) {
      throw new Error('Sessão expirada.');
    }
    subData = subSnap.data();
  } catch (err) {
    if (err instanceof Error && err.message === 'Sessão expirada.') throw err;
    if (isFirestorePermissionDenied(err)) {
      throw new Error('Sessão expirada.');
    }
    handleFirestoreError(err, OperationType.GET, `subscribers/${subscriberId}`);
  }
  const nowIso = new Date().toISOString();
  if (String(subData.status || '') !== 'active' || String(subData.expiresAt || '') <= nowIso) {
    throw new Error('Sessão expirada.');
  }

  try {
    const [chSnap, mvSnap, serSnap, favSnap, histSnap] = await Promise.all([
      getDocs(query(collection(db, 'channels'), where('status', '==', 'active'), limit(100))),
      getDocs(query(collection(db, 'movies'), where('status', '==', 'active'), limit(100))),
      getDocs(query(collection(db, 'series'), where('status', '==', 'active'), limit(50))),
      getDocs(
        query(
          collection(db, `users/${subscriberId}/favorites`),
          where('userId', '==', subscriberId),
          limit(100)
        )
      ),
      getDocs(
        query(
          collection(db, `users/${subscriberId}/watch_history`),
          where('userId', '==', subscriberId),
          orderBy('updatedAt', 'desc'),
          limit(40)
        )
      ),
    ]);

    const channels: Channel[] = chSnap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          name: String(x.name || ''),
          logo_url: String(x.logoUrl || ''),
          stream_url: String(x.streamUrl || ''),
          category: String(x.category || 'Geral'),
          description: String(x.description || ''),
          status: (x.status as 'active' | 'inactive') || 'active',
          sort_order: Number(x.sortOrder) || 0,
          is_adult: Boolean(x.isAdult),
          has_password: Boolean(x.passwordHash),
          created_at: toIsoString(x.createdAt),
        };
      })
      .sort((a, b) => a.sort_order - b.sort_order);

    const movies: Movie[] = mvSnap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          title: String(x.title || ''),
          poster_url: String(x.posterUrl || ''),
          banner_url: String(x.bannerUrl || ''),
          description: String(x.description || ''),
          genre: String(x.genre || ''),
          release_year: Number(x.releaseYear) || 2025,
          rating: String(x.rating || '12+'),
          duration_minutes: Number(x.durationMinutes) || 90,
          stream_url: String(x.streamUrl || ''),
          trailer_url: String(x.trailerUrl || ''),
          featured: Boolean(x.featured),
          status: (x.status as 'active' | 'inactive') || 'active',
          created_at: toIsoString(x.createdAt),
        };
      })
      .sort((a, b) => Number(b.featured) - Number(a.featured));

    const series: Series[] = await Promise.all(
      serSnap.docs.map(async (sDoc) => {
        const x = sDoc.data();
        const seasonsSnap = await getDocs(
          query(collection(db, `series/${sDoc.id}/seasons`), limit(20))
        );
        const seasons: Season[] = (
          await Promise.all(
            seasonsSnap.docs.map(async (seaDoc) => {
              const seaData = seaDoc.data();
              const epsSnap = await getDocs(
                query(
                  collection(db, `series/${sDoc.id}/seasons/${seaDoc.id}/episodes`),
                  where('status', '==', 'active'),
                  limit(60)
                )
              );
              const episodes: Episode[] = epsSnap.docs
                .map((epDoc) => {
                  const e = epDoc.data();
                  return {
                    id: epDoc.id,
                    series_id: sDoc.id,
                    season_id: seaDoc.id,
                    episode_number: Number(e.episodeNumber) || 1,
                    title: String(e.title || ''),
                    description: String(e.description || ''),
                    duration_minutes: Number(e.durationMinutes) || 42,
                    stream_url: String(e.streamUrl || ''),
                    status: (e.status as 'active' | 'inactive') || 'active',
                  };
                })
                .sort((a, b) => a.episode_number - b.episode_number);
              return {
                id: seaDoc.id,
                series_id: sDoc.id,
                season_number: Number(seaData.seasonNumber) || 1,
                title: String(seaData.title || 'Temporada'),
                episodes,
              };
            })
          )
        ).sort((a, b) => a.season_number - b.season_number);

        return {
          id: sDoc.id,
          title: String(x.title || ''),
          poster_url: String(x.posterUrl || ''),
          banner_url: String(x.bannerUrl || ''),
          description: String(x.description || ''),
          genre: String(x.genre || ''),
          release_year: Number(x.releaseYear) || 2025,
          rating: String(x.rating || '14+'),
          featured: Boolean(x.featured),
          status: (x.status as 'active' | 'inactive') || 'active',
          created_at: toIsoString(x.createdAt),
          seasons,
        };
      })
    );

    const favorites: FavoriteItem[] = favSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        item_type: x.itemType as 'channel' | 'movie' | 'series',
        item_id: String(x.itemId || ''),
        created_at: toIsoString(x.createdAt),
      };
    });

    const history: WatchHistoryItem[] = histSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        item_type: x.itemType as 'channel' | 'movie' | 'episode',
        item_id: String(x.itemId || ''),
        progress_seconds: Number(x.progressSeconds) || 0,
        duration_seconds: Number(x.durationSeconds) || 0,
        completed: Boolean(x.completed),
        updated_at: toIsoString(x.updatedAt),
        title: String(x.title || ''),
        subtitle: String(x.subtitle || ''),
        poster_url: String(x.posterUrl || ''),
        stream_url: String(x.streamUrl || ''),
        series_id: x.seriesId ? String(x.seriesId) : undefined,
        season_id: x.seasonId ? String(x.seasonId) : undefined,
        episode_number: Number(x.episodeNumber) || 0,
      };
    });

    return { channels, movies, series, favorites, history };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'catalog');
  }
}

export async function authorizeFirestorePlayback(
  subscriberId: string,
  sessionId: string,
  username: string,
  itemType: 'channel' | 'movie' | 'episode',
  itemId: string,
  seriesContext?: { seriesId: string; seasonId: string; seriesTitle: string },
  channelPassword?: string
): Promise<{ authorized: boolean; streamUrl: string; title: string; subtitle: string }> {
  if (!subscriberId || !sessionId) throw new Error('Sessão encerrada.');

  let subUser: SubscriberUser;
  try {
    const subSnap = await getDoc(doc(db, 'subscribers', subscriberId));
    if (!subSnap.exists()) {
      throw new Error('ASSINATURA_INVALIDA');
    }
    subUser = mapSubscriberDoc(subSnap.id, subSnap.data());

    const nowIsoCheck = new Date().toISOString();
    if (subUser.status !== 'active' || subUser.expires_at <= nowIsoCheck) {
      throw new Error('ACESSO_BLOQUEADO_EXPIRADO');
    }

    const sessSnap = await getDoc(doc(db, 'users', subscriberId, 'sessions', sessionId));
    if (!sessSnap.exists() || sessSnap.data().active !== true) {
      throw new Error('SESSAO_REVOGADA');
    }
  } catch (err) {
    if (err instanceof Error && err.message === 'ACESSO_BLOQUEADO_EXPIRADO') {
      throw new Error('Seu acesso está bloqueado ou expirado.');
    }
    if (err instanceof Error && (err.message === 'ASSINATURA_INVALIDA' || err.message === 'SESSAO_REVOGADA')) {
      throw new Error('Sua sessão foi encerrada pelo administrador.');
    }
    if (isFirestorePermissionDenied(err)) {
      throw new Error('Sua sessão foi encerrada pelo administrador.');
    }
    handleFirestoreError(err, OperationType.GET, `subscribers/${subscriberId}`);
  }

  let title = '';
  let subtitle = '';
  let streamUrl = '';

  if (itemType === 'channel') {
    let d: Record<string, unknown> | null = null;
    try {
      const snap = await getDoc(doc(db, 'channels', itemId));
      if (snap.exists() && snap.data().status === 'active') d = snap.data();
    } catch (err) {
      if (!isFirestorePermissionDenied(err)) {
        handleFirestoreError(err, OperationType.GET, `channels/${itemId}`);
      }
    }
    if (!d) {
      throw new Error('Canal indisponível ou desativado.');
    }
    const channelHash = String(d.passwordHash || '');
    if (channelHash) {
      if (!channelPassword) {
        throw new Error('CANAL_SENHA_NECESSARIA');
      }
      const pwdValid = await serverVerifyPassword(channelPassword, channelHash);
      if (!pwdValid) {
        throw new Error('CANAL_SENHA_INCORRETA');
      }
    }
    title = String(d.name || '');
    subtitle = d.isAdult ? 'Ao vivo · +18' : 'Ao vivo';
    streamUrl = String(d.streamUrl || '');
  } else if (itemType === 'movie') {
    let d: Record<string, unknown> | null = null;
    try {
      const snap = await getDoc(doc(db, 'movies', itemId));
      if (snap.exists() && snap.data().status === 'active') d = snap.data();
    } catch (err) {
      if (!isFirestorePermissionDenied(err)) {
        handleFirestoreError(err, OperationType.GET, `movies/${itemId}`);
      }
    }
    if (!d) {
      throw new Error('Filme indisponível ou desativado.');
    }
    title = String(d.title || '');
    subtitle = `${d.genre} · ${d.releaseYear}`;
    streamUrl = String(d.streamUrl || '');
  } else if (itemType === 'episode' && seriesContext) {
    let d: Record<string, unknown> | null = null;
    try {
      const snap = await getDoc(
        doc(db, 'series', seriesContext.seriesId, 'seasons', seriesContext.seasonId, 'episodes', itemId)
      );
      if (snap.exists() && snap.data().status === 'active') d = snap.data();
    } catch (err) {
      if (!isFirestorePermissionDenied(err)) {
        handleFirestoreError(
          err,
          OperationType.GET,
          `series/${seriesContext.seriesId}/seasons/${seriesContext.seasonId}/episodes/${itemId}`
        );
      }
    }
    if (!d) {
      throw new Error('Episódio indisponível ou desativado.');
    }
    title = seriesContext.seriesTitle;
    subtitle = `Ep. ${d.episodeNumber} — ${d.title}`;
    streamUrl = String(d.streamUrl || '');
  } else {
    throw new Error('Conteúdo inválido.');
  }

  await logFirestoreActivity('user', username, 'PLAY_AUTORIZADO', title, `${itemType}#${itemId}`, subscriberId);
  return { authorized: true, streamUrl, title, subtitle };
}

export async function toggleUserFavorite(
  subscriberId: string,
  itemType: 'channel' | 'movie' | 'series',
  itemId: string
): Promise<boolean> {
  if (!subscriberId) return false;
  const favId = `${itemType}_${itemId}`;
  const path = `users/${subscriberId}/favorites/${favId}`;
  const ref = doc(db, 'users', subscriberId, 'favorites', favId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await deleteDoc(ref);
      return false;
    }
    await setDoc(ref, {
      userId: subscriberId,
      itemType,
      itemId,
      createdAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveUserWatchHistory(params: {
  subscriberId: string;
  itemType: 'channel' | 'movie' | 'episode';
  itemId: string;
  title: string;
  subtitle: string;
  posterUrl: string;
  streamUrl: string;
  seriesId?: string;
  seasonId?: string;
  episodeNumber?: number;
  progressSeconds: number;
  durationSeconds: number;
  completed: boolean;
}): Promise<void> {
  if (!params.subscriberId) return;
  const histId = `${params.itemType}_${params.itemId}`;
  const path = `users/${params.subscriberId}/watch_history/${histId}`;
  const ref = doc(db, 'users', params.subscriberId, 'watch_history', histId);
  try {
    const snap = await getDoc(ref);
    const safeProgress = Math.max(0, Math.min(86400, Math.floor(params.progressSeconds || 0)));
    const safeDuration = Math.max(0, Math.min(86400, Math.floor(params.durationSeconds || 0)));
    const payload = {
      title: params.title.slice(0, 160),
      subtitle: params.subtitle.slice(0, 200),
      posterUrl: sanitizeOptionalUrl(params.posterUrl, true),
      streamUrl: sanitizeRequiredStreamUrl(params.streamUrl),
      seriesId: (params.seriesId || '').slice(0, 128),
      seasonId: (params.seasonId || '').slice(0, 128),
      episodeNumber: Math.max(0, Math.min(5000, Math.floor(params.episodeNumber || 0))),
      progressSeconds: safeProgress,
      durationSeconds: safeDuration,
      completed: Boolean(params.completed),
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        userId: params.subscriberId,
        itemType: params.itemType,
        itemId: params.itemId,
        ...payload,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchUserAccountState(subscriberId: string): Promise<{
  user: SubscriberUser | null;
  sessions: UserSessionRow[];
}> {
  if (!subscriberId) return { user: null, sessions: [] };
  const nowIso = new Date().toISOString();
  try {
    const subSnap = await getDoc(doc(db, 'subscribers', subscriberId));
    const user = subSnap.exists() ? mapSubscriberDoc(subSnap.id, subSnap.data()) : null;
    if (!user || user.status !== 'active') {
      return { user, sessions: [] };
    }

    const sessSnap = await getDocs(
      query(
        collection(db, `users/${subscriberId}/sessions`),
        where('userId', '==', subscriberId),
        where('active', '==', true),
        limit(25)
      )
    );
    const sessions: UserSessionRow[] = sessSnap.docs
      .map((d) => {
        const s = d.data();
        return {
          id: d.id,
          device_id: String(s.deviceId || ''),
          device_name: String(s.deviceName || ''),
          active: Boolean(s.active),
          created_at: toIsoString(s.createdAt),
          expires_at: String(s.expiresAt || ''),
          last_seen_at: toIsoString(s.lastSeenAt),
        };
      })
      .filter((s) => s.expires_at > nowIso);
    return { user, sessions };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${subscriberId}/sessions`);
  }
}

export async function revokeOwnUserDevice(
  subscriberId: string,
  sessionId: string
): Promise<void> {
  if (!subscriberId || !sessionId) return;
  try {
    await updateDoc(doc(db, 'users', subscriberId, 'sessions', sessionId), {
      active: false,
      lastSeenAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${subscriberId}/sessions/${sessionId}`);
  }
}

// ==================== ADMIN PANEL OPERATIONS ====================
export async function fetchAdminDashboard(adminUsername: string): Promise<AdminDashboardStats> {
  try {
    const [
      subSnap,
      chSnap,
      mvCount,
      serCount,
      logsSnap,
      activeGateCount,
    ] = await Promise.all([
      getDocs(query(collection(db, 'subscribers'), orderBy('createdAt', 'desc'), limit(100))),
      getDocs(query(collection(db, 'channels'), limit(200))),
      getCountFromServer(collection(db, 'movies')),
      getCountFromServer(collection(db, 'series')),
      getDocs(query(collection(db, 'activity_logs'), orderBy('createdAt', 'desc'), limit(25))),
      getCountFromServer(query(collection(db, 'active_subscribers'), where('status', '==', 'active'))),
    ]);

    const subscribers = subSnap.docs.map((d) => mapSubscriberDoc(d.id, d.data()));
    const nowIso = new Date().toISOString();
    let activeUsers = 0;
    let blockedUsers = 0;
    let expiredUsers = 0;
    for (const u of subscribers) {
      if (u.status === 'blocked' || u.status === 'inactive') blockedUsers++;
      else if (u.status === 'expired' || u.expires_at <= nowIso) expiredUsers++;
      else activeUsers++;
    }

    const catMap = new Map<string, number>();
    for (const d of chSnap.docs) {
      const cat = String(d.data().category || 'Geral');
      catMap.set(cat, (catMap.get(cat) || 0) + 1);
    }

    const recentLogs: ActivityLog[] = logsSnap.docs.map((d) => {
      const l = d.data();
      return {
        id: d.id,
        actor_type: (l.actorType as 'admin' | 'user' | 'system') || 'admin',
        actor_label: String(l.actorLabel || ''),
        action: String(l.action || ''),
        target: String(l.target || ''),
        details: String(l.details || ''),
        ip: 'Firestore',
        created_at: toIsoString(l.createdAt),
      };
    });

    return {
      adminUsername,
      totalUsers: subscribers.length,
      activeUsers,
      blockedUsers,
      expiredUsers,
      totalChannels: chSnap.size,
      totalMovies: mvCount.data().count,
      totalSeries: serCount.data().count,
      activeSessions: activeGateCount.data().count,
      recentUsers: subscribers.slice(0, 6),
      usageByCategory: Array.from(catMap.entries()).map(([label, count]) => ({ label, count })),
      recentLogs,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'admin_dashboard');
  }
}

export async function fetchAdminUsers(search = '', statusFilter = 'all'): Promise<SubscriberUser[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'subscribers'), orderBy('createdAt', 'desc'), limit(200))
    );
    const nowIso = new Date().toISOString();
    return snap.docs
      .map((d) => {
        const u = mapSubscriberDoc(d.id, d.data());
        if (u.status === 'active' && u.expires_at <= nowIso) {
          u.status = 'expired';
        }
        return u;
      })
      .filter((u) => {
        const sMatch =
          !search.trim() ||
          u.name.toLowerCase().includes(search.trim().toLowerCase()) ||
          u.username.toLowerCase().includes(search.trim().toLowerCase());
        const stMatch = statusFilter === 'all' || u.status === statusFilter;
        return sMatch && stMatch;
      });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'subscribers');
  }
}

export async function adminSaveUser(
  editingUser: SubscriberUser | null,
  form: {
    name: string;
    username: string;
    password: string;
    expires_at: string;
    status: string;
    device_limit: number;
    notes: string;
  },
  adminUsername: string
): Promise<void> {
  const cleanName = form.name.trim().slice(0, 120);
  const cleanUser = normalizeSubscriberUsername(form.username).slice(0, 64);
  if (!cleanName || cleanUser.length < 3) {
    throw new Error('Informe nome e login válido (mínimo 3 letras/números).');
  }
  const expiresIso = new Date(`${form.expires_at}T23:59:59.000Z`).toISOString();
  const nowIso = new Date().toISOString();
  const status: UserStatus =
    expiresIso <= nowIso
      ? 'expired'
      : (['active', 'blocked', 'expired', 'inactive'].includes(form.status)
          ? (form.status as UserStatus)
          : 'active');
  const deviceLimit = Math.max(1, Math.min(20, Math.floor(Number(form.device_limit) || 2)));
  const notes = form.notes.trim().slice(0, 500);

  if (!editingUser) {
    if (form.password.length < 4) {
      throw new Error('A senha deve ter no mínimo 4 caracteres.');
    }
    const existingClaim = await getDoc(doc(db, 'access_claims', cleanUser));
    if (existingClaim.exists()) {
      throw new Error('Este nome de usuário já está em uso.');
    }
    const passwordHash = await serverHashPassword(form.password);
    const subscriberId = makeDocId('sub');
    try {
      await setDoc(doc(db, 'subscribers', subscriberId), {
        name: cleanName,
        username: cleanUser,
        expiresAt: expiresIso,
        status,
        deviceLimit,
        notes,
        claimedUid: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'access_claims', cleanUser), {
        subscriberId,
        username: cleanUser,
        passwordHash,
        claimedUid: '',
        status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `subscribers/${subscriberId}`);
    }
    await logFirestoreActivity('admin', adminUsername, 'USUARIO_CRIADO', cleanUser, `${deviceLimit} telas`);
    return;
  }

  // Update existing subscriber
  if (cleanUser !== editingUser.username) {
    const dup = await getDoc(doc(db, 'access_claims', cleanUser));
    if (dup.exists()) {
      throw new Error('Outro usuário já usa este login.');
    }
  }

  const newHash = form.password.trim().length >= 4 ? await serverHashPassword(form.password) : null;
  try {
    await updateDoc(doc(db, 'subscribers', editingUser.id), {
      name: cleanName,
      username: cleanUser,
      expiresAt: expiresIso,
      status,
      deviceLimit,
      notes,
      claimedUid: editingUser.claimed_uid || '',
      updatedAt: serverTimestamp(),
    });

    const oldClaimSnap = await getDoc(doc(db, 'access_claims', editingUser.username));
    const currentHash = newHash || String(oldClaimSnap.data()?.passwordHash || '');

    if (cleanUser !== editingUser.username) {
      if (oldClaimSnap.exists()) {
        await deleteDoc(doc(db, 'access_claims', editingUser.username));
      }
      await setDoc(doc(db, 'access_claims', cleanUser), {
        subscriberId: editingUser.id,
        username: cleanUser,
        passwordHash: currentHash,
        claimedUid: editingUser.claimed_uid || '',
        status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (oldClaimSnap.exists()) {
      await updateDoc(doc(db, 'access_claims', cleanUser), {
        username: cleanUser,
        passwordHash: currentHash,
        claimedUid: editingUser.claimed_uid || '',
        status,
        updatedAt: serverTimestamp(),
      });
    }

    if (editingUser.claimed_uid) {
      await setDoc(doc(db, 'active_subscribers', editingUser.claimed_uid), {
        userId: editingUser.claimed_uid,
        subscriberId: editingUser.id,
        username: cleanUser,
        status,
        expiresAt: expiresIso,
        deviceLimit,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `subscribers/${editingUser.id}`);
  }
  await logFirestoreActivity('admin', adminUsername, 'USUARIO_EDITADO', cleanUser, `Status: ${status}`);
}

export async function adminUserQuickAction(
  user: SubscriberUser,
  action: 'block' | 'unblock' | 'activate' | 'deactivate' | 'renew' | 'revoke_sessions' | 'reset_claim',
  adminUsername: string,
  days = 30
): Promise<void> {
  const now = new Date();
  let nextStatus: UserStatus = user.status;
  let nextExpires = user.expires_at;
  let nextClaimedUid = user.claimed_uid || '';

  if (action === 'block' || action === 'deactivate') {
    nextStatus = action === 'block' ? 'blocked' : 'inactive';
  } else if (action === 'unblock' || action === 'activate') {
    nextStatus = 'active';
    if (new Date(user.expires_at) <= now) {
      nextExpires = new Date(now.getTime() + 30 * 86400000).toISOString();
    }
  } else if (action === 'renew') {
    const base = new Date(user.expires_at) > now ? new Date(user.expires_at) : now;
    nextExpires = new Date(base.getTime() + days * 86400000).toISOString();
    nextStatus = 'active';
  } else if (action === 'reset_claim') {
    nextClaimedUid = '';
  }

  try {
    await updateDoc(doc(db, 'subscribers', user.id), {
      status: nextStatus,
      expiresAt: nextExpires,
      claimedUid: nextClaimedUid,
      updatedAt: serverTimestamp(),
    });

    await updateDoc(doc(db, 'access_claims', user.username), {
      status: nextStatus,
      claimedUid: nextClaimedUid,
      updatedAt: serverTimestamp(),
    });

    if (user.claimed_uid) {
      if (action === 'reset_claim') {
        await deleteDoc(doc(db, 'active_subscribers', user.claimed_uid));
      } else {
        await setDoc(doc(db, 'active_subscribers', user.claimed_uid), {
          userId: user.claimed_uid,
          subscriberId: user.id,
          username: user.username,
          status: nextStatus,
          expiresAt: nextExpires,
          deviceLimit: user.device_limit,
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (action === 'block' || action === 'deactivate' || action === 'revoke_sessions' || action === 'reset_claim') {
      const targetUids = Array.from(new Set([user.id, user.claimed_uid].filter(Boolean)));
      for (const targetUid of targetUids) {
        const sessSnap = await getDocs(
          query(collection(db, `users/${targetUid}/sessions`), limit(25))
        );
        for (const sDoc of sessSnap.docs) {
          if (sDoc.data().active === true) {
            await updateDoc(sDoc.ref, { active: false, lastSeenAt: serverTimestamp() });
          }
        }
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `subscribers/${user.id}`);
  }

  await logFirestoreActivity('admin', adminUsername, `ACAO_${action.toUpperCase()}`, user.username, `Status: ${nextStatus}`);
}

export async function adminDeleteUser(user: SubscriberUser, adminUsername: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'subscribers', user.id));
    await deleteDoc(doc(db, 'access_claims', user.username));
    if (user.claimed_uid) {
      await deleteDoc(doc(db, 'active_subscribers', user.claimed_uid));
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `subscribers/${user.id}`);
  }
  await logFirestoreActivity('admin', adminUsername, 'USUARIO_EXCLUIDO', user.username, '');
}

// ==================== ADMIN CHANNELS ====================
export async function fetchAdminChannels(): Promise<Channel[]> {
  try {
    const snap = await getDocs(query(collection(db, 'channels'), limit(200)));
    return snap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          name: String(x.name || ''),
          logo_url: String(x.logoUrl || ''),
          stream_url: String(x.streamUrl || ''),
          category: String(x.category || 'Geral'),
          description: String(x.description || ''),
          status: (x.status as 'active' | 'inactive') || 'active',
          sort_order: Number(x.sortOrder) || 0,
          is_adult: Boolean(x.isAdult),
          has_password: Boolean(x.passwordHash),
          created_at: toIsoString(x.createdAt),
        };
      })
      .sort((a, b) => a.sort_order - b.sort_order);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'channels');
  }
}

export async function adminSaveChannel(
  editing: Channel | null,
  form: {
    name: string;
    logo_url: string;
    stream_url: string;
    category: string;
    description: string;
    status: 'active' | 'inactive';
    sort_order: number;
    is_adult?: boolean;
    password?: string;
    remove_password?: boolean;
  },
  adminUsername: string
): Promise<void> {
  const isAdult = Boolean(form.is_adult);
  const rawPwd = (form.password || '').trim();
  let passwordHash = '';

  if (isAdult && !form.remove_password) {
    if (rawPwd.length > 0) {
      if (rawPwd.length < 4 || rawPwd.length > 128) {
        throw new Error('A senha do canal adulto deve ter entre 4 e 128 caracteres.');
      }
      passwordHash = await serverHashPassword(rawPwd);
    } else if (editing?.has_password) {
      const existingSnap = await getDoc(doc(db, 'channels', editing.id));
      passwordHash = existingSnap.exists() ? String(existingSnap.data().passwordHash || '') : '';
    }
  }

  const payload = {
    name: form.name.trim().slice(0, 120),
    logoUrl: sanitizeOptionalUrl(form.logo_url, true),
    streamUrl: sanitizeRequiredStreamUrl(form.stream_url),
    category: (isAdult ? 'Adulto' : form.category.trim() || 'Geral').slice(0, 80),
    description: form.description.trim().slice(0, 600),
    status: form.status === 'inactive' ? 'inactive' : 'active',
    sortOrder: Math.max(0, Math.min(100000, Math.floor(Number(form.sort_order) || 0))),
    isAdult,
    passwordHash,
    updatedAt: serverTimestamp(),
  };
  if (!payload.name) throw new Error('Informe o nome do canal.');

  try {
    if (editing) {
      await updateDoc(doc(db, 'channels', editing.id), payload);
      await logFirestoreActivity('admin', adminUsername, 'CANAL_EDITADO', payload.name, payload.status);
    } else {
      const id = makeDocId('ch');
      await setDoc(doc(db, 'channels', id), { ...payload, createdAt: serverTimestamp() });
      await logFirestoreActivity('admin', adminUsername, 'CANAL_CRIADO', payload.name, isAdult ? 'Adulto +18' : payload.category);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'channels');
  }
}

export async function adminDeleteChannel(ch: Channel, adminUsername: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'channels', ch.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `channels/${ch.id}`);
  }
  await logFirestoreActivity('admin', adminUsername, 'CANAL_EXCLUIDO', ch.name, '');
}

export async function adminClearAllChannels(adminUsername: string): Promise<number> {
  try {
    const snap = await getDocs(query(collection(db, 'channels'), limit(200)));
    if (snap.empty) return 0;
    const batch = writeBatch(db);
    for (const d of snap.docs) {
      batch.delete(d.ref);
    }
    await batch.commit();
    await logFirestoreActivity('admin', adminUsername, 'CANAIS_LIMPOS', 'channels', `${snap.size} removidos`);
    return snap.size;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'channels');
  }
}

// ==================== ADMIN MOVIES ====================
export async function fetchAdminMovies(): Promise<Movie[]> {
  try {
    const snap = await getDocs(query(collection(db, 'movies'), limit(200)));
    return snap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          title: String(x.title || ''),
          poster_url: String(x.posterUrl || ''),
          banner_url: String(x.bannerUrl || ''),
          description: String(x.description || ''),
          genre: String(x.genre || ''),
          release_year: Number(x.releaseYear) || 2025,
          rating: String(x.rating || '12+'),
          duration_minutes: Number(x.durationMinutes) || 90,
          stream_url: String(x.streamUrl || ''),
          trailer_url: String(x.trailerUrl || ''),
          featured: Boolean(x.featured),
          status: (x.status as 'active' | 'inactive') || 'active',
          created_at: toIsoString(x.createdAt),
        };
      })
      .sort((a, b) => Number(b.featured) - Number(a.featured));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'movies');
  }
}

export async function adminSaveMovie(
  editing: Movie | null,
  form: {
    title: string;
    poster_url: string;
    banner_url: string;
    description: string;
    genre: string;
    release_year: number;
    rating: string;
    duration_minutes: number;
    stream_url: string;
    trailer_url: string;
    featured: boolean;
    status: 'active' | 'inactive';
  },
  adminUsername: string
): Promise<void> {
  const payload = {
    title: form.title.trim().slice(0, 150),
    posterUrl: sanitizeOptionalUrl(form.poster_url, true),
    bannerUrl: sanitizeOptionalUrl(form.banner_url, true),
    description: form.description.trim().slice(0, 1500),
    genre: (form.genre.trim() || 'Drama').slice(0, 80),
    releaseYear: Math.max(1900, Math.min(2100, Math.floor(Number(form.release_year) || 2025))),
    rating: (form.rating.trim() || '12+').slice(0, 20),
    durationMinutes: Math.max(1, Math.min(1000, Math.floor(Number(form.duration_minutes) || 90))),
    streamUrl: sanitizeRequiredStreamUrl(form.stream_url),
    trailerUrl: sanitizeOptionalUrl(form.trailer_url, false),
    featured: Boolean(form.featured),
    status: form.status === 'inactive' ? 'inactive' : 'active',
    updatedAt: serverTimestamp(),
  };
  if (!payload.title) throw new Error('Informe o título do filme.');

  try {
    if (editing) {
      await updateDoc(doc(db, 'movies', editing.id), payload);
      await logFirestoreActivity('admin', adminUsername, 'FILME_EDITADO', payload.title, payload.status);
    } else {
      const id = makeDocId('mv');
      await setDoc(doc(db, 'movies', id), { ...payload, createdAt: serverTimestamp() });
      await logFirestoreActivity('admin', adminUsername, 'FILME_CRIADO', payload.title, payload.genre);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'movies');
  }
}

export async function adminDeleteMovie(movie: Movie, adminUsername: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'movies', movie.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `movies/${movie.id}`);
  }
  await logFirestoreActivity('admin', adminUsername, 'FILME_EXCLUIDO', movie.title, '');
}

// ==================== ADMIN SERIES, SEASONS & EPISODES ====================
export async function fetchAdminSeries(): Promise<Series[]> {
  try {
    const serSnap = await getDocs(query(collection(db, 'series'), limit(100)));
    return Promise.all(
      serSnap.docs.map(async (sDoc) => {
        const x = sDoc.data();
        const seasonsSnap = await getDocs(query(collection(db, `series/${sDoc.id}/seasons`), limit(30)));
        const seasons: Season[] = (
          await Promise.all(
            seasonsSnap.docs.map(async (seaDoc) => {
              const sea = seaDoc.data();
              const epsSnap = await getDocs(
                query(collection(db, `series/${sDoc.id}/seasons/${seaDoc.id}/episodes`), limit(100))
              );
              const episodes: Episode[] = epsSnap.docs
                .map((epDoc) => {
                  const e = epDoc.data();
                  return {
                    id: epDoc.id,
                    series_id: sDoc.id,
                    season_id: seaDoc.id,
                    episode_number: Number(e.episodeNumber) || 1,
                    title: String(e.title || ''),
                    description: String(e.description || ''),
                    duration_minutes: Number(e.durationMinutes) || 42,
                    stream_url: String(e.streamUrl || ''),
                    status: (e.status as 'active' | 'inactive') || 'active',
                  };
                })
                .sort((a, b) => a.episode_number - b.episode_number);
              return {
                id: seaDoc.id,
                series_id: sDoc.id,
                season_number: Number(sea.seasonNumber) || 1,
                title: String(sea.title || 'Temporada'),
                episodes,
              };
            })
          )
        ).sort((a, b) => a.season_number - b.season_number);

        return {
          id: sDoc.id,
          title: String(x.title || ''),
          poster_url: String(x.posterUrl || ''),
          banner_url: String(x.bannerUrl || ''),
          description: String(x.description || ''),
          genre: String(x.genre || ''),
          release_year: Number(x.releaseYear) || 2025,
          rating: String(x.rating || '14+'),
          featured: Boolean(x.featured),
          status: (x.status as 'active' | 'inactive') || 'active',
          created_at: toIsoString(x.createdAt),
          seasons,
        };
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'series');
  }
}

export async function adminSaveSeries(
  editing: Series | null,
  form: {
    title: string;
    poster_url: string;
    banner_url: string;
    description: string;
    genre: string;
    release_year: number;
    rating: string;
    featured: boolean;
    status: 'active' | 'inactive';
  },
  adminUsername: string
): Promise<void> {
  const payload = {
    title: form.title.trim().slice(0, 150),
    posterUrl: sanitizeOptionalUrl(form.poster_url, true),
    bannerUrl: sanitizeOptionalUrl(form.banner_url, true),
    description: form.description.trim().slice(0, 1500),
    genre: (form.genre.trim() || 'Drama').slice(0, 80),
    releaseYear: Math.max(1900, Math.min(2100, Math.floor(Number(form.release_year) || 2025))),
    rating: (form.rating.trim() || '14+').slice(0, 20),
    featured: Boolean(form.featured),
    status: form.status === 'inactive' ? 'inactive' : 'active',
    updatedAt: serverTimestamp(),
  };
  if (!payload.title) throw new Error('Informe o título da série.');

  try {
    if (editing) {
      await updateDoc(doc(db, 'series', editing.id), payload);
      await logFirestoreActivity('admin', adminUsername, 'SERIE_EDITADA', payload.title, payload.status);
    } else {
      const seriesId = makeDocId('ser');
      await setDoc(doc(db, 'series', seriesId), { ...payload, createdAt: serverTimestamp() });
      const seasonId = makeDocId('sea');
      await setDoc(doc(db, 'series', seriesId, 'seasons', seasonId), {
        seriesId,
        seasonNumber: 1,
        title: 'Temporada 1',
        createdAt: serverTimestamp(),
      });
      await logFirestoreActivity('admin', adminUsername, 'SERIE_CRIADA', payload.title, payload.genre);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'series');
  }
}

export async function adminDeleteSeries(ser: Series, adminUsername: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'series', ser.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `series/${ser.id}`);
  }
  await logFirestoreActivity('admin', adminUsername, 'SERIE_EXCLUIDA', ser.title, '');
}

export async function adminAddSeason(seriesId: string, existingCount: number): Promise<void> {
  const seasonNumber = Math.max(1, Math.min(100, existingCount + 1));
  const seasonId = makeDocId('sea');
  try {
    await setDoc(doc(db, 'series', seriesId, 'seasons', seasonId), {
      seriesId,
      seasonNumber,
      title: `Temporada ${seasonNumber}`,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `series/${seriesId}/seasons`);
  }
}

export async function adminSaveEpisode(
  seriesId: string,
  seasonId: string,
  editing: Episode | null,
  form: {
    episode_number: number;
    title: string;
    description: string;
    duration_minutes: number;
    stream_url: string;
    status: 'active' | 'inactive';
  },
  adminUsername: string
): Promise<void> {
  const payload = {
    episodeNumber: Math.max(1, Math.min(5000, Math.floor(Number(form.episode_number) || 1))),
    title: form.title.trim().slice(0, 150),
    description: form.description.trim().slice(0, 1500),
    durationMinutes: Math.max(1, Math.min(600, Math.floor(Number(form.duration_minutes) || 42))),
    streamUrl: sanitizeRequiredStreamUrl(form.stream_url),
    status: form.status === 'inactive' ? 'inactive' : 'active',
    updatedAt: serverTimestamp(),
  };
  if (!payload.title) throw new Error('Informe o título do episódio.');

  try {
    if (editing) {
      await updateDoc(doc(db, 'series', seriesId, 'seasons', seasonId, 'episodes', editing.id), payload);
      await logFirestoreActivity('admin', adminUsername, 'EPISODIO_EDITADO', payload.title, `Ep. ${payload.episodeNumber}`);
    } else {
      const epId = makeDocId('ep');
      await setDoc(doc(db, 'series', seriesId, 'seasons', seasonId, 'episodes', epId), {
        seriesId,
        seasonId,
        ...payload,
        createdAt: serverTimestamp(),
      });
      await logFirestoreActivity('admin', adminUsername, 'EPISODIO_CRIADO', payload.title, `Ep. ${payload.episodeNumber}`);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `series/${seriesId}/seasons/${seasonId}/episodes`);
  }
}

export async function adminDeleteEpisode(seriesId: string, seasonId: string, episodeId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'series', seriesId, 'seasons', seasonId, 'episodes', episodeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `series/${seriesId}/seasons/${seasonId}/episodes/${episodeId}`);
  }
}

export async function fetchAdminLogs(): Promise<ActivityLog[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'activity_logs'), orderBy('createdAt', 'desc'), limit(100))
    );
    return snap.docs.map((d) => {
      const l = d.data();
      return {
        id: d.id,
        actor_type: (l.actorType as 'admin' | 'user' | 'system') || 'admin',
        actor_label: String(l.actorLabel || ''),
        action: String(l.action || ''),
        target: String(l.target || ''),
        details: String(l.details || ''),
        ip: 'Firestore',
        created_at: toIsoString(l.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'activity_logs');
  }
}
