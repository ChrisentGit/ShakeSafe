import { Component, effect, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonApp, IonRouterOutlet, NavController } from '@ionic/angular';
import { BackgroundService } from './services/background.service';
import { LockService } from './services/lock.service';
import { PermissionService } from './services/permission.service';
import { PlatformService } from './services/platform.service';
import { SecureStorageService } from './services/secure-storage.service';
import { SettingsService } from './services/settings.service';
import { ShakeDetectorService } from './services/shake-detector.service';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  imports: [IonApp, IonRouterOutlet],
})
export class AppComponent {
  private readonly nav = inject(NavController);
  private readonly router = inject(Router);
  private readonly platform = inject(PlatformService);
  private readonly lock = inject(LockService);
  private readonly shake = inject(ShakeDetectorService);
  private readonly background = inject(BackgroundService);
  private readonly settings = inject(SettingsService);
  private readonly storage = inject(SecureStorageService);
  private readonly permissions = inject(PermissionService);

  constructor() {
    this.lock.start();
    void this.background.init();

    // A detected shake pattern → SOS countdown, from ANY screen (even locked).
    this.shake.sosTriggered$.subscribe(() => {
      if (this.router.url.startsWith('/sos')) return;
      void this.background.onSosTriggered();
      // EXPLICIT intent equivalent: we name the exact screen to open.
      void this.nav.navigateForward('/sos', { queryParams: { trigger: 'shake' } });
    });

    // Keep the foreground service in sync with "armed AND background listening".
    effect(() => {
      const p = this.settings.prefs();
      void this.background.sync(p.armed && p.backgroundListening && this.storage.hasKey());
    });

    // Permission chips must reflect changes the user made in Android Settings.
    this.platform.resume$.subscribe(() => void this.permissions.refresh());
  }
}
