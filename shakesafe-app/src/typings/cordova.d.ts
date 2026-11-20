/*
 * Type declarations for the Cordova globals and plugins ShakeSafe uses.
 *
 * Cordova plugins attach themselves to `window`, `navigator` and
 * `window.cordova.plugins` at runtime (after 'deviceready'). TypeScript cannot
 * know that, so we describe the parts we use here instead of using `any`.
 * Everything is optional (`?`) because in `ionic serve` (plain browser) none of
 * it exists, and the compiler then forces us to write a browser fallback.
 */

/* ---------- cordova-plugin-device-motion (accelerometer) ---------- */
interface CordovaAcceleration {
  x: number;
  y: number;
  z: number;
  timestamp: number;
}

interface CordovaAccelerometerOptions {
  /** How often (ms) the plugin delivers a reading. */
  frequency?: number;
}

interface CordovaAccelerometer {
  getCurrentAcceleration(
    success: (acceleration: CordovaAcceleration) => void,
    error: (err?: unknown) => void,
  ): void;
  watchAcceleration(
    success: (acceleration: CordovaAcceleration) => void,
    error: (err?: unknown) => void,
    options?: CordovaAccelerometerOptions,
  ): string;
  clearWatch(watchId: string): void;
}

/* ---------- cordova-plugin-android-permissions ---------- */
interface CordovaPermissionStatus {
  hasPermission: boolean;
}

interface CordovaPermissionsPlugin {
  checkPermission(
    permission: string,
    success: (status: CordovaPermissionStatus) => void,
    error: (err?: unknown) => void,
  ): void;
  requestPermission(
    permission: string,
    success: (status: CordovaPermissionStatus) => void,
    error: (err?: unknown) => void,
  ): void;
  requestPermissions(
    permissions: string[],
    success: (status: CordovaPermissionStatus) => void,
    error: (err?: unknown) => void,
  ): void;
}

/* ---------- @red-mobile/cordova-plugin-background-mode ---------- */
interface BackgroundModeSettings {
  title?: string;
  text?: string;
  subText?: string;
  icon?: string;
  color?: string;
  resume?: boolean;
  hidden?: boolean;
  bigText?: boolean;
  silent?: boolean;
  showWhen?: boolean;
  visibility?: 'public' | 'private' | 'secret';
  channelName?: string;
  channelDescription?: string;
  allowClose?: boolean;
}

type BackgroundModeEvent = 'enable' | 'disable' | 'activate' | 'deactivate' | 'failure';

interface BackgroundModePlugin {
  enable(): void;
  disable(): void;
  isEnabled(): boolean;
  isActive(): boolean;
  setDefaults(settings: BackgroundModeSettings): void;
  configure(settings: BackgroundModeSettings): void;
  on(event: BackgroundModeEvent, callback: (...args: unknown[]) => void): void;
  un(event: BackgroundModeEvent, callback: (...args: unknown[]) => void): void;
  moveToForeground(): void;
  wakeUp(): void;
  unlock(): void;
  disableWebViewOptimizations(): void;
  disableBatteryOptimizations(): void;
  openBatteryOptimizationsSettings(): void;
  isIgnoringBatteryOptimizations(callback: (ignoring: boolean) => void): void;
  openAppStartSettings(options?: boolean | { title?: string; text?: string }): void;
  requestForegroundPermission(): void;
}

/* ---------- cordova-plugin-local-notification ---------- */
interface LocalNotificationOptions {
  id: number;
  title: string;
  text: string;
  foreground?: boolean;
  launch?: boolean;
  androidChannelId?: string;
  androidChannelName?: string;
  androidChannelDescription?: string;
  androidChannelImportance?: string;
  androidChannelEnableVibration?: boolean;
  androidWakeUpScreen?: boolean;
  androidLockscreen?: boolean;
  androidSmallIcon?: string;
  color?: string;
}

interface LocalNotificationPlugin {
  schedule(options: LocalNotificationOptions, callback?: () => void): void;
  cancel(id: number, callback?: () => void): void;
  hasPermission(callback: (granted: boolean) => void): void;
  requestPermission(callback: (granted: boolean) => void): void;
  on(event: string, callback: (...args: unknown[]) => void): void;
}

/* ---------- cordova-open-native-settings ---------- */
interface NativeSettingsPlugin {
  open(
    setting: string | [string, boolean],
    success: () => void,
    error: (err?: unknown) => void,
  ): void;
}

/* ---------- cordova-plugin-inappbrowser ---------- */
interface InAppBrowserPlugin {
  /** target '_system' hands the URL to Android (an implicit intent). */
  open(url: string, target: '_system' | '_blank' | '_self', options?: string): unknown;
}

/* ---------- cordova itself ---------- */
interface CordovaPlugins {
  permissions?: CordovaPermissionsPlugin;
  backgroundMode?: BackgroundModePlugin;
  notification?: { local?: LocalNotificationPlugin };
  settings?: NativeSettingsPlugin;
}

interface CordovaGlobal {
  platformId: string;
  version: string;
  plugins?: CordovaPlugins;
  InAppBrowser?: InAppBrowserPlugin;
}

/* ---------- cordova-plugin-x-socialsharing ---------- */
interface SocialSharingOptions {
  message?: string;
  subject?: string;
  url?: string;
  chooserTitle?: string;
}

interface SocialSharingPlugin {
  shareWithOptions(
    options: SocialSharingOptions,
    success: (result: { completed: boolean; app?: string }) => void,
    error: (message: string) => void,
  ): void;
}

/* ---------- cordova-plugin-device ---------- */
interface CordovaDevice {
  cordova: string;
  model: string;
  platform: string;
  uuid: string;
  version: string;
  manufacturer: string;
  isVirtual: boolean;
}

interface Window {
  cordova?: CordovaGlobal;
  plugins?: { socialsharing?: SocialSharingPlugin };
  device?: CordovaDevice;
}

interface Navigator {
  accelerometer?: CordovaAccelerometer;
}
