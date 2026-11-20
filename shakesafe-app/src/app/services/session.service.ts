/*
 * Class topic: SERVICES + THREADS/ASYNC.
 *
 * What happens right after a correct PIN: decrypt everything in PARALLEL
 * (Promise.all runs the four async loads at the same time), then show the UI
 * and re-arm shake detection if it was armed before.
 */
import { Injectable, inject } from '@angular/core';
import { ContactsService } from './contacts.service';
import { HistoryService } from './history.service';
import { LocationService } from './location.service';
import { LockService } from './lock.service';
import { SecureStorageService } from './secure-storage.service';
import { SettingsService } from './settings.service';
import { ShakeDetectorService } from './shake-detector.service';

@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly settings = inject(SettingsService);
  private readonly contacts = inject(ContactsService);
  private readonly history = inject(HistoryService);
  private readonly location = inject(LocationService);
  private readonly lock = inject(LockService);
  private readonly shake = inject(ShakeDetectorService);
  private readonly storage = inject(SecureStorageService);

  async afterUnlock(): Promise<void> {
    await Promise.all([
      this.settings.loadSecure(),
      this.contacts.load(),
      this.history.load(),
      this.location.loadLastFix(),
    ]);
    this.lock.onUnlocked();
    this.shake.restore();
  }

  /** "Forgot PIN": wipe everything. Without the PIN the data can't be decrypted anyway. */
  resetApp(): void {
    this.shake.disarm();
    this.storage.wipeAll();
    this.contacts.clearMemory();
    this.history.clearMemory();
    this.location.lastFix.set(null);
    this.settings.resetMemory();
  }
}
