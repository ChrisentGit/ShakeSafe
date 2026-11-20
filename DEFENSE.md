# ShakeSafe — Defense notes

All paths are relative to `shakesafe-app/src/app/` unless they start with `shakesafe-cordova/` or `ShakeSafe/`.

---

## 1. Cordova build

**Where:** `ShakeSafe/build-apk.ps1`, `ShakeSafe/release-apk.ps1`, `shakesafe-cordova/config.xml`,
`shakesafe-app/angular.json` (`outputPath: "dist"`), `src/index.html` (`<base href="./">`,
`<script src="cordova.js">`), `src/main.ts` (`withHashLocation()`), `services/platform.service.ts` (`ready()`, `isCordova()`).

**Say it:** ShakeSafe is a normal Angular web app. `npm run build` produces `dist/browser`; I copy its
contents into the Cordova project's `www` folder, and `cordova build android` wraps it in a native
Android WebView app with the plugins' Java code, giving the APK. Cordova serves the files from
`https://localhost`, so I use a relative base href and hash routing.

**Likely questions**
- *Why hash routing?* There is no web server inside the APK to rewrite `/tabs/home` to `index.html`;
  with `#/tabs/home` the WebView always loads `index.html`.
- *What is `cordova.js` and why does it 404 in the browser?* Cordova injects it into the APK at build time;
  it creates `window.cordova` and the plugin bridge. It does not exist in `ionic serve`.
- *What is `deviceready` / `Platform.ready()`?* Plugins are only usable after Cordova fires `deviceready`.
  Ionic's `Platform.ready()` waits for it; every plugin call in ShakeSafe waits for `PlatformService.ready()`.
- *When do you need the full rebuild (delete platforms)?* After plugin/cordova-android changes or package-id
  changes, or when Gradle/manifest errors survive a normal build (see BUILD.md).
- *Why Cordova and not Capacitor?* The class covers Cordova; the build flow (www → cordova build) matches the slides.

---

## 2. Sensors (accelerometer)

**Where:** `services/accelerometer.service.ts` (`watch()`, `cordovaStream()`, `deviceMotionStream()`,
`simulateShake()`), `services/shake-detector.ts` (`detectShake()`, `magnitude()`, `SHAKE_THRESHOLDS`),
`services/shake-detector.service.ts` (`arm()`, `disarm()`), `pages/sensor-lab/`, tests in `services/shake-detector.spec.ts`.

**Say it:** I call `navigator.accelerometer.watchAcceleration(success, error, { frequency: 100 })`
from cordova-plugin-device-motion, exactly like the class exercise, wrapped in an RxJS Observable so
the sensor starts on subscribe and `clearWatch()` runs on unsubscribe. The shake force is how far the
total acceleration is from gravity: |√(x²+y²+z²) − 9.81|. Three peaks above the threshold within 1.5 s
trigger the SOS, then a 10 s cooldown stops double triggers.

**Likely questions**
- *How does watchAcceleration work?* The plugin registers an Android `SensorManager` listener for
  `TYPE_ACCELEROMETER` and sends the latest x/y/z (m/s², including gravity) to my success callback every
  `frequency` ms. It returns a watch ID; `clearWatch(id)` stops it.
- *What do x, y, z mean?* x = left/right, y = up/down, z = forward/back. Lying still, one axis reads ≈ 9.81 (gravity).
- *Why is device-motion deprecated and what replaces it?* Browsers now implement the W3C `devicemotion`
  event (`accelerationIncludingGravity`) natively, so the plugin isn't needed. ShakeSafe uses the plugin
  in the APK (class requirement) and falls back to `devicemotion` automatically.
- *Why doesn't walking trigger it?* Walking peaks are 2–5 m/s² above gravity; the default threshold is 14.
  A unit test feeds 30 s of walking-like data and checks there is no trigger.
- *Why a sensitivity setting?* Sensor accuracy differs between phones (slides); the Sensor Lab shows live
  force vs. threshold so you can calibrate.
- *Battery?* The sensor runs only while armed or while Sensor Lab is open (the stream stops with no subscribers).
- *Why NgZone.run()?* Plugin callbacks come from the native bridge outside Angular; `zone.run` tells
  Angular to update the screen. (This Angular version is zoneless and uses signals, which also trigger updates.)

---

## 3. Intents — explicit

**Where:** `pages/home/home.page.ts` (`sos()`), `app.component.ts` (shake → `/sos`), `pages/lock/lock.page.ts`, `app.routes.ts`.

**Say it:** An explicit intent names the exact screen to open, like `startActivity(new Intent(this, SosActivity.class))`.
In Ionic the equivalent is `NavController.navigateForward('/sos')`: I name the page, and the router opens it with a page transition.

**Likely questions**
- *Difference from implicit?* Explicit = I choose the exact component; implicit = I describe an action and Android picks the app.
- *Passing data?* Query params, e.g. `navigateForward('/sos', { queryParams: { trigger: 'shake' } })`, like intent extras.

---

## 4. Intents — implicit

**Where:** `services/intent.service.ts` (`openSms()`, `call()`, `openMaps()`, `share()`, `openExternal()`),
`pages/sos/sos.page.ts`, `shakesafe-cordova/config.xml` (`<allow-intent>`).

**Say it:** For SMS, calls and maps I hand a URL to Android with `cordova.InAppBrowser.open(url, '_system')`.
Android turns `sms:` into ACTION_SENDTO, `tel:` into ACTION_DIAL and `geo:` into ACTION_VIEW and lets the
right app handle it. Share uses the social-sharing plugin, which fires ACTION_SEND in a chooser, like
the "share a photo" example in the slides.

**Likely questions**
- *Why didn't you use SEND_SMS?* Least privilege. SEND_SMS is a dangerous permission that would let the app
  text silently (and costs money). Opening the SMS app pre-filled needs no permission, and the user stays in
  control by pressing Send. Same for CALL_PHONE vs. the dialer.
- *What if the phone only fills in one recipient?* Some phones (e.g. some Samsung models) need `;` instead of `,`
  between numbers; there's a setting, and a "Text primary only" fallback.
- *What does `<allow-intent>` do?* Cordova only lets the listed URL schemes leave the app; everything else is blocked.
  IntentService also refuses any scheme except sms/tel/geo/https.
- *Why encodeURIComponent?* So message text with spaces, `&`, `?` or `#` can't break or change the URL.

---

## 5. Services

**Where:** every file in `services/`; `services/background.service.ts`; `shakesafe-cordova/config.xml`
(foreground-service type); `shakesafe-cordova/hooks/patch-android.js`.

**Say it:** In Ionic, services are Angular classes marked `@Injectable({ providedIn: 'root' })`: one shared
instance handles a task (sensor, location, storage) asynchronously for every page. For real background work
I use an Android **foreground service** (via the background-mode plugin) that shows a "ShakeSafe is listening"
notification, like Spotify in the slides, and keeps the accelerometer running while minimized.

**Mapping to Android service types**
- Foreground service → BackgroundService (notification + wake lock + listening).
- Background work → saving encrypted history/last location asynchronously.
- Bound service → the shared root Angular services that every page "binds" to through dependency injection.

**Likely questions**
- *Why does Android 14 need a service type?* Android 14 requires every foreground service to declare what it is
  for; ours is `specialUse` with an explanation, plus the FOREGROUND_SERVICE_SPECIAL_USE permission.
- *What if the phone kills it?* Xiaomi/Oppo/Vivo/realme kill background apps; Settings explains autostart and battery
  exemptions and has buttons to open those screens. If the plugin is missing or fails, the app says
  "Background listening not supported on this device" instead of failing silently.
- *How does a background shake show the countdown?* The service calls `moveToForeground()`/`wakeUp()`. Android 10+
  blocks that unless "Display over other apps" is allowed, so the app also posts a high-priority notification.

---

## 6. Permissions

**Where:** `services/permission.service.ts` (`check()`, `request()`, `ensureLocation()`, `explain()`),
`components/permission-list/`, `pages/permissions/`, `pages/settings/`, `shakesafe-cordova/config.xml`.

**Say it:** Android needs permissions declared in the manifest (I declare them in config.xml) and, for dangerous
ones, approved by the user at runtime. Before each real Android dialog I show an ion-alert explaining why —
the slides' `confirm()` simulation — then cordova-plugin-android-permissions shows the real system dialog.

**Likely questions**
- *Normal vs. dangerous?* Normal (VIBRATE, WAKE_LOCK, FOREGROUND_SERVICE) are granted at install. Dangerous
  (location, notifications on Android 13+) need a runtime dialog.
- *What happens if location is denied?* The app still works: the SOS message says the location is unavailable
  (or uses the last saved fix with its age), and SMS/Call/Share work. The app shows how to enable it, and if Android
  won't ask again, a button opens the app's settings page.
- *Does the accelerometer need a permission?* No — motion sensors are not dangerous (only >200 Hz sampling is restricted).
- *POST_NOTIFICATIONS on old phones?* It only exists on Android 13+; the app reads the Android version and skips it.
- *Just-in-time?* If location was never asked, the first SOS asks for it (with the explainer).

---

## 7. Security

**Where:** `services/crypto.service.ts`, `services/secure-storage.service.ts`, `services/lock.service.ts`,
`guards/unlocked.guard.ts`, `services/validators.ts`, `pages/contacts/`, `pages/lock/`, `src/index.html` (CSP),
`shakesafe-cordova/config.xml`, `pages/about/`. Full list: `SECURITY.md`.

**Say it:** Contacts, the SOS message, the last location and the history are encrypted with AES-GCM-256. The key
comes from the PIN through PBKDF2 with a random salt and 210,000 iterations, lives only in memory, and the PIN is
never stored. Inputs are validated, user text is only shown through Angular interpolation, and a CSP blocks inline
or remote scripts.

**Likely questions**
- *How is the PIN stored?* It isn't. I store a random salt, the iteration count and a "verifier" (a known text
  encrypted with the derived key). If the verifier decrypts, the PIN is right; AES-GCM's authentication tag fails otherwise.
- *Why is localStorage unsafe and how did you fix it?* Anyone with USB debugging or a backup can read it in plain
  text (slides). I store only ciphertext — check in `chrome://inspect` → Application → Local Storage.
- *Brute force?* 5 wrong PINs → 30 s lockout, doubling after each further wrong PIN; stored so a restart doesn't reset it.
- *Can SOS work while locked?* Yes. Locking hides the UI but keeps the key in memory while the app runs, because an
  emergency must never need a PIN. After a full close you must unlock once to re-arm.
- *What about `<script>alert(1)</script>`?* Rejected by the name validator (only letters, spaces, `. ' -`); even if it got
  in, `{{ }}` interpolation escapes it, and the CSP forbids inline scripts.
- *API keys?* None: Google Maps links and `geo:` need no key.
- *Forgot PIN?* The data can't be decrypted without the PIN — that's the point — so the only option is a full reset.

---

## 8. Threads / async

**Where:** `services/location.service.ts` (`getLocation()`, `getPosition()`), `pages/sos/sos.page.ts`
(`runSos()`, `locate()`, ion-loading), `services/permission.service.ts` (Promise-wrapped plugin callbacks),
`services/accelerometer.service.ts` (RxJS), `services/session.service.ts` (`Promise.all`).

**Say it:** JavaScript runs on one thread. `await locationService.getLocation()` doesn't freeze the screen because
the GPS work happens in Android's native location service; JavaScript just waits for a Promise, and the event loop
keeps running the UI and the loading spinner. I wrap callback APIs (geolocation, permissions plugin) in Promises and
use RxJS for the continuous sensor stream.

**Likely questions**
- *What if the GPS takes forever?* 10 s timeout with high accuracy, then one retry with low accuracy, then the last
  saved fix, then no location — the SOS never waits forever.
- *Promise vs Observable?* A Promise gives one value (one location fix); an Observable gives many over time (sensor readings).
- *Where do you run things in parallel?* After unlock, `Promise.all` decrypts contacts, settings, history and the last fix at the same time.

---

## Other questions

- *Why apksigner instead of jarsigner?* jarsigner only makes v1 (JAR) signatures with SHA-1. Android 11+ targets require
  APK Signature Scheme v2+, which only apksigner produces, and zipalign must come before signing. (See BUILD.md.)
- *Why is the minimum Android 7.0?* cordova-android 15 sets minSdk 24; target is API 36 (Android 16).
- *How did you test?* Unit tests (`npx ng test --watch=false`) for the shake algorithm, validators and SOS message;
  an automated headless-browser run of the main flows; manual tests on a phone (see the final checklist in README).
