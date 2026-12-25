# electron-builder adds this file to the installer and the uninstaller (nsis in electron-builder.yml).

# An uninstall removes the program and what it registered. The user's data stays: it is in
# %APPDATA%\coolto-local-agent, and a new installation finds it again.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    ${if} $installMode == "all"
      SetShellVarContext current
    ${endif}
    # The updater keeps a copy of the installer here, more than 100 MB.
    RMDir /r "$LOCALAPPDATA\${APP_PACKAGE_NAME}-updater"
    # The app registers coolto:// links for the user when it starts.
    DeleteRegKey HKCU "Software\Classes\coolto"
    # "Start with the computer": Electron names the entry after the AppUserModelID.
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.coolto.app"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "com.coolto.app"
    ${if} $installMode == "all"
      SetShellVarContext all
    ${endif}
  ${endif}
!macroend
