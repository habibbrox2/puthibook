; PuthiBook native Rust Windows NSIS setup.
; Builds PuthiBook-Setup-<version>.exe from the signed puthibook.exe produced by Cargo.
;
; Example:
;   makensis /DVERSION=2.0.0 /DPUTHIBOOK_EXE=..\..\target\release\puthibook.exe ^
;     /DOUTFILE=PuthiBook-Setup-2.0.0.exe packaging\windows\puthibook-installer.nsi

!ifndef VERSION
  !error "VERSION is required (e.g. /DVERSION=2.0.0)"
!endif
!ifndef PUTHIBOOK_EXE
  !error "PUTHIBOOK_EXE is required (path to the built puthibook.exe)"
!endif
!ifndef OUTFILE
  !define OUTFILE "PuthiBook-Setup-${VERSION}.exe"
!endif

Unicode true
!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "shell-cleanup.nsh"

!define APPNAME "PuthiBook"
!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\PuthiBook"
!define INSTALL_KEY "Software\PuthiBook\Install"

Name "${APPNAME} ${VERSION}"
OutFile "${OUTFILE}"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\PuthiBook"
InstallDirRegKey HKCU "${INSTALL_KEY}" "InstallDir"
SetCompressor /SOLID lzma
ShowInstDetails show
ShowUninstDetails show
BrandingText "${APPNAME} ${VERSION}"
Caption "${APPNAME} ${VERSION} Setup"
UninstallCaption "${APPNAME} Uninstall"

!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Section "${APPNAME}" SEC_MAIN
  SetOutPath "$INSTDIR"
  File "${PUTHIBOOK_EXE}"

  WriteUninstaller "$INSTDIR\Uninstall PuthiBook.exe"
  CreateDirectory "$SMPROGRAMS\PuthiBook"
  CreateShortcut "$SMPROGRAMS\PuthiBook\PuthiBook.lnk" "$INSTDIR\puthibook.exe"
  CreateShortcut "$DESKTOP\PuthiBook.lnk" "$INSTDIR\puthibook.exe"

  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "${APPNAME}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "${APPNAME}"
  WriteRegStr HKCU "${UNINST_KEY}" "URLInfoAbout" "https://github.com/habibbrox2/puthibook"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\puthibook.exe,0"
  WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" '"$INSTDIR\Uninstall PuthiBook.exe" /S'
  WriteRegStr HKCU "${UNINST_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall PuthiBook.exe" /S'
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntOp $0 $0 / 1024
  WriteRegDWORD HKCU "${UNINST_KEY}" "EstimatedSize" $0
  WriteRegStr HKCU "${INSTALL_KEY}" "InstallDir" "$INSTDIR"

  ; Clean legacy Electron/PuthiFlow Explorer verbs left by older installations.
  !insertmacro CleanLegacyShellKeys
SectionEnd

Section "Uninstall"
  Delete "$INSTDIR\puthibook.exe"
  Delete "$INSTDIR\Uninstall PuthiBook.exe"
  RMDir "$INSTDIR"

  Delete "$SMPROGRAMS\PuthiBook\PuthiBook.lnk"
  RMDir "$SMPROGRAMS\PuthiBook"
  Delete "$DESKTOP\PuthiBook.lnk"

  DeleteRegKey HKCU "${UNINST_KEY}"
  DeleteRegKey HKCU "${INSTALL_KEY}"
  !insertmacro CleanLegacyShellKeys
SectionEnd
