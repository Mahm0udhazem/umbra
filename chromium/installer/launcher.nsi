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
  Exec '"$EXEDIR\chrome.exe" --load-extension="$EXEDIR\ext" --user-data-dir="$LOCALAPPDATA\UMBRA\profile"'
SectionEnd
