#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .build
temp=$(mktemp -d /private/tmp/lumo-release.XXXXXXXX)
trap 'rm -rf "$temp"' EXIT
mkdir "$temp/Payload"
xcodebuild -project Family/LumaFamily.xcodeproj -scheme LumaFamily \
  -configuration Release -destination 'generic/platform=iOS' \
  -derivedDataPath "$temp/Derived" CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO \
  DEBUG_INFORMATION_FORMAT=dwarf GCC_GENERATE_DEBUGGING_SYMBOLS=NO \
  'OTHER_SWIFT_FLAGS=$(inherited) -file-prefix-map $(SRCROOT)=.' build
ditto --norsrc --noextattr "$temp/Derived/Build/Products/Release-iphoneos/LumaFamily.app" "$temp/Payload/LumaFamily.app"
for name in LumaFamily PlugIns/LumaToday.appex/LumaToday; do
  xcrun strip -S -x "$temp/Payload/LumaFamily.app/$name"
done
python3 - "$temp/Payload" <<'PY'
from pathlib import Path
import sys, re
root=Path(sys.argv[1])
for p in root.rglob('*'):
    if p.is_symlink():raise ValueError(p)
    if not p.is_file():continue
    raw=p.read_bytes()
    if p.name in {"embedded.mobileprovision","CodeResources"} or re.search(rb'/Users/|sk-[A-Za-z0-9_-]{16,}|BEGIN [A-Z ]*PRIVATE KEY', raw) or Path.home().name.encode() in raw:
        raise ValueError(p)
PY
(cd "$temp"; /usr/bin/zip -q -X -r Lumo-Pocket-unsigned.ipa Payload)
mv "$temp/Lumo-Pocket-unsigned.ipa" .build/
echo '.build/Lumo-Pocket-unsigned.ipa'
