/*
 * Class topic: SECURITY (PIN lock).
 * Modes: 'create' (first run) → 'confirm' (enter again) | 'enter' (normal unlock).
 */
import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AlertController,
  IonButton,
  IonCard,
  IonCardContent,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonText,
  IonTitle,
  IonToolbar,
  LoadingController,
  NavController,
  ViewWillEnter,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircle, lockClosed, shieldCheckmark } from 'ionicons/icons';
import { CryptoService } from '../../services/crypto.service';
import { LockService, MAX_ATTEMPTS } from '../../services/lock.service';
import { SecureStorageService } from '../../services/secure-storage.service';
import { SessionService } from '../../services/session.service';

type Mode = 'create' | 'confirm' | 'enter';
const PIN_PATTERN = /^\d{4,6}$/;

@Component({
  selector: 'app-lock',
  templateUrl: './lock.page.html',
  styleUrls: ['./lock.page.scss'],
  imports: [FormsModule, IonHeader, IonToolbar, IonTitle, IonContent, IonCard, IonCardContent, IonInput, IonButton, IonIcon, IonText],
})
export class LockPage implements ViewWillEnter, OnDestroy {
  private readonly storage = inject(SecureStorageService);
  private readonly crypto = inject(CryptoService);
  private readonly lock = inject(LockService);
  private readonly session = inject(SessionService);
  private readonly nav = inject(NavController);
  private readonly loading = inject(LoadingController);
  private readonly alerts = inject(AlertController);

  readonly mode = signal<Mode>('enter');
  readonly error = signal<string | null>(null);
  readonly lockoutSeconds = signal(0);
  readonly cryptoOk = this.crypto.isAvailable();
  pin = '';
  private firstPin = '';
  private lockoutTimer: ReturnType<typeof setInterval> | null = null;

  readonly title = computed(() => {
    switch (this.mode()) {
      case 'create':
        return 'Create a PIN';
      case 'confirm':
        return 'Confirm your PIN';
      default:
        return 'Enter your PIN';
    }
  });

  constructor() {
    addIcons({ lockClosed, shieldCheckmark, alertCircle });
  }

  ionViewWillEnter(): void {
    this.pin = '';
    this.firstPin = '';
    this.error.set(null);
    this.mode.set(this.storage.hasPin() ? 'enter' : 'create');
    this.tickLockout();
  }

  ngOnDestroy(): void {
    this.stopLockoutTimer();
  }

  async submit(): Promise<void> {
    this.error.set(null);
    const pin = this.pin.trim();
    if (!PIN_PATTERN.test(pin)) {
      this.error.set('PIN must be 4 to 6 digits.');
      return;
    }
    switch (this.mode()) {
      case 'create':
        this.firstPin = pin;
        this.pin = '';
        this.mode.set('confirm');
        return;
      case 'confirm':
        await this.finishCreate(pin);
        return;
      default:
        await this.unlock(pin);
    }
  }

  restart(): void {
    this.firstPin = '';
    this.pin = '';
    this.error.set(null);
    this.mode.set('create');
  }

  emergency(): void {
    void this.nav.navigateForward('/sos', { queryParams: { trigger: 'manual' } });
  }

  async forgotPin(): Promise<void> {
    const alert = await this.alerts.create({
      header: 'Reset ShakeSafe?',
      message:
        'Your contacts, SOS message and history are encrypted with your PIN. Without the PIN they cannot be decrypted by anyone, including us. Resetting deletes ALL ShakeSafe data so you can start over.',
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        { text: 'Delete everything', role: 'destructive' },
      ],
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    if (role !== 'destructive') return;
    this.session.resetApp();
    this.stopLockoutTimer();
    this.lockoutSeconds.set(0);
    this.restart();
  }

  private async finishCreate(pin: string): Promise<void> {
    if (pin !== this.firstPin) {
      this.error.set("PINs don't match. Start again.");
      this.restart();
      return;
    }
    const loader = await this.loading.create({ message: 'Securing your data…' });
    await loader.present();
    try {
      await this.storage.createPin(pin);
      await this.session.afterUnlock();
      // First run → onboarding: explain and request permissions.
      await this.nav.navigateRoot('/permissions', { queryParams: { onboarding: 1 } });
    } catch {
      this.error.set('Could not create the PIN on this device.');
    } finally {
      this.pin = '';
      this.firstPin = '';
      await loader.dismiss();
    }
  }

  private async unlock(pin: string): Promise<void> {
    if (this.lock.remainingLockoutMs() > 0) {
      this.tickLockout();
      return;
    }
    const loader = await this.loading.create({ message: 'Checking PIN…' });
    await loader.present();
    let ok = false;
    try {
      ok = await this.storage.unlock(pin);
      if (ok) await this.session.afterUnlock();
    } finally {
      this.pin = '';
      await loader.dismiss();
    }
    if (ok) {
      await this.nav.navigateRoot('/tabs/home');
      return;
    }
    const lockoutMs = this.lock.recordFailure();
    if (lockoutMs > 0) {
      this.error.set(`Too many wrong PINs. Locked for ${Math.round(lockoutMs / 1000)} seconds.`);
      this.tickLockout();
    } else {
      const left = this.lock.attemptsLeft();
      this.error.set(`Wrong PIN. ${left} of ${MAX_ATTEMPTS} attempts left before a lockout.`);
    }
  }

  private tickLockout(): void {
    this.stopLockoutTimer();
    const update = (): void => {
      const s = Math.ceil(this.lock.remainingLockoutMs() / 1000);
      this.lockoutSeconds.set(s);
      if (s <= 0) this.stopLockoutTimer();
    };
    update();
    if (this.lockoutSeconds() > 0) {
      this.lockoutTimer = setInterval(update, 1000);
    }
  }

  private stopLockoutTimer(): void {
    if (this.lockoutTimer) clearInterval(this.lockoutTimer);
    this.lockoutTimer = null;
  }
}
