/*
 * Class topic: SERVICES (shared app state) + SECURITY.
 *
 * Two kinds of settings:
 * - Preferences that reveal nothing personal (sensitivity, countdown length,
 *   auto-lock, toggles) → plain localStorage 'ss.prefs', validated on load
 *   because localStorage can be edited by anyone with USB debugging.
 * - The custom SOS message (personal text) → encrypted via SecureStorageService.
 */
import { Injectable, inject, signal } from '@angular/core';
import { SecureStorageService } from './secure-storage.service';
import { Sensitivity } from './shake-detector';
import { sanitizeSosMessage } from './validators';

export type CountdownSeconds = 3 | 5 | 10;
export type AutoLockMinutes = 1 | 2 | 5 | 10;
export type SmsSeparator = ',' | ';';

export interface Prefs {
  sensitivity: Sensitivity;
  countdownSeconds: CountdownSeconds;
  autoLockMinutes: AutoLockMinutes;
  backgroundListening: boolean;
  smsSeparator: SmsSeparator;
  armed: boolean;
}

export const DEFAULT_PREFS: Prefs = {
  sensitivity: 'medium',
  countdownSeconds: 5,
  autoLockMinutes: 2,
  backgroundListening: true,
  smsSeparator: ',',
  armed: false,
};

export const DEFAULT_SOS_MESSAGE = 'EMERGENCY! I need help. Please call me or send help.';

const PREFS_KEY = 'ss.prefs';
const MESSAGE_KEY = 'message';

function pick<T>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

@Injectable({ providedIn: 'root' })
export class SettingsService {
  private readonly storage = inject(SecureStorageService);

  readonly prefs = signal<Prefs>(this.loadPrefs());
  readonly customMessage = signal<string>(DEFAULT_SOS_MESSAGE);

  update(patch: Partial<Prefs>): void {
    const next = { ...this.prefs(), ...patch };
    this.prefs.set(next);
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  }

  /** Called after unlock (the message is encrypted). */
  async loadSecure(): Promise<void> {
    const msg = await this.storage.getItem<string>(MESSAGE_KEY);
    this.customMessage.set(msg ? sanitizeSosMessage(msg) || DEFAULT_SOS_MESSAGE : DEFAULT_SOS_MESSAGE);
  }

  async setCustomMessage(raw: string): Promise<string> {
    const clean = sanitizeSosMessage(raw) || DEFAULT_SOS_MESSAGE;
    await this.storage.setItem(MESSAGE_KEY, clean);
    this.customMessage.set(clean);
    return clean;
  }

  /** After "Forgot PIN" wiped localStorage. */
  resetMemory(): void {
    this.prefs.set({ ...DEFAULT_PREFS });
    this.customMessage.set(DEFAULT_SOS_MESSAGE);
  }

  /** Never trust what comes back from localStorage: whitelist every field. */
  private loadPrefs(): Prefs {
    let raw: Record<string, unknown> = {};
    try {
      raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Record<string, unknown>;
    } catch {
      raw = {};
    }
    return {
      sensitivity: pick<Sensitivity>(raw['sensitivity'], ['low', 'medium', 'high'], DEFAULT_PREFS.sensitivity),
      countdownSeconds: pick<CountdownSeconds>(raw['countdownSeconds'], [3, 5, 10], DEFAULT_PREFS.countdownSeconds),
      autoLockMinutes: pick<AutoLockMinutes>(raw['autoLockMinutes'], [1, 2, 5, 10], DEFAULT_PREFS.autoLockMinutes),
      backgroundListening: pick<boolean>(raw['backgroundListening'], [true, false], DEFAULT_PREFS.backgroundListening),
      smsSeparator: pick<SmsSeparator>(raw['smsSeparator'], [',', ';'], DEFAULT_PREFS.smsSeparator),
      armed: pick<boolean>(raw['armed'], [true, false], DEFAULT_PREFS.armed),
    };
  }
}
