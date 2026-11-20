/*
 * Class topic: PERMISSIONS.
 * One card per permission: icon, why ShakeSafe needs it, status chip, Allow
 * button; and the way back if it was denied. Used on the Permissions page and
 * in Settings so both always show the same live status.
 */
import { Component, OnInit, inject, input } from '@angular/core';
import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardSubtitle,
  IonCardTitle,
  IonChip,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonNote,
  ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { layers, location, notifications, phonePortrait } from 'ionicons/icons';
import { BackgroundService } from '../../services/background.service';
import { IntentService } from '../../services/intent.service';
import {
  INSTALL_TIME_PERMISSIONS,
  PermState,
  PermissionId,
  PermissionService,
  PermissionStatus,
} from '../../services/permission.service';
import { PlatformService } from '../../services/platform.service';

@Component({
  selector: 'app-permission-list',
  templateUrl: './permission-list.component.html',
  styleUrls: ['./permission-list.component.scss'],
  imports: [
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardSubtitle,
    IonCardContent,
    IonChip,
    IonIcon,
    IonButton,
    IonList,
    IonListHeader,
    IonItem,
    IonLabel,
    IonNote,
  ],
})
export class PermissionListComponent implements OnInit {
  readonly permissions = inject(PermissionService);
  private readonly intents = inject(IntentService);
  private readonly background = inject(BackgroundService);
  private readonly platform = inject(PlatformService);
  private readonly toasts = inject(ToastController);

  /** Show the normal (install-time) permission list too. */
  readonly showInstallTime = input(false);

  readonly installTime = INSTALL_TIME_PERMISSIONS;
  readonly isCordova = this.platform.isCordova();

  constructor() {
    addIcons({ location, notifications, phonePortrait, layers });
  }

  ngOnInit(): void {
    void this.permissions.refresh();
  }

  async allow(p: PermissionStatus): Promise<void> {
    const result = await this.permissions.request(p.id);
    const text: Record<PermState, string> = {
      granted: `${p.title} allowed.`,
      denied: `${p.title} denied. ShakeSafe still works with reduced features.`,
      'not-asked': `${p.title} not changed.`,
      'not-required': 'No permission needed.',
      'not-applicable': 'Not needed on this Android version.',
    };
    await this.toast(text[result]);
  }

  async openSettings(): Promise<void> {
    const ok = await this.intents.openAppSettings();
    if (!ok) {
      await this.toast('Open Android Settings → Apps → ShakeSafe → Permissions.');
    }
  }

  async allowOverlay(): Promise<void> {
    if (!this.background.requestOverlayPermission()) {
      await this.toast('Only available in the installed Android app.');
    }
  }

  chipLabel(state: PermState): string {
    switch (state) {
      case 'granted':
        return 'Granted';
      case 'denied':
        return 'Denied';
      case 'not-asked':
        return 'Not asked';
      case 'not-required':
        return 'No permission required';
      case 'not-applicable':
        return 'Not needed (Android < 13)';
    }
  }

  chipColor(state: PermState): string {
    switch (state) {
      case 'granted':
      case 'not-required':
      case 'not-applicable':
        return 'success';
      case 'denied':
        return 'danger';
      default:
        return 'medium';
    }
  }

  deniedHelp(id: PermissionId): string {
    return id === 'location'
      ? 'Without location, the SOS message says "location unavailable" but SMS, Call and Share still work.'
      : 'Without notifications you will not see the "listening" notification or background SOS alerts.';
  }

  private async toast(message: string): Promise<void> {
    const t = await this.toasts.create({ message, duration: 2500, position: 'bottom' });
    await t.present();
  }
}
