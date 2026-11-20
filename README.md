# ShakeSafe

**Shake your phone 3 times to call for help.**
A 5-second SOS countdown starts (cancel it if it was a mistake); then ShakeSafe gets your GPS location
and opens your SMS app, dialer, Maps or Share sheet with an emergency message ready to send.

Built for Mobile Application Development (WMA 3) by **Chrisent Dayniel P. Tolentino** ([@ChrisentGit](https://github.com/ChrisentGit)).

<!-- Screenshots: replace the placeholders with real phone screenshots -->
| Home | SOS countdown | SOS actions | Sensor Lab |
|---|---|---|---|
| `docs/home.png` | `docs/sos-countdown.png` | `docs/sos-actions.png` | `docs/sensor-lab.png` |

## Features

- **Shake to SOS**: 3 hard shakes within 1.5 s (adjustable sensitivity) start a 3/5/10-second countdown with vibration and a big Cancel button.
- **Manual SOS button** on Home, and an **Emergency SOS** button on the PIN screen (no PIN needed).
- **SOS actions**: text all contacts (SMS app opens pre-filled with a Google Maps link), call the primary contact, open your location in Maps, share via any app.
- **Emergency contacts**: up to 5, Philippine mobile numbers, one primary — stored **encrypted**.
- **Sensor Lab**: live accelerometer x/y/z, magnitude and shake force, Start/Stop, shake counter — for calibration.
- **Background listening** with a "ShakeSafe is listening" notification (where the phone allows it).
- **PIN lock** with AES-GCM encryption, auto-lock, brute-force lockout.
- Works without location permission (message says location is unavailable).

## Tech stack

- Ionic 9 + Angular 22 (standalone components, signals, TypeScript strict)
- Apache Cordova 13 / cordova-android 15 (minSdk 24, targetSdk 36)
- Plugins: device-motion, geolocation, android-permissions, inappbrowser, x-socialsharing, vibration, device,
  open-native-settings, background-mode (red-mobile fork), local-notification
- Web Crypto API (PBKDF2 + AES-GCM), RxJS, Vitest
- No backend, no API keys

## Run in the browser

```powershell
cd shakesafe-app
npm install
ionic serve            # or: npm start
```

Open http://localhost:8100. Create a PIN, add a contact, arm detection, then use **Simulate shake**
(desktop browsers have no accelerometer). `cordova.js` 404s in the browser — that's expected.

Unit tests: `npx ng test --watch=false`

## Build the APK

Requirements: Node, Cordova CLI, JDK 17, Gradle 8.14.2, Android SDK 36 (see [BUILD.md](BUILD.md)).

```powershell
cd shakesafe-cordova; npm install; cordova prepare android; cd ..
cd shakesafe-app; npm install
npm run apk            # builds the web app, copies it to Cordova's www, runs cordova build android, installs via adb
```

Debug APK: `shakesafe-cordova/platforms/android/app/build/outputs/apk/debug/app-debug.apk`

Signed release APK: `powershell -ExecutionPolicy Bypass -File .\release-apk.ps1` (see [BUILD.md](BUILD.md)).

## Class topics

| Topic | In ShakeSafe |
|---|---|
| Cordova build | `npm run build` → copy `dist/browser` into `www` → `cordova build android`; `build-apk.ps1`; signed release APK |
| Sensors | Accelerometer via `navigator.accelerometer.watchAcceleration`; shake detection; Sensor Lab |
| Intents (explicit) | `NavController.navigateForward('/sos')` = `startActivity(new Intent(this, X.class))` |
| Intents (implicit) | `sms:`, `tel:`, `geo:` handed to Android; Share sheet (ACTION_SEND) |
| Services | Shared Angular services; Android foreground service + notification for background listening |
| Permissions | Declared in `config.xml`; location/notifications requested at runtime after an explainer |
| Security | PIN, AES-GCM encrypted storage, validation, XSS-safe rendering, CSP, no secrets, least privilege |
| Threads / async | async/await GPS with timeout + fallbacks, ion-loading, Promise-wrapped plugins, RxJS streams |

More: [DEFENSE.md](DEFENSE.md) · [SECURITY.md](SECURITY.md) · [BUILD.md](BUILD.md)

## Project layout

```
ShakeSafe/
├─ shakesafe-app/        Ionic Angular app (src/app/pages, src/app/services)
├─ shakesafe-cordova/    Cordova wrapper (config.xml, res/, hooks/)
├─ build-apk.ps1         debug build + install
└─ release-apk.ps1       signed release APK
```

## Final checklist

- [ ] `ionic serve`: all pages navigate, Simulate shake works
- [ ] Phone: About → Device info shows Cordova detected
- [ ] Sensor Lab: values change when tilting, Stop freezes them
- [ ] 3 hard shakes start the countdown, Cancel works, walking doesn't trigger it
- [ ] Location allowed: Maps link points to you; denied: SOS still works without location
- [ ] SMS opens prefilled, Call opens the dialer, Maps drops a pin, Share shows the chooser
- [ ] 5 wrong PINs lock you out; Local Storage shows only ciphertext in chrome://inspect
- [ ] A `<script>` contact name is rejected
- [ ] Minimized and screen off: a shake brings up the countdown (or the app says it's unsupported)
- [ ] Signed release APK installs and runs on a clean phone
