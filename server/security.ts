import crypto from 'node:crypto';
import net from 'node:net';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  return process.env.SESSION_SECRET || EPHEMERAL_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (storedHash.startsWith('pbkdf2$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 4) return false;
    const iterations = Number(parts[1]);
    const saltHex = parts[2];
    const expectedHex = parts[3];
    if (!Number.isInteger(iterations) || iterations < 10_000 || !saltHex || !expectedHex) {
      return false;
    }
    try {
      const derived = crypto.pbkdf2Sync(
        password,
        Buffer.from(saltHex, 'hex'),
        iterations,
        32,
        'sha256'
      );
      const expected = Buffer.from(expectedHex, 'hex');
      if (derived.length !== expected.length) return false;
      return crypto.timingSafeEqual(derived, expected);
    } catch {
      return false;
    }
  }

  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function createSignedToken(): { rawToken: string; tokenHash: string } {
  const nonce = crypto.randomBytes(32).toString('hex');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(nonce).digest('hex');
  const rawToken = `${nonce}.${sig}`;
  const tokenHash = hashToken(rawToken);
  return { rawToken, tokenHash };
}

export function verifySignedTokenFormat(rawToken: string): boolean {
  const parts = rawToken.split('.');
  if (parts.length !== 2) return false;
  const [nonce, providedSig] = parts;
  if (!nonce || !providedSig) return false;
  try {
    const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(nonce).digest('hex');
    const a = Buffer.from(providedSig, 'hex');
    const b = Buffer.from(expectedSig, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (
    normalized === 'localhost' ||
    normalized === '0.0.0.0' ||
    normalized.endsWith('.local') ||
    normalized.endsWith('.internal')
  ) {
    return true;
  }

  const ipVersion = net.isIP(normalized);
  if (ipVersion === 4) {
    const octets = normalized.split('.').map(Number);
    if (octets.length !== 4) return true;
    const [a, b] = octets;
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 10) return true; // 10.0.0.0/8 private
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
    if (a === 0) return true;
    return false;
  }

  if (ipVersion === 6) {
    if (
      normalized === '::1' ||
      normalized === '::' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe80') ||
      normalized.startsWith('::ffff:127.') ||
      normalized.startsWith('::ffff:10.') ||
      normalized.startsWith('::ffff:192.168.') ||
      normalized.startsWith('::ffff:169.254.')
    ) {
      return true;
    }
  }

  return false;
}

export function validateMediaUrl(
  rawUrl: string,
  options: { allowEmpty?: boolean; allowLocalAsset?: boolean } = {}
): { valid: boolean; sanitized: string; error?: string } {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    if (options.allowEmpty) return { valid: true, sanitized: '' };
    return { valid: false, sanitized: '', error: 'URL obrigatória.' };
  }

  if (options.allowLocalAsset && trimmed.startsWith('/src/assets/images/')) {
    if (trimmed.includes('..') || trimmed.includes('\\')) {
      return { valid: false, sanitized: '', error: 'Caminho de asset inválido.' };
    }
    return { valid: true, sanitized: trimmed };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, sanitized: '', error: 'Formato de URL inválido.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, sanitized: '', error: 'Somente protocolos HTTP ou HTTPS são permitidos.' };
  }

  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    return { valid: false, sanitized: '', error: 'Endereços locais ou privados não são permitidos.' };
  }

  return { valid: true, sanitized: parsed.toString() };
}
