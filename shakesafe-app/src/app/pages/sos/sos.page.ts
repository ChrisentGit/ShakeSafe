/*
 * Class topics: INTENTS (implicit) + THREADS/ASYNC.
 *
 * Flow: countdown (cancel possible) → ion-loading while LocationService
 * awaits the GPS → SOS actions that hand the message to other apps.
 * Not protected by the PIN guard: an emergency must never need a PIN.
 */
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonContent,
  IonHeader,
  IonIcon,
  IonTitle,
  IonToolbar,
  LoadingController,
  NavController,
  ToastController,
  ViewDidLeave,
  ViewWillEnter,
  ViewWillLeave,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { call, chatbubbles, closeCircle, map, personAdd, shareSocial, warning } from 'ionicons/icons';
import { BackgroundService } from '../../services/background.service';
import { ContactsService } from '../../services/contacts.service';
import { HistoryService, SosAction, SosTrigger } from '../../services/history.service';
import { IntentService } from '../../services/intent.service';
import { LocationResult, LocationService } from '../../services/location.service';
import { PermissionService } from '../../services/permission.service';
import { SecureStorageService } from '../../services/secure-storage.service';
import { SettingsService } from '../../services/settings.service';
import { ShakeDetectorService } from '../../services/shake-detector.service';
import { buildSosMessage, formatAge } from '../../services/sos-message';

type Phase = 'countdown' | 'locating' | 'ready';

/** Circumference of the countdown ring (r = 90). */
const RING = 2 * Math.PI * 90;

@Component({
  selector: 'app-sos',
  templateUrl: './sos.page.html',
  styleUrls: ['./sos.page.scss'],
  imports: [IonHeader, IonToolbar, IonTitle, IonContent, IonButton, IonIcon, IonCard, IonCardHeader, IonCardTitle, IonCardContent],
})
export class SosPage implements ViewWillEnter, ViewWillLeave, ViewDidLeave {
  private readonly route = inject(ActivatedRoute);
  private readonly nav = inject(NavController);
  private readonly loading = inject(LoadingController);
  private readonly toasts = inject(ToastController);
  private readonly settings = inject(SettingsService);
  private readonly locationService = inject(LocationService);
  private readonly intents = inject(IntentService);
  private readonly history = inject(HistoryService);
  private readonly permissions = inject(PermissionService);
  private readonly shake = inject(ShakeDetectorService);
  private readonly background = inject(BackgroundService);
  readonly storage = inject(SecureStorageService);
  readonly contacts = inject(ContactsService);

  readonly phase = signal<Phase>('countdown');
  readonly total = signal(5);
  readonly remaining = signal(5);
  readonly result = signal<LocationResult | null>(null);
  readonly message = signal('');
  readonly ring = RING;

  readonly dashOffset = computed(() => RING * (1 - this.remaining() / this.total()));
  readonly numbers = computed(() => this.contacts.contacts().map((c) => c.mobile));
  readonly locationNote = computed(() => {
    const r = this.result();
    if (!r) return '';
    if (r.source === 'gps') return `GPS fix, accuracy ±${r.fix?.accuracy} m.`;
    if (r.source === 'network') return `Approximate (network) location, accuracy ±${r.fix?.accuracy} m.`;
    if (r.source === 'saved') return `Fresh location unavailable (${r.error}). Using your last saved location from ${formatAge(r.ageMs ?? 0)} ago.`;
    return `Location unavailable: ${r.error ?? 'unknown error'}`;
  });

  private trigger: SosTrigger = 'manual';
  private timer: ReturnType<typeof setInterval> | null = null;
  private recordId: string | null = null;
  private locationAllowed = true;

  constructor() {
    addIcons({ chatbubbles, call, map, shareSocial, closeCircle, personAdd, warning });
  }

  ionViewWillEnter(): void {
    this.trigger = this.route.snapshot.queryParamMap.get('trigger') === 'shake' ? 'shake' : 'manual';
    // Stop listening while this screen is open so the countdown can't re-trigger itself.
    this.shake.pause();
    this.result.set(null);
    this.recordId = null;
    this.startCountdown();
  }

  ionViewWillLeave(): void {
    this.clearTimer(); // never leave a running interval behind
  }

  ionViewDidLeave(): void {
    this.shake.resume();
    this.background.clearSosNotification();
  }

  async cancel(): Promise<void> {
    this.clearTimer();
    navigator.vibrate?.(0);
    try {
      const id = await this.history.start(this.trigger, false);
      await this.history.addAction(id, 'cancelled');
    } catch {
      /* history is best-effort */
    }
    await this.toast('SOS cancelled.');
    this.done();
  }

  done(): void {
    void this.nav.navigateBack('/tabs/home');
  }

  goContacts(): void {
    void this.nav.navigateRoot('/tabs/contacts');
  }

  async textAll(primaryOnly = false): Promise<void> {
    const list = primaryOnly ? [this.contacts.primary()?.mobile].filter((n): n is string => !!n) : this.numbers();
    if (list.length === 0) return;
    await this.intents.openSms(list, this.message(), this.settings.prefs().smsSeparator);
    await this.log('sms');
  }

  async callPrimary(): Promise<void> {
    const p = this.contacts.primary();
    if (!p) return;
    await this.intents.call(p.mobile);
    await this.log('call');
  }

  async openMaps(): Promise<void> {
    const fix = this.result()?.fix;
    if (!fix) return;
    await this.intents.openMaps(fix);
    await this.log('maps');
  }

  async share(): Promise<void> {
    try {
      const shared = await this.intents.share(this.message());
      if (!shared) return;
      await this.log('share');
      if (!window.cordova) await this.toast('Message shared / copied.');
    } catch {
      await this.toast('Sharing is not available here.');
    }
  }

  /* ---------- countdown ---------- */

  private startCountdown(): void {
    this.clearTimer();
    const secs = this.settings.prefs().countdownSeconds;
    this.total.set(secs);
    this.remaining.set(secs);
    this.phase.set('countdown');
    this.pulse();
    this.timer = setInterval(() => {
      const next = this.remaining() - 1;
      this.remaining.set(next);
      if (next <= 0) {
        this.clearTimer();
        void this.runSos();
      } else {
        this.pulse();
      }
    }, 1000);
  }

  /** One vibration pulse per second (cordova-plugin-vibration / navigator.vibrate). */
  private pulse(): void {
    navigator.vibrate?.(400);
  }

  private clearTimer(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /* ---------- async location + message ---------- */

  private async runSos(): Promise<void> {
    navigator.vibrate?.([200, 100, 200, 100, 600]);
    this.phase.set('locating');

    // Just-in-time permission: ask now if the user never answered before.
    // The app keeps working if they say no (message without location).
    this.locationAllowed = await this.permissions.ensureLocation();
    await this.locate();
    this.phase.set('ready');

    try {
      this.recordId = await this.history.start(this.trigger, !!this.result()?.fix);
    } catch {
      this.recordId = null;
    }
  }

  /** "Retry location" button: e.g. GPS was off, or the SOS started in the background. */
  async retryLocation(): Promise<void> {
    this.locationAllowed = (await this.permissions.check('location')) === 'granted' || !window.cordova;
    await this.locate();
  }

  /**
   * ion-loading while we AWAIT the GPS. The screen does not freeze: the
   * native layer does the work and resolves the Promise later.
   */
  private async locate(): Promise<void> {
    const loader = await this.loading.create({ message: 'Getting your location…' });
    await loader.present();
    let result: LocationResult;
    try {
      result = await this.locationService.getLocation(this.locationAllowed);
    } finally {
      await loader.dismiss();
    }
    this.result.set(result);
    this.message.set(buildSosMessage(this.settings.customMessage(), result.fix, result.source, new Date()));
  }

  private async log(action: SosAction): Promise<void> {
    if (!this.recordId) return;
    try {
      await this.history.addAction(this.recordId, action);
    } catch {
      /* best-effort */
    }
  }

  private async toast(message: string): Promise<void> {
    const t = await this.toasts.create({ message, duration: 2000, position: 'top' });
    await t.present();
  }
}
