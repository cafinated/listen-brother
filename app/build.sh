#!/bin/zsh
# Builds "Listen Brother.app" next to this folder.
set -e
cd "${0:A:h}"
swift build -c release
BIN=$(swift build -c release --show-bin-path); APP="../Listen Brother.app"
rm -rf "$APP"; mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/web"
cp "$BIN/TeachMe" "$APP/Contents/MacOS/"
strip -S "$APP/Contents/MacOS/TeachMe"  # the debug table names folders on the Mac that built it
cp -R "$BIN"/*.bundle "$APP/Contents/Resources/"
cp AppIcon.icns "$APP/Contents/Resources/"
# The app carries the licences of the code inside it.
L="$APP/Contents/Resources/Licenses"; mkdir "$L"; cp ../LICENSE ../THIRD-PARTY-LICENSES.md "$L/"
cp .build/checkouts/FluidAudio/LICENSE "$L/FluidAudio-LICENSE"; cp -R .build/checkouts/FluidAudio/ThirdPartyLicenses "$L/FluidAudio-ThirdPartyLicenses"
cp web/* ../prompts/*.md "$APP/Contents/Resources/web/"
cat > "$APP/Contents/Info.plist" <<'P'
<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict>
<key>CFBundleName</key><string>Listen Brother</string><key>CFBundleIdentifier</key><string>local.teachme</string><key>CFBundleExecutable</key><string>TeachMe</string>
<key>CFBundleIconFile</key><string>AppIcon</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleShortVersionString</key><string>1.2</string><key>CFBundleVersion</key><string>2</string>
<key>LSMinimumSystemVersion</key><string>26.0</string><key>NSHighResolutionCapable</key><true/>
<key>NSMicrophoneUsageDescription</key><string>To hear the question you ask about a lesson.</string>
<key>NSSpeechRecognitionUsageDescription</key><string>To turn your spoken question into text.</string>
<key>CFBundleURLTypes</key><array><dict><key>CFBundleURLName</key><string>local.teachme</string><key>CFBundleURLSchemes</key><array><string>listenbrother</string></array></dict></array>
<key>NSServices</key><array><dict><key>NSMenuItem</key><dict><key>default</key><string>Listen with Listen Brother</string></dict><key>NSMessage</key><string>listen</string><key>NSPortName</key><string>Listen Brother</string><key>NSSendTypes</key><array><string>NSStringPboardType</string></array></dict></array>
<key>NSAppTransportSecurity</key><dict><key>NSAllowsArbitraryLoadsInWebContent</key><true/><key>NSAllowsLocalNetworking</key><true/></dict></dict></plist>
P
codesign --force --deep -s - "$APP"
echo "Built $APP"
