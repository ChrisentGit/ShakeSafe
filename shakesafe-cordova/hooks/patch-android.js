/*
 * Cordova hook (after_prepare) - Android fixes that config.xml alone can't do,
 * because they touch things plugins add during `prepare`.
 *
 * 1. Android 14+ (API 34): every foreground service MUST declare a
 *    foregroundServiceType, or startForeground() throws. The background-mode
 *    plugin's <service> has none, and config.xml <edit-config> runs before the
 *    plugin adds it, so we add android:foregroundServiceType="specialUse" here
 *    (the matching FOREGROUND_SERVICE_SPECIAL_USE permission and the subtype
 *    <property> come from config.xml).
 *
 * 2. Android 12+: the OS may refuse to start a foreground service while the
 *    app is going to the background (ForegroundServiceStartNotAllowedException).
 *    The plugin doesn't catch it, which would crash ShakeSafe, so we wrap the
 *    call in try/catch: the app keeps working, only background listening is lost.
 *
 * 3. Least privilege: cordova-plugin-x-socialsharing declares
 *    WRITE_EXTERNAL_STORAGE (for sharing files/images). ShakeSafe only shares
 *    text, so we remove it.
 */
const fs = require('fs');
const path = require('path');

const SERVICE = 'de.appplant.cordova.plugin.background.ForegroundService';

function patchManifest(root) {
  const file = path.join(root, 'platforms/android/app/src/main/AndroidManifest.xml');
  if (!fs.existsSync(file)) return console.log('[shakesafe] AndroidManifest.xml not found, skipping');
  let xml = fs.readFileSync(file, 'utf8');
  const before = xml;

  // 1. foregroundServiceType on the background-mode service
  const serviceTag = new RegExp(`<service([^>]*?)android:name="${SERVICE.replace(/\./g, '\\.')}"([^>]*?)(/?)>`);
  xml = xml.replace(serviceTag, (match, a, b, selfClose) => {
    if (match.includes('foregroundServiceType')) return match;
    return `<service${a}android:name="${SERVICE}"${b} android:exported="false" android:foregroundServiceType="specialUse"${selfClose}>`;
  });

  // 3. drop the storage permission added by the sharing plugin
  xml = xml.replace(/\s*<uses-permission android:name="android\.permission\.WRITE_EXTERNAL_STORAGE"\s*\/>/g, '');

  if (xml !== before) {
    fs.writeFileSync(file, xml);
    console.log('[shakesafe] AndroidManifest.xml: foregroundServiceType=specialUse added, WRITE_EXTERNAL_STORAGE removed');
  }
}

function patchForegroundService(root) {
  const file = path.join(
    root,
    'platforms/android/app/src/main/java/de/appplant/cordova/plugin/background/ForegroundService.java',
  );
  if (!fs.existsSync(file)) return console.log('[shakesafe] ForegroundService.java not found, skipping');
  let src = fs.readFileSync(file, 'utf8');
  if (src.includes('SHAKESAFE_PATCHED')) return;
  const target = 'startForeground(NOTIFICATION_ID, makeNotification());';
  if (!src.includes(target)) return console.warn('[shakesafe] startForeground() call not found, not patched');
  src = src.replace(
    target,
    [
      '// SHAKESAFE_PATCHED: do not crash if Android refuses the foreground service',
      '            try {',
      '                ' + target,
      '            } catch (Exception e) {',
      '                android.util.Log.w("ShakeSafe", "Foreground service refused: " + e);',
      '                stopSelf();',
      '                return;',
      '            }',
    ].join('\n'),
  );
  fs.writeFileSync(file, src);
  console.log('[shakesafe] ForegroundService.startForeground() wrapped in try/catch');
}

module.exports = function (context) {
  if (!context.opts.platforms || !context.opts.platforms.some((p) => p.includes('android'))) return;
  const root = context.opts.projectRoot;
  patchManifest(root);
  patchForegroundService(root);
};
