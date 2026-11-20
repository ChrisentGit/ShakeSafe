# ShakeSafe — Security

ShakeSafe has **no backend and makes no network requests**. Its attack surface is the phone itself:
the WebView, local storage, the links (intents) it hands to other apps, and the APK.

## Assets

- Emergency contacts (names, mobile numbers)
- Custom SOS message
- Last known location and SOS history (where/when you had an emergency)
- The ability to raise an SOS reliably

## Threats and mitigations

| # | Threat | Mitigation | Where |
|---|---|---|---|
| 1 | Someone with the phone + USB debugging, a backup, or a rooted phone reads `localStorage` | Sensitive data is stored only as **AES-GCM-256 ciphertext** with a fresh random 12-byte IV per save | `secure-storage.service.ts`, `crypto.service.ts` |
| 2 | PIN stolen from storage | The PIN is **never stored**. Only salt + iteration count + an encrypted verifier | `secure-storage.service.ts` |
| 3 | Offline PIN guessing against the stored verifier | **PBKDF2-SHA-256, 210,000 iterations**, random 16-byte salt makes each guess slow. (A 4–6 digit PIN is still a small keyspace; see "Limits".) | `crypto.service.ts` |
| 4 | Online PIN guessing in the app | **5 wrong PINs → 30 s lockout**, doubling per further failure, persisted across restarts | `lock.service.ts` |
| 5 | Shoulder-surfing / someone picking up an unlocked phone | **Auto-lock** after inactivity (1–10 min) and when the app goes to the background; recents screen shows the PIN page | `lock.service.ts` |
| 6 | Key extraction from JavaScript | The CryptoKey is **non-extractable** and kept only in memory | `crypto.service.ts` |
| 7 | XSS via contact name or message | **Validation** (names: letters, space, `. ' -`; PH mobile format; message ≤160 chars, control chars stripped) + **Angular interpolation only** (no `innerHTML`, no `bypassSecurityTrust*`) | `validators.ts`, templates |
| 8 | Injected / remote scripts in the WebView | **Content-Security-Policy**: `script-src 'self'`, `connect-src 'self'`, `object-src 'none'`, no `unsafe-eval` | `src/index.html` |
| 9 | Message text altering the SMS/Maps URL | Every URL part is `encodeURIComponent`-ed; only `sms:`, `tel:`, `geo:`, `https:` may leave the app | `intent.service.ts`, `config.xml` |
| 10 | The app being abused to open other content | `<allow-navigation>` limited to `https://localhost/*`, `<access>` limited to the app; `<allow-intent>` limited to sms/tel/geo/mailto/https | `config.xml` |
| 11 | Over-privileged app (silent SMS/calls, contact harvesting) | **Least privilege**: no SEND_SMS, CALL_PHONE, READ_CONTACTS, CAMERA, background location | `config.xml` |
| 12 | Leaked API keys | **No keys or secrets** in the code; plain Maps links and `geo:` need none | whole repo |
| 13 | Tampered prefs in `localStorage` | Every preference is whitelisted on load; decrypted contacts are re-validated | `settings.service.ts`, `contacts.service.ts` |
| 14 | Signing key leak / malicious update | Keystore never committed (`.gitignore`), passwords typed at run time only, APK signed with v2/v3 (apksigner) | `release-apk.ps1` |
| 15 | PIN needed during an emergency | SOS screen is not PIN-guarded; key stays in memory while locked so shake detection keeps working | `app.routes.ts`, `lock.service.ts` |

## Known limits (honest list)

- A 4–6 digit PIN has at most 1,000,000 combinations. PBKDF2 slows offline guessing but a determined attacker with
  the storage dump and a fast GPU could still brute-force it. A longer passcode or Android Keystore-backed key
  would be stronger (out of scope for the class).
- While the app is running and locked, the key is in memory (deliberate trade-off so SOS works without a PIN).
- `localStorage` prefs (sensitivity, countdown, toggles) and the lockout counter are not encrypted (they reveal nothing personal).
- Some plugins add their own normal permissions (e.g. RECEIVE_BOOT_COMPLETED from the notification plugin).
- `INTERNET` is declared by Cordova by default even though ShakeSafe makes no requests.

## How to test it

### 1. Storage (chrome://inspect)
1. Phone connected with USB debugging; open ShakeSafe (debug APK).
2. On the PC open `chrome://inspect` → under the phone, **inspect** the ShakeSafe WebView.
3. **Application → Local Storage → https://localhost**: `ss.enc.contacts`, `ss.enc.message`, `ss.enc.history`,
   `ss.enc.lastLocation` must only contain `{"iv":"…","ct":"…"}`; `ss.vault` must not contain your PIN.

### 2. Input / XSS
- Add a contact named `<script>alert(1)</script>` → rejected with "Use letters, spaces and . ' - only."
- Console: `document.body.appendChild(Object.assign(document.createElement('script'), {textContent: 'alert(1)'}))`
  → blocked by the CSP (console shows a CSP violation).

### 3. OWASP ZAP / Burp Suite (as in the slides)
There is no server to scan, so the useful checks are:
- **Proxy the phone** through ZAP/Burp (Wi-Fi proxy + install the proxy's CA as a user certificate) and use the
  app: you should see **no traffic from ShakeSafe** (only the Maps/other apps you open). This confirms "no data leaves the phone".
- **Static/passive scan of the WebView content**: serve the build (`npx http-server shakesafe-app/dist/browser`) and run
  ZAP's passive scan / spider against it to check headers, CSP and for inline scripts.
- **Navigation allow-list**: in the `chrome://inspect` console run `location.href = 'https://example.com'`.
  The ShakeSafe WebView must stay on the app (Cordova hands the link to the system browser instead,
  because only `https://localhost/*` is in `<allow-navigation>`).
- **APK**: `apksigner verify --verbose ShakeSafe-release.apk` shows v2/v3 signatures; MobSF (optional) can statically
  scan the APK for permissions and hardcoded secrets.

### 4. Lockout
Enter 5 wrong PINs → "Locked for 30 seconds"; one more wrong PIN after it ends → 60 seconds.
