/*
 * Class topic: SECURITY (encrypted storage).
 *
 * The class slides warn that localStorage is NOT secure: anyone with the
 * phone + USB debugging (or a backup) can read it in plain text. The fix used
 * here: every sensitive value (contacts, custom SOS message, last location,
 * SOS history) is written to localStorage ONLY as AES-GCM ciphertext.
 *
 * localStorage layout:
 *   ss.vault        { salt, iterations, verifier }  ← no PIN, no key
 *   ss.enc.<name>   { iv, ct }                      ← ciphertext only
 *
 * The "verifier" is a known string encrypted with the PIN key. If it decrypts,
 * the PIN was right. The key itself is kept only in memory (this.key).
 */
import { Injectable, inject, signal } from '@angular/core';
import { CryptoService, EncryptedPayload, PBKDF2_ITERATIONS, SALT_BYTES, fromBase64, toBase64 } from './crypto.service';

const VAULT_KEY = 'ss.vault';
const DATA_PREFIX = 'ss.enc.';
const VERIFIER_TEXT = 'shakesafe-pin-ok';

interface Vault {
  v: 1;
  salt: string;
  iterations: number;
  verifier: EncryptedPayload;
}

function isPayload(x: unknown): x is EncryptedPayload {
  return !!x && typeof (x as EncryptedPayload).iv === 'string' && typeof (x as EncryptedPayload).ct === 'string';
}

@Injectable({ providedIn: 'root' })
export class SecureStorageService {
  private readonly crypto = inject(CryptoService);

  /** The AES key derived from the PIN. Memory only, never persisted. */
  private key: CryptoKey | null = null;

  /** True while the key is in memory (from unlock until the app process dies). */
  readonly hasKey = signal(false);

  hasPin(): boolean {
    return this.readVault() !== null;
  }

  /** First run: derive a key from the new PIN and store salt + verifier. */
  async createPin(pin: string): Promise<void> {
    const salt = this.crypto.randomBytes(SALT_BYTES);
    const key = await this.crypto.deriveKey(pin, salt, PBKDF2_ITERATIONS);
    const verifier = await this.crypto.encrypt(key, VERIFIER_TEXT);
    const vault: Vault = { v: 1, salt: toBase64(salt), iterations: PBKDF2_ITERATIONS, verifier };
    localStorage.setItem(VAULT_KEY, JSON.stringify(vault));
    this.setKey(key);
  }

  /** Returns true and keeps the key in memory if the PIN is correct. */
  async unlock(pin: string): Promise<boolean> {
    const key = await this.tryPin(pin);
    if (!key) return false;
    this.setKey(key);
    return true;
  }

  /** Re-encrypts every stored value with a key derived from the new PIN. */
  async changePin(oldPin: string, newPin: string): Promise<boolean> {
    const oldKey = await this.tryPin(oldPin);
    if (!oldKey) return false;

    // Decrypt everything with the old key first (nothing is written yet).
    const plain = new Map<string, string>();
    for (const name of this.dataKeys()) {
      const payload = this.readPayload(name);
      if (payload) plain.set(name, await this.crypto.decrypt(oldKey, payload));
    }

    const salt = this.crypto.randomBytes(SALT_BYTES);
    const newKey = await this.crypto.deriveKey(newPin, salt, PBKDF2_ITERATIONS);
    const verifier = await this.crypto.encrypt(newKey, VERIFIER_TEXT);
    const reencrypted = new Map<string, EncryptedPayload>();
    for (const [name, text] of plain) {
      reencrypted.set(name, await this.crypto.encrypt(newKey, text));
    }

    // Write all at once at the end so a failure above leaves the old data intact.
    const vault: Vault = { v: 1, salt: toBase64(salt), iterations: PBKDF2_ITERATIONS, verifier };
    localStorage.setItem(VAULT_KEY, JSON.stringify(vault));
    for (const [name, payload] of reencrypted) {
      localStorage.setItem(DATA_PREFIX + name, JSON.stringify(payload));
    }
    this.setKey(newKey);
    return true;
  }

  /** Encrypt a value (as JSON) and save it. Fresh IV on every save. */
  async setItem<T>(name: string, value: T): Promise<void> {
    const key = this.requireKey();
    const payload = await this.crypto.encrypt(key, JSON.stringify(value));
    localStorage.setItem(DATA_PREFIX + name, JSON.stringify(payload));
  }

  /** Read and decrypt a value; null if missing or undecryptable. */
  async getItem<T>(name: string): Promise<T | null> {
    const key = this.requireKey();
    const payload = this.readPayload(name);
    if (!payload) return null;
    try {
      return JSON.parse(await this.crypto.decrypt(key, payload)) as T;
    } catch {
      return null;
    }
  }

  removeItem(name: string): void {
    localStorage.removeItem(DATA_PREFIX + name);
  }

  /**
   * "Forgot PIN": without the PIN the data can never be decrypted (that is the
   * point of encryption), so the only option is to wipe everything.
   */
  wipeAll(): void {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('ss.')) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
    this.key = null;
    this.hasKey.set(false);
  }

  /* ---------- helpers ---------- */

  private setKey(key: CryptoKey): void {
    this.key = key;
    this.hasKey.set(true);
  }

  private requireKey(): CryptoKey {
    if (!this.key) throw new Error('Storage is locked: unlock with your PIN first.');
    return this.key;
  }

  private async tryPin(pin: string): Promise<CryptoKey | null> {
    const vault = this.readVault();
    if (!vault) return null;
    const key = await this.crypto.deriveKey(pin, fromBase64(vault.salt), vault.iterations);
    try {
      const text = await this.crypto.decrypt(key, vault.verifier);
      return text === VERIFIER_TEXT ? key : null;
    } catch {
      return null; // AES-GCM authentication failed → wrong PIN
    }
  }

  private readVault(): Vault | null {
    try {
      const raw = localStorage.getItem(VAULT_KEY);
      if (!raw) return null;
      const v = JSON.parse(raw) as Partial<Vault>;
      if (typeof v.salt !== 'string' || typeof v.iterations !== 'number' || !isPayload(v.verifier)) return null;
      return v as Vault;
    } catch {
      return null;
    }
  }

  private readPayload(name: string): EncryptedPayload | null {
    try {
      const raw = localStorage.getItem(DATA_PREFIX + name);
      if (!raw) return null;
      const p: unknown = JSON.parse(raw);
      return isPayload(p) ? p : null;
    } catch {
      return null;
    }
  }

  private dataKeys(): string[] {
    const names: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(DATA_PREFIX)) names.push(k.slice(DATA_PREFIX.length));
    }
    return names;
  }
}
