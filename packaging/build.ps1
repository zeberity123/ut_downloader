<#
.SYNOPSIS
  Builds what a release of UT Downloader carries, into dist\.

.DESCRIPTION
  Stages (default: all = tools, tauri):
    tools   dist\UT-Downloader-<tools version>-tools.7z and its .sha256: ffmpeg.exe and qjs.exe, which the
            app downloads on first start. Only needed again when TOOLS_VERSION in src-tauri\src\tools.rs moves.
            ffmpeg comes from the gyan.dev "essentials" build and QuickJS from quickjs-ng, both pinned by hash.
    tauri   the installer, its signature and latest.json for the auto-update, and the portable exe:
            dist\UT-Downloader-<version>-win64-setup.exe (+ .sig, .sha256), dist\latest.json,
            dist\UT-Downloader-<version>-win64-portable.exe (+ .sha256). Needs Rust and Node.js (`npm install` first).

  yt-dlp is not built or shipped here: the app fetches the latest release from github.com/yt-dlp itself.

    packaging\build.ps1                 everything
    packaging\build.ps1 -Stage tauri    only the app (the usual case for a new version)
#>
param(
  [string[]]$Stage = @('all'),   # any of: all, tools, tauri (comma separated)
  [string]$SevenZip = "$env:ProgramFiles\7-Zip\7z.exe"
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$Stage = @($Stage | ForEach-Object { $_ -split ',' } | ForEach-Object { $_.Trim() } | Where-Object { $_ })
foreach ($s in $Stage) { if ($s -notin 'all', 'tools', 'tauri') { throw "Unknown stage: $s" } }
$root = (Resolve-Path "$PSScriptRoot\..").Path
$dist = Join-Path $root 'dist'
Set-Location $root
New-Item -ItemType Directory -Force $dist | Out-Null
$version = (Get-Content (Join-Path $root 'src-tauri\tauri.conf.json') -Raw | ConvertFrom-Json).version
if (-not $version) { throw 'Could not read the version from src-tauri\tauri.conf.json' }
$toolsSource = Get-Content (Join-Path $root 'src-tauri\src\tools.rs') -Raw
if ($toolsSource -notmatch 'TOOLS_VERSION: &str = "([^"]+)"') { throw 'Could not read TOOLS_VERSION from src-tauri\src\tools.rs' }
$toolsVersion = $Matches[1]
$repo = 'https://github.com/zeberity123/ut_downloader'
function Want($s) { return ($Stage -contains 'all') -or ($Stage -contains $s) }
function Run { param([string]$exe, [string[]]$arguments) & $exe @arguments; if ($LASTEXITCODE -ne 0) { throw "$exe failed ($LASTEXITCODE)" } }
function Sha($file) { return (Get-FileHash $file -Algorithm SHA256).Hash.ToLower() }
function Write-Sha($file, $to) { '{0}  {1}' -f (Sha $file), (Split-Path $file -Leaf) | Set-Content $to -Encoding ascii }
# Downloads a file once into dist\cache and checks it against the pinned hash.
function Fetch($url, $hash) {
  $cache = Join-Path $dist 'cache'
  New-Item -ItemType Directory -Force $cache | Out-Null
  $file = Join-Path $cache (Split-Path $url -Leaf)
  if (-not (Test-Path $file) -or (Sha $file) -ne $hash) { Invoke-WebRequest -Uri $url -OutFile $file -UseBasicParsing }
  if ((Sha $file) -ne $hash) { throw "$(Split-Path $file -Leaf) does not match the expected hash" }
  return $file
}

if (Want 'tools') {
  Write-Host "== Tools $toolsVersion (ffmpeg, QuickJS)"
  if (-not (Test-Path $SevenZip)) { throw "7-Zip not found at $SevenZip (winget install 7zip.7zip)" }
  $out = Join-Path $dist 'tools'
  if (Test-Path $out) { Remove-Item $out -Recurse -Force }
  New-Item -ItemType Directory -Force $out | Out-Null
  # ffmpeg: the "essentials" build has everything the app uses (libmp3lame, the mp4 muxer) at less than half the size of the full one.
  $ffmpegVersion = '9.1'
  $ffmpegArchive = Fetch "https://github.com/GyanD/codexffmpeg/releases/download/$ffmpegVersion/ffmpeg-$ffmpegVersion-essentials_build.7z" '835b9a733445ba7a56a37a26cf7bde84e2f3ce7da2a8ec984276bb2abb1b922c'
  $unpacked = Join-Path $dist 'cache\ffmpeg'
  if (Test-Path $unpacked) { Remove-Item $unpacked -Recurse -Force }
  Run $SevenZip @('e', $ffmpegArchive, "-o$unpacked", "ffmpeg-$ffmpegVersion-essentials_build\bin\ffmpeg.exe", "ffmpeg-$ffmpegVersion-essentials_build\LICENSE", '-y', '-bso0', '-bsp0')
  Copy-Item (Join-Path $unpacked 'ffmpeg.exe') (Join-Path $out 'ffmpeg.exe')
  Copy-Item (Join-Path $unpacked 'LICENSE') (Join-Path $out 'ffmpeg-LICENSE.txt')
  Remove-Item $unpacked -Recurse -Force
  # yt-dlp needs a JavaScript runtime for YouTube: QuickJS-ng (MIT), a single 1.9 MB program.
  $qjs = Fetch 'https://github.com/quickjs-ng/quickjs/releases/download/v0.18.0/qjs-windows-x86_64.exe' 'ff03398d74ea6e6bd3a8e58058f7003225abcac229d7d57775b7aaae812a49c7'
  Copy-Item $qjs (Join-Path $out 'qjs.exe')
  @(
    "ffmpeg.exe  ffmpeg $ffmpegVersion, essentials build by gyan.dev (https://www.gyan.dev/ffmpeg/builds/). GPL v3; see ffmpeg-LICENSE.txt."
    "            Source: https://github.com/FFmpeg/FFmpeg, build scripts and patches at https://github.com/GyanD/codexffmpeg."
    'qjs.exe     QuickJS-ng 0.18.0 (https://github.com/quickjs-ng/quickjs). MIT.'
  ) | Set-Content (Join-Path $out 'README.txt') -Encoding ascii
  Run (Join-Path $out 'ffmpeg.exe') @('-hide_banner', '-loglevel', 'error', '-version')
  # No filters (-mf=off) and a modest dictionary, so that the app's own 7z reader unpacks it on any PC.
  $archive = Join-Path $dist "UT-Downloader-$toolsVersion-tools.7z"
  if (Test-Path $archive) { Remove-Item $archive -Force }
  Push-Location $out
  try { Run $SevenZip @('a', '-t7z', '-mx=9', '-md=64m', '-mmt=on', '-mf=off', '-ms=on', '-bso0', '-bsp0', $archive, '*') } finally { Pop-Location }
  Write-Sha $archive "$archive.sha256"
  Write-Host ('   {0}: {1:N1} MB' -f (Split-Path $archive -Leaf), ((Get-Item $archive).Length / 1MB))
}

if (Want 'tauri') {
  Write-Host "== UT Downloader $version"
  $cargo = Join-Path $env:USERPROFILE '.cargo\bin'
  if (Test-Path $cargo) { $env:PATH = "$cargo;$env:PATH" }
  # The installer is signed with the updater key so installed copies can update themselves.
  $key = Join-Path $env:USERPROFILE '.tauri\ut-downloader.key'
  if (-not $env:TAURI_SIGNING_PRIVATE_KEY) {
    if (Test-Path $key) { $env:TAURI_SIGNING_PRIVATE_KEY = (Get-Content $key -Raw).Trim(); $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = '' }
    else { throw "The updater signing key is missing at $key; without it installed copies cannot update" }
  }
  Run 'npx.cmd' @('tauri', 'build', '--bundles', 'nsis')
  $nsis = Join-Path $root 'src-tauri\target\release\bundle\nsis'
  $setup = Get-ChildItem $nsis -Filter '*-setup.exe' | Sort-Object LastWriteTime | Select-Object -Last 1
  if (-not $setup) { throw 'Tauri produced no installer' }
  $signature = "$($setup.FullName).sig"
  if (-not (Test-Path $signature)) { throw 'Tauri produced no signature; is createUpdaterArtifacts on?' }
  $target = Join-Path $dist "UT-Downloader-$version-win64-setup.exe"
  Copy-Item $signature "$target.sig" -Force
  # latest.json is what installed copies poll: version, where the installer is, and its signature.
  @{ version = $version; notes = "UT Downloader $version"; pub_date = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
     platforms = @{ 'windows-x86_64' = @{ signature = (Get-Content $signature -Raw).Trim()
       url = "$repo/releases/download/v$version/UT-Downloader-$version-win64-setup.exe" } } } |
    ConvertTo-Json -Depth 5 | ForEach-Object { [IO.File]::WriteAllText((Join-Path $dist 'latest.json'), $_, [Text.UTF8Encoding]::new($false)) }  # no BOM
  Move-Item $setup.FullName $target -Force
  Write-Sha $target (Join-Path $dist "UT-Downloader-$version-win64-setup.sha256")
  Write-Host ('   {0}: {1:N1} MB' -f (Split-Path $target -Leaf), ((Get-Item $target).Length / 1MB))
  # The same program without the installer: run it from any folder.
  $portable = Join-Path $dist "UT-Downloader-$version-win64-portable.exe"
  Copy-Item (Join-Path $root 'src-tauri\target\release\ut-downloader.exe') $portable -Force
  Write-Sha $portable (Join-Path $dist "UT-Downloader-$version-win64-portable.sha256")
  Write-Host ('   {0}: {1:N1} MB' -f (Split-Path $portable -Leaf), ((Get-Item $portable).Length / 1MB))
}

Write-Host 'Done.'
