import { Component } from '@angular/core';
import { IonIcon, IonLabel, IonTabBar, IonTabButton, IonTabs } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { people, pulse, settings, shieldCheckmark } from 'ionicons/icons';

@Component({
  selector: 'app-tabs',
  imports: [IonTabs, IonTabBar, IonTabButton, IonIcon, IonLabel],
  template: `
    <ion-tabs>
      <ion-tab-bar slot="bottom">
        <ion-tab-button tab="home">
          <ion-icon name="shield-checkmark" aria-hidden="true"></ion-icon>
          <ion-label>Home</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="contacts">
          <ion-icon name="people" aria-hidden="true"></ion-icon>
          <ion-label>Contacts</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="sensor-lab">
          <ion-icon name="pulse" aria-hidden="true"></ion-icon>
          <ion-label>Sensor Lab</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="settings">
          <ion-icon name="settings" aria-hidden="true"></ion-icon>
          <ion-label>Settings</ion-label>
        </ion-tab-button>
      </ion-tab-bar>
    </ion-tabs>
  `,
})
export class TabsPage {
  constructor() {
    addIcons({ shieldCheckmark, people, pulse, settings });
  }
}
