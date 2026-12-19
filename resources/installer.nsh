; Extra uninstall step, picked up automatically by electron-builder.
; The installer keeps a copy of itself (about 400 MB) in %LOCALAPPDATA%\bayan-updater for
; future updates. The standard uninstaller leaves it behind; remove it, except when the
; uninstaller is only running as part of an update.
!macro customUnInstall
  !ifdef APP_INSTALLER_STORE_FILE
    ${ifNot} ${isUpdated}
      ${if} $installMode == "all"
        SetShellVarContext current
      ${endif}
      ${GetParent} "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}" $R9
      RMDir /r "$R9"
      ${if} $installMode == "all"
        SetShellVarContext all
      ${endif}
    ${endif}
  !endif
!macroend
