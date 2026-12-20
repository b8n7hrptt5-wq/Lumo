#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d "${TMPDIR:-/tmp}/lumo-pocket.XXXXXXXX")
trap 'rm -rf "$tmp"' EXIT
# The sync target also contains iOS-only APIs. Use the production data types for offline tests.
sed '/^struct Drill:/,$d' Family/App/Sync.swift > "$tmp/Topic.swift"
sed -n '1,9p;/^enum SyncIssue:/,/^}/p' Family/App/Sync.swift > "$tmp/Issues.swift"
swiftc Family/App/Recitation.swift "$tmp/Topic.swift" Tests/CheckRecitation.swift -o "$tmp/recite"
"$tmp/recite"
swiftc "$tmp/Issues.swift" Tests/SyncFolders.swift -o "$tmp/folders"
"$tmp/folders"
