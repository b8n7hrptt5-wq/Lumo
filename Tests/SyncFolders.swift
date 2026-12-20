import Foundation

@main struct SyncFolders {
    static func main() throws {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at:root,withIntermediateDirectories:false)
        defer { try? FileManager.default.removeItem(at:root) }
        let missing = CocoaError(.fileReadNoSuchFile)
        func issue(_ url:URL,_ error:Error = CocoaError(.fileReadNoSuchFile)) -> SyncIssue {
            SyncIssue.missingFile(in:url,role:.student,error:error)
        }
        precondition(issue(root) == .wrongFolder)
        precondition(issue(root.appendingPathComponent("Luma-Backups-test")) == .backup)
        precondition(issue(root.appendingPathComponent("Luma 自用 · 12345678")) == .pending)
        precondition(issue(root,CocoaError(.fileReadNoPermission)) == .access)
        precondition(issue(root,CocoaError(.fileReadUnknown)) == .unavailable)
        try Data().write(to:root.appendingPathComponent("Luma.id"))
        precondition(issue(root) == .pending)
        try Data().write(to:root.appendingPathComponent(".Study.json.icloud"))
        precondition(issue(root) == .download)
        try Data().write(to:root.appendingPathComponent("Family.json"))
        precondition(issue(root,missing) == .mismatch)
        print("PASS 8 iCloud folder checks")
    }
}
