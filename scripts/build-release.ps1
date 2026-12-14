#Requires -Version 5.1
<#
.SYNOPSIS
    Build the Siege Replay Lab Windows release (PyInstaller bundle + Inno Setup installer).

.DESCRIPTION
    Runs from anywhere; all paths are resolved from the repository root. The build
    writes only under the gitignored build/ and dist/ directories. version.py is
    stamped for packaging and restored afterwards, so the working tree is left clean
    (the tag is the single version source).

.PARAMETER Version
    Release version, with or without a leading v (for example 0.2.0 or v0.2.0).

.PARAMETER UseExistingParser
    Reuse an existing r6d.exe instead of cloning and building r6-dissect.

.PARAMETER R6dSource
    Parser to copy when -UseExistingParser is set; defaults to <repo>\r6d.exe.

.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-release.ps1 -Version 0.2.0
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$Version,
    [switch]$UseExistingParser,
    [string]$R6dSource = ""
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$BuildDir = Join-Path $Root "build"
$PyInstallerDir = Join-Path $BuildDir "pyinstaller"
$ReleaseDir = Join-Path $Root "dist\release"
$ParserCommit = "e6c2ca80f7f895e320ca0f8ded0f30136888ffac"
$ParserRepo = "https://github.com/redraskal/r6-dissect.git"

function Assert-Exit([string]$What) {
    if ($LASTEXITCODE -ne 0) {
        throw "$What failed with exit code $LASTEXITCODE"
    }
}

function Find-Tool([string[]]$Names) {
    foreach ($name in $Names) {
        $command = Get-Command $name -ErrorAction SilentlyContinue
        if ($command) { return $command.Source }
    }
    return $null
}

function Find-Iscc {
    $command = Find-Tool @("iscc", "ISCC")
    if ($command) { return $command }
    $candidates = @(
        (Join-Path ${env:ProgramFiles(x86)} "Inno Setup 6\ISCC.exe"),
        (Join-Path $env:ProgramFiles "Inno Setup 6\ISCC.exe"),
        (Join-Path $env:LOCALAPPDATA "Programs\Inno Setup 6\ISCC.exe")
    )
    foreach ($candidate in $candidates) {
        if ($candidate -and (Test-Path -LiteralPath $candidate)) { return $candidate }
    }
    return $null
}

$normalized = $Version.Trim()
if ($normalized.StartsWith("v") -or $normalized.StartsWith("V")) {
    $normalized = $normalized.Substring(1)
}
if ($normalized -notmatch '^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$') {
    throw "Version '$Version' is not semver (expected X.Y.Z or vX.Y.Z[-prerelease])"
}
$Version = $normalized

Write-Host "Siege Replay Lab release build $Version"
Write-Host "  repo:  $Root"
Write-Host "  build: $BuildDir"
Write-Host "  out:   $ReleaseDir"

# --- Tool checks ---------------------------------------------------------
$python = Find-Tool @("python", "python3", "py")
$npm = Find-Tool @("npm.cmd", "npm")
$git = Find-Tool @("git")
$go = Find-Tool @("go")
$iscc = Find-Iscc
if (-not $python) { throw "python was not found on PATH" }
if (-not $npm) { throw "npm was not found on PATH" }
if (-not $git) { throw "git was not found on PATH" }
if (-not $UseExistingParser -and -not $go) { throw "go was not found on PATH; install Go 1.23+ or pass -UseExistingParser" }
if (-not $iscc) { throw "ISCC.exe (Inno Setup 6) was not found; install it or pass it on PATH" }
Write-Host "  python: $python"
Write-Host "  npm:    $npm"
Write-Host "  git:    $git"
Write-Host "  go:     $(if ($go) { $go } else { '(not used)' })"
Write-Host "  iscc:   $iscc"

New-Item -ItemType Directory -Force -Path $BuildDir, $PyInstallerDir, $ReleaseDir | Out-Null

Push-Location $Root
$originalVersion = Get-Content -Raw -LiteralPath (Join-Path $Root "version.py")
try {
    # --- Parser ----------------------------------------------------------
    $parserDir = Join-Path $BuildDir "parser"
    New-Item -ItemType Directory -Force -Path $parserDir | Out-Null
    $parserExe = Join-Path $parserDir "r6d.exe"
    if ($UseExistingParser) {
        $source = $null
        $candidates = @()
        if ($R6dSource) { $candidates += $R6dSource }
        $candidates += (Join-Path $Root "r6d.exe")
        foreach ($candidate in $candidates) {
            if ($candidate -and (Test-Path -LiteralPath $candidate)) { $source = $candidate; break }
        }
        if (-not $source) {
            throw "no r6d.exe found (pass -R6dSource) while -UseExistingParser is set"
        }
        Copy-Item -LiteralPath $source -Destination $parserExe -Force
        Write-Host "parser: reused $source"
    }
    else {
        $upstream = Join-Path $BuildDir "upstream"
        if (-not (Test-Path -LiteralPath (Join-Path $upstream ".git"))) {
            if (Test-Path -LiteralPath $upstream) { Remove-Item -LiteralPath $upstream -Recurse -Force }
            & git clone $ParserRepo $upstream
            Assert-Exit "git clone r6-dissect"
        }
        & git -C $upstream checkout -f $ParserCommit
        Assert-Exit "git checkout $ParserCommit"
        # checkout -f keeps files an earlier apply added, which would block the next one.
        & git -C $upstream clean -fdq
        Assert-Exit "git clean upstream"
        & git -C $upstream apply (Join-Path $Root "parser.patch")
        Assert-Exit "git apply parser.patch"
        Push-Location $upstream
        try {
            # parser.patch carries its own tests. Only package dissect: dissect/test needs network.
            & go test ./dissect
            Assert-Exit "go test ./dissect"
            & go build -o $parserExe .
            Assert-Exit "go build r6d.exe"
        }
        finally { Pop-Location }
        Write-Host "parser: built $ParserCommit from upstream"
    }
    if (-not (Test-Path -LiteralPath $parserExe)) { throw "parser was not produced at $parserExe" }

    # --- Python dependencies (isolated venv) -----------------------------
    $venv = Join-Path $BuildDir "venv"
    $venvPython = Join-Path $venv "Scripts\python.exe"
    if (-not (Test-Path -LiteralPath $venvPython)) {
        & $python -m venv $venv
        Assert-Exit "python -m venv"
    }
    & $venvPython -m pip install --disable-pip-version-check -r (Join-Path $Root "requirements.txt") -r (Join-Path $Root "requirements-build.txt")
    Assert-Exit "pip install requirements"

    # --- UI --------------------------------------------------------------
    & $npm --prefix ui ci
    Assert-Exit "npm ci"
    & $npm --prefix ui run build
    Assert-Exit "npm run build"
    $uiDist = Join-Path $Root "ui\dist"
    foreach ($artwork in @("blueprints", "operators")) {
        $target = Join-Path $uiDist $artwork
        if (Test-Path -LiteralPath $target) {
            Remove-Item -LiteralPath $target -Recurse -Force
            Write-Host "ui: removed staged $artwork"
        }
        if (Test-Path -LiteralPath $target) {
            throw "Ubisoft artwork is still present in $target; refusing to bundle it"
        }
    }

    # --- Icon ------------------------------------------------------------
    $iconPath = Join-Path $BuildDir "siege-replay-lab.ico"
    & $venvPython (Join-Path $Root "scripts\make_icon.py") $iconPath
    Assert-Exit "make_icon"

    # --- Stamp version, build the bundle, then restore ------------------
    & $venvPython (Join-Path $Root "scripts\stamp_version.py") $Version
    Assert-Exit "stamp_version"
    $stamped = (& $venvPython -c "import version; print(version.__version__)").Trim()
    if ($LASTEXITCODE -ne 0) { throw "could not read the stamped version" }
    if ($stamped -ne $Version) { throw "stamped version $stamped does not match $Version" }
    Set-Content -LiteralPath (Join-Path $BuildDir "stamped-version.txt") -Value $stamped -Encoding ASCII
    Write-Host "version: stamped $stamped"

    # --- Ubisoft artwork (bundled since 2026-12-12) ----------------------
    $assetsDir = Join-Path $BuildDir "assets"
    & $venvPython (Join-Path $Root "asset_installer.py") --fetch $assetsDir
    Assert-Exit "fetch map sheets and operator icons"

    $env:SRL_R6D_PATH = $parserExe
    $env:SRL_APP_ICON = $iconPath
    $env:SRL_ASSETS_DIR = $assetsDir
    try {
        & $venvPython -m PyInstaller --noconfirm --clean `
            --distpath (Join-Path $PyInstallerDir "dist") `
            --workpath (Join-Path $PyInstallerDir "work") `
            (Join-Path $Root "packaging\siege-replay-lab.spec")
        Assert-Exit "PyInstaller"
    }
    finally {
        Remove-Item Env:\SRL_R6D_PATH -ErrorAction SilentlyContinue
        Remove-Item Env:\SRL_APP_ICON -ErrorAction SilentlyContinue
        Remove-Item Env:\SRL_ASSETS_DIR -ErrorAction SilentlyContinue
    }

    $appDir = Join-Path $PyInstallerDir "dist\SiegeReplayLab"
    $appExe = Join-Path $appDir "SiegeReplayLab.exe"
    if (-not (Test-Path -LiteralPath $appExe)) { throw "PyInstaller did not produce $appExe" }
    # PyInstaller 6 onedir bundles data under _internal (sys._MEIPASS).
    $bundledUi = Join-Path $appDir "_internal\ui\dist"
    if (-not (Test-Path -LiteralPath (Join-Path $bundledUi "index.html"))) {
        throw "the bundled UI is missing at _internal/ui/dist/index.html"
    }
    foreach ($artwork in @("blueprints", "operators")) {
        if (Test-Path -LiteralPath (Join-Path $bundledUi $artwork)) {
            throw "Ubisoft artwork leaked into the bundle at _internal/ui/dist/$artwork"
        }
    }
    Write-Host "bundle: $appDir"

    # --- Installer -------------------------------------------------------
    Get-ChildItem -LiteralPath $ReleaseDir -File | Remove-Item -Force
    & $iscc "/DAppVersion=$Version" "/DSourceDir=$appDir" "/DSetupIconFile=$iconPath" "/O$ReleaseDir" (Join-Path $Root "packaging\SiegeReplayLab.iss")
    Assert-Exit "ISCC"
}
finally {
    [System.IO.File]::WriteAllText((Join-Path $Root "version.py"), $originalVersion, (New-Object System.Text.UTF8Encoding($false)))
    Pop-Location
}

# --- Checksums and summary ----------------------------------------------
$installer = Join-Path $ReleaseDir "SiegeReplayLab-Setup-$Version.exe"
if (-not (Test-Path -LiteralPath $installer)) { throw "installer was not produced at $installer" }
$sumsPath = Join-Path $ReleaseDir "SHA256SUMS.txt"
$lines = @()
Get-ChildItem -LiteralPath $ReleaseDir -File | Where-Object { $_.Name -ne "SHA256SUMS.txt" } | Sort-Object Name | ForEach-Object {
    $hash = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    $lines += "$hash  $($_.Name)"
}
[System.IO.File]::WriteAllText($sumsPath, (($lines -join "`n") + "`n"), (New-Object System.Text.UTF8Encoding($false)))
Write-Host ""
Write-Host "Release outputs:"
Get-ChildItem -LiteralPath $ReleaseDir -File | ForEach-Object { Write-Host ("  " + $_.FullName) }
Write-Host "SHA256SUMS.txt:"
Get-Content -LiteralPath $sumsPath | ForEach-Object { Write-Host "  $_" }
