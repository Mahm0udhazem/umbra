Unicode true
!include "MUI2.nsh"
!include "FileFunc.nsh"

!ifndef PAYLOAD
  !define PAYLOAD "..\Umbra"
!endif

!define APPNAME "UMBRA"
!define VERSION "0.1.0"
!define PUBLISHER "Mahmoud Hazem"
!define LAUNCHARGS '--load-extension="$INSTDIR\ext" --user-data-dir="$LOCALAPPDATA\UMBRA\profile"'

Name "${APPNAME} ${VERSION}"
VIProductVersion "0.1.0.0"
VIAddVersionKey "ProductName" "${APPNAME}"
VIAddVersionKey "FileDescription" "${APPNAME} setup"
VIAddVersionKey "CompanyName" "${PUBLISHER}"
VIAddVersionKey "FileVersion" "0.1.0.0"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "MIT"
OutFile "Umbra-Setup-${VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\UMBRA"
InstallDirRegKey HKCU "Software\UMBRA" "InstallDir"
RequestExecutionLevel user
SetCompressor zlib
ShowInstDetails show
ShowUninstDetails show
BrandingText "${APPNAME} ${VERSION} - Chromium inside"

!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "UMBRA ${VERSION}"
!define MUI_WELCOMEPAGE_TEXT "UMBRA is Chromium with its own start page, its own assistant and its own theme presets.$\r$\n$\r$\nThis installs it for your user only: no admin rights. Your profile is kept in %LOCALAPPDATA%\UMBRA\profile and survives updates."
!define MUI_FINISHPAGE_TITLE "UMBRA is installed"
!define MUI_FINISHPAGE_TEXT "Chrome bookmarks and settings are imported the first time it starts.$\r$\n$\r$\nExtensions from the Chrome Web Store work, because this is real Chromium."
!define MUI_FINISHPAGE_RUN "$INSTDIR\UMBRA.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Open UMBRA now"
!define MUI_FINISHPAGE_NOREBOOTSUPPORT

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  InitPluginsDir
  File /oname=$PLUGINSDIR\splash.bmp "splash.bmp"
  AdvSplash::show 1400 500 400 0x00FF00 0 "$PLUGINSDIR\splash.bmp"
  Pop $0
FunctionEnd

Section "UMBRA" SecMain
  SectionIn RO
  SetOutPath "$INSTDIR"
  File /r "${PAYLOAD}\*.*"

  WriteUninstaller "$INSTDIR\Uninstall.exe"

  CreateDirectory "$SMPROGRAMS\UMBRA"
  CreateShortCut "$SMPROGRAMS\UMBRA\UMBRA.lnk" "$INSTDIR\UMBRA.exe" "" "$INSTDIR\UMBRA.exe" 0 SW_SHOWNORMAL "" "UMBRA - shadow browser"
  CreateShortCut "$SMPROGRAMS\UMBRA\Update UMBRA.lnk" "powershell.exe" '-ExecutionPolicy Bypass -NoExit -File "$INSTDIR\Update-Umbra.ps1"' "powershell.exe" 0 SW_SHOWNORMAL "" "Check for a newer Chromium build"
  CreateShortCut "$DESKTOP\UMBRA.lnk" "$INSTDIR\UMBRA.exe" "" "$INSTDIR\UMBRA.exe" 0 SW_SHOWNORMAL "" "UMBRA - shadow browser"

  WriteRegStr HKCU "Software\UMBRA" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\UMBRA" "Profile" "$LOCALAPPDATA\UMBRA\profile"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\UMBRA" "DisplayName" "${APPNAME}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\UMBRA" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\UMBRA" "Publisher" "${PUBLISHER}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\UMBRA" "DisplayIcon" "$INSTDIR\chrome.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\UMBRA" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\UMBRA" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\UMBRA" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\UMBRA" "NoRepair" 1
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\UMBRA.lnk"
  Delete "$SMPROGRAMS\UMBRA\UMBRA.lnk"
  RMDir "$SMPROGRAMS\UMBRA"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\UMBRA"
  DeleteRegKey HKCU "Software\UMBRA"
  ; the profile is deliberately left alone
SectionEnd
