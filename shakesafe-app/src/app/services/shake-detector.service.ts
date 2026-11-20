/*
 * Class topic: SENSORS + SERVICES.
 *
 * Turns the accelerometer stream into a single event: sosTriggered$.
 * The math lives in the pure function detectShake() (shake-detector.ts);
 * this service only wires it to the live sensor and remembers the armed state.
 *
 * Battery: the sensor runs only while armed (or while Sensor Lab is open),
 * because the accelerometer stream stops when nobody subscribes to it.
 */
import { Injectable, inject, signal } from '@angular/core';
import { Subject, Subscription } from 'rxjs';
import { AccelerometerService } from './accelerometer.service';
import { SettingsService } from './settings.service';
import { detectShake, initialShakeState, shakeConfigFor } from './shake-detector';

@Injectable({ providedIn: 'root' })
export class ShakeDetectorService {
  private readonly accel = inject(AccelerometerService);
  private readonly settings = inject(SettingsService);

  readonly armed = signal(false);
  /** Shakes counted in the current window (for the Home status card). */
  readonly recentShakes = signal(0);

  /** Emits once when 3 shakes happen within 1.5 s. */
  readonly sosTriggered$ = new Subject<void>();

  private sub: Subscription | null = null;
  private state = initialShakeState();

  arm(): void {
    this.settings.update({ armed: true });
    this.startListening();
  }

  disarm(): void {
    this.settings.update({ armed: false });
    this.stopListening();
  }

  /** After unlock: re-arm if the user left it armed last time. */
  restore(): void {
    if (this.settings.prefs().armed) this.startListening();
  }

  /** Lets the SOS page avoid a second trigger while the countdown runs. */
  pause(): void {
    this.stopListening();
  }

  resume(): void {
    if (this.settings.prefs().armed) this.startListening();
  }

  private startListening(): void {
    if (this.sub) return;
    this.state = initialShakeState();
    this.armed.set(true);
    this.sub = this.accel.watch().subscribe((reading) => {
      // Read the sensitivity each time so a change in Settings applies instantly.
      const config = shakeConfigFor(this.settings.prefs().sensitivity);
      const result = detectShake(reading, this.state, config);
      this.state = result.state;
      if (result.shakeCounted) this.recentShakes.set(result.state.shakeTimes.length);
      if (result.triggered) {
        this.recentShakes.set(0);
        this.sosTriggered$.next();
      }
    });
  }

  private stopListening(): void {
    this.sub?.unsubscribe(); // last subscriber gone → clearWatch() → sensor off
    this.sub = null;
    this.armed.set(false);
    this.recentShakes.set(0);
  }
}
