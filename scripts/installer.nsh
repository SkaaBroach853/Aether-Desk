!macro preInit
  SetRegView 64
  WriteRegExpandStr HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation "D:\AetherDesk\Application"
!macroend
!macro customUnInstall
  IfSilent keepAetherData
  ${If} ${isUpdated}
    Goto keepAetherData
  ${EndIf}
  MessageBox MB_YESNO|MB_DEFBUTTON2 "Remove your Aether Desk notes, backups, and settings from D:\AetherDesk\storage? Choose No to retain your data." /SD IDNO IDNO keepAetherData
  RMDir /r "D:\AetherDesk\storage"
  keepAetherData:
!macroend
