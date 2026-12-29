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
  Exec '"$EXEDIR\chrome.exe" --no-first-run --no-default-browser-check --load-extension="$EXEDIR\ext,$EXEDIR\ext-theme" --user-data-dir="$LOCALAPPDATA\UMBRA\profile"'
SectionEnd
