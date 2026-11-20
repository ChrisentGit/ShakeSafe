import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  AlertController,
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonNote,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonTextarea,
  IonTitle,
  IonToggle,
  IonToolbar,
  LoadingController,
  NavController,
  ToastController,
  ViewWillEnter,
} from '@ionic/angular';
import { PermissionListComponent } from '../../components/permission-list/permission-list.component';
import { BackgroundService } from '../../services/background.service';
import { HistoryService, SosRecord } from '../../services/history.service';
import { LockService } from '../../services/lock.service';
import { PermissionService } from '../../services/permission.service';
import { PlatformService } from '../../services/platform.service';
import { SecureStorageService } from '../../services/secure-storage.service';
import { AutoLockMinutes, CountdownSeconds, SettingsService, SmsSeparator } from '../../services/settings.service';
import { SOS_MESSAGE_MAX } from '../../services/validators';

@Component({
  selector: 'app-settings',
  templateUrl: './settings.page.html',
  styleUrls: ['./settings.page.scss'],
  imports: [
    FormsModule,
    DatePipe,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonList,
    IonListHeader,
    IonItem,
    IonLabel,
    IonNote,
    IonSegment,
    IonSegmentButton,
    IonSelect,
    IonSelectOption,
    IonTextarea,
    IonToggle,
    IonButton,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardContent,
    PermissionListComponent,
  ],
})
export class SettingsPage implements ViewWillEnter {
  private readonly alerts = inject(AlertController);
  private readonly loading = inject(LoadingController);
  private readonly toasts = inject(ToastController);
  private readonly nav = inject(NavController);
  private readonly storage = inject(SecureStorageService);
  private readonly lock = inject(LockService);
  private readonly permissions = inject(PermissionService);
  readonly settings = inject(SettingsService);
  readonly history = inject(HistoryService);
  readonly background = inject(BackgroundService);
  readonly isCordova = inject(PlatformService).isCordova();

  readonly messageMax = SOS_MESSAGE_MAX;
  readonly messageDraft = signal('');
  readonly messageDirty = computed(() => this.messageDraft() !== this.settings.customMessage());

  ionViewWillEnter(): void {
    this.messageDraft.set(this.settings.customMessage());
    void this.permissions.refresh();
  }

  setSensitivity(v: unknown): void {
    if (v === 'low' || v === 'medium' || v === 'high') this.settings.update({ sensitivity: v });
  }

  setCountdown(v: unknown): void {
    const n = Number(v);
    if (n === 3 || n === 5 || n === 10) this.settings.update({ countdownSeconds: n as CountdownSeconds });
  }

  setSeparator(v: unknown): void {
    if (v === ',' || v === ';') this.settings.update({ smsSeparator: v as SmsSeparator });
  }

  setAutoLock(v: unknown): void {
    const n = Number(v);
    if (n === 1 || n === 2 || n === 5 || n === 10) {
      this.settings.update({ autoLockMinutes: n as AutoLockMinutes });
      this.lock.resetInactivityTimer();
    }
  }

  setBackground(checked: boolean): void {
    this.settings.update({ backgroundListening: checked });
  }

  async saveMessage(): Promise<void> {
    const saved = await this.settings.setCustomMessage(this.messageDraft());
    this.messageDraft.set(saved);
    await this.toast('SOS message saved (encrypted).');
  }

  async changePin(): Promise<void> {
    const alert = await this.alerts.create({
      header: 'Change PIN',
      inputs: [
        { name: 'old', type: 'password', placeholder: 'Current PIN', attributes: { inputmode: 'numeric', maxlength: 6 } },
        { name: 'new1', type: 'password', placeholder: 'New PIN (4-6 digits)', attributes: { inputmode: 'numeric', maxlength: 6 } },
        { name: 'new2', type: 'password', placeholder: 'New PIN again', attributes: { inputmode: 'numeric', maxlength: 6 } },
      ],
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        { text: 'Change', role: 'confirm' },
      ],
    });
    await alert.present();
    const { role, data } = await alert.onDidDismiss<{ values: { old: string; new1: string; new2: string } }>();
    if (role !== 'confirm' || !data) return;
    const { old, new1, new2 } = data.values;
    if (!/^\d{4,6}$/.test(new1 ?? '')) {
      await this.toast('New PIN must be 4 to 6 digits.');
      return;
    }
    if (new1 !== new2) {
      await this.toast("New PINs don't match.");
      return;
    }
    const loader = await this.loading.create({ message: 'Re-encrypting your data…' });
    await loader.present();
    try {
      const ok = await this.storage.changePin(old ?? '', new1);
      await this.toast(ok ? 'PIN changed. All data re-encrypted with the new PIN.' : 'Current PIN is wrong.');
    } catch {
      await this.toast('Could not change the PIN.');
    } finally {
      await loader.dismiss();
    }
  }

  async clearHistory(): Promise<void> {
    const alert = await this.alerts.create({
      header: 'Clear SOS history?',
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        { text: 'Clear', role: 'destructive' },
      ],
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    if (role !== 'destructive') return;
    await this.history.clear();
    await this.toast('History cleared.');
  }

  async openBattery(): Promise<void> {
    if (!this.background.openBatterySettings()) await this.toast('Only available in the installed Android app.');
  }

  async openAutostart(): Promise<void> {
    if (!this.background.openAutostartSettings()) await this.toast('Only available in the installed Android app.');
  }

  describe(r: SosRecord): string {
    const actions = r.actions.length ? r.actions.join(', ') : 'no action';
    return `${r.trigger === 'shake' ? 'Shake' : 'Manual'} · ${r.hadLocation ? 'with location' : 'no location'} · ${actions}`;
  }

  goPermissions(): void {
    void this.nav.navigateForward('/permissions');
  }

  goAbout(): void {
    void this.nav.navigateForward('/about');
  }

  lockNow(): void {
    this.lock.lock();
  }

  private async toast(message: string): Promise<void> {
    const t = await this.toasts.create({ message, duration: 2200, position: 'bottom' });
    await t.present();
  }
}
