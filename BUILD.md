# Building the ShakeSafe APK

ShakeSafe is an Ionic Angular **web app** (`shakesafe-app/`) that Cordova wraps into an Android
APK (`shakesafe-cordova/`). The web build is copied into Cordova's `www/` folder, then Cordova
and Gradle package it with the native plugin code.

```
shakesafe-app/  --npm run build-->  dist/browser/  --copy contents-->  shakesafe-cordova/www/  --cordova build android-->  app-debug.apk
```

## Prerequisites (class "Cordova install" slides)

| Tool | Check | Notes |
|---|---|---|
| Node.js + npm | `node --version` | |
| Cordova CLI | `cordova --version` | `npm install -g cordova` |
| Ionic CLI | `ionic --version` | `npm install -g @ionic/cli` (only for `ionic serve`) |
| JDK 17 | `java --version` must say **17** | If not, in each new PowerShell window:<br>`$env:JAVA_HOME = "C:\Program Files\Microsoft\jdk-17.0.20.101-hotspot"`<br>`$env:PATH = "$env:JAVA_HOME\bin;$env:PATH"` |
| Gradle 8.14.2 | `gradle --version` | On this PC: `%USERPROFILE%\gradle\gradle-8.14.2\bin` (add to PATH, or let `build-apk.ps1` do it) |
| Android SDK | `adb --version` | SDK Platform 36 + Build-Tools 36; `ANDROID_HOME` = `%LOCALAPPDATA%\Android\Sdk` |
| SDK cmdline-tools | `sdkmanager --list_installed` | Android Studio → SDK Manager → SDK Tools → *Android SDK Command-line Tools*. Needed for `cordova requirements` to pass fully; the build works without it. |

## Quick way: one command

```powershell
cd shakesafe-app
npm run apk          # = powershell -ExecutionPolicy Bypass -File ../build-apk.ps1
```

`build-apk.ps1` does every manual step below, stops with a clear message if one fails, and
installs the APK with `adb install -r` if a phone with USB debugging is connected.

## Manual way (exactly the class "Rebuild APK" slides)

Run these in PowerShell from the `ShakeSafe` folder.

1. **Build the web app**
   ```powershell
   cd shakesafe-app
   npm run build
   ```
   Output: `shakesafe-app\dist\browser\` (this folder contains `index.html`).

2. **Delete the old contents of Cordova's www folder**
   ```powershell
   cd ..\shakesafe-cordova
   Remove-Item -Recurse -Force .\www\*
   ```

3. **Copy the CONTENTS of `dist\browser` into `www`** (not the `browser` folder itself, or the
   APK shows a blank screen because `www\index.html` would be missing)
   ```powershell
   Copy-Item -Recurse -Force ..\shakesafe-app\dist\browser\* .\www\
   ```

4. **Check the requirements**
   ```powershell
   cordova requirements
   ```

5. **Build**
   ```powershell
   cordova build android
   ```

6. **The APK** is at
   ```
   shakesafe-cordova\platforms\android\app\build\outputs\apk\debug\app-debug.apk
   ```
   Install it: `adb install -r platforms\android\app\build\outputs\apk\debug\app-debug.apk`
   (or copy it to the phone and open it).

## Full rebuild (delete `platforms`, re-add Android)

A normal rebuild (steps 1–5) is enough after changing web code or `config.xml`. Do the slides'
**full rebuild** when:

- a plugin was added/removed and the build or the app behaves strangely (plugin "undefined" on the phone),
- you upgraded cordova-android, or changed the package id in `config.xml`,
- Gradle fails with cache/"duplicate class"/manifest-merge errors that a normal build doesn't fix,
- `AndroidManifest.xml` doesn't contain a permission you added to `config.xml`.

```powershell
cd shakesafe-cordova
cordova platform rm android
Remove-Item -Recurse -Force .\platforms, .\plugins
cordova platform add android      # also restores every plugin listed in package.json
cordova build android
```

## After cloning the repo

`platforms/`, `plugins/`, `www/`, `node_modules/` and `dist/` are not in git. Restore them with:

```powershell
cd shakesafe-app;     npm install
cd ..\shakesafe-cordova; npm install; cordova prepare android
cd ..;                powershell -ExecutionPolicy Bypass -File .\build-apk.ps1
```

## Signed release APK

### Our method (current Android)

```powershell
powershell -ExecutionPolicy Bypass -File .\release-apk.ps1
```

The script:

1. Creates `shakesafe.keystore` with `keytool` (RSA 2048, validity 10000 days, alias `shakesafe`)
   if it doesn't exist. **You type the passwords**; they are never written to a file.
2. Rebuilds the web app and runs `cordova build android --release -- --packageType=apk`
   (cordova-android builds an `.aab` for release by default; we want an installable APK).
   **PowerShell gotcha:** typed directly in PowerShell, the bare `--` is swallowed (npm's
   `cordova.ps1` shim) and you silently get an `.aab`. Run it as
   `cmd /c "cordova build android --release -- --packageType=apk"` (the script does this).
3. `zipalign -v -p 4 app-release-unsigned.apk app-release-aligned.apk` (Build-Tools folder).
4. `apksigner sign --ks shakesafe.keystore --ks-key-alias shakesafe --out ShakeSafe-release.apk app-release-aligned.apk`
   (asks for the keystore password).
5. `apksigner verify --verbose ShakeSafe-release.apk`, then `adb install` if a phone is connected.

Output: `ShakeSafe\ShakeSafe-release.apk`.

> **Back up `shakesafe.keystore` and its password** (e.g. a USB drive / password manager).
> If you lose it you can never publish an update that installs over this app.
> It is in `.gitignore`: never commit it.

### The class slides' method (for reference)

```powershell
keytool -genkey -v -keystore shakesafe.keystore -alias shakesafe -keyalg RSA -keysize 2048 -validity 10000
cmd /c "cordova build android --release -- --packageType=apk"
jarsigner -verbose -sigalg SHA1withRSA -digestalg SHA1 -keystore shakesafe.keystore app-release-unsigned.apk shakesafe
zipalign -v 4 app-release-unsigned.apk ShakeSafe.apk
```

### Why we changed it

- `jarsigner` only produces the old **v1 (JAR) signature**. Android 7+ checks **APK Signature
  Scheme v2/v3**, and apps targeting Android 11+ (we target 16 / API 36) **must** have a v2+
  signature or the install fails ("INSTALL_PARSE_FAILED_NO_CERTIFICATES").
- **SHA-1** is broken as a signature digest; apksigner uses SHA-256.
- Order matters: v2+ signs the whole file, so **zipalign must run before apksigner**
  (in the slides zipalign runs after signing, which is only valid for v1).

## Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| Blank white screen in the APK | `www` contains a `browser\` folder instead of its contents; or `<base href="/">`. Debug with `chrome://inspect` on the PC (phone connected, USB debugging on) → inspect the WebView → Console. |
| A plugin is `undefined` on the phone | Code ran before `Platform.ready()`, or the plugin wasn't installed (`cordova plugin ls`), or you didn't rebuild. |
| `java` is not 17 | Run the two `$env:` lines above, or let `build-apk.ps1` set them. |
| `Could not find an installed version of Gradle` | Gradle 8.14.2 not on PATH (see table). |
| `INSTALL_FAILED_UPDATE_INCOMPATIBLE` | A ShakeSafe signed with a different key is installed: uninstall it first (`adb uninstall com.tolentino.shakesafe`). |
