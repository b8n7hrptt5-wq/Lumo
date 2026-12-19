import Foundation

/// Only app-bundled plain text. No user-supplied file names or executable plug-ins.
enum StudySkills {
    private static let path = ["classReport":"luma-study/references/class-report","paperLayout":"luma-study/references/paper-layout","paperAnswer":"luma-study/references/paper-answer","plan":"luma-study/references/plan",
        "morning":"luma-study/references/morning","ask":"luma-study/references/ask",
        "spoken-question":"luma-study/references/spoken-question",
        "explain":"luma-study/references/explain","review":"luma-study/references/review","written":"luma-study/references/written",
        "variant":"luma-study/references/variant","verifyVariant":"luma-study/references/verify-variant",
        "lesson":"luma-import/references/writing"]
    private static var root:URL {
        #if CHECK
        if Bundle.main.bundleURL.pathExtension != "app" {
            return URL(fileURLWithPath:FileManager.default.currentDirectoryPath).appendingPathComponent("Skills")
        }
        #endif
        return Bundle.main.resourceURL!.appendingPathComponent("Skills")
    }
    private struct Missing:LocalizedError {
        var errorDescription:String? {"缺少内置学习说明。请重新安装完整的 Lumo，未发送资料。"}
    }
    private static func read(_ path:String)throws->String {
        let url=root.appendingPathComponent(path+".md")
        guard let body=try? String(contentsOf:url,encoding:.utf8), !body.isEmpty,body.utf8.count<=20000
        else {throw Missing()}
        return body
    }
    static func instruction(_ type:String)throws->String {
        guard let ref=path[type] else {throw Missing()}
        return try read(ref)
    }
    static func handoff()throws->String {
        let entry=try read("luma-import/SKILL")
        guard let start=entry.range(of:"\n---\n") else {throw Missing()}
        return try [String(entry[start.upperBound...]), read("luma-import/references/writing"),read("luma-import/references/format")].joined(separator:"\n\n")
    }
}
