; Included by electron-builder's NSIS installer (package.json build.nsis.include).
; Uninstalling removes the "Start with Windows" entry (lib/autostart.js NAME). An update
; also runs the old version's uninstaller, so the entry is kept then.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Private Workspace"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "Private Workspace"
  ${endIf}
!macroend
