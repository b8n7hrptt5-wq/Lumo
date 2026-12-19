import Foundation
import CryptoKit

enum ReaderRole:String,Codable,CaseIterable {
    case student,parent
    var title:String {self == .parent ? "我是家长":"我自己学"}
    var folder:String {self == .parent ? "Luma 家长":"Luma 自用"}
    var file:String {self == .parent ? "Family.json":"Study.json"}
}
struct Topic:Codable,Identifiable,Hashable {
    let id,subject,unit,title:String
    let body:[String]
    var macDone:Bool?
    var table:[[String]]?
    var after:[String]?
    var starred=false,pageOnly=false,interactive=false
}
struct Drill:Codable,Identifiable,Hashable {
    let id,topic,stem:String
    let options:[String]
    let key:Int
    let reason,detail,source:String
}
struct Assignment:Codable {
    let topic,kind:String
    let minutes:Int
    let done,optional:Bool
}
struct Student:Codable {
    let date:String,topics:[Topic],drills:[Drill],tasks:[Assignment]
    struct Exam:Codable {let subject,date:String}
    var exams:[Exam]?
    var resume:String?
    let streak:Int,unlocked:[String]
    func topic(_ id:String?)->Topic?{topics.first{$0.id==id}}
}
struct Snapshot:Codable {
    struct Payload:Codable {let report:Report;let student:Student?}
    let version:Int,role:ReaderRole,token:String,revision:Int,payload:Payload
    static func checked(_ data:Data,role:ReaderRole,token:String?=nil,minimum:Int=0)throws->Self{
        guard data.count<=34*1024*1024,let s=try? JSONDecoder().decode(Self.self,from:data),s.version==1,
              s.role==role,UUID(uuidString:s.token) != nil,token==nil || token==s.token,
              (role == .student)==(s.payload.student != nil) else{throw SyncIssue.mismatch}
        guard s.revision>=minimum,s.revision>0,s.revision<4_000_000_000_000 else{throw SyncIssue.stale}
        let report=try Report.decode(JSONEncoder().encode(s.payload.report))
        if let a=s.payload.student {
            let ids=Set(a.topics.map(\.id))
            guard a.date==report.days.last?.date, ids.count==a.topics.count,a.streak>=0,a.unlocked.count<=20,
                  a.topics.allSatisfy({ !$0.body.isEmpty && !$0.title.isEmpty && !$0.id.isEmpty && $0.id.count<256 }),
                  a.tasks.allSatisfy({ids.contains($0.topic) && (0...100000).contains($0.minutes)}),
                  Set(a.drills.map(\.id)).count==a.drills.count,
                  a.drills.allSatisfy({ids.contains($0.topic) && (2...9).contains($0.options.count) && $0.options.indices.contains($0.key)}) else{throw SyncIssue.invalid}
        }
        return s
    }
}
enum SyncIssue:String,LocalizedError,Error {
    case invalid="数据不完整，已保留上次内容。"
    case mismatch="身份或课程库不匹配，请重新选择对应文件夹。"
    case stale="云端版本较旧，保留本机较新内容。"
    case unavailable="请检查云盘和文件夹权限，稍后会自动重试。"
    case download="文件尚未下载完成，请在「文件」中确认下载后重试。"
    case conflict="文件有多个版本，请在云盘处理冲突后刷新。"
    var errorDescription:String? {rawValue}
}
struct StudyProgress:Codable {
    var topic:String?
    var scores=[String:Bool]()
    // Local only. A replacement exercise can reuse the same unit and question IDs.
    var removedDrills:[String:String]?
    private static func fingerprint(_ drill:Drill)->String{
        let parts=[drill.topic,drill.stem]+drill.options+[String(drill.key)]
        return SHA256.hash(data:Data(parts.map{"\($0.utf8.count):"+$0}.joined().utf8)).map{String(format:"%02x",$0)}.joined()
    }
    func removed(_ drill:Drill)->Bool{
        guard let value=removedDrills?[drill.id] else{return false}
        return value==Self.fingerprint(drill)
    }
    mutating func setRemoved(_ drill:Drill,_ flag:Bool){
        if flag {
            if removedDrills==nil {removedDrills=[:]}
            removedDrills?[drill.id]=Self.fingerprint(drill)
        } else {removedDrills?[drill.id]=nil}
    }
    var favorites=[String:Bool]()
    var outfit:String?
    var edited:Double=0
    func data(_ book:Snapshot)throws->Data {
        struct Info:Encodable {let token:String,topic:String?,title:String?,done:Int,right:Int,date:Double}
        let t=book.payload.student?.topic(topic)
        return try JSONEncoder().encode(Info(token:book.token,topic:t?.id,title:t?.title,done:scores.count,right:scores.values.filter{$0}.count,date:edited))
    }
}
struct Connection:Codable {
    var bookmark:Data
    var token:String
    var role:ReaderRole
}
enum LocalPocket {
    static var folder:URL {URL.applicationSupportDirectory.appendingPathComponent("Pocket",isDirectory:true)}
    static func store<T:Encodable>(_ item:T,_ name:String)throws{
        var dir=folder
        try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true)
        var flags=URLResourceValues();flags.isExcludedFromBackup=true
        try dir.setResourceValues(flags)
        try JSONEncoder().encode(item).write(to:dir.appendingPathComponent(name),options:[.atomic,.completeFileProtection])
    }
    static func load<T:Decodable>(_ type:T.Type,_ name:String)->T?{
        try? JSONDecoder().decode(type,from:Data(contentsOf:folder.appendingPathComponent(name)))
    }
    static func clear(_ name:String)throws{
        let url=folder.appendingPathComponent(name)
        if FileManager.default.fileExists(atPath:url.path){try FileManager.default.removeItem(at:url)}
    }
}
actor Drive {
    static let shared=Drive()
    struct Result{let link:Connection;let book:Snapshot?;let written:Double}
    private var stamp:Date?
    private var previous=""
    func update(folder:URL?=nil,role:ReaderRole,link:Connection?,current:Snapshot?,progress:StudyProgress?,force:Bool)throws->Result{
        var stale=false
        let url:URL
        if let folder{url=folder}
        else if let link {url=try URL(resolvingBookmarkData:link.bookmark,options:.withoutUI,relativeTo:nil,bookmarkDataIsStale:&stale)}
        else {throw SyncIssue.unavailable}
        let scoped=url.startAccessingSecurityScopedResource()
        defer{if scoped{url.stopAccessingSecurityScopedResource()}}
        let bookmark=try (link == nil || stale) ? url.bookmarkData(options:.minimalBookmark,includingResourceValuesForKeys:nil,relativeTo:nil):link!.bookmark
        let file=url.appendingPathComponent(role.file)
        let manager=FileManager.default
        let meta:URLResourceValues
        do{meta=try file.resourceValues(forKeys:[.contentModificationDateKey,.isSymbolicLinkKey,.isRegularFileKey,.fileSizeKey,.ubiquitousItemDownloadingStatusKey,.ubiquitousItemHasUnresolvedConflictsKey])}
        catch{
            if manager.fileExists(atPath:url.appendingPathComponent(role == .parent ? "Study.json":"Family.json").path){throw SyncIssue.mismatch}
            try? manager.startDownloadingUbiquitousItem(at:file);throw SyncIssue.download
        }
        guard meta.isSymbolicLink != true,meta.isRegularFile==true,(meta.fileSize ?? Int.max)<=34*1024*1024 else{throw SyncIssue.invalid}
        if meta.ubiquitousItemHasUnresolvedConflicts==true{throw SyncIssue.conflict}
        if let status=meta.ubiquitousItemDownloadingStatus,status != .current{
            try? manager.startDownloadingUbiquitousItem(at:file)
            if status == .notDownloaded {throw SyncIssue.download}
        }
        var book=current,io:NSError?,failure:Error?
        if force || current==nil || previous != link?.token || stamp==nil || stamp != meta.contentModificationDate {
            NSFileCoordinator().coordinate(readingItemAt:file,options:.withoutChanges,error:&io){local in
                do{
                    let handle=try FileHandle(forReadingFrom:local);defer{try? handle.close()}
                    book=try Snapshot.checked(handle.read(upToCount:34*1024*1024+1) ?? Data(),role:role,token:link?.token,minimum:current?.revision ?? 0)
                }catch{failure=error}
            }
            if let e=io{throw e};if let e=failure{throw e}
        }
        guard let data=book else{throw SyncIssue.invalid}
        stamp=meta.contentModificationDate;previous=data.token
        var written:Double=0
        if role == .student,link?.token==data.token,let progress,progress.edited>0{
            let out=url.appendingPathComponent("Phone.json")
            let contents=try progress.data(data)
            NSFileCoordinator().coordinate(writingItemAt:out,options:.forReplacing,error:&io){dest in
                do{
                    if manager.fileExists(atPath:dest.path){
                        let flags=try dest.resourceValues(forKeys:[.isSymbolicLinkKey,.isRegularFileKey,.ubiquitousItemHasUnresolvedConflictsKey])
                        guard flags.isRegularFile==true, flags.isSymbolicLink != true, flags.ubiquitousItemHasUnresolvedConflicts != true else{throw SyncIssue.conflict}
                    }
                    try contents.write(to:dest,options:.atomic)
                }catch{failure=error}
            }
            if let e=io{throw e};if let e=failure{throw e}
            written=progress.edited
        }
        return Result(link:Connection(bookmark:bookmark,token:data.token,role:role),book:data.revision==current?.revision ? nil:data,written:written)
    }
}
