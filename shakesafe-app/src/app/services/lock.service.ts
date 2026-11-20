/*
 * Class topic: SECURITY (PIN lock, brute-force lockout, auto-lock).
 *
 * LOCKED vs KEY IN MEMORY - the important trade-off:
 * - "Locked" only HIDES the UI behind the PIN screen (inactivity timeout or
 *   the Cordova 'pause' event). The AES key stays in memory while the app
 *   process is alive, so shake detection and the SOS screen keep working while
 *   locked: an emergency must never need a PIN.
 * - When the app is fully closed, the key is gone. The user must unlock once
 *   to re-arm, because the contacts cannot be decrypted without the PIN.
 *
 * Brute force: after 5 wrong PINs → 30 s lockout; every further wrong PIN
 * after a lockout doubles it (60 s, 120 s, ...). Stored in localStorage so
 * restarting the app does not reset it.
 */
import { Injectable, NgZone, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { PlatformService } from './platform.service';
import { SecureStorageService } from './secure-storage.service';
import { SettingsService } from './settings.service';

const LOCKOUT_KEY = 'ss.lockout';
export const MAX_ATTEMPTS = 5;
export const BASE_LOCKOUT_MS = 30_000;
const MAX_LOCKOUT_MS = 60 * 60_000;
/** Pauses within this time after we opened a system dialog/other app don't lock. */
const EXTERNAL_GRACE_MS = 5_000;

interface LockoutState {
  failures: number;
  lockouts: number;
  until: number;
}

@Injectable({ providedIn: 'root' })
export class LockService {
  private readonly router = inject(Router);
  private readonly zone = inject(NgZone);
  private readonly platform = inject(PlatformService);
  private readonly storage = inject(SecureStorageService);
  private readonly settings = inject(SettingsService);

  /** UI is hidden behind the PIN screen. */
  readonly locked = signal(true);

  private inactivityTimer: ReturnType<typeof setTimeout> | null = null;
  private externalUntil = 0;
  private started = false;

  /** Wire up the auto-lock triggers once, from AppComponent. */
  start(): void {
    if (this.started) return;
    this.started = true;

    // Cordova 'pause' = app went to background → lock (hides data from the
    // recent-apps screen and from someone who picks up the phone).
    this.platform.pause$.subscribe(() => {
      this.zone.run(() => {
        if (Date.now() < this.externalUntil) return; // we opened SMS/permission dialog ourselves
        this.lock();
      });
    });

    const reset = (): void => this.resetInactivityTimer();
    ['touchstart', 'click', 'keydown'].forEach((evt) =>
      document.addEventListener(evt, reset, { passive: true }),
    );
  }

  /**
   * Call right before opening a system permission dialog or another app
   * (SMS, dialer, share sheet) so that the resulting 'pause' doesn't lock.
   */
  expectExternal(): void {
    this.externalUntil = Date.now() + EXTERNAL_GRACE_MS;
  }

  lock(): void {
    if (!this.storage.hasPin() || this.locked()) return;
    this.locked.set(true);
    this.clearTimer();
    // The SOS screen stays usable while locked (emergency must never need a PIN).
    const url = this.router.url;
    if (!url.startsWith('/sos') && !url.startsWith('/lock')) {
      void this.router.navigateByUrl('/lock', { replaceUrl: true });
    }
  }

  /** Called by the Lock page after the PIN was verified. */
  onUnlocked(): void {
    this.writeLockout({ failures: 0, lockouts: 0, until: 0 });
    this.locked.set(false);
    this.resetInactivityTimer();
  }

  /** ms left in the current lockout (0 = can try). */
  remainingLockoutMs(): number {
    return Math.max(0, this.readLockout().until - Date.now());
  }

  attemptsLeft(): number {
    return Math.max(0, MAX_ATTEMPTS - this.readLockout().failures);
  }

  /** Record a wrong PIN; returns the lockout length started (0 = none). */
  recordFailure(): number {
    const s = this.readLockout();
    s.failures += 1;
    if (s.failures >= MAX_ATTEMPTS) {
      const ms = Math.min(BASE_LOCKOUT_MS * 2 ** s.lockouts, MAX_LOCKOUT_MS);
      s.lockouts += 1;
      s.until = Date.now() + ms;
      // After a lockout, the very next wrong PIN locks again (doubled).
      s.failures = MAX_ATTEMPTS - 1;
      this.writeLockout(s);
      return ms;
    }
    this.writeLockout(s);
    return 0;
  }

  resetInactivityTimer(): void {
    if (this.locked()) return;
    this.clearTimer();
    const ms = this.settings.prefs().autoLockMinutes * 60_000;
    this.inactivityTimer = setTimeout(() => this.zone.run(() => this.lock()), ms);
  }

  private clearTimer(): void {
    if (this.inactivityTimer) clearTimeout(this.inactivityTimer);
    this.inactivityTimer = null;
  }

  private readLockout(): LockoutState {
    try {
      const raw = JSON.parse(localStorage.getItem(LOCKOUT_KEY) ?? '{}') as Partial<LockoutState>;
      return {
        failures: Number.isInteger(raw.failures) ? (raw.failures as number) : 0,
        lockouts: Number.isInteger(raw.lockouts) ? (raw.lockouts as number) : 0,
        until: typeof raw.until === 'number' ? raw.until : 0,
      };
    } catch {
      return { failures: 0, lockouts: 0, until: 0 };
    }
  }

  private writeLockout(s: LockoutState): void {
    localStorage.setItem(LOCKOUT_KEY, JSON.stringify(s));
  }
}
