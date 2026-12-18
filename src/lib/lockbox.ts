/**
 * Locks data with a password, so it can sit in a public site and still be private.
 * PBKDF2 (SHA-256) turns the password into a key, and AES-GCM encrypts. A wrong
 * password fails the AES-GCM check, so it can never produce a wrong list.
 *
 * Runs unchanged in the browser and in Node, which the locking script uses.
 * This file has no imports on purpose, so Node can load it directly.
 */

export interface LockedData {
  format: 'fqg-locked';
  version: 1;
  iterations: number;
  salt: string;
  iv: string;
  data: string;
}

const ITERATIONS = 600_000;

const toBase64 = (bytes: Uint8Array): string => {
  let text = '';
  bytes.forEach((byte) => { text += String.fromCharCode(byte); });
  return btoa(text);
};
const fromBase64 = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

async function keyFor(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
}

export async function lock(value: unknown, password: string): Promise<LockedData> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFor(password, salt, ITERATIONS);
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(value)));
  return { format: 'fqg-locked', version: 1, iterations: ITERATIONS, salt: toBase64(salt), iv: toBase64(iv), data: toBase64(new Uint8Array(data)) };
}

/** The data, or null when the password is wrong. */
export async function unlock(locked: LockedData, password: string): Promise<unknown> {
  try {
    const key = await keyFor(password, fromBase64(locked.salt), locked.iterations);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(locked.iv) }, key, fromBase64(locked.data));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    return null;
  }
}

export function isLockedData(value: unknown): value is LockedData {
  const item = value as Partial<LockedData> | null;
  return typeof item === 'object' && item !== null && item.format === 'fqg-locked'
    && typeof item.salt === 'string' && typeof item.iv === 'string' && typeof item.data === 'string' && typeof item.iterations === 'number';
}
