function Initialize-WindowsBuildEnvironment {
    if ($env:LATTICE_CARGO_BIN -and (Test-Path $env:LATTICE_CARGO_BIN)) {
        $env:PATH = "$env:LATTICE_CARGO_BIN;$env:PATH"
    }

    if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) {
        throw "Rust/Cargo was not found. Install rustup from https://rustup.rs/ or set LATTICE_CARGO_BIN."
    }

    $vcvars = $env:LATTICE_VCVARS
    if (-not $vcvars) {
        $vswhere = Join-Path ${env:ProgramFiles(x86)} "Microsoft Visual Studio\Installer\vswhere.exe"
        if (Test-Path $vswhere) {
            $installation = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
            if ($installation) {
                $candidate = Join-Path $installation "VC\Auxiliary\Build\vcvars64.bat"
                if (Test-Path $candidate) {
                    $vcvars = $candidate
                }
            }
        }
    }

    if ($vcvars -and (Test-Path $vcvars)) {
        $environment = cmd /c "`"$vcvars`" >nul && set"
        foreach ($line in $environment) {
            $parts = $line -split "=", 2
            if ($parts.Count -eq 2) {
                Set-Item -Path "Env:$($parts[0])" -Value $parts[1]
            }
        }
    }
}
