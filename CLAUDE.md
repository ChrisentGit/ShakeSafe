# ShakeSafe — project spec and progress

Personal safety app for **Mobile Application Development (WMA 3)** by Chrisent Dayniel P. Tolentino.
Ionic + Angular (standalone components, TypeScript) web app wrapped into an Android APK with
**Apache Cordova (NOT Capacitor)**. Windows + PowerShell. No backend, no API keys.
GitHub account for this project: `ChrisentGit`. **The user makes all commits and pushes; never commit or push.**

Class topics the app must demonstrate: Cordova build, device sensors, intents (explicit + implicit),
services, permissions, security, threads/async.

## Folder layout

```
ShakeSafe/
├─ CLAUDE.md            ← this file (spec + progress)
├─ BUILD.md             ← manual build steps (class slides) + release signing
├─ README.md / DEFENSE.md / SECURITY.md
├─ build-apk.ps1        ← one-command debug rebuild (npm run apk)
├─ release-apk.ps1      ← signed release APK (asks for passwords at run time)
├─ shakesafe-app/       ← Ionic Angular web app (edit this)
└─ shakesafe-cordova/   ← Cordova wrapper; www/ = copied build output (gitignored)
```

## What the app does

The user arms shake detection. Shaking the phone **3 times within 1.5 s** starts an SOS countdown
(vibrates, big Cancel button). If not cancelled, the app gets the GPS location and shows SOS actions:
**Text all contacts** (SMS app opens with a prefilled message + Google Maps link), **Call primary
contact**, **Open my location in Maps**, **Share location**. Home also has a manual SOS button.

### Pages (standalone, lazy-loaded; hash routing)
| Route | Page |
|---|---|
| `/lock` | 4–6 digit PIN; first run = create PIN (enter twice). Emergency SOS button (no PIN). |
| `/permissions` | Explains + requests each permission, status chips; onboarding after PIN creation. |
| `/tabs/home` | Arm/disarm toggle, status card (armed, sensor, background listening, contacts, last fix), big red SOS button, "Simulate shake" in the browser. |
| `/sos` | Countdown → location → SOS actions. **Not PIN-guarded** (emergency never needs a PIN). |
| `/tabs/contacts` | Add/edit/delete emergency contacts (name, PH mobile, primary), max 5. |
| `/tabs/sensor-lab` | Live x/y/z cards with CSS bars, Start/Stop, magnitude, shake counter, sensitivity. |
| `/tabs/settings` | Sensitivity, countdown 3/5/10 s, custom SOS message, SMS separator, auto-lock, background listening + battery help, change PIN, permissions, SOS history (last 10, Clear). |
| `/about` | Security measures + threats, class-topic map, Device info card. |

Tabs: Home / Contacts / Sensor Lab / Settings. Other screen changes use
`NavController.navigateForward()/navigateBack()` (= Android EXPLICIT intent).

### Services (`shakesafe-app/src/app/services/`, all `providedIn: 'root'`)
PlatformService, AccelerometerService, ShakeDetectorService (+ pure `shake-detector.ts`),
LocationService, IntentService, PermissionService, CryptoService, SecureStorageService,
LockService, SessionService, ContactsService, SettingsService, HistoryService, BackgroundService,
plus pure helpers `validators.ts` and `sos-message.ts`. Every file starts with a comment naming its class topic.

## Rules

- Cordova-readiness: output `shakesafe-app/dist/browser/` (contains index.html); `<base href="./">`;
  `<script src="cordova.js">` before `</body>` (404 in browser is expected); `withHashLocation()`;
  never call a plugin before `Platform.ready()`; always guard with `isCordova()` and give a browser fallback;
  plugin typings in `src/typings/cordova.d.ts` (no `any`).
- TypeScript strict; never `innerHTML` or `bypassSecurityTrust*`; Ionic components for UI; dark red / white theme;
  mobile-first; simple enough to explain in a defense; comment the "why" for class-topic code.
- Angular 22 is **zoneless**: UI state lives in signals. Plugin callbacks still go through `NgZone.run()` (documented).
- Ionic 9: import standalone components from `@ionic/angular` (not `/standalone`).
- Query params from `NavController` arrive with their original type (e.g. number 1) — compare with `String(...)`.

## Key design decisions

- **Shake algorithm** (`shake-detector.ts`): force = |√(x²+y²+z²) − 9.81|. A shake counts when force ≥ threshold
  and ≥ 250 ms since the last counted shake; 3 within 1500 ms → trigger, then 10 s cooldown.
  Sensitivity → threshold: **high = 10, medium = 14, low = 18** m/s² (high sensitivity = easiest to trigger).
- **Encryption**: PBKDF2-SHA-256, random 16-byte salt, 210,000 iterations → AES-GCM-256 key (non-extractable,
  memory only). localStorage holds `ss.vault` {salt, iterations, verifier} and `ss.enc.*` {iv, ct} only.
  Fresh 12-byte IV per save. Non-sensitive prefs in `ss.prefs` (validated on load).
- **Lock trade-off**: locking (inactivity timeout or Cordova `pause`) only hides the UI; the key stays in memory
  while the process lives so shake detection and SOS keep working while locked. After the app is fully closed the
  user must unlock once to re-arm. Pauses caused by our own permission dialogs / intents don't lock (5 s grace).
- **Lockout**: 5 wrong PINs → 30 s; each further wrong PIN after a lockout doubles it (cap 1 h). Persisted.
- **Forgot PIN** = wipe all `ss.*` data after confirmation.
- **Implicit intents** via `cordova.InAppBrowser.open(url, '_system')` (inappbrowser 7 no longer clobbers
  `window.open`). Only `sms:`, `tel:`, `geo:`, `https:` allowed. No SEND_SMS / CALL_PHONE.
- **Location**: high accuracy 10 s → low accuracy 10 s → last saved (encrypted) fix with age → none.
  If the user declines location, the live GPS call is skipped (the geolocation plugin would otherwise prompt).
- **Background (step 7)**: `@red-mobile/cordova-plugin-background-mode` (maintained fork of katzer's) +
  `cordova-plugin-local-notification` 1.2.3 for the high-priority SOS backup notification.
  config.xml adds FOREGROUND_SERVICE_SPECIAL_USE + the subtype `<property>` (Android 14+);
  hook `hooks/patch-android.js` (after_prepare) adds the service type to the manifest (a config.xml
  `<edit-config>` does NOT work: the plugin adds the `<service>` afterwards), wraps `startForeground()` in try/catch
  (Android 12+ may refuse), and removes WRITE_EXTERNAL_STORAGE added by the sharing plugin.
  Optional SYSTEM_ALERT_WINDOW lets a background shake bring the countdown to the front (Android 10+ blocks it otherwise).
  If the plugin is missing/fails, the UI says "Background listening not supported on this device".

## Toolchain (this PC)

- Node 24, npm 11, Ionic CLI 7.2.1, Cordova CLI 13.0.0, cordova-android 15.1.0
  (minSdk 24, targetSdk/compileSdk 36, Gradle 8.14.2, AGP 8.10.1, build-tools ≥ 36.0.0).
- JDK 17: `C:\Program Files\Microsoft\jdk-17.0.20.101-hotspot`.
- Gradle 8.14.2: `%USERPROFILE%\gradle\gradle-8.14.2` (not on the permanent PATH; build-apk.ps1 adds it).
- Android SDK: `%LOCALAPPDATA%\Android\Sdk` (platforms 36, build-tools 35/36). **cmdline-tools not installed**
  → `cordova requirements` reports "Android target: not installed" (avdmanager missing); the build itself works.

## Plugins (shakesafe-cordova)

cordova-plugin-device, cordova-plugin-device-motion (deprecated, builds fine), cordova-plugin-geolocation,
cordova-plugin-android-permissions, cordova-plugin-inappbrowser, cordova-plugin-x-socialsharing,
cordova-plugin-vibration, cordova-open-native-settings, @red-mobile/cordova-plugin-background-mode,
cordova-plugin-local-notification.

## Testing

- `cd shakesafe-app; npx ng test --watch=false` — unit tests for detectShake, validators, SOS message (21 tests).
- `ionic serve` — browser; "Simulate shake" button; permissions use the browser Permissions API (or a labelled confirm() simulation).
- Phone: `npm run apk` (from shakesafe-app) builds and `adb install -r`s the debug APK.

## Progress

- [x] 1 Setup — Ionic Angular standalone app, Capacitor removed, CLAUDE.md, all pages + routing + services
- [x] 2 Cordova + first APK — wrapper, plugins, config.xml, icon, build-apk.ps1, BUILD.md
- [x] 3 Sensors and shake — accelerometer stream, Sensor Lab, ShakeDetector + unit tests
- [x] 4 Security and contacts — PIN, AES-GCM storage, lockout, validation, CSP, About page
- [x] 5 Permissions — PermissionService, explainer → real request, Permissions page, JIT on SOS
- [x] 6 SOS + intents — countdown, async location, SMS/Call/Maps/Share, encrypted history
- [x] 7 Background service — foreground service + notification, battery guidance, honest fallback
- [~] 8 Polish + release APK — docs written, release-apk.ps1 ready; **the user must run it** (types the keystore
      passwords). Phone testing still to be done by the user.
