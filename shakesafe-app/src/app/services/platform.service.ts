/*
 * Class topic: CORDOVA BUILD / SERVICES.
 *
 * Cordova plugins only exist after Cordova fires 'deviceready'. Ionic's
 * Platform.ready() waits for that event when cordova.js is present, and
 * resolves immediately in a normal browser. Every service that touches a
 * plugin awaits PlatformService.ready() first and checks isCordova(), so the
 * same code runs on the phone AND in `ionic serve`.
 */
import { Injectable, inject } from '@angular/core';
import { Platform } from '@ionic/angular';
import { Observable } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class PlatformService {
  private readonly platform = inject(Platform);
  private readyPromise: Promise<void> | null = null;

  /** Resolves after Cordova's 'deviceready' (or right away in a browser). */
  ready(): Promise<void> {
    if (!this.readyPromise) {
      this.readyPromise = this.platform.ready().then(() => undefined);
    }
    return this.readyPromise;
  }

  /** True only inside the APK (cordova.js loaded and defined window.cordova). */
  isCordova(): boolean {
    return typeof window !== 'undefined' && !!window.cordova;
  }

  isAndroid(): boolean {
    return this.isCordova() && window.cordova?.platformId === 'android';
  }

  /** Major Android version (e.g. 14) from cordova-plugin-device, or null. */
  androidVersion(): number | null {
    const v = window.device?.version;
    if (!v) return null;
    const major = parseInt(v.split('.')[0], 10);
    return Number.isFinite(major) ? major : null;
  }

  /** Cordova 'pause' event: app went to the background. */
  get pause$(): Observable<void> {
    return this.platform.pause;
  }

  /** Cordova 'resume' event: app came back to the foreground. */
  get resume$(): Observable<void> {
    return this.platform.resume;
  }

  deviceInfo(): { cordovaDetected: boolean; model: string; android: string; cordova: string; manufacturer: string } {
    const d = window.device;
    return {
      cordovaDetected: this.isCordova(),
      model: d?.model ?? 'n/a (browser)',
      manufacturer: d?.manufacturer ?? 'n/a',
      android: d ? `${d.platform} ${d.version}` : 'n/a (browser)',
      cordova: d?.cordova ?? window.cordova?.version ?? 'not detected',
    };
  }
}
