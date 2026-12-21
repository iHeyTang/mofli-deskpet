!define MOFLI_RUN_KEY "Software\Microsoft\Windows\CurrentVersion\Run"

Var MofliAutostartCaptured
Var MofliPreviousAutostart
Var MofliRestoreRemovedAutostart

; Tauri can uninstall the old release on its maintenance page, before PREINSTALL.
; Capture before that page and skip displaying this one.
Page custom MofliCaptureAutostartPage

; Tauri includes this file before defining PRODUCTNAME and the uninstall key.
!macro NSIS_HOOK_PREFINISHPAGE
  Function MofliCaptureAutostartPage
    Call MofliCaptureAutostart
    Abort
  FunctionEnd

  Function MofliCaptureAutostart
    ${If} $MofliAutostartCaptured == 1
      Return
    ${EndIf}
    StrCpy $MofliAutostartCaptured 1

    Push $0
    Push $1
    ReadRegStr $0 HKCU "${UNINSTKEY}" "DisplayIcon"
    ${If} $0 == ""
      ; The updater can download an EXE over an existing WiX/MSI install.
      ReadRegStr $0 HKCU "${MANUPRODUCTKEY}" "InstallDir"
      ${If} $0 != ""
        StrCpy $1 $0 1 -1
        ${If} $1 != "\"
          StrCpy $0 "$0\"
        ${EndIf}
        StrCpy $0 "$\"$0${MAINBINARYNAME}.exe$\""
      ${EndIf}
    ${EndIf}
    ReadRegStr $1 HKCU "${MOFLI_RUN_KEY}" "${PRODUCTNAME}"
    ; Both the old NSIS installer and Mofli's startup switch quote the exe path.
    ${If} $0 != ""
    ${AndIf} $0 == $1
      StrCpy $MofliPreviousAutostart $1
    ${EndIf}
    Pop $1
    Pop $0
    ClearErrors
  FunctionEnd
!macroend

!macro NSIS_HOOK_PREINSTALL
  ; Silent installation skips all pages and can still replace an existing app.
  Call MofliCaptureAutostart
  ${If} $MofliPreviousAutostart != ""
    Push $0
    Push $1
    ReadRegStr $0 HKCU "${MOFLI_RUN_KEY}" "${PRODUCTNAME}"
    ReadRegStr $1 HKCU "${UNINSTKEY}" "UninstallString"
    ${If} $0 == ""
    ${AndIf} $1 == ""
      StrCpy $MofliRestoreRemovedAutostart 1
    ${EndIf}
    Pop $1
    Pop $0
    ClearErrors
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ${If} $MofliPreviousAutostart != ""
  ${AndIf} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
    Push $0
    ReadRegStr $0 HKCU "${MOFLI_RUN_KEY}" "${PRODUCTNAME}"
    ${If} $0 == $MofliPreviousAutostart
      WriteRegStr HKCU "${MOFLI_RUN_KEY}" "${PRODUCTNAME}" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\""
    ${ElseIf} $0 == ""
    ${AndIf} $MofliRestoreRemovedAutostart == 1
      WriteRegStr HKCU "${MOFLI_RUN_KEY}" "${PRODUCTNAME}" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\""
    ${EndIf}
    ; Leave StartupApproved alone so Windows' own disabled state stays disabled.
    Pop $0
    ClearErrors
  ${EndIf}
!macroend
