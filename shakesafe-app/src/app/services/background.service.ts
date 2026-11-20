/*
 * Class topic: SERVICES (Android foreground service, like Spotify in the slides).
 *
 * How ShakeSafe's pieces map to Android service types:
 * - FOREGROUND SERVICE: this file. When armed + "Background listening" is on,
 *   the background-mode plugin starts an Android foreground service with a
 *   persistent notification ("ShakeSafe is listening") and a partial wake
 *   lock, so the WebView (and the accelerometer watch) keeps running while
 *   the app is minimized or the screen is off.
 * - BACKGROUND WORK: HistoryService/LocationService saving encrypted data
 *   asynchronously without blocking the UI.
 * - BOUND-SERVICE-LIKE part: the shared Angular services (providedIn: 'root').
 *   Every page "binds" to the same instance through dependency injection,
 *   much like activities binding to one Android bound service.
 *
 * Plugin: @red-mobile/cordova-plugin-background-mode (maintained fork of the
 * unmaintained katzer plugin). config.xml adds the Android 14+ foreground
 * service type it is missing. If the plugin is missing or fails, we SAY so
 * ("Background listening not supported on this device") instead of failing
 * silently, and the Angular services keep working while the app is open.
 */
import { Injectable, NgZone, inject, signal } from '@angular/core';
import { PlatformService } from './platform.service';

export type BackgroundSupport = 'unknown' | 'supported' | 'unsupported';

const SOS_NOTIFICATION_ID = 911;

@Injectable({ providedIn: 'root' })
export class BackgroundService {
  private readonly platform = inject(PlatformService);
  private readonly zone = inject(NgZone);

  readonly support = signal<BackgroundSupport>('unknown');
  readonly unsupportedReason = signal<string | null>(null);
  /** We asked Android to keep listening in the background. */
  readonly enabled = signal(false);
  /** The foreground service is running right now (app is minimized). */
  readonly active = signal(false);
  /** ShakeSafe is not on screen (Cordova pause/resume). */
  readonly inBackground = signal(false);

  private initPromise: Promise<void> | null = null;
  private wanted = false;

  init(): Promise<void> {
    if (!this.initPromise) this.initPromise = this.doInit();
    return this.initPromise;
  }

  /** Turn the foreground service on/off to match "armed AND setting on". */
  async sync(shouldRun: boolean): Promise<void> {
    this.wanted = shouldRun;
    await this.init();
    const bg = this.plugin();
    if (!bg || this.support() !== 'supported') {
      this.enabled.set(false);
      return;
    }
    if (this.wanted) {
      bg.enable();
    } else {
      bg.disable();
    }
    this.enabled.set(this.wanted);
  }

  /**
   * SOS fired while the app is hidden: try to bring it to the front, and post
   * a high-priority notification as a backup (Android 10+ blocks apps from
   * opening themselves from the background unless "Display over other apps"
   * is allowed).
   */
  async onSosTriggered(): Promise<void> {
    await this.init();
    if (!this.inBackground()) return;
    const bg = this.plugin();
    if (bg) {
      try {
        bg.wakeUp(); // turn the screen on
        bg.unlock(); // show over the keyguard
        bg.moveToForeground();
      } catch {
        /* the notification below is the backup */
      }
    }
    const local = window.cordova?.plugins?.notification?.local;
    local?.schedule({
      id: SOS_NOTIFICATION_ID,
      title: 'SOS countdown started!',
      text: 'ShakeSafe detected 3 shakes. Tap to open, or cancel the countdown.',
      launch: true,
      foreground: true,
      androidChannelId: 'shakesafe_sos',
      androidChannelName: 'SOS alerts',
      androidChannelDescription: 'Shown when an SOS starts while ShakeSafe is in the background',
      androidChannelImportance: 'IMPORTANCE_HIGH',
      androidChannelEnableVibration: true,
      androidWakeUpScreen: true,
      androidLockscreen: true,
      androidSmallIcon: 'res://ic_stat_shakesafe',
      color: 'B71C1C',
    });
  }

  clearSosNotification(): void {
    window.cordova?.plugins?.notification?.local?.cancel(SOS_NOTIFICATION_ID);
  }

  /** Android battery-optimization list (no extra permission needed). */
  openBatterySettings(): boolean {
    const bg = this.plugin();
    if (!bg) return false;
    bg.openBatteryOptimizationsSettings();
    return true;
  }

  /** Vendor "autostart" screens (Xiaomi, Oppo, Vivo, realme, Huawei...). */
  openAutostartSettings(): boolean {
    const bg = this.plugin();
    if (!bg) return false;
    bg.openAppStartSettings({
      title: 'Allow autostart',
      text: 'Your phone may stop ShakeSafe in the background. Allow autostart / remove battery restrictions for ShakeSafe.',
    });
    return true;
  }

  /** "Display over other apps": lets a background shake bring up the countdown. */
  requestOverlayPermission(): boolean {
    const bg = this.plugin();
    if (!bg) return false;
    bg.requestForegroundPermission();
    return true;
  }

  private async doInit(): Promise<void> {
    await this.platform.ready();

    this.platform.pause$.subscribe(() => this.zone.run(() => this.inBackground.set(true)));
    this.platform.resume$.subscribe(() =>
      this.zone.run(() => {
        this.inBackground.set(false);
        this.clearSosNotification();
      }),
    );

    if (!this.platform.isCordova()) {
      this.markUnsupported('Background listening only works in the installed Android app.');
      return;
    }
    const bg = this.plugin();
    if (!bg) {
      this.markUnsupported('Background listening not supported on this device (plugin unavailable).');
      return;
    }
    try {
      bg.setDefaults({
        title: 'ShakeSafe is listening',
        text: 'Shake 3 times for SOS.',
        icon: 'ic_stat_shakesafe',
        color: 'B71C1C',
        resume: true, // tapping the notification opens the app
        hidden: false,
        showWhen: false,
        visibility: 'public',
        channelName: 'Background listening',
        channelDescription: 'Shown while ShakeSafe listens for the SOS shake',
      });
      bg.on('activate', () =>
        this.zone.run(() => {
          this.active.set(true);
          // Keep the WebView's JavaScript (and the accelerometer callbacks) running.
          bg.disableWebViewOptimizations();
        }),
      );
      bg.on('deactivate', () => this.zone.run(() => this.active.set(false)));
      bg.on('failure', (err) =>
        this.zone.run(() => {
          this.active.set(false);
          this.markUnsupported(`Background listening not supported on this device (${String(err)}).`);
        }),
      );
      this.support.set('supported');
    } catch (err) {
      this.markUnsupported(`Background listening not supported on this device (${String(err)}).`);
    }
  }

  private markUnsupported(reason: string): void {
    this.support.set('unsupported');
    this.unsupportedReason.set(reason);
    this.enabled.set(false);
  }

  private plugin(): BackgroundModePlugin | undefined {
    return window.cordova?.plugins?.backgroundMode;
  }
}
