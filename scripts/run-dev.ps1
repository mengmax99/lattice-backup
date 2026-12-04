$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot "windows-env.ps1")
Initialize-WindowsBuildEnvironment

Set-Location $projectRoot
if (-not (Test-Path (Join-Path $projectRoot "node_modules"))) {
    npm ci --no-audit --no-fund
}
npm run prepare:media
npm run app
