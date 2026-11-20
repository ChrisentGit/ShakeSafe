/*
 * Plain-language list of how ShakeSafe protects data, and which class topic
 * each feature demonstrates (for the defense). Also hosts the Device info
 * card (moved here from Home in step 8) to confirm plugins load on the phone.
 */
import { Component, inject } from '@angular/core';
import {
  IonBackButton,
  IonButtons,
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
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { PlatformService } from '../../services/platform.service';

interface Measure {
  measure: string;
  threat: string;
}

interface Topic {
  topic: string;
  where: string;
}

@Component({
  selector: 'app-about',
  templateUrl: './about.page.html',
  imports: [
    IonHeader,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonTitle,
    IonContent,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardContent,
    IonList,
    IonListHeader,
    IonItem,
    IonLabel,
    IonNote,
  ],
})
export class AboutPage {
  private readonly platform = inject(PlatformService);
  readonly device = this.platform.deviceInfo();

  readonly measures: Measure[] = [
    {
      measure: 'PIN lock (4–6 digits). The PIN itself is never saved.',
      threat: 'Someone who picks up your unlocked phone opening ShakeSafe and reading your contacts.',
    },
    {
      measure: 'AES-GCM 256-bit encryption of contacts, SOS message, last location and SOS history. The key is derived from your PIN with PBKDF2-SHA-256 (210,000 rounds, random salt) and kept only in memory.',
      threat: 'Reading localStorage through USB debugging, a backup or a stolen phone (the class slides warn localStorage is not secure).',
    },
    {
      measure: '5 wrong PINs → 30 s lockout, doubling after each further wrong PIN.',
      threat: 'Guessing the PIN by trying many combinations.',
    },
    {
      measure: 'Auto-lock after inactivity and when the app goes to the background.',
      threat: 'Data visible in the recent-apps screen or to someone who grabs the phone later.',
    },
    {
      measure: 'Emergency still works while locked: the encryption key stays in memory while the app runs, only the screen is hidden. After the app is fully closed you must unlock once to re-arm.',
      threat: 'A PIN screen stopping you from getting help in an emergency.',
    },
    {
      measure: 'Strict input validation (names: letters and . \' - only; PH mobile format; SOS message max 160 chars, control characters removed).',
      threat: 'Injection: e.g. <script>alert(1)</script> as a contact name is rejected.',
    },
    {
      measure: 'User text is shown only with Angular interpolation (auto-escaped). No innerHTML, no bypassSecurityTrust.',
      threat: 'Cross-site scripting (XSS): stored text can never turn into running code.',
    },
    {
      measure: 'Content-Security-Policy: scripts only from the app itself, no inline scripts, no remote connections.',
      threat: 'Injected or remote scripts running inside the WebView.',
    },
    {
      measure: 'No backend, no API keys, no secrets in the code. Maps uses a plain link; geo: needs no key.',
      threat: 'Leaked keys being abused (the slides: "avoid hardcoding API keys").',
    },
    {
      measure: 'Least privilege: no SEND_SMS, CALL_PHONE, READ_CONTACTS or CAMERA. The SMS app and dialer open pre-filled and you press Send/Call.',
      threat: 'A compromised app silently sending texts, calling or reading your phone book.',
    },
    {
      measure: 'Only sms:, tel:, geo: and https: links are allowed to leave the app (config.xml allow-intent + a check in IntentService).',
      threat: 'The app being tricked into opening other kinds of links or apps.',
    },
    {
      measure: '"Forgot PIN" wipes all data instead of offering a back door.',
      threat: 'A recovery shortcut that an attacker could also use.',
    },
  ];

  readonly topics: Topic[] = [
    { topic: 'Cordova build', where: 'Angular build → copied into the Cordova www folder → cordova build android (build-apk.ps1).' },
    { topic: 'Sensors', where: 'Accelerometer (watchAcceleration) → shake detection; Sensor Lab shows live x/y/z.' },
    { topic: 'Intents (explicit)', where: 'NavController.navigateForward() to a named page, like startActivity(new Intent(this, X.class)).' },
    { topic: 'Intents (implicit)', where: 'sms:, tel:, geo: links and the Android Share sheet open other apps.' },
    { topic: 'Services', where: 'Angular services shared by all pages; foreground service + notification for background listening.' },
    { topic: 'Permissions', where: 'Declared in config.xml; location and notifications requested at runtime with an explainer first.' },
    { topic: 'Security', where: 'PIN lock, AES-GCM encrypted storage, validation, XSS-safe rendering, CSP, least privilege.' },
    { topic: 'Threads / async', where: 'async/await GPS with timeout and fallbacks, ion-loading, Promise-wrapped plugins, RxJS sensor stream.' },
  ];
}
