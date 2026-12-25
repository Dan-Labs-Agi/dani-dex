[CmdletBinding()]
param(
  [string]$OutputDirectory = "artifacts"
)

$ErrorActionPreference = "Stop"

$repositoryRoot = Split-Path -Parent $PSScriptRoot
Set-Location $repositoryRoot

if (-not (Get-Command bun -ErrorAction SilentlyContinue)) {
  throw "Bun is required. Install the version in .nvmrc / package.json, then run this script again."
}

# Build under whichever Expo account is logged in (bunx eas-cli login). app.config.js ignores the
# owner/project id pinned in app.json when this is set.
$env:EXPO_PERSONAL_BUILD = "1"

# EAS refuses to build without a lockfile, and none is committed. Generate one if it is missing.
if (-not ((Test-Path "bun.lock") -or (Test-Path "bun.lockb"))) {
  Write-Host "No lockfile found; running bun install to create one..."
  & bun install
  if ($LASTEXITCODE -ne 0) { throw "bun install failed." }
}

$revision = (& git rev-parse --short HEAD 2>$null).Trim()
if (-not $revision) { $revision = "working tree" }
$dirty = (& git status --porcelain 2>$null)
if ($dirty) {
  Write-Warning "The APK will include uncommitted changes in addition to $revision."
}

$destination = if ([System.IO.Path]::IsPathRooted($OutputDirectory)) {
  $OutputDirectory
} else {
  Join-Path $repositoryRoot $OutputDirectory
}
New-Item -ItemType Directory -Force -Path $destination | Out-Null
$stderr = Join-Path ([System.IO.Path]::GetTempPath()) "dani-eas-build-$PID.log"

try {
  Push-Location (Join-Path $repositoryRoot "apps/mobile")
  try {
    $previousPreference = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
      & bunx eas-cli@latest whoami
      $whoamiExit = $LASTEXITCODE
    } finally {
      $ErrorActionPreference = $previousPreference
    }
    if ($whoamiExit -ne 0) {
      throw "Sign in first with: bunx eas-cli@latest login (or set EXPO_TOKEN for CI)."
    }

    # First run for this account: create an EAS project and remember its id locally.
    $idFile = Join-Path (Get-Location) ".eas-project-id"
    if (-not (Test-Path $idFile)) {
      Write-Host "Creating an EAS project for your account..."
      $ErrorActionPreference = "Continue"
      try {
        # With a dynamic config EAS creates the project but cannot write the id; it prints it instead.
        $initOutput = (& bunx eas-cli@latest init --non-interactive --force 2>&1 | ForEach-Object { "$_" } | Out-String)
      } finally {
        $ErrorActionPreference = "Stop"
      }
      Write-Host $initOutput
      $match = [regex]::Match($initOutput, '"projectId"\s*:\s*"([0-9a-fA-F-]{36})"')
      if (-not $match.Success) { throw "Could not create an EAS project. Run 'bunx eas-cli@latest init' in apps/mobile." }
      $created = $match.Groups[1].Value
      Set-Content -Path $idFile -Value $created -NoNewline
    }

    # EAS Build evaluates app.config.js on its own servers, so the personal project id must travel
    # in eas.json's env. Patched only for this run; the original file is restored afterwards.
    $easJson = Join-Path (Get-Location) "eas.json"
    $easOriginal = [System.IO.File]::ReadAllText($easJson)
    $easConfig = $easOriginal | ConvertFrom-Json
    $easConfig.build.preview.env | Add-Member -NotePropertyName EXPO_PERSONAL_BUILD -NotePropertyValue "1" -Force
    $easConfig.build.preview.env | Add-Member -NotePropertyName EXPO_EAS_PROJECT_ID -NotePropertyValue ((Get-Content -Raw $idFile).Trim()) -Force
    # The free worker runs out of memory while compiling native code (Gradle daemon gets killed),
    # so keep Gradle from running many heavy native compiles at once.
    $easConfig.build.preview.env | Add-Member -NotePropertyName GRADLE_OPTS -NotePropertyValue "-Dorg.gradle.workers.max=3 -Dorg.gradle.parallel=true -Dorg.gradle.jvmargs=-Xmx4g" -Force
    [System.IO.File]::WriteAllText($easJson, ($easConfig | ConvertTo-Json -Depth 20))

    Write-Host "Starting the EAS preview APK build from $revision..."
    # Windows PowerShell 5.1 turns any native stderr output (e.g. bunx's
    # "Resolving dependencies") into a terminating error under "Stop".
    $previousPreference = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
      $json = (& bunx eas-cli@latest build --platform android --profile preview --non-interactive --wait --json 2>$stderr | Where-Object { $_ -is [string] } | Out-String)
      $buildExit = $LASTEXITCODE
    } finally {
      $ErrorActionPreference = $previousPreference
      [System.IO.File]::WriteAllText($easJson, $easOriginal)
    }
    if ($buildExit -ne 0) {
      if (Test-Path $stderr) { Get-Content $stderr | Write-Host }
      throw "EAS did not finish the Android build."
    }
  } finally {
    Pop-Location
  }

  try {
    $build = @($json | ConvertFrom-Json)[0]
    $url = $build.artifacts.buildUrl
  } catch {
    throw "EAS returned an unexpected build response: $json"
  }
  if (-not $url) { throw "EAS completed without an APK download URL." }

  $apk = Join-Path $destination "dani-dex-$revision.apk"
  Write-Host "Downloading APK..."
  Invoke-WebRequest -Uri $url -OutFile $apk
  Write-Host "APK ready: $apk"
} finally {
  Remove-Item -LiteralPath $stderr -Force -ErrorAction SilentlyContinue
  Remove-Item Env:EXPO_PERSONAL_BUILD -ErrorAction SilentlyContinue
}
