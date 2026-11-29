@echo off
setlocal
cd /d "%~dp0"
rem Starts the window built with  cargo build  in src-tauri, release build first.
rem No parentheses inside the blocks below: cmd would take them as the end of the block.
if exist "src-tauri\target\release\ut-downloader.exe" (
    start "" "src-tauri\target\release\ut-downloader.exe"
) else if exist "src-tauri\target\debug\ut-downloader.exe" (
    start "" "src-tauri\target\debug\ut-downloader.exe"
) else (
    echo UT Downloader is not built yet. Run "npm install", then "cargo build" in src-tauri.
    pause
)
