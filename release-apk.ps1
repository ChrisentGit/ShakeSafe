<#
  ShakeSafe - signed RELEASE APK (class "Publish APK" slides, updated for current Android).

    1) keytool    : create shakesafe.keystore (RSA 2048, 10000 days, alias shakesafe) if missing
    2) cordova build android --release -- --packageType=apk
    3) zipalign -v -p 4   (BEFORE signing - required for APK Signature Scheme v2+)
    4) apksigner sign     (v2/v3 signatures; jarsigner + SHA1 from the slides is rejected by modern Android)
    5) apksigner verify --verbose, then adb install if a phone is connected

  PASSWORDS: keytool and apksigner ask for them in this terminal. They are never
  written to a file, and shakesafe.keystore is in .gitignore. BACK UP the keystore.

  Run:  powershell -ExecutionPolicy Bypass -File .\release-apk.ps1
#>

$ErrorActionPreference = 'Continue'
$Root     = $PSScriptRoot
$Cordova  = Join-Path $Root 'shakesafe-cordova'
$Keystore = Join-Path $Root 'shakesafe.keystore'
$Alias    = 'shakesafe'
$OutApk   = Join-Path $Root 'ShakeSafe-release.apk'
$ApkDir   = Join-Path $Cordova 'platforms\android\app\build\outputs\apk\release'
$Unsigned = Join-Path $ApkDir 'app-release-unsigned.apk'
$Aligned  = Join-Path $ApkDir 'app-release-aligned.apk'

function Stop-Release([string]$Message) {
  Write-Host ""
  Write-Host "RELEASE FAILED: $Message" -ForegroundColor Red
  Pop-Location -ErrorAction SilentlyContinue
  exit 1
}

# 0) Toolchain + fresh web build copied into www (shared with the debug script)
& (Join-Path $Root 'build-apk.ps1') -WebOnly
if ($LASTEXITCODE -ne 0) { Stop-Release 'web build failed.' }

$buildTools = Get-ChildItem (Join-Path $env:ANDROID_HOME 'build-tools') -Directory |
  Sort-Object { [version]($_.Name -replace '[^0-9.]', '') } -Descending | Select-Object -First 1
if (-not $buildTools) { Stop-Release 'No Android build-tools found.' }
$Zipalign  = Join-Path $buildTools.FullName 'zipalign.exe'
$Apksigner = Join-Path $buildTools.FullName 'apksigner.bat'
Write-Host "Build-tools: $($buildTools.FullName)"

# 1) Keystore
Write-Host ""
Write-Host "[1] Keystore" -ForegroundColor Cyan
if (Test-Path $Keystore) {
  Write-Host "  Using existing $Keystore"
} else {
  Write-Host "  Creating $Keystore - type a strong password and your details when asked."
  keytool -genkeypair -v -keystore "$Keystore" -alias $Alias -keyalg RSA -keysize 2048 -validity 10000
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path $Keystore)) { Stop-Release 'keytool failed.' }
  Write-Host "  BACK UP shakesafe.keystore AND ITS PASSWORD NOW (USB drive / password manager)." -ForegroundColor Yellow
  Write-Host "  Without it you can never ship an update that installs over this app." -ForegroundColor Yellow
}

# 2) Release build (APK, not the default .aab)
Write-Host ""
Write-Host "[2] cordova build android --release -- --packageType=apk" -ForegroundColor Cyan
Push-Location $Cordova
# Through cmd: in PowerShell `cordova` is npm's cordova.ps1 shim, and PowerShell would
# swallow the bare `--`, so --packageType=apk would never reach Gradle (you'd get an .aab).
cmd /c "cordova build android --release -- --packageType=apk"
if ($LASTEXITCODE -ne 0) { Stop-Release 'cordova release build failed.' }
Pop-Location
if (-not (Test-Path $Unsigned)) { Stop-Release "Unsigned APK not found at $Unsigned" }

# 3) zipalign (must happen BEFORE apksigner)
Write-Host ""
Write-Host "[3] zipalign" -ForegroundColor Cyan
if (Test-Path $Aligned) { Remove-Item $Aligned -Force }
& $Zipalign -p 4 "$Unsigned" "$Aligned"
if ($LASTEXITCODE -ne 0) { Stop-Release 'zipalign failed.' }
& $Zipalign -c -v 4 "$Aligned" | Select-Object -Last 1

# 4) apksigner sign (asks for the keystore password)
Write-Host ""
Write-Host "[4] apksigner sign - enter the keystore password when asked" -ForegroundColor Cyan
if (Test-Path $OutApk) { Remove-Item $OutApk -Force }
& $Apksigner sign --ks "$Keystore" --ks-key-alias $Alias --out "$OutApk" "$Aligned"
if ($LASTEXITCODE -ne 0 -or -not (Test-Path $OutApk)) { Stop-Release 'apksigner sign failed (wrong password?).' }

# 5) Verify + install
Write-Host ""
Write-Host "[5] apksigner verify --verbose" -ForegroundColor Cyan
& $Apksigner verify --verbose "$OutApk"
if ($LASTEXITCODE -ne 0) { Stop-Release 'Signature verification failed.' }

Write-Host ""
Write-Host "Signed release APK: $OutApk" -ForegroundColor Green
$devices = adb devices | Select-String -Pattern "`tdevice$"
if ($devices) {
  Write-Host "Phone connected - installing..."
  adb install -r "$OutApk"
  if ($LASTEXITCODE -ne 0) {
    Write-Host "Install failed. If the DEBUG build is installed, uninstall it first (different signing key):" -ForegroundColor Yellow
    Write-Host "  adb uninstall com.tolentino.shakesafe"
  }
}
exit 0
