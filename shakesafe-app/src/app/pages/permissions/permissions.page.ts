/*
 * Class topic: PERMISSIONS.
 * Shown right after the PIN is created (onboarding), and reachable later from
 * Home/Settings. Android requires dangerous permissions to be DECLARED in the
 * manifest (config.xml) AND REQUESTED at runtime; this page does the second part.
 */
import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonTitle,
  IonToolbar,
  NavController,
  ViewWillEnter,
} from '@ionic/angular';
import { PermissionListComponent } from '../../components/permission-list/permission-list.component';
import { PermissionService } from '../../services/permission.service';

@Component({
  selector: 'app-permissions',
  imports: [IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton, IonContent, IonButton, PermissionListComponent],
  template: `
    <ion-header>
      <ion-toolbar>
        @if (!onboarding()) {
          <ion-buttons slot="start">
            <ion-back-button defaultHref="/tabs/settings"></ion-back-button>
          </ion-buttons>
        }
        <ion-title>Permissions</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding-vertical">
      <p class="ion-padding-horizontal hint">
        ShakeSafe asks only for what it needs. Before each Android dialog you'll see why.
        Saying no keeps the app usable with fewer features.
      </p>
      <app-permission-list [showInstallTime]="true"></app-permission-list>
      @if (onboarding()) {
        <div class="ion-padding">
          <ion-button expand="block" class="big-button" (click)="continue()">Continue to ShakeSafe</ion-button>
        </div>
      }
    </ion-content>
  `,
})
export class PermissionsPage implements ViewWillEnter {
  private readonly nav = inject(NavController);
  private readonly route = inject(ActivatedRoute);
  private readonly permissions = inject(PermissionService);

  // String(): the value can arrive as the number 1 (in-app navigation) or "1" (from the URL).
  readonly onboarding = signal(String(this.route.snapshot.queryParamMap.get('onboarding')) === '1');

  ionViewWillEnter(): void {
    void this.permissions.refresh();
  }

  continue(): void {
    void this.nav.navigateRoot('/tabs/home');
  }
}
