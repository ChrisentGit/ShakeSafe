/*
 * Class topic: SECURITY.
 * Every screen with personal data requires: a PIN exists, the key is in
 * memory, and the UI is not locked. Otherwise → the PIN screen.
 * (The SOS screen is deliberately NOT guarded: emergencies never need a PIN.)
 */
import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { LockService } from '../services/lock.service';
import { SecureStorageService } from '../services/secure-storage.service';

export const unlockedGuard: CanActivateFn = () => {
  const storage = inject(SecureStorageService);
  const lock = inject(LockService);
  const router = inject(Router);
  if (storage.hasPin() && storage.hasKey() && !lock.locked()) {
    return true;
  }
  return router.parseUrl('/lock');
};
