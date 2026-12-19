import AppKit

enum PracticeLinks {
    // No imported or web-supplied URL, code, file path or study state is forwarded.
    static func destination(_ id: String) -> URL? {
        switch id {
        case "python": return URL(string: "https://www.jyshare.com/compile/9/")
        case "sheets": return URL(string: "https://office.univer.ai/zh-CN/playground/sheets/formula-reference-modes")
        case "sql": return URL(string: "https://liaoxuefeng.com/books/sql/sql-online/index.html")
        default: return nil
        }
    }

    @MainActor static func open(_ id: String) -> Bool {
        guard let url = destination(id) else { return false }
        #if CHECK
        return false // Automated tests must never open the default browser.
        #else
        return NSWorkspace.shared.open(url)
        #endif
    }
}
