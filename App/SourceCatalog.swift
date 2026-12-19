import Foundation

/// The reader gets labels and ephemeral handles, never an absolute path or a file-reading API.
actor SourceCatalog {
    struct Index: Sendable {
        var files = [[String:String]]()
        var warnings = [String]()
    }

    func scan()->Index { Index() }
    func resolve(_ id:String)->URL? {nil}
}
