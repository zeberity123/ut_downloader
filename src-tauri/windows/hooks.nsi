; UT Downloader installer hooks (Tauri NSIS). The download tools (yt-dlp, ffmpeg, QuickJS) are not
; inside the installer; the app fetches them into its data folder on first start. Uninstalling
; removes them too. An update keeps them: the updater runs this uninstaller with /UPDATE.

!macro NSIS_HOOK_PREUNINSTALL
  ${If} $UpdateMode <> 1
    RMDir /r "$LOCALAPPDATA\dev.zeberity123.ut-downloader\tools"
    RMDir /r "$LOCALAPPDATA\dev.zeberity123.ut-downloader\tools.new"
    RMDir /r "$LOCALAPPDATA\dev.zeberity123.ut-downloader\preview"
  ${EndIf}
!macroend
