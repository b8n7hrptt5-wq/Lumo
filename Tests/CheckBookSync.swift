import Foundation

// Exercise both ends of the private document protocol using a temporary local folder.
// Both payloads are produced by the shipping schedule engine.
@main enum BookSyncCheck {
    static func main() async throws {
        let args=CommandLine.arguments
        let root=URL(fileURLWithPath:args[1],isDirectory:true)
        let seed=try String(contentsOf:root.appendingPathComponent("seed.json"),encoding:.utf8)
        let next=try String(contentsOf:root.appendingPathComponent("after.json"),encoding:.utf8)
        let report=Report.empty
        let s=Student(date:report.days.last!.date,topics:[],drills:[],tasks:[],bookBlocks:seed,streak:0,unlocked:[])
        let encoded=try JSONEncoder().encode(Snapshot.Payload(report:report,student:s))
        let json=String(decoding:encoded,as:UTF8.self)
        let token=try PocketFile.create(parent:false,root:root)
        let folder=try PocketFile.folder(token,false,root:root)
        try PocketFile.publish(json,token:token,parent:false,revision:1,root:root)
        let receive=try await Drive.shared.update(folder:folder,role:.student,link:nil,current:nil,progress:nil,force:true)
        guard let initial=receive.book,initial.payload.student?.bookBlocks==seed else{throw SyncIssue.invalid}
        _=try await Drive.shared.update(role:.student,link:receive.link,current:initial,progress:nil,force:true,blocks:next)
        guard try PocketFile.reading(token,root:root)==next else{throw SyncIssue.invalid}
        try PocketFile.publish(json,token:token,parent:false,revision:2,root:root)
        let stale=try await Drive.shared.update(role:.student,link:receive.link,current:initial,progress:nil,force:true,blocks:seed)
        guard stale.book?.revision==2,try PocketFile.reading(token,root:root)==next else{throw SyncIssue.stale}
        let parent=try PocketFile.create(parent:true,root:root)
        do{
            try PocketFile.publish(json,token:parent,parent:true,revision:1,root:root)
            throw SyncIssue.invalid
        }catch PocketFile.Issue.invalid{}
        let only=try JSONEncoder().encode(Snapshot.Payload(report:report,student:nil))
        try PocketFile.publish(String(decoding:only,as:UTF8.self),token:parent,parent:true,revision:1,root:root)
        let shared=try PocketFile.folder(parent,true,root:root)
        let read=try await Drive.shared.update(folder:shared,role:.parent,link:nil,current:nil,progress:nil,force:true)
        _=try await Drive.shared.update(role:.parent,link:read.link,current:read.book,progress:nil,force:true,blocks:next)
        guard read.book?.payload.student==nil,!FileManager.default.fileExists(atPath:shared.appendingPathComponent("Reading.json").path) else{throw SyncIssue.invalid}
        print("PASS student schedule delivery, phone return, stale revision guard, private parent isolation")
    }
}
