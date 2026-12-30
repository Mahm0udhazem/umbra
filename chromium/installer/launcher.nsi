Unicode true
Name "UMBRA"
OutFile "UMBRA.exe"
RequestExecutionLevel user
Icon "icon.ico"
SilentInstall silent
VIProductVersion "0.1.0.0"
VIAddVersionKey "ProductName" "UMBRA"
VIAddVersionKey "FileDescription" "UMBRA browser launcher"
VIAddVersionKey "CompanyName" "Mahmoud Hazem"
VIAddVersionKey "FileVersion" "0.1.0.0"
VIAddVersionKey "LegalCopyright" "MIT"
Section
  SetOutPath "$EXEDIR"
  ; A profile that has never run makes Chromium show its own welcome page, and
  ; --no-first-run does not stop it. Copy the shipped seed in before the first
  ; launch so that page never appears, instead of covering it after the fact.
  IfFileExists "$LOCALAPPDATA\UMBRA\profile\Local State" skipSeed
    CreateDirectory "$LOCALAPPDATA\UMBRA\profile\Default"
    CopyFiles /SILENT "$EXEDIR\profile-seed\Local State" "$LOCALAPPDATA\UMBRA\profile\Local State"
    CopyFiles /SILENT "$EXEDIR\profile-seed\Default\Preferences" "$LOCALAPPDATA\UMBRA\profile\Default\Preferences"
  skipSeed:
  ; Kill the "Customize Chromium" pill: it is drawn by the new-tab footer UI, not
  ; by our page, and NtpFooter is the single feature that gates it. Measured one at
  ; a time on a clean profile: NtpFooter removes it, NewTabPageFooter and
  ; NtpFooterBadgingPolicies change nothing.
  Exec '"$EXEDIR\chrome.exe" --no-first-run --no-default-browser-check --disable-features=NtpFooter --disable-session-crashed-bubble --load-extension="$EXEDIR\ext,$EXEDIR\ext-theme" --user-data-dir="$LOCALAPPDATA\UMBRA\profile"'
SectionEnd
