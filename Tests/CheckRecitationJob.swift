import Foundation
import Combine

// Compile the iOS task owner on the host with deterministic network and lifecycle events.
enum UIBackgroundTaskIdentifier {case invalid,active}
@MainActor final class UIApplication {
    static let shared=UIApplication()
    var opened=0
    func beginBackgroundTask(withName:String,expirationHandler:@escaping ()->Void)->UIBackgroundTaskIdentifier {opened+=1;return .active}
    func endBackgroundTask(_ id:UIBackgroundTaskIdentifier){opened-=1}
}
@MainActor final class Family {
    var cloud=true,workspaceID="QA",model="test",topics=[Topic]()
    let job=RecitationJob()
}
@MainActor enum Transport{
    static var queries=[String](),calls=0
    static func searchHints(_ s:String) async throws ->String {queries.append(s);return "线索"+s}
    static func completion(_ m:[[String:String]],_ model:String,reciting:Bool) async throws->String{
        calls+=1
        try await Task.sleep(nanoseconds:20_000_000)
        if m[1]["content"]!.contains("故障节"){return "没有条目"}
        if calls==1{return "1｜位移｜"}
        if calls==2{precondition(m[1]["content"]!.contains("线索位移 定义"))}
        return "位移：回到起点时位移为【零】。"
    }
}
@main enum JobCheck {
    @MainActor static func main()async throws{
        let f=Family()
        f.topics=[Topic(id:"a",subject:"物理",unit:"运动",title:"位移",body:["回到起点时位移为零。"])]
        let parts=try Recitation.chunks(f.topics[0])
        func leavePicker(_ b:Recitation.Batch,_ search:Bool,_ file:String?=nil)throws{
            try f.job.start(f,items:f.topics,parts:parts,current:b,owner:f.workspaceID,model:f.model,name:"A",models:false,requestSearch:search,file:file)
        }
        try leavePicker(Recitation.Batch(),true)
        do{try leavePicker(Recitation.Batch(),true);preconditionFailure()}catch{}
        while f.job.running{try await Task.sleep(nanoseconds:5_000_000)}
        let saved=LocalPocket.load([MemoryList].self,"recitation-QA.json")
        precondition(saved?.count==1 && saved?.first?.offline?.first?.recitation?.count==1)
        precondition(Transport.queries==["位移","位移 定义"] && Transport.calls==2)
        try leavePicker(Recitation.Batch(),false)
        while Transport.calls<3{try await Task.sleep(nanoseconds:1_000_000)}
        f.job.stop()
        while f.job.running{await Task.yield()}
        let row=RecitationJob.drafts("QA").first!
        let draft=row.data
        let b=Recitation.Batch()
        b.restore(draft,plan:parts)
        precondition(b.remaining(parts)==3)
        try leavePicker(b,false,row.id)
        while f.job.running{await Task.yield()}
        precondition(Transport.calls==4 && Transport.queries.count==2 && UIApplication.shared.opened==0 && f.job.result != nil)
        let failed=Topic(id:"b",subject:"物理",unit:"运动",title:"故障节",body:["回到起点时位移为零。"])
        f.topics.append(failed)
        func queue(_ t:Topic,_ title:String)throws{
            try f.job.start(f,items:[t],parts:try Recitation.chunks(t),current:Recitation.Batch(),owner:"QA",model:"test",name:title,models:false,requestSearch:false)
        }
        try queue(failed,"A")
        try queue(f.topics[0],"B")
        try queue(f.topics[0],"C")
        precondition(f.job.waiting.count==2 && RecitationJob.drafts("QA").count==3)
        f.job.pauseWaiting(f.job.waiting.last!.id)
        while f.job.running{try await Task.sleep(nanoseconds:2_000_000)}
        let remaining=RecitationJob.drafts("QA")
        precondition(Set(remaining.map{$0.data.name})==Set(["A","C"]))
        precondition(LocalPocket.load([MemoryList].self,"recitation-QA.json")?.first?.title=="B")
        try LocalPocket.store(draft,"recite-draft-QA.json")
        try queue(f.topics[0],"D")
        while f.job.running{try await Task.sleep(nanoseconds:2_000_000)}
        precondition(RecitationJob.drafts("QA").count==3 && RecitationJob.drafts("other").isEmpty)
        precondition(LocalPocket.load([MemoryList].self,"recitation-QA.json")?.first?.title=="D")
        let old=Recitation.Draft(name:"旧版",model:"test",models:false,search:false,selection:["a"],completed:[:],provisional:[parts[0].token:try Recitation.parse("位移：回到起点时位移为零。",source:parts[0].source)],misses:[])
        let oldFile="recite-draft-QA.json"
        try LocalPocket.store(old,oldFile)
        let recovered=Recitation.Batch()
        recovered.restore(RecitationJob.drafts("QA").first{$0.id==oldFile}!.data,plan:parts)
        let before=Transport.calls
        f.cloud=false
        try f.job.start(f,items:[f.topics[0]],parts:parts,current:recovered,owner:"QA",model:"test",name:"旧版",models:false,requestSearch:false,file:oldFile)
        while f.job.running{await Task.yield()}
        let chapter=LocalPocket.load([MemoryList].self,"recitation-QA.json")?.first
        precondition(chapter?.title=="旧版" && chapter?.offline?.first?.recitation?.count==1 && Transport.calls==before)
        precondition(!RecitationJob.drafts("QA").contains{$0.id==oldFile})
        print("PASS legacy first draft to finished offline book, zero network calls")
        print("PASS queue survives failed predecessor, dequeue to draft, separate storage, new sheet, legacy draft")
        print("PASS picker dismissed, duplicate start, missing fields, second query, search off, pause and resume")
    }
}
