/*
 * Class topic: SENSORS - the class accelerometer exercise, built into the app.
 * Live x / y / z in cards, Start / Stop buttons, magnitude, a shake counter
 * and a live sensitivity selector. It doubles as a calibration tool, because
 * sensor accuracy differs from phone to phone.
 */
import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardSubtitle,
  IonCardTitle,
  IonCol,
  IonContent,
  IonGrid,
  IonHeader,
  IonIcon,
  IonLabel,
  IonRow,
  IonSegment,
  IonSegmentButton,
  IonTitle,
  IonToolbar,
  ViewWillLeave,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { batteryHalf, play, stop } from 'ionicons/icons';
import { Subscription } from 'rxjs';
import { AccelerometerService } from '../../services/accelerometer.service';
import { PlatformService } from '../../services/platform.service';
import { SettingsService } from '../../services/settings.service';
import {
  AccelReading,
  SHAKE_THRESHOLDS,
  Sensitivity,
  detectShake,
  initialShakeState,
  magnitude,
  shakeConfigFor,
} from '../../services/shake-detector';

/** Bars are full at ±20 m/s² (about 2 g). */
const BAR_MAX = 20;

@Component({
  selector: 'app-sensor-lab',
  templateUrl: './sensor-lab.page.html',
  styleUrls: ['./sensor-lab.page.scss'],
  imports: [
    DecimalPipe,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardSubtitle,
    IonCardContent,
    IonButton,
    IonIcon,
    IonGrid,
    IonRow,
    IonCol,
    IonSegment,
    IonSegmentButton,
    IonLabel,
  ],
})
export class SensorLabPage implements ViewWillLeave, OnDestroy {
  readonly accel = inject(AccelerometerService);
  readonly settings = inject(SettingsService);
  readonly isCordova = inject(PlatformService).isCordova();

  readonly running = signal(false);
  readonly reading = signal<AccelReading>({ x: 0, y: 0, z: 0, timestamp: 0 });
  readonly shakeCount = signal(0);
  readonly lastShakeAt = signal<Date | null>(null);
  readonly peakForce = signal(0);
  readonly wouldTrigger = signal(0);

  readonly magnitude = computed(() => magnitude(this.reading()));
  readonly force = computed(() => Math.abs(this.magnitude() - 9.81));
  readonly threshold = computed(() => SHAKE_THRESHOLDS[this.settings.prefs().sensitivity]);
  readonly axes = computed(() => {
    const r = this.reading();
    return [
      { label: 'X', hint: 'left / right', value: r.x },
      { label: 'Y', hint: 'up / down', value: r.y },
      { label: 'Z', hint: 'forward / back', value: r.z },
    ];
  });

  private sub: Subscription | null = null;
  private state = initialShakeState();

  constructor() {
    addIcons({ play, stop, batteryHalf });
  }

  start(): void {
    if (this.sub) return;
    this.state = initialShakeState();
    this.running.set(true);
    this.sub = this.accel.watch().subscribe((r) => {
      this.reading.set(r);
      const res = detectShake(r, this.state, shakeConfigFor(this.settings.prefs().sensitivity));
      this.state = res.state;
      if (res.force > this.peakForce()) this.peakForce.set(res.force);
      if (res.shakeCounted) {
        this.shakeCount.update((n) => n + 1);
        this.lastShakeAt.set(new Date(r.timestamp));
      }
      if (res.triggered) this.wouldTrigger.update((n) => n + 1);
    });
  }

  /** Stop = unsubscribe → clearWatch() → values freeze, sensor off. */
  stop(): void {
    this.sub?.unsubscribe();
    this.sub = null;
    this.running.set(false);
  }

  reset(): void {
    this.shakeCount.set(0);
    this.lastShakeAt.set(null);
    this.peakForce.set(0);
    this.wouldTrigger.set(0);
    this.state = initialShakeState();
  }

  setSensitivity(value: unknown): void {
    if (value === 'low' || value === 'medium' || value === 'high') {
      this.settings.update({ sensitivity: value as Sensitivity });
    }
  }

  simulate(): void {
    if (!this.running()) this.start();
    this.accel.simulateShake();
  }

  barWidth(value: number): number {
    return Math.min(Math.abs(value) / BAR_MAX, 1) * 100;
  }

  /** Stop the sensor when leaving the page (saves battery). */
  ionViewWillLeave(): void {
    this.stop();
  }

  ngOnDestroy(): void {
    this.stop();
  }
}
