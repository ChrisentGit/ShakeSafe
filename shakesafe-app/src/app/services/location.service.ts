/*
 * Class topic: THREADS / ASYNC.
 *
 * JavaScript runs on ONE thread. If getting a GPS fix blocked that thread for
 * 10 seconds, the whole screen would freeze. It doesn't, because
 * getCurrentPosition() only ASKS the native layer (Android's location
 * service, on its own threads) and returns immediately. When the fix is ready
 * the native side calls our callback. We wrap that callback in a Promise so we
 * can write `await this.getLocation()`: `await` pauses only this function,
 * while the event loop keeps running the UI (the countdown spinner keeps
 * spinning) - just like the async/await slide.
 *
 * Fallback chain: high accuracy GPS (10 s) → low accuracy network (10 s) →
 * last saved fix (with its age) → no location (SOS still works).
 * cordova-plugin-geolocation provides the Android permission handling; the
 * WebView's navigator.geolocation does the work.
 */
import { Injectable, inject, signal } from '@angular/core';
import { PlatformService } from './platform.service';
import { SecureStorageService } from './secure-storage.service';

export interface LocationFix {
  lat: number;
  lng: number;
  /** metres */
  accuracy: number;
  timestamp: number;
}

export type LocationSource = 'gps' | 'network' | 'saved' | 'none';

export interface LocationResult {
  fix: LocationFix | null;
  source: LocationSource;
  /** age of a saved fix in ms */
  ageMs?: number;
  /** why we have no fresh fix */
  error?: string;
  permissionDenied?: boolean;
}

const STORE_KEY = 'lastLocation';
const PERMISSION_DENIED = 1;

@Injectable({ providedIn: 'root' })
export class LocationService {
  private readonly platform = inject(PlatformService);
  private readonly storage = inject(SecureStorageService);

  readonly lastFix = signal<LocationFix | null>(null);

  async loadLastFix(): Promise<void> {
    if (!this.storage.hasKey()) return;
    this.lastFix.set(await this.storage.getItem<LocationFix>(STORE_KEY));
  }

  /**
   * @param permissionGranted false = the user declined location. We then skip
   * the live GPS call (on Android cordova-plugin-geolocation would otherwise
   * pop up the system dialog anyway) and use the saved fix or no location.
   */
  async getLocation(permissionGranted = true): Promise<LocationResult> {
    await this.platform.ready();
    if (!('geolocation' in navigator)) {
      return this.fallback('This device has no location service.');
    }
    if (!permissionGranted && this.platform.isCordova()) {
      return this.fallback('Location permission not granted.', true);
    }

    // 1. High accuracy (GPS).
    try {
      const fix = await this.getPosition({ enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 });
      await this.save(fix);
      return { fix, source: 'gps' };
    } catch (err) {
      if (this.isDenied(err)) {
        return this.fallback('Location permission denied.', true);
      }
    }

    // 2. Retry once with low accuracy (Wi-Fi / cell towers): faster indoors.
    try {
      const fix = await this.getPosition({ enableHighAccuracy: false, timeout: 10_000, maximumAge: 120_000 });
      await this.save(fix);
      return { fix, source: 'network' };
    } catch (err) {
      return this.fallback(this.describe(err), this.isDenied(err));
    }
  }

  /** Promise wrapper around the callback-style geolocation API. */
  private getPosition(options: PositionOptions): Promise<LocationFix> {
    return new Promise<LocationFix>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          resolve({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: Math.round(pos.coords.accuracy),
            timestamp: pos.timestamp || Date.now(),
          }),
        (err) => reject(err),
        options,
      );
    });
  }

  private fallback(error: string, permissionDenied = false): LocationResult {
    const saved = this.lastFix();
    if (saved) {
      return { fix: saved, source: 'saved', ageMs: Date.now() - saved.timestamp, error, permissionDenied };
    }
    return { fix: null, source: 'none', error, permissionDenied };
  }

  /** Keep the latest fix (encrypted) as a fallback for next time. */
  private async save(fix: LocationFix): Promise<void> {
    this.lastFix.set(fix);
    if (this.storage.hasKey()) {
      await this.storage.setItem(STORE_KEY, fix);
    }
  }

  private isDenied(err: unknown): boolean {
    return !!err && (err as GeolocationPositionError).code === PERMISSION_DENIED;
  }

  private describe(err: unknown): string {
    const code = (err as GeolocationPositionError | undefined)?.code;
    if (code === 1) return 'Location permission denied.';
    if (code === 2) return 'Location unavailable (is GPS / Location turned on?).';
    if (code === 3) return 'Location request timed out.';
    return 'Could not get location.';
  }
}
