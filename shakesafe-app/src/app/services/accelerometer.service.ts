/*
 * Class topic: SENSORS (accelerometer) + THREADS/ASYNC (RxJS streams).
 *
 * Axes (same as the class slides), values in m/s², INCLUDING gravity:
 *   x = left / right
 *   y = up / down
 *   z = forward / back (out of the screen)
 * A phone lying still reads about 9.81 on one axis (gravity) and ~0 on the
 * others; that is why the shake algorithm subtracts 9.81 from the magnitude.
 *
 * Sources, in order of preference:
 * 1. Cordova: navigator.accelerometer.watchAcceleration() from
 *    cordova-plugin-device-motion (exactly like the class exercise).
 * 2. Browser fallback: the W3C 'devicemotion' event (works on phones in a
 *    browser; this is also what replaces the deprecated plugin).
 * 3. Desktop with no sensor: "No sensor", but simulateShake() can inject
 *    fake readings so the whole flow can be tested in `ionic serve`.
 *
 * The stream is SHARED and lazy: the sensor starts when the first subscriber
 * arrives (armed detection or Sensor Lab) and clearWatch() runs when the last
 * one unsubscribes, because continuous sensing drains the battery.
 */
import { Injectable, NgZone, inject, signal } from '@angular/core';
import { Observable, Subject, defer, from, merge, share, switchMap } from 'rxjs';
import { PlatformService } from './platform.service';
import { AccelReading, GRAVITY } from './shake-detector';

export type SensorSource = 'cordova' | 'devicemotion' | 'none' | 'idle';

/** Delivery interval requested from the plugin (ms) - same as the class slides. */
export const SENSOR_FREQUENCY_MS = 100;

@Injectable({ providedIn: 'root' })
export class AccelerometerService {
  private readonly zone = inject(NgZone);
  private readonly platform = inject(PlatformService);

  /** Which source is delivering data right now ('idle' = not watching). */
  readonly source = signal<SensorSource>('idle');

  private readonly simulated$ = new Subject<AccelReading>();
  private readonly shared$: Observable<AccelReading>;

  constructor() {
    const native$ = defer(() => from(this.platform.ready())).pipe(switchMap(() => this.createNativeStream()));
    this.shared$ = merge(native$, this.simulated$).pipe(share());
  }

  /** Subscribe to start the sensor; unsubscribe to stop it. */
  watch(): Observable<AccelReading> {
    return this.shared$;
  }

  /**
   * Testing aid for desktop browsers: emits three strong peaks 350 ms apart
   * (what a real hard shake looks like to the algorithm).
   */
  simulateShake(): void {
    const start = Date.now();
    [0, 350, 700].forEach((offset, i) => {
      setTimeout(() => {
        const t = start + offset;
        this.simulated$.next({ x: 22 + i, y: GRAVITY, z: 4, timestamp: t });
        setTimeout(() => this.simulated$.next({ x: 0.1, y: GRAVITY, z: 0.2, timestamp: t + 100 }), 100);
      }, offset);
    });
  }

  private createNativeStream(): Observable<AccelReading> {
    const plugin = navigator.accelerometer;
    if (this.platform.isCordova() && plugin) {
      return this.cordovaStream(plugin);
    }
    return this.deviceMotionStream();
  }

  private cordovaStream(plugin: CordovaAccelerometer): Observable<AccelReading> {
    return new Observable<AccelReading>((subscriber) => {
      this.source.set('cordova');
      const watchId = plugin.watchAcceleration(
        (a) => {
          // Plugin callbacks come from the native bridge, OUTSIDE Angular.
          // zone.run() brings them back in so Angular knows to update the
          // screen (in this zoneless Angular version the signals we set from
          // these values also schedule the update; zone.run keeps the code
          // correct in both modes).
          this.zone.run(() =>
            subscriber.next({ x: a.x, y: a.y, z: a.z, timestamp: a.timestamp || Date.now() }),
          );
        },
        () => {
          this.zone.run(() => {
            this.source.set('none');
            subscriber.complete();
          });
        },
        { frequency: SENSOR_FREQUENCY_MS },
      );
      // Teardown: runs when the last subscriber leaves → stop the sensor.
      return () => {
        plugin.clearWatch(watchId);
        this.source.set('idle');
      };
    });
  }

  private deviceMotionStream(): Observable<AccelReading> {
    return new Observable<AccelReading>((subscriber) => {
      if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
        this.source.set('none');
        return () => this.source.set('idle');
      }
      let gotData = false;
      let lastEmit = 0;
      const handler = (e: DeviceMotionEvent): void => {
        const a = e.accelerationIncludingGravity;
        if (!a || a.x === null || a.y === null || a.z === null) return;
        const now = Date.now();
        if (now - lastEmit < SENSOR_FREQUENCY_MS) return; // match the plugin's 100 ms rate
        lastEmit = now;
        gotData = true;
        this.zone.run(() => {
          this.source.set('devicemotion');
          subscriber.next({ x: a.x ?? 0, y: a.y ?? 0, z: a.z ?? 0, timestamp: now });
        });
      };
      window.addEventListener('devicemotion', handler);
      // Desktop browsers define the event but never fire it.
      const noSensorTimer = setTimeout(() => {
        if (!gotData) this.zone.run(() => this.source.set('none'));
      }, 1500);
      return () => {
        window.removeEventListener('devicemotion', handler);
        clearTimeout(noSensorTimer);
        this.source.set('idle');
      };
    });
  }
}
