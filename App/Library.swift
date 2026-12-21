import Foundation
import CryptoKit
import Darwin

enum LibraryError: String, Error, LocalizedError {
    case format = "这份文件无法读取。请使用 UTF-8 编码的 Markdown 或 Lumo 单元 JSON。"
    case large = "单份文件最多 8 MB，请按单元拆分后导入。"
    case damage = "本地记录格式异常。原文件已保留，请先检查学习资料文件夹。"
    case changed = "学习记录在其他窗口发生变化，已停止覆盖。请重新打开 Lumo。"
    case newer = "这份学习记录来自其他版本。为保护原记录，无法用当前版本写入。"
    case archive = "找不到可核对的旧课原件，原有学习记录已保留。"
    case unknown = "操作未完成，未写入记录。"
    var errorDescription: String? { rawValue }
}

// Only digest-named imports can be addressed from the reader. No paths cross from the web view.
final class Library {
    let root: URL
    private var units: URL { root.appendingPathComponent("Units", isDirectory: true) }
    private var record: URL { root.appendingPathComponent("progress-v1.json") }

    private var previous: URL { root.appendingPathComponent("progress-v1.previous.json") }
    private let resources: URL?
    private var seen: Data?
    private var ready = false
    private var recovered = false
    private var preserve = false
    private var builtins = [String: (id:String,raw:String)]()
    private var provenance = [String:CourseProof]()
    private var proofs = [String:CourseProof]()
    private var studied = Set<String>()
    private var archivedSlots = Set<String>()

    init(at url: URL, resources: URL? = Bundle.main.resourceURL) throws {
        self.resources=resources
        root = url
        try FileManager.default.createDirectory(at: units, withIntermediateDirectories: true)
    }
    func read(_ url: URL) throws -> [String: Any] {
        let attrs = try url.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey, .isSymbolicLinkKey])
        guard attrs.isRegularFile == true, attrs.isSymbolicLink != true else { throw LibraryError.format }
        guard let size = attrs.fileSize, size <= 8_388_608 else { throw LibraryError.large }
        let data = try Data(contentsOf: url)
        let ext = url.pathExtension.lowercased()
        guard ["md", "markdown", "json", "txt"].contains(ext), let raw = exactUTF8(data),
              !raw.contains("\0"), !raw.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { throw LibraryError.format }
        let id = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
        return ["raw":raw, "name":url.deletingPathExtension().lastPathComponent, "ext":ext, "id":id]
    }
    private func imported(_ file:URL) throws -> [String:Any] {
        guard let bytes=try existing(file),
              var entry=try JSONSerialization.jsonObject(with:bytes) as? [String:Any],
              let id=entry["id"] as? String, id==file.deletingPathExtension().lastPathComponent,
              let raw=entry["raw"] as? String else {throw LibraryError.damage}
        if CourseProof.digest(Data(raw.utf8)) != id {
            // 0.3 hashed the original bytes, but its UTF-8 decoder dropped the leading BOM.
            // Reconstruct only when the exact original SHA matches, without changing the archive.
            let restored="\u{feff}"+raw
            guard CourseProof.digest(Data(restored.utf8))==id else {throw LibraryError.damage}
            entry["raw"]=restored
        }
        return entry
    }
    func commit(_ entry: [String:Any]) throws {
        guard let id=entry["id"] as? String,let raw=entry["raw"] as? String,
              CourseProof.digest(Data(raw.utf8))==id else {throw LibraryError.unknown}
        let file=units.appendingPathComponent(id+".json")
        if FileManager.default.fileExists(atPath:file.path) {
            _=try imported(file)
        } else {
            try JSONSerialization.data(withJSONObject:entry).write(to:file,options:.withoutOverwriting)
        }
    }
    func removeImported(_ ids:[String],subject:String?=nil,
                        trash:(URL)throws->Void={try FileManager.default.trashItem(at:$0,resultingItemURL:nil)})throws{
        let fm=FileManager.default
        guard !ids.isEmpty,Set(ids).count==ids.count,
              try units.resourceValues(forKeys:[.isSymbolicLinkKey]).isSymbolicLink==false else{throw LibraryError.format}
        let files=try ids.map{ id -> URL in
            guard id.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil else{throw LibraryError.format}
            let file=units.appendingPathComponent(id+".json")
            let entry=try imported(file)
            if let subject,entry["ext"] as? String=="json" {
                guard let text=entry["raw"] as? String,
                      let course=try JSONSerialization.jsonObject(with:Data(text.utf8)) as? [String:Any],
                      course["subject"] as? String==subject
                else{throw LibraryError.changed}
            }
            return file
        }
        let batch=root.appendingPathComponent("Luma-"+UUID().uuidString)
        try fm.createDirectory(at:batch,withIntermediateDirectories:false)
        var moved=[URL]()
        do{
            for file in files{
                try fm.moveItem(at:file,to:batch.appendingPathComponent(file.lastPathComponent))
                moved.append(file)
            }
            try trash(batch)
        }catch{
            for file in moved{try? fm.moveItem(at:batch.appendingPathComponent(file.lastPathComponent),to:file)}
            if (try? fm.contentsOfDirectory(atPath:batch.path).isEmpty)==true{try? fm.removeItem(at:batch)}
            throw error
        }
    }
    // Preserve the original course identifiers. Unit files are ordered by numeric suffix,
    // never by a lexical sort (it10 follows it2) or the order returned by the filesystem.
    static func courseFiles(in folder: URL) throws -> [URL] {
        let extra = folder.appendingPathComponent("units", isDirectory:true)
        let files = FileManager.default.fileExists(atPath:extra.path)
            ? try FileManager.default.contentsOfDirectory(at:extra,includingPropertiesForKeys:nil,options:.skipsHiddenFiles)
            : []
        var result = [URL]()
        for subject in ["it","chem","phy","bio","pol","his","geo"] {
            let first=folder.appendingPathComponent(subject+".json")
            if FileManager.default.fileExists(atPath:first.path) { result.append(first) }
            let numbered=files.filter {
                $0.lastPathComponent.range(of:"^"+subject+"[0-9]+[.]json$",options:.regularExpression) != nil
            }.sorted { lhs,rhs in
                let a=lhs.lastPathComponent, b=rhs.lastPathComponent
                let order=a.compare(b,options:.numeric)
                return order == .orderedSame ? a < b : order == .orderedAscending
            }
            result.append(contentsOf:numbered)
        }
        return result
    }
    func load() throws -> [String:Any] {
        ready=false
        var books: [[String:Any]] = []
        var errors: [String] = []
        builtins.removeAll()
        proofs.removeAll()
        studied.removeAll()
        archivedSlots.removeAll()
        if let folder = resources {
            for file in try Self.courseFiles(in:folder) {
                do {
                    var item = try read(file)
                    item["slot"]=file.lastPathComponent
                    books.append(item)
                    if let id=item["id"] as? String, let raw=item["raw"] as? String {
                        builtins[file.lastPathComponent]=(id,raw)
                    }
                }
                catch { errors.append("无法读取内置单元 " + file.lastPathComponent) }
            }
        }
        let urls = try FileManager.default.contentsOfDirectory(at:units, includingPropertiesForKeys:[.creationDateKey])
        for file in urls.filter({ $0.pathExtension == "json" }).sorted(by: { $0.lastPathComponent < $1.lastPathComponent }) {
            do {
                books.append(try imported(file))
            } catch { errors.append("一份导入资料损坏，已跳过（\(file.lastPathComponent.prefix(8))）。") }
        }
        var result: [String:Any] = ["items":books]
        provenance.removeAll()
        recovered=false
        preserve=false
        seen=try existing(record)
        var state: [String:Any]?
        if let data=seen {
            do { state=try Self.decode(data) }
            catch LibraryError.damage {
                recovered=true
                preserve=true
            }
        }
        if state == nil, let backup=try existing(previous) {
            do {state=try Self.decode(backup)}
            catch LibraryError.damage { /* Neither file is usable. Keep both for recovery. */ }
            recovered=true
        }
        if recovered {
            errors.append(state==nil ? "学习记录损坏，暂时无法恢复。继续学习时会先单独保存损坏的原档。" :
                "已恢复上一次保存的学习记录。异常文件会单独保留。")
        }
        if var profile=state {
            if let packed=profile.removeValue(forKey:"_builtInV1") as? String {
                provenance=try JSONDecoder().decode([String:CourseProof].self,from:Data(packed.utf8))
            }
            if Self.repairInk(&profile) {
                preserve=true
                errors.append("已跳过损坏的笔迹。其他进度可以继续使用，原档会单独保留。")
            }
            try migrate(&profile)
            rememberCourses(profile)
            result["state"]=profile
            if let paper=profile["paperStudy"] as? [String:Any],paper["chain"]==nil,
               let plans=paper["plans"] as? [[String:Any]] {
                // Restoring an earlier vault backup must also use its matching order file.
                let ids=Set(plans.compactMap{$0["id"] as? String})
                for name in ["paper-blocks-v3.json","paper-blocks-v2.json","paper-blocks-v1.json"] {
                    guard let seed=try? existing(root.appendingPathComponent(name)),seed.count<=1_048_576,
                          let descriptor=try? JSONSerialization.jsonObject(with:seed) as? [String:Any],
                          let tasks=descriptor["tasks"] as? [[String:Any]],!tasks.isEmpty,
                          tasks.allSatisfy({ids.contains(($0["nativePlanId"] ?? $0["planId"]) as? String ?? "")}),
                          let text=String(data:seed,encoding:.utf8) else{continue}
                    result["bookBlocks"]=text
                    break
                }
            }
        }
        result["errors"]=errors
        ready=true
        return result
    }

    private func existing(_ file:URL) throws -> Data? {
        guard FileManager.default.fileExists(atPath:file.path) else { return nil }
        let flags=try file.resourceValues(forKeys:[.isRegularFileKey,.isSymbolicLinkKey])
        guard flags.isRegularFile==true, flags.isSymbolicLink != true else { throw LibraryError.damage }
        return try Data(contentsOf:file)
    }

    private static func decode(_ data:Data) throws -> [String:Any] {
        guard let state=(try? JSONSerialization.jsonObject(with:data)) as? [String:Any] else {throw LibraryError.damage}
        guard let version=state["version"] as? Int else {throw LibraryError.damage}
        guard version==1 else {throw LibraryError.newer}
        guard let units=state["units"] as? [String:[String:Any]], state["days"] is [String:[String:Any]],
              let route=state["route"] as? String, ["start","book","quiz","end"].contains(route)
        else {throw LibraryError.damage}
        for rec in units.values {
            for field in ["answers","positions","models"] where rec[field] != nil {
                guard rec[field] is [String:[String:Any]] else {throw LibraryError.damage}
            }
            if let stars=rec["stars"], !(stars is [String]) {throw LibraryError.damage}
            if let ink=rec["ink"], !(ink is [String:[[String:Any]]]) {throw LibraryError.damage}
        }
        return state
    }

    // Reject invalid selectors and nonnumeric paths before drawing into the document.
    private static func repairInk(_ profile:inout [String:Any]) -> Bool {
        guard var units=profile["units"] as? [String:[String:Any]] else {return false}
        var changed=false
        for key in Array(units.keys) {
            guard var ink=units[key]?["ink"] as? [String:[[String:Any]]] else {continue}
            for route in ["book","quiz"] {
                guard let lines=ink[route] else {continue}
                let valid=lines.filter { path in
                    guard let id=path["id"] as? String,
                          id.range(of:"^[a-zA-Z0-9_-]+$",options:.regularExpression) != nil,
                          let points=path["points"] as? [[Double]], !points.isEmpty,
                          points.allSatisfy({$0.count==2 && $0.allSatisfy({$0.isFinite})}) else {return false}
                    return true
                }
                if lines.count != valid.count {ink[route]=valid; changed=true}
            }
            units[key]?["ink"]=ink
        }
        if changed {profile["units"]=units}
        return changed
    }

    private func proof(for slot:String) throws -> CourseProof? {
        guard let item=builtins[slot] else { return nil }
        if let cached=proofs[slot] {return cached}
        let value=try CourseProof(item.id,item.raw)
        proofs[slot]=value
        return value
    }

    private static func shelfIDs(_ state:[String:Any]) -> Set<String> {
        guard let shelf=state["shelf"] as? [String:Any] else {return []}
        let editions=shelf["editions"] as? [String:Any] ?? [:]
        return Set(["hidden","order"].flatMap{shelf[$0] as? [String] ?? []}).union(editions.keys)
    }

    // Only bundled files have slots. Imports cannot claim one via their filename or JSON.
    private func migrate(_ profile: inout [String:Any]) throws {
        let shelfIDs=Self.shelfIDs(profile)
        guard var units=profile["units"] as? [String:[String:Any]], !units.isEmpty || !shelfIDs.isEmpty else {return}
        if let url=resources?.appendingPathComponent("Web/migration-0.3.json"),
           let data=try existing(url) {
            let original=try JSONDecoder().decode([String:CourseProof].self,from:data)
            for (slot,old) in original where provenance[slot]==nil && (units[old.id] != nil || shelfIDs.contains(old.id)) {
                provenance[slot]=old
            }
        }
        var days=profile["days"] as? [String:[String:Any]] ?? [:]
        var shelfChanges=[String:String]()
        for (slot,old) in provenance {
            guard let item=builtins[slot],old.id != item.id,
                  let updated=try? proof(for:slot),old.identity==updated.identity else { continue }
            if shelfIDs.contains(old.id) {shelfChanges[old.id]=item.id}
            guard let source=units[old.id] else {continue}
            // Preserve both versions on a conflict; only the active pointer should follow the update.
            let copy=units[item.id] ?? updated.transfer(source,from:old)
            preserve=true
            if units[item.id]==nil {units[item.id]=copy}
            if profile["current"] as? String == old.id {
                profile["current"]=item.id
                let resume=copy["route"] as? String ?? "book"
                if copy["completed"]==nil || profile["route"] as? String != "end" {
                    profile["resume"]=resume
                    if profile["route"] as? String != "start" {profile["route"]=resume}
                }
            }
            for date in Array(days.keys) {
                if days[date]?["id"] as? String == old.id {days[date]?["id"]=item.id}
                // A day may include retries for several books. Only carry over
                // attempts on the very same exercise; retain the older ledger.
                guard var retries=days[date]?["relearned"] as? [String:Any],
                      let prior=retries[old.id] as? [String],
                      retries[item.id]==nil || retries[item.id] is [String] else {continue}
                let eligible=prior.filter{old.questions[$0] != nil && old.questions[$0]==updated.questions[$0]}
                guard !eligible.isEmpty else {continue}
                var kept=Set<String>()
                retries[item.id]=((retries[item.id] as? [String] ?? [])+eligible).filter{kept.insert($0).inserted}
                days[date]?["relearned"]=retries
            }
        }
        // A course can be hidden or sorted before its first visit. Never manufacture
        // study activity for these entries, and only remap exact IDs in list fields.
        if !shelfChanges.isEmpty,var shelf=profile["shelf"] as? [String:Any] {
            for field in ["hidden","order"] {
                if let ids=shelf[field] as? [String] {shelf[field]=ids.map{shelfChanges[$0] ?? $0}}
            }
            if var editions=shelf["editions"] as? [String:Any] {
                for (from,to) in shelfChanges where from != to && editions[to]==nil {
                    editions[to]=editions.removeValue(forKey:from)
                }
                shelf["editions"]=editions
            }
            profile["shelf"]=shelf
            preserve=true
        }
        profile["days"]=days
        profile["units"]=units
    }

    func write(_ json: String) throws {
        guard try ready || existing(record)==nil else {throw LibraryError.changed}
        var state=try Self.decode(Data(json.utf8))
        let records=state["units"] as? [String:Any] ?? [:]
        let shelfIDs=Self.shelfIDs(state)
        for (slot,item) in builtins where (records[item.id] != nil || shelfIDs.contains(item.id)) && provenance[slot]?.id != item.id {
            if let value=try? proof(for:slot) { provenance[slot]=value }
        }
        if !provenance.isEmpty {
            let encoder=JSONEncoder()
            encoder.outputFormatting = [.sortedKeys]
            state["_builtInV1"]=String(decoding:try encoder.encode(provenance),as:UTF8.self)
        }
        let data=try JSONSerialization.data(withJSONObject:state,options:[.sortedKeys])
        // Archiving is best-effort and runs only after a successful save and unlock.
        var saved=false
        defer { if saved {rememberCourses(state)} }
        // Guard against a second running copy saving over this session.
        let lock=open(root.appendingPathComponent(".progress.lock").path,O_CREAT|O_RDWR|O_NOFOLLOW,0o600)
        guard lock >= 0 else {throw LibraryError.unknown}
        defer {close(lock)}
        guard flock(lock,LOCK_EX|LOCK_NB)==0, try existing(record)==seen else {throw LibraryError.changed}
        if data==seen {saved=true;return}
        if let old=seen {
            let firstBlocks=(state["paperStudy"] as? [String:Any])?["chain"] != nil &&
                ((try? Self.decode(old))?["paperStudy"] as? [String:Any])?["chain"] == nil
            if preserve || firstBlocks {
                let name="progress-original-"+CourseProof.digest(old)+".json"
                let archive=root.appendingPathComponent(name)
                if let saved=try existing(archive) {
                    guard saved==old else {throw LibraryError.changed}
                } else {
                    try old.write(to:archive,options:.withoutOverwriting)
                }
            }
            if !recovered {try old.write(to:previous,options:.atomic)}
        }
        try data.write(to:record, options:.atomic)
        seen=data
        ready=true
        preserve=false
        recovered=false
        saved=true
    }
}

// Private to this course vault. Never put originals under Units (imports) or
// in the progress document, both of which can travel in an external backup.
extension Library {
    private static func studiedCourse(_ record:[String:Any])->Bool {
        // Core.unit also creates empty containers on the welcome screen.
        if let route=record["route"] as? String, ["book","quiz"].contains(route) {return true}
        if let seconds=record["seconds"] as? NSNumber,CFGetTypeID(seconds) != CFBooleanGetTypeID(),
           seconds.doubleValue>0 {return true}
        if ["completed","webPractice"].contains(where:{!(record[$0] as? String ?? "").isEmpty}) {return true}
        if ["answers","reviews","models","positions","notes","confirmedSections"].contains(where:{!(record[$0] as? [String:Any] ?? [:]).isEmpty}) {return true}
        if ["marks","stars"].contains(where:{!(record[$0] as? [Any] ?? []).isEmpty}) {return true}
        return (record["ink"] as? [String:[Any]] ?? [:]).values.contains{!$0.isEmpty}
    }

    private func rememberCourses(_ profile:[String:Any]) {
        guard !builtins.isEmpty else {return}
        let records=profile["units"] as? [String:[String:Any]] ?? [:]
        studied=Set(records.compactMap{ CourseArchive.digestName($0.key) && Self.studiedCourse($0.value) ? $0.key : nil })
        for (slot,item) in builtins where studied.contains(item.id) && !archivedSlots.contains(slot) {
            guard (try? proof(for:slot)) != nil else {continue}
            if CourseArchive.store(root,slot,item.id,Data(item.raw.utf8)) {
                archivedSlots.insert(slot)
            }
        }
    }

    // Only offer a past version when the record, current slot and subject/title
    // all agree. A stale entry in the index never authorizes a subsequent open.
    private func visitArchive(only:String?=nil, _ receive:([String:String],String)->Void) {
        guard ready,!builtins.isEmpty,!studied.isEmpty else {return}
        var wanted=studied.subtracting(builtins.values.map(\.id))
        if let id=only {wanted.formIntersection([id])}
        guard !wanted.isEmpty else {return}
        do {guard try existing(record)==seen else {return}} catch {return}
        var sources=[(root,"CourseArchive")]
        if let resources {sources.append((resources,"LegacyUnits"))}
        for (base,subfolder) in sources {
            let source=CourseArchive.directory(base,subfolder,create:false)
            guard source>=0 else {continue}
            defer {close(source)}
            for slot in builtins.keys.sorted() {
                if wanted.isEmpty {return}
                let dir=CourseArchive.child(source,slot,create:false)
                guard dir>=0 else {continue}
                defer {close(dir)}
                let ids=CourseArchive.entries(dir,wanted:wanted)
                guard !ids.isEmpty,let current=try? proof(for:slot) else {continue}
                for id in ids where wanted.contains(id) {
                    guard let raw=try? CourseArchive.read(dir,id),
                          let old=try? CourseProof(id,raw),old.identity==current.identity else {continue}
                    receive(["id":id,"current":current.id,"slot":slot],raw)
                    wanted.remove(id)
                }
            }
        }
    }

    func archiveIndex()->[[String:String]] {
        var entries=[[String:String]]()
        visitArchive {meta,_ in entries.append(meta)}
        return entries.sorted{($0["slot"] ?? "",$0["id"] ?? "") < ($1["slot"] ?? "",$1["id"] ?? "")}
    }

    func archived(_ id:String)throws -> [String:Any] {
        guard CourseArchive.digestName(id) else {throw LibraryError.archive}
        var result:[String:Any]?
        visitArchive(only:id){meta,raw in
            guard let slot=meta["slot"] else {return}
            result=["name":String(slot.dropLast(5)),"id":id,"slot":slot,"raw":raw,"ext":"json"]
        }
        guard let result else {throw LibraryError.archive}
        return result
    }
}

// Every directory below the trusted root is opened relative to the preceding
// descriptor. Files must be regular, single-link and no larger than a course.
private enum CourseArchive {
    private static let directoryFlags=O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC
    static func digestName(_ id:String)->Bool {
        id.utf8.count==64 && id.utf8.allSatisfy{ (48...57).contains($0) || (97...102).contains($0) }
    }
    static func directory(_ base:URL,_ name:String,create:Bool)->Int32 {
        let fd=Darwin.open(base.path,directoryFlags)
        guard fd>=0 else {return -1}
        defer {close(fd)}
        return child(fd,name,create:create)
    }
    static func child(_ parent:Int32,_ name:String,create:Bool)->Int32 {
        guard !name.isEmpty,!name.contains("/"),name != ".",name != ".." else {return -1}
        if create && mkdirat(parent,name,0o700) != 0 && errno != EEXIST {return -1}
        let fd=openat(parent,name,directoryFlags)
        if fd>=0 && create {
            var s=stat()
            guard fstat(fd,&s)==0,s.st_uid==geteuid(),s.st_mode & 0o077==0 else {close(fd);return -1}
        }
        return fd
    }
    static func entries(_ dir:Int32,wanted:Set<String>)->[String] {
        let copy=dup(dir)
        guard copy>=0 else {return []}
        guard let stream=fdopendir(copy) else {close(copy);return []}
        defer {closedir(stream)}
        var ids=[String]()
        while let item=readdir(stream) {
            guard item.pointee.d_namlen==69 else {continue}
            let name=withUnsafePointer(to:&item.pointee.d_name){
                String(cString:UnsafeRawPointer($0).assumingMemoryBound(to:CChar.self))
            }
            let id=String(name.dropLast(5))
            if name.hasSuffix(".json"),wanted.contains(id) {ids.append(id)}
        }
        return ids
    }
    static func read(_ dir:Int32,_ id:String)throws->String {
        let fd=openat(dir,id+".json",O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC)
        guard fd>=0 else {throw LibraryError.archive}
        defer {close(fd)}
        var s=stat()
        guard fstat(fd,&s)==0,s.st_mode & S_IFMT == S_IFREG,s.st_nlink==1,
              s.st_size>0,s.st_size<=8_388_608 else {throw LibraryError.archive}
        let input=FileHandle(fileDescriptor:fd,closeOnDealloc:false)
        guard let data=try input.read(upToCount:Int(s.st_size)+1),data.count==s.st_size,
              CourseProof.digest(data)==id,let raw=exactUTF8(data) else {throw LibraryError.archive}
        return raw
    }
    static func store(_ root:URL,_ slot:String,_ id:String,_ data:Data)->Bool {
        guard data.count<=8_388_608,CourseProof.digest(data)==id else {return false}
        let archive=directory(root,"CourseArchive",create:true)
        guard archive>=0 else {return false}
        defer {close(archive)}
        let dir=child(archive,slot,create:true)
        guard dir>=0 else {return false}
        defer {close(dir)}
        let final=id+".json"
        var info=stat()
        if fstatat(dir,final,&info,AT_SYMLINK_NOFOLLOW)==0 {return (try? read(dir,id)) != nil}
        guard errno==ENOENT else {return false}
        let temp="."+UUID().uuidString
        let fd=openat(dir,temp,O_CREAT|O_EXCL|O_WRONLY|O_NOFOLLOW|O_CLOEXEC,0o600)
        guard fd>=0 else {return false}
        defer {close(fd);unlinkat(dir,temp,0)}
        do {
            try FileHandle(fileDescriptor:fd,closeOnDealloc:false).write(contentsOf:data)
            return renameatx_np(dir,temp,dir,final,UInt32(RENAME_EXCL))==0
        } catch {return false}
    }
}

// The baseline contains only SHA-256 digests and local identifiers, never course text.
// The same evidence is saved for each visited built-in so future updates may skip releases.
struct CourseProof: Codable {
    let id:String, identity:String, book:String, quiz:String
    var sections=[String:String](), questions=[String:String](), blocks=[String:String]()
    // Only an in-memory target needs the original reading order. Do not
    // change the proof format in progress files or bundled 0.3 baselines.
    private var readingOrder=[String]()
    private enum CodingKeys:String,CodingKey {case id,identity,book,quiz,sections,questions,blocks}
    static func digest(_ data:Data) -> String {
        SHA256.hash(data:data).map{String(format:"%02x",$0)}.joined()
    }
    private static func hash(_ value:Any) throws -> String {
        try digest(JSONSerialization.data(withJSONObject:value,options:[.sortedKeys,.withoutEscapingSlashes]))
    }
    init(_ id:String,_ raw:String) throws {
        guard let unit=try JSONSerialization.jsonObject(with:Data(raw.utf8)) as? [String:Any],
              let title=unit["title"] as? String,let subject=unit["subject"] as? String,
              let content=unit["sections"] as? [[String:Any]],let items=unit["questions"] as? [[String:Any]],
              !content.isEmpty, !title.isEmpty, !subject.isEmpty else {throw LibraryError.format}
        self.id=id
        identity=try Self.hash([subject,title])
        book=try Self.hash(content)
        quiz=try Self.hash(items)
        blocks["cover"]=try Self.hash([identity,unit["volume"] ?? "",unit["minutes"] ?? "",items.count])
        for (index,section) in content.enumerated() {
            guard let key=section["id"] as? String,sections[key]==nil,let heading=section["title"] as? String,
                  let body=section["body"] as? [String],!body.isEmpty else {throw LibraryError.format}
            sections[key]=try Self.hash(section)
            readingOrder.append(key)
            blocks["h-"+key]=try Self.hash([index,heading])
            for (name,values) in [("b",body),("a",section["after"] as? [String] ?? [])] {
                for (i,text) in values.enumerated() {
                    blocks["\(name)-\(key)-\(i)"]=try Self.hash([heading,text])
                }
            }
            if let page=section["originalPage"] {blocks["pdf-"+key]=try Self.hash(page)}
            if let table=section["table"] {blocks["t-"+key]=try Self.hash([heading,table])}
            if section["model"] != nil {blocks["m-"+key]=sections[key]}
        }
        for question in items {
            guard let key=question["id"] as? String,questions[key]==nil else {throw LibraryError.format}
            questions[key]=try Self.hash(question)
        }
    }

    func transfer(_ record:[String:Any],from old:CourseProof) -> [String:Any] {
        guard identity==old.identity else {return [:]}
        let sameBody=book==old.book,sameQuiz=quiz==old.quiz
        var out=[String:Any]()
        let sameSections=Set(sections.keys.filter{sections[$0]==old.sections[$0]})
        let sameQuestions=Set(questions.keys.filter{questions[$0]==old.questions[$0]})
        let safeReading=Set(blocks.keys.filter{blocks[$0]==old.blocks[$0]})
        let safePractice=Set(sameQuestions.flatMap{["q-"+$0,"answer-"+$0,"material-"+$0]})
        let answers=(record["answers"] as? [String:Any] ?? [:]).filter{sameQuestions.contains($0.key)}
        out["answers"]=answers
        // A confirmation belongs to the exact section that was read. Never
        // apply it to rewritten text or silently approve a replacement quiz.
        if sameQuiz,let marks=record["confirmedSections"] as? [String:String] {
            out["confirmedSections"]=marks.filter{sameSections.contains($0.key)}
        }
        out["stars"]=(record["stars"] as? [String] ?? []).filter(sameSections.contains)
        out["models"]=(record["models"] as? [String:Any] ?? [:]).filter{sameSections.contains($0.key)}
        if let marks=record["marks"] as? [[String:Any]] {
            out["marks"]=marks.filter{mark in
                guard let block=mark["block"] as? String,let quote=mark["quote"] as? String,
                      !quote.isEmpty,quote.utf16.count<=2400 else{return false}
                return safeReading.contains(block)
            }
        }
        // Notes summarize an entire section. A single matching paragraph is insufficient.
        if let notes=record["notes"] as? [String:Any] {
            var kept=[String:[String:Any]]()
            for (sid,value) in notes where sameSections.contains(sid) {
                guard let note=value as? [String:Any],let text=note["text"] as? String,!text.isEmpty else {continue}
                var copy:[String:Any]=["text":text]
                copy["day"]=note["day"] as? String
                if let anchor=note["anchor"] as? String,safeReading.contains(anchor),
                   ["h-"+sid,"t-"+sid,"m-"+sid].contains(anchor) ||
                    anchor.hasPrefix("b-"+sid+"-") || anchor.hasPrefix("a-"+sid+"-") {
                    copy["anchor"]=anchor
                }
                if let more=note["related"] as? [[String:Any]]{
                    var seen=Set([copy["anchor"] as? String ?? ""])
                    let related=more.compactMap{entry -> [String:String]? in
                        guard let value=entry["text"] as? String,!value.isEmpty,
                              let block=entry["anchor"] as? String,safeReading.contains(block),
                              block.hasPrefix("b-"+sid+"-") || block.hasPrefix("a-"+sid+"-"),
                              seen.insert(block).inserted else{return nil}
                        return ["text":value,"anchor":block,"day":entry["day"] as? String ?? ""]
                    }
                    if !related.isEmpty{copy["related"]=related}
                }
                kept[sid]=copy
            }
            out["notes"]=kept
        }
        if let reviews=record["reviews"] as? [String:Any] {
            var kept=[String:[String:Any]]()
            for (qid,value) in reviews where sameQuestions.contains(qid) {
                guard let review=value as? [String:Any],let day=review["day"] as? String,
                      let right=review["correct"] as? NSNumber,CFGetTypeID(right)==CFBooleanGetTypeID(),
                      let count=review["streak"] as? NSNumber,CFGetTypeID(count) != CFBooleanGetTypeID(),
                      let streak=count as? Int,streak>=0 else {continue}
                kept[qid]=["day":day,"correct":right.boolValue,"streak":streak]
                for flag in ["guess","limited","written","skipped","everUnsteady"] {
                    if let b=review[flag] as? NSNumber,CFGetTypeID(b)==CFBooleanGetTypeID(){kept[qid]?[flag]=b.boolValue}
                }
                if let selfCheck=review["selfCheck"] as? String, ["right","partial","wrong","pending","skipped"].contains(selfCheck) {
                    kept[qid]?["selfCheck"]=selfCheck
                }
                if let history=review["trail"] as? [[String]] {
                    let tags:Set<String>=["right","wrong","guess","guessWrong","limited","skip","selfRight","selfPartial","selfWrong","selfSkip"]
                    kept[qid]?["trail"]=Array(history.suffix(32).filter{entry in
                        entry.count==2 && tags.contains(entry[1]) &&
                        entry[0].range(of:"^[0-9]{4}-[0-9]{2}-[0-9]{2}$",options:.regularExpression) != nil
                    })
                }
            }
            out["reviews"]=kept
        }
        // Historical duration is not completion evidence. Do not carry it to an entirely
        // different lesson that reuses a file name, subject and title.
        if !sameSections.isEmpty || !sameQuestions.isEmpty,
           let seconds=record["seconds"] as? NSNumber,CFGetTypeID(seconds) != CFBooleanGetTypeID(),
           seconds.doubleValue.isFinite,seconds.doubleValue>=0 {
            out["seconds"]=seconds
        }
        if sameBody {out["webPractice"]=record["webPractice"] as? String}
        let ink=record["ink"] as? [String:[[String:Any]]] ?? [:]
        let positions=record["positions"] as? [String:[String:Any]] ?? [:]
        var copiedInk=[String:[[String:Any]]](),anchors=[String:[String:Any]]()
        for (route,safe,same) in [("book",safeReading,sameBody),("quiz",safePractice,sameQuiz)] {
            copiedInk[route]=(ink[route] ?? []).filter{safe.contains($0["id"] as? String ?? "")}
            guard var anchor=positions[route] else {continue}
            if let focus=anchor["focus"] as? String,!sameQuestions.contains(focus) {anchor.removeValue(forKey:"focus")}
            if let block=anchor["id"] as? String {
                guard safe.contains(block) else {continue}
            } else if !same {continue}
            if !same {anchor["atEnd"]=false}
            anchors[route]=anchor
        }
        out["ink"]=copiedInk
        out["positions"]=anchors
        let canResumeQuiz = !questions.isEmpty && (anchors["quiz"] != nil || !answers.isEmpty)
        if record["route"] as? String=="quiz" && canResumeQuiz {out["route"]="quiz"}
        else if anchors["book"] != nil {out["route"]="book"}
        if canResumeQuiz && record["returning"] as? Bool==true {out["returning"]=true}
        let completed=record["completed"] as? String
        let pending=completed==nil ? record["revision"] as? [String:Any] : nil
        if sameBody && sameQuiz {
            out["completed"]=completed
            out["revision"]=pending
        } else if let prior=completed ?? (pending?["prior"] as? String),
                  !sameSections.isEmpty || !sameQuestions.isEmpty {
            let changed=Set(sections.keys).subtracting(sameSections)
            let outstanding=changed.union(pending?["sections"] as? [String] ?? [])
            let order=readingOrder.isEmpty ? sections.keys.sorted() : readingOrder
            let additions=order.filter(outstanding.contains)
            let fresh=Set(questions.keys).subtracting(sameQuestions)
            let inherited=Set(pending?["questionIDs"] as? [String] ?? []).intersection(sameQuestions)
            let known=fresh.union(inherited).sorted()
            // Old releases retained only a count. Preserve it when all those
            // exercises still exist, without inventing identities for them.
            let priorCount=min(old.questions.count,max(0,pending?["questions"] as? Int ?? 0))
            let untracked=max(0,priorCount-(pending?["questionIDs"] as? [String] ?? []).count)
            let uncertain=max(0,untracked-(old.questions.count-sameQuestions.count))
            let extra=min(questions.count,known.count+uncertain)
            if additions.isEmpty && extra==0 {
                out["completed"]=prior
            } else {
                out["revision"]=["prior":prior,"sections":additions,"questions":extra,"questionIDs":known] as [String:Any]
            }
            if !changed.isEmpty,let first=additions.first {
                anchors["book"]=["id":"h-"+first,"dy":24,"section":first,"atEnd":false]
                out["positions"]=anchors
                out["route"]="book"
                out.removeValue(forKey:"returning")
            }
        }
        return out
    }
}

// The import ID covers every byte, including a UTF-8 BOM. Foundation's
// String(data:encoding:) can strip that prefix and break commit verification.
private func exactUTF8(_ data: Data) -> String? {
    if #available(macOS 15, *) { return String(validating:data,as:UTF8.self) }
    let text = String(decoding:data,as:UTF8.self)
    return text.utf8.elementsEqual(data) ? text : nil
}
