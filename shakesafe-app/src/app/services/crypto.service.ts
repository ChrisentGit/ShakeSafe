/*
 * Class topic: SECURITY (encryption, no hardcoded keys).
 *
 * Uses the browser's built-in Web Crypto API (crypto.subtle). It is available
 * inside the Cordova WebView because cordova-android serves the app from
 * https://localhost, which is a "secure context".
 *
 * - The PIN is never stored. PBKDF2-SHA-256 with a random 16-byte salt and
 *   210,000 iterations turns the PIN into a 256-bit AES-GCM key. The many
 *   iterations make guessing PINs offline slow.
 * - The key is created NON-EXTRACTABLE and lives only in memory.
 * - AES-GCM encrypts AND authenticates: a wrong key or tampered data makes
 *   decrypt() throw, which is how we detect a wrong PIN.
 * - There is no API key or secret anywhere in the code: the only key comes
 *   from the user's PIN at runtime (class slide: "avoid hardcoding keys").
 */
import { Injectable } from '@angular/core';

export const PBKDF2_ITERATIONS = 210_000;
export const SALT_BYTES = 16;
export const IV_BYTES = 12;

/** What actually ends up in localStorage: base64 IV + base64 ciphertext. */
export interface EncryptedPayload {
  iv: string;
  ct: string;
}

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

export function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

@Injectable({ providedIn: 'root' })
export class CryptoService {
  isAvailable(): boolean {
    return typeof crypto !== 'undefined' && !!crypto.subtle;
  }

  randomBytes(length: number): Uint8Array<ArrayBuffer> {
    return crypto.getRandomValues(new Uint8Array(length));
  }

  /** PIN + salt → AES-GCM-256 key (PBKDF2-SHA-256). */
  async deriveKey(pin: string, salt: Uint8Array<ArrayBuffer>, iterations = PBKDF2_ITERATIONS): Promise<CryptoKey> {
    const baseKey = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(pin),
      'PBKDF2',
      false,
      ['deriveKey'],
    );
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false, // non-extractable: JavaScript can use the key but never read its bytes
      ['encrypt', 'decrypt'],
    );
  }

  /** Encrypt text with a FRESH random 12-byte IV every time. */
  async encrypt(key: CryptoKey, plaintext: string): Promise<EncryptedPayload> {
    const iv = this.randomBytes(IV_BYTES);
    const ct = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      new TextEncoder().encode(plaintext),
    );
    return { iv: toBase64(iv), ct: toBase64(new Uint8Array(ct)) };
  }

  /** Throws if the key is wrong or the data was modified. */
  async decrypt(key: CryptoKey, payload: EncryptedPayload): Promise<string> {
    const pt = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(payload.iv) },
      key,
      fromBase64(payload.ct),
    );
    return new TextDecoder().decode(pt);
  }
}
