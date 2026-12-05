import { scryptAsync } from '@noble/hashes/scrypt.js';

const PBKDF2_ITERATIONS = 120_000;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.trim();
  const len = Math.floor(clean.length / 2);
  const buffer = new ArrayBuffer(len);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function isClientPbkdf2Hash(storedHash: string): boolean {
  return storedHash.startsWith('pbkdf2$');
}

export async function clientHashPassword(password: string): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Criptografia WebCrypto indisponível neste navegador.');
  }
  const salt = new Uint8Array(new ArrayBuffer(16));
  globalThis.crypto.getRandomValues(salt);

  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const derivedBits = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  const hashHex = bytesToHex(new Uint8Array(derivedBits));
  return `pbkdf2$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${hashHex}`;
}

export async function clientVerifyPbkdf2Password(
  password: string,
  storedHash: string
): Promise<boolean> {
  if (!globalThis.crypto?.subtle || !isClientPbkdf2Hash(storedHash)) {
    return false;
  }
  const parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;

  const iterations = Number(parts[1]);
  const saltHex = parts[2];
  const expectedHex = parts[3];
  if (!Number.isInteger(iterations) || iterations < 10_000 || !saltHex || !expectedHex) {
    return false;
  }

  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const derivedBits = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: hexToBytes(saltHex),
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  const actualHex = bytesToHex(new Uint8Array(derivedBits));
  return constantTimeEqualHex(actualHex, expectedHex.toLowerCase());
}

export async function clientVerifyScryptPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  try {
    const encoder = new TextEncoder();
    const derived = await scryptAsync(encoder.encode(password), encoder.encode(salt), {
      N: 16384,
      r: 8,
      p: 1,
      dkLen: 64,
    });
    const actualHex = bytesToHex(derived);
    return constantTimeEqualHex(actualHex, expectedHex.toLowerCase());
  } catch {
    return false;
  }
}

export async function clientVerifyAnyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  if (!password || !storedHash) return false;
  if (isClientPbkdf2Hash(storedHash)) {
    return clientVerifyPbkdf2Password(password, storedHash);
  }
  return clientVerifyScryptPassword(password, storedHash);
}
