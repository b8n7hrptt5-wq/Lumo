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
sed '/^struct MemoryLists:/,$d' Family/App/MemoryLists.swift | sed 's/import SwiftUI/import Foundation\
import Combine/' >"$tmp/Job.swift"
sed -n '/^enum LocalPocket {/,/^}/p' Family/App/Sync.swift | sed 's/URL.applicationSupportDirectory/URL(fileURLWithPath:CommandLine.arguments[1])/;s/\.atomic,\.completeFileProtection/.atomic/' >>"$tmp/Job.swift"
swiftc Family/App/Recitation.swift "$tmp/Topic.swift" "$tmp/Job.swift" Tests/CheckRecitationJob.swift -o "$tmp/job"
"$tmp/job" "$tmp"
sed -n '/^struct Assignment:/,/^}/p' Family/App/Sync.swift > "$tmp/Assignment.swift"
swiftc -D CHECK App/Silicon.swift App/AnswerRelay.swift "$tmp/Assignment.swift" Family/App/Recall.swift Tests/CheckInteraction.swift -o "$tmp/interactions"
"$tmp/interactions"
swiftc Family/App/{Report,Briefing,Classroom}.swift Tests/CheckReportFacts.swift -o "$tmp/report-facts"
"$tmp/report-facts"
swiftc Family/App/VoiceTurn.swift Tests/CheckVoiceTurn.swift -o "$tmp/voice-turn"
"$tmp/voice-turn"
