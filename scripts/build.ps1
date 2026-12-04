$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot "windows-env.ps1")
Initialize-WindowsBuildEnvironment

Set-Location $projectRoot
npm ci --no-audit --no-fund
npm run prepare:media

$updaterConfig = $null
try {
  if ($env:LATTICE_UPDATE_ENDPOINT -and $env:LATTICE_UPDATER_PUBLIC_KEY) {
    $updaterConfig = Join-Path $env:TEMP ("lattice-updater-" + [guid]::NewGuid().ToString("N") + ".json")
    node scripts/prepare-updater-config.mjs $updaterConfig
    if ($LASTEXITCODE -ne 0) {
      throw "Unable to generate signed updater configuration."
    }
    npx tauri build --config $updaterConfig
  } else {
    npx tauri build
  }
} finally {
  if ($updaterConfig -and (Test-Path -LiteralPath $updaterConfig)) {
    Remove-Item -LiteralPath $updaterConfig -Force
  }
}
