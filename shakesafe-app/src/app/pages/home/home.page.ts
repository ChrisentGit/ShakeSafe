import { Component, computed, inject } from '@angular/core';
import {
  IonButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonNote,
  IonTitle,
  IonToggle,
  IonToolbar,
  NavController,
  ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { informationCircle, keyOutline, lockClosed, personAdd, phonePortrait, warning } from 'ionicons/icons';
import { AccelerometerService } from '../../services/accelerometer.service';
import { BackgroundService } from '../../services/background.service';
import { ContactsService, MAX_CONTACTS } from '../../services/contacts.service';
import { LocationService } from '../../services/location.service';
import { LockService } from '../../services/lock.service';
import { PlatformService } from '../../services/platform.service';
import { SettingsService } from '../../services/settings.service';
import { ShakeDetectorService } from '../../services/shake-detector.service';
import { formatAge } from '../../services/sos-message';

@Component({
  selector: 'app-home',
  templateUrl: './home.page.html',
  styleUrls: ['./home.page.scss'],
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonContent,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardContent,
    IonToggle,
    IonList,
    IonItem,
    IonLabel,
    IonNote,
    IonIcon,
  ],
})
export class HomePage {
  private readonly nav = inject(NavController);
  private readonly toasts = inject(ToastController);
  private readonly lock = inject(LockService);
  readonly shake = inject(ShakeDetectorService);
  readonly accel = inject(AccelerometerService);
  readonly settings = inject(SettingsService);
  readonly contacts = inject(ContactsService);
  readonly location = inject(LocationService);
  readonly background = inject(BackgroundService);
  readonly isCordova = inject(PlatformService).isCordova();
  readonly maxContacts = MAX_CONTACTS;

  readonly backgroundText = computed(() => {
    if (this.background.support() === 'unsupported') return 'Not supported here';
    if (!this.settings.prefs().backgroundListening) return 'Off (setting)';
    if (this.background.active()) return 'On, running now';
    return this.background.enabled() ? 'On (starts when minimized)' : 'Off';
  });

  readonly sensorText = computed(() => {
    switch (this.accel.source()) {
      case 'cordova':
        return 'Accelerometer (Cordova plugin)';
      case 'devicemotion':
        return 'Accelerometer (devicemotion)';
      case 'none':
        return 'No sensor found';
      default:
        return 'Off';
    }
  });

  readonly lastFixText = computed(() => {
    const fix = this.location.lastFix();
    if (!fix) return 'None yet';
    return `${formatAge(Date.now() - fix.timestamp)} ago (±${fix.accuracy} m)`;
  });

  constructor() {
    addIcons({ informationCircle, lockClosed, personAdd, phonePortrait, warning, keyOutline });
  }

  async toggleArmed(checked: boolean): Promise<void> {
    if (checked) {
      this.shake.arm();
      await this.toast('Armed: shake your phone hard 3 times to start an SOS.');
    } else {
      this.shake.disarm();
      await this.toast('Disarmed: shake detection is off.');
    }
  }

  sos(): void {
    // EXPLICIT intent equivalent. In Android this would be
    // startActivity(new Intent(this, SosActivity.class)); in Ionic we name
    // the exact page to open with NavController.navigateForward().
    void this.nav.navigateForward('/sos', { queryParams: { trigger: 'manual' } });
  }

  simulateShake(): void {
    if (!this.shake.armed()) {
      void this.toast('Arm shake detection first, then simulate.');
      return;
    }
    this.accel.simulateShake();
  }

  goContacts(): void {
    void this.nav.navigateRoot('/tabs/contacts');
  }

  goAbout(): void {
    void this.nav.navigateForward('/about');
  }

  goPermissions(): void {
    void this.nav.navigateForward('/permissions');
  }

  lockNow(): void {
    this.lock.lock();
  }

  private async toast(message: string): Promise<void> {
    const t = await this.toasts.create({ message, duration: 2200, position: 'top' });
    await t.present();
  }
}
