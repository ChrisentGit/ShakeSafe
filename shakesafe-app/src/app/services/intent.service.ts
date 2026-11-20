/*
 * Class topic: INTENTS (implicit).
 *
 * An IMPLICIT intent says WHAT you want done ("send a text", "show this place
 * on a map") and lets Android pick the app that does it. In Cordova we create
 * one by handing a URL with a special scheme to Android:
 *   cordova.InAppBrowser.open(url, '_system')
 * '_system' means "don't open it inside ShakeSafe; let the OS handle it".
 * config.xml must also allow the scheme with <allow-intent href="sms:*" /> etc.
 *
 * Least privilege: we never send the SMS or place the call OURSELVES. We open
 * the SMS app / dialer pre-filled and the user taps Send / Call. So the app
 * does NOT need the dangerous SEND_SMS or CALL_PHONE permissions.
 *
 * No API keys: plain https://maps.google.com/?q= links and geo: URIs need no key.
 */
import { Injectable, inject } from '@angular/core';
import { LockService } from './lock.service';
import { PlatformService } from './platform.service';
import { LocationFix } from './location.service';
import { SmsSeparator } from './settings.service';
import { mapsLinkFor } from './sos-message';

@Injectable({ providedIn: 'root' })
export class IntentService {
  private readonly platform = inject(PlatformService);
  private readonly lock = inject(LockService);

  /* ---------- URL builders (pure, every part encodeURIComponent'ed) ---------- */

  mapsLink(fix: Pick<LocationFix, 'lat' | 'lng'>): string {
    return mapsLinkFor(fix);
  }

  smsUrl(numbers: string[], message: string, separator: SmsSeparator): string {
    const to = numbers.map((n) => encodeURIComponent(n)).join(separator);
    return `sms:${to}?body=${encodeURIComponent(message)}`;
  }

  telUrl(number: string): string {
    return `tel:${encodeURIComponent(number)}`;
  }

  geoUrl(fix: Pick<LocationFix, 'lat' | 'lng'>): string {
    // lat/lng come from toFixed() (digits, '.', '-') so they are URL-safe as is;
    // the label is text, so it is encoded.
    const ll = `${fix.lat.toFixed(6)},${fix.lng.toFixed(6)}`;
    return `geo:${ll}?q=${ll}(${encodeURIComponent('My location')})`;
  }

  /* ---------- actions ---------- */

  /** Android: Intent.ACTION_SENDTO with an sms: URI → SMS app opens pre-filled. */
  openSms(numbers: string[], message: string, separator: SmsSeparator): Promise<void> {
    return this.openExternal(this.smsUrl(numbers, message, separator));
  }

  /** Android: Intent.ACTION_DIAL → dialer opens with the number; user taps Call. */
  call(number: string): Promise<void> {
    return this.openExternal(this.telUrl(number));
  }

  /** Android: Intent.ACTION_VIEW with a geo: URI → Maps app drops a pin. */
  openMaps(fix: Pick<LocationFix, 'lat' | 'lng'>): Promise<void> {
    if (!this.platform.isCordova()) {
      // Desktop browsers don't understand geo:, use the web link instead.
      return this.openExternal(this.mapsLink(fix));
    }
    return this.openExternal(this.geoUrl(fix));
  }

  /**
   * Android: Intent.ACTION_SEND wrapped in a chooser → Messenger, Viber,
   * Telegram, Gmail... (like the "share a photo" intent example in the slides).
   * Resolves true if the user picked an app.
   */
  async share(message: string): Promise<boolean> {
    await this.platform.ready();
    const plugin = window.plugins?.socialsharing;
    if (this.platform.isCordova() && plugin) {
      this.lock.expectExternal();
      return new Promise<boolean>((resolve, reject) => {
        plugin.shareWithOptions(
          { message, subject: 'ShakeSafe SOS', chooserTitle: 'Send SOS with…' },
          (result) => resolve(result.completed),
          (msg) => reject(new Error(msg)),
        );
      });
    }
    // Browser fallbacks: Web Share API, then the clipboard.
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'ShakeSafe SOS', text: message });
        return true;
      } catch {
        return false;
      }
    }
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(message);
      return true;
    }
    return false;
  }

  /** Opens this app's page in Android Settings (to re-enable a denied permission). */
  async openAppSettings(): Promise<boolean> {
    return this.openNativeSettings('application_details');
  }

  async openNativeSettings(setting: string): Promise<boolean> {
    await this.platform.ready();
    const plugin = window.cordova?.plugins?.settings;
    if (!plugin) return false;
    this.lock.expectExternal();
    return new Promise<boolean>((resolve) => plugin.open(setting, () => resolve(true), () => resolve(false)));
  }

  /** Hands a URL to Android (implicit intent) or to the browser. */
  async openExternal(url: string): Promise<void> {
    // Only schemes we deliberately support (matches <allow-intent> in config.xml).
    if (!/^(sms:|tel:|geo:|https:)/.test(url)) {
      throw new Error('Blocked URL scheme');
    }
    await this.platform.ready();
    const iab = window.cordova?.InAppBrowser;
    if (this.platform.isCordova() && iab) {
      this.lock.expectExternal();
      iab.open(url, '_system');
      return;
    }
    // Browser fallback (ionic serve).
    if (url.startsWith('https:')) {
      window.open(url, '_blank', 'noopener');
    } else {
      window.location.href = url;
    }
  }
}
