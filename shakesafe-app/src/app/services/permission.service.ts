/*
 * Class topic: PERMISSIONS.
 *
 * Android has two kinds of permissions:
 * - NORMAL (install-time): low risk, granted automatically when the app is
 *   installed just because they are declared in AndroidManifest.xml (we
 *   declare them in config.xml). Examples: VIBRATE, WAKE_LOCK,
 *   FOREGROUND_SERVICE, INTERNET.
 * - DANGEROUS (runtime): touch private data, so since Android 6 they must be
 *   declared in the manifest AND the user must approve them in a system
 *   dialog while the app runs. Examples: ACCESS_FINE_LOCATION,
 *   POST_NOTIFICATIONS (Android 13+).
 *
 * The class slides simulate a permission prompt with confirm(). We keep that
 * idea as an explainer (ion-alert) that says WHY, and then trigger the REAL
 * Android dialog through cordova-plugin-android-permissions.
 *
 * The accelerometer needs no permission at all: motion sensors are not
 * "dangerous" (Android only restricts sampling above 200 Hz).
 */
import { Injectable, inject, signal } from '@angular/core';
import { AlertController } from '@ionic/angular';
import { LockService } from './lock.service';
import { PlatformService } from './platform.service';

export type PermissionId = 'location' | 'notifications' | 'motion';
export type PermState = 'granted' | 'denied' | 'not-asked' | 'not-required' | 'not-applicable';

export interface PermissionStatus {
  id: PermissionId;
  title: string;
  icon: string;
  reason: string;
  state: PermState;
  /** Android stops showing the dialog after the user denies twice. */
  permanentlyDenied: boolean;
  /** browser-only simulated answer (no real permission system available) */
  simulated: boolean;
  runtime: boolean;
}

export interface InstallPermission {
  name: string;
  reason: string;
}

const ANDROID_PERMISSION = {
  FINE_LOCATION: 'android.permission.ACCESS_FINE_LOCATION',
  COARSE_LOCATION: 'android.permission.ACCESS_COARSE_LOCATION',
  POST_NOTIFICATIONS: 'android.permission.POST_NOTIFICATIONS',
};

const ASKED_KEY = 'ss.permAsked';
const SIM_KEY = 'ss.permSim';

const INFO: Record<PermissionId, { title: string; icon: string; reason: string; explainer: string }> = {
  location: {
    title: 'Location',
    icon: 'location',
    reason: 'Adds your GPS position (a Google Maps link) to the SOS message.',
    explainer:
      'ShakeSafe uses your location only when an SOS is triggered, to add it to your emergency message. It is never uploaded anywhere.',
  },
  notifications: {
    title: 'Notifications',
    icon: 'notifications',
    reason: 'Shows "ShakeSafe is listening" while minimized, and an alert if an SOS starts in the background.',
    explainer:
      'ShakeSafe shows a notification while it listens for shakes in the background, and a high-priority alert if an SOS starts while the app is hidden.',
  },
  motion: {
    title: 'Motion sensor (accelerometer)',
    icon: 'phone-portrait',
    reason: 'Detects the 3-shake gesture. No permission required: motion sensors are not "dangerous" on Android.',
    explainer: '',
  },
};

/** Normal permissions: granted at install, listed for transparency. */
export const INSTALL_TIME_PERMISSIONS: InstallPermission[] = [
  { name: 'VIBRATE', reason: 'Vibrate every second of the SOS countdown.' },
  { name: 'WAKE_LOCK', reason: 'Keep the CPU awake so shake detection works with the screen off.' },
  { name: 'FOREGROUND_SERVICE', reason: 'Run the "ShakeSafe is listening" service while minimized.' },
  { name: 'FOREGROUND_SERVICE_SPECIAL_USE', reason: 'Android 14+ requires a type for every foreground service.' },
  { name: 'RECEIVE_BOOT_COMPLETED', reason: 'Added by the notification plugin (restores scheduled notifications after reboot).' },
  { name: 'INTERNET', reason: 'Added by Cordova by default. ShakeSafe itself makes no network requests.' },
];

@Injectable({ providedIn: 'root' })
export class PermissionService {
  private readonly platform = inject(PlatformService);
  private readonly alerts = inject(AlertController);
  private readonly lock = inject(LockService);

  readonly statuses = signal<PermissionStatus[]>([]);

  async refresh(): Promise<PermissionStatus[]> {
    await this.platform.ready();
    const ids: PermissionId[] = ['location', 'notifications', 'motion'];
    const list: PermissionStatus[] = [];
    for (const id of ids) list.push(await this.status(id));
    this.statuses.set(list);
    return list;
  }

  async status(id: PermissionId): Promise<PermissionStatus> {
    const state = await this.check(id);
    const asked = this.askedCount(id);
    return {
      id,
      ...INFO[id],
      state,
      permanentlyDenied: state === 'denied' && asked >= 2 && this.platform.isCordova(),
      simulated: !this.platform.isCordova() && this.isSimulated(id),
      runtime: id !== 'motion',
    };
  }

  /** Current state WITHOUT asking the user. */
  async check(id: PermissionId): Promise<PermState> {
    await this.platform.ready();
    if (id === 'motion') return 'not-required';

    if (this.platform.isCordova()) {
      const plugin = window.cordova?.plugins?.permissions;
      if (!plugin) return 'not-asked';
      if (id === 'notifications' && !this.needsNotificationPermission()) return 'not-applicable';
      const perm = id === 'location' ? ANDROID_PERMISSION.FINE_LOCATION : ANDROID_PERMISSION.POST_NOTIFICATIONS;
      const granted = await this.checkNative(plugin, perm);
      if (granted) return 'granted';
      return this.askedCount(id) > 0 ? 'denied' : 'not-asked';
    }
    return this.checkBrowser(id);
  }

  /**
   * Explainer first (ion-alert), then the real system dialog.
   * Returns the state after the user answered.
   */
  async request(id: PermissionId): Promise<PermState> {
    if (id === 'motion') return 'not-required';
    const current = await this.check(id);
    if (current === 'granted' || current === 'not-applicable') return current;

    const proceed = await this.explain(id);
    if (!proceed) {
      await this.refresh();
      return current;
    }

    this.bumpAsked(id);
    let result: PermState;
    if (this.platform.isCordova()) {
      result = await this.requestNative(id);
    } else {
      result = await this.requestBrowser(id);
    }
    await this.refresh();
    return result;
  }

  /** Just-in-time: used by the SOS flow before reading the location. */
  async ensureLocation(): Promise<boolean> {
    const s = await this.status('location');
    if (s.state === 'granted') return true;
    if (s.permanentlyDenied) return false;
    if (s.state === 'not-asked') {
      return (await this.request('location')) === 'granted';
    }
    return false;
  }

  needsNotificationPermission(): boolean {
    // POST_NOTIFICATIONS exists only on Android 13 (API 33) and newer.
    const v = this.platform.androidVersion();
    return v === null || v >= 13;
  }

  /* ---------- native (Cordova) ---------- */

  private checkNative(plugin: CordovaPermissionsPlugin, perm: string): Promise<boolean> {
    return new Promise<boolean>((resolve) =>
      plugin.checkPermission(perm, (s) => resolve(!!s.hasPermission), () => resolve(false)),
    );
  }

  private async requestNative(id: PermissionId): Promise<PermState> {
    const plugin = window.cordova?.plugins?.permissions;
    if (!plugin) return 'denied';
    const perms =
      id === 'location'
        ? [ANDROID_PERMISSION.FINE_LOCATION, ANDROID_PERMISSION.COARSE_LOCATION]
        : [ANDROID_PERMISSION.POST_NOTIFICATIONS];
    // The system dialog pauses our Activity; don't treat that as "user left the app".
    this.lock.expectExternal();
    await new Promise<void>((resolve) => plugin.requestPermissions(perms, () => resolve(), () => resolve()));
    return (await this.checkNative(plugin, perms[0])) ? 'granted' : 'denied';
  }

  /* ---------- browser fallback (ionic serve) ---------- */

  private async checkBrowser(id: PermissionId): Promise<PermState> {
    const name: PermissionName = id === 'location' ? 'geolocation' : 'notifications';
    if (this.hasPermissionsApi()) {
      try {
        const res = await navigator.permissions.query({ name });
        if (res.state === 'granted') return 'granted';
        if (res.state === 'denied') return 'denied';
        return 'not-asked';
      } catch {
        /* fall through to the simulation */
      }
    }
    const sim = this.readSim()[id];
    return sim === undefined ? 'not-asked' : sim ? 'granted' : 'denied';
  }

  private async requestBrowser(id: PermissionId): Promise<PermState> {
    if (this.hasPermissionsApi()) {
      if (id === 'location' && 'geolocation' in navigator) {
        await new Promise<void>((resolve) =>
          navigator.geolocation.getCurrentPosition(() => resolve(), () => resolve(), { timeout: 15_000 }),
        );
        return this.checkBrowser(id);
      }
      if (id === 'notifications' && 'Notification' in window) {
        const r = await Notification.requestPermission();
        return r === 'granted' ? 'granted' : r === 'denied' ? 'denied' : 'not-asked';
      }
    }
    // No permission API at all: SIMULATE it like the class example.
    const ok = window.confirm(`[SIMULATION - browser only]\nAllow ShakeSafe to use ${INFO[id].title.toLowerCase()}?`);
    const sim = this.readSim();
    sim[id] = ok;
    localStorage.setItem(SIM_KEY, JSON.stringify(sim));
    return ok ? 'granted' : 'denied';
  }

  /* ---------- explainer + bookkeeping ---------- */

  private async explain(id: PermissionId): Promise<boolean> {
    const alert = await this.alerts.create({
      header: `Allow ${INFO[id].title}?`,
      message: INFO[id].explainer,
      backdropDismiss: false,
      buttons: [
        { text: 'Not now', role: 'cancel' },
        { text: 'Continue', role: 'confirm' },
      ],
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    return role === 'confirm';
  }

  private askedCount(id: PermissionId): number {
    try {
      const v = (JSON.parse(localStorage.getItem(ASKED_KEY) ?? '{}') as Record<string, unknown>)[id];
      return typeof v === 'number' ? v : 0;
    } catch {
      return 0;
    }
  }

  private bumpAsked(id: PermissionId): void {
    let all: Record<string, number> = {};
    try {
      all = JSON.parse(localStorage.getItem(ASKED_KEY) ?? '{}') as Record<string, number>;
    } catch {
      all = {};
    }
    all[id] = (typeof all[id] === 'number' ? all[id] : 0) + 1;
    localStorage.setItem(ASKED_KEY, JSON.stringify(all));
  }

  private readSim(): Partial<Record<PermissionId, boolean>> {
    try {
      return JSON.parse(localStorage.getItem(SIM_KEY) ?? '{}') as Partial<Record<PermissionId, boolean>>;
    } catch {
      return {};
    }
  }

  private isSimulated(id: PermissionId): boolean {
    return !this.hasPermissionsApi() && this.readSim()[id] !== undefined;
  }

  /** Older WebViews have no Permissions API (TypeScript assumes it always exists). */
  private hasPermissionsApi(): boolean {
    return 'permissions' in navigator && typeof navigator.permissions?.query === 'function';
  }
}
