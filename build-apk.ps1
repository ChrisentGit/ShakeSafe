<#
  ShakeSafe - one-command rebuild of the DEBUG APK.
  Automates the class "Rebuild APK" steps:
    a) make sure Java 17 / Gradle / Android SDK are on PATH (this window only)
    b) npm run build                (Angular -> shakesafe-app/dist/browser)
    c) empty shakesafe-cordova/www and copy the CONTENTS of dist/browser into it
    d) cordova build android
    e) print the APK path and install it with adb if a phone is connected

  Run from anywhere:   powershell -ExecutionPolicy Bypass -File .\build-apk.ps1
  or from the app:     cd shakesafe-app; npm run apk

  -WebOnly : stop after step c (used by release-apk.ps1).
#>
param([switch]$WebOnly)

# ---- Paths for THIS PC (edit if yours differ) ---------------------------------
$JdkPath    = 'C:\Program Files\Microsoft\jdk-17.0.20.101-hotspot'
$GradleHome = Join-Path $env:USERPROFILE 'gradle\gradle-8.14.2'
$AndroidSdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
# -------------------------------------------------------------------------------

$ErrorActionPreference = 'Continue'
$Root    = $PSScriptRoot
$App     = Join-Path $Root 'shakesafe-app'
$Cordova = Join-Path $Root 'shakesafe-cordova'
$Dist    = Join-Path $App 'dist\browser'
$Www     = Join-Path $Cordova 'www'
$Apk     = Join-Path $Cordova 'platforms\android\app\build\outputs\apk\debug\app-debug.apk'

function Write-Step([string]$Id, [string]$Message) {
  Write-Host ""
  Write-Host "[$Id] $Message" -ForegroundColor Cyan
}

function Stop-Build([string]$Message) {
  Write-Host ""
  Write-Host "BUILD FAILED: $Message" -ForegroundColor Red
  Pop-Location -ErrorAction SilentlyContinue
  exit 1
}

# a) Toolchain ------------------------------------------------------------------
Write-Step 'a' 'Checking Java 17, Gradle and the Android SDK'
$javaVersion = cmd /c "java -version 2>&1" | Select-Object -First 1
if ("$javaVersion" -notmatch '"17\.') {
  if (-not (Test-Path (Join-Path $JdkPath 'bin\java.exe'))) {
    Stop-Build "java is '$javaVersion', not 17, and no JDK 17 at $JdkPath. Edit `$JdkPath at the top of this script."
  }
  # Same two lines as the class slides, for this window only:
  $env:JAVA_HOME = $JdkPath
  $env:PATH = "$JdkPath\bin;$env:PATH"
  $javaVersion = cmd /c "java -version 2>&1" | Select-Object -First 1
}
Write-Host "  Java:   $javaVersion"

if (-not (Get-Command gradle -ErrorAction SilentlyContinue)) {
  if (-not (Test-Path (Join-Path $GradleHome 'bin\gradle.bat'))) {
    Stop-Build "Gradle not found on PATH or at $GradleHome. Install Gradle 8.14.2 (see BUILD.md)."
  }
  $env:PATH = "$GradleHome\bin;$env:PATH"
}
Write-Host "  Gradle: $((Get-Command gradle).Source)"

if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = $AndroidSdk }
if (-not (Test-Path $env:ANDROID_HOME)) { Stop-Build "Android SDK not found at $env:ANDROID_HOME." }
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:PATH = "$env:ANDROID_HOME\platform-tools;$env:PATH"
Write-Host "  SDK:    $env:ANDROID_HOME"

# b) Angular build ---------------------------------------------------------------
Write-Step 'b' 'npm run build (shakesafe-app)'
Push-Location $App
npm run build
if ($LASTEXITCODE -ne 0) { Stop-Build 'npm run build failed (see the Angular errors above).' }
Pop-Location
if (-not (Test-Path (Join-Path $Dist 'index.html'))) { Stop-Build "No index.html in $Dist." }

# c) Copy into Cordova's www -------------------------------------------------------
Write-Step 'c' "Copying the CONTENTS of dist\browser into shakesafe-cordova\www"
if (Test-Path $Www) {
  Get-ChildItem -Path $Www -Force | Remove-Item -Recurse -Force
} else {
  New-Item -ItemType Directory -Path $Www | Out-Null
}
Copy-Item -Path (Join-Path $Dist '*') -Destination $Www -Recurse -Force
if (-not (Test-Path (Join-Path $Www 'index.html'))) { Stop-Build 'Copy failed: www\index.html missing.' }
Write-Host "  $((Get-ChildItem $Www -Recurse -File).Count) files copied."
if ($WebOnly) { exit 0 }

# d) Cordova build ------------------------------------------------------------------
Write-Step 'd' 'cordova build android'
Push-Location $Cordova
cordova build android
if ($LASTEXITCODE -ne 0) { Stop-Build 'cordova build android failed (see the Gradle errors above).' }
Pop-Location
if (-not (Test-Path $Apk)) { Stop-Build "APK not found at $Apk." }

# e) APK + install ------------------------------------------------------------------
Write-Step 'e' 'Done'
Write-Host "  APK: $Apk" -ForegroundColor Green
$devices = adb devices | Select-String -Pattern "`tdevice$"
if ($devices) {
  Write-Host "  Phone connected - installing (adb install -r)..."
  adb install -r "$Apk"
  if ($LASTEXITCODE -ne 0) { Stop-Build 'adb install failed. Uninstall any differently-signed ShakeSafe first.' }
  Write-Host "  Installed. Open ShakeSafe on your phone." -ForegroundColor Green
} else {
  Write-Host "  No phone detected by adb (USB debugging on? cable OK?). Copy the APK to the phone manually."
}
exit 0
