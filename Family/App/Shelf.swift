import Foundation
import CryptoKit

// Course packs are read locally. Original progress never includes these identifiers.
struct Shelf:Codable {
    var topics=[Topic]()
    var notes=[String:String]()
    var stars=[String:Bool]()
    var recent:String?
    func key(_ t:Topic,workspace:String)->String{t.id.hasPrefix("local:") ? t.id:workspace+"/"+t.id}
    func adding(_ items:[Topic])throws->Shelf{
        var copy=self
        let units=Set(items.map{String($0.id.split(separator:"/")[0])})
        copy.topics.removeAll{units.contains(String($0.id.split(separator:"/")[0]))}
        copy.topics+=items
        guard copy.topics.count<=12000,try JSONEncoder().encode(copy).count<=48*1024*1024 else{throw PackProblem.large}
        return copy
    }
}
enum PackProblem:String,LocalizedError{
    case large="单份最多 8 MiB，每次最多 20 份、合计 32 MiB。本机讲义最多 48 MiB。"
    case invalid="需要 Lumo 单元 JSON 或 JSONL 课程包。请检查版本、小节编号、正文和表格。原讲义未更改。"
    case duplicate="这批文件中有重复的单元或小节，请只选一个版本。"
    var errorDescription:String?{rawValue}
}

enum LocalCourse {
    struct Unit:Decodable {
        struct Part:Decodable{
            let id,title:String
            let body:[String]
            var table:[[String]]?
            var after:[String]?
            var model:String?,demo:LessonAttachment?
        }
        let version:Int,subject,title,source:String,sections:[Part]
        var volume:String?
        var questions:[LocalQuestion]?
    }
    static func decode(_ data:Data)throws->[Topic]{
        guard !data.isEmpty,data.count<=8388608 else{throw PackProblem.large}
        let decoder=JSONDecoder()
        let books:[Unit]
        if let book=try? decoder.decode(Unit.self,from:data){books=[book]}
        else{
            let lines=data.split(separator:10).filter{!$0.allSatisfy{$0==13 || $0==32 || $0==9}}
            guard (1...20).contains(lines.count) else{throw PackProblem.invalid}
            books=try lines.map{guard let b=try? decoder.decode(Unit.self,from:Data($0)) else{throw PackProblem.invalid};return b}
        }
        func valid(_ t:String)->Bool{!t.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty}
        var items=[Topic](),seen=Set<String>()
        for b in books{
            guard b.version==1,[b.title,b.subject,b.source].allSatisfy(valid),(1...500).contains(b.sections.count) else{throw PackProblem.invalid}
            let descriptor=try JSONEncoder().encode([b.subject,b.volume ?? "",b.title])
            let prefix="local:"+SHA256.hash(data:descriptor).map{String(format:"%02x",$0)}.joined()
            guard seen.insert(prefix).inserted else{throw PackProblem.duplicate}
            let questions=Dictionary(grouping:b.questions ?? [],by: \.section)
            for t in b.sections{
                guard t.id.range(of:"^[a-zA-Z0-9_-]{1,96}$",options:.regularExpression) != nil,valid(t.title),!t.body.isEmpty,t.body.allSatisfy(valid),(t.after ?? []).allSatisfy(valid) else{throw PackProblem.invalid}
                if let rows=t.table{
                    guard let first=rows.first,!first.isEmpty,rows.allSatisfy({$0.count==first.count && $0.allSatisfy(valid)}) else{throw PackProblem.invalid}
                }
                let id=prefix+"/"+t.id
                guard seen.insert(id).inserted else{throw PackProblem.duplicate}
                items.append(Topic(id:id,subject:b.subject,unit:b.title,title:t.title,body:t.body,sectionQuestionCount:questions[t.id]?.count,table:t.table,after:t.after,volume:b.volume,model:t.model,demo:t.demo,localQuestions:questions[t.id]?.filter{$0.kind != "skip"},interactive:t.model != nil || t.demo != nil))
            }
        }
        return items
    }
    static func read(_ urls:[URL])throws->[Topic]{
        guard (1...20).contains(urls.count) else{throw PackProblem.large}
        var total=0,items=[Topic](),units=Set<String>()
        for url in urls{
            let scope=url.startAccessingSecurityScopedResource()
            defer{if scope{url.stopAccessingSecurityScopedResource()}}
            let file=try FileHandle(forReadingFrom:url);defer{try? file.close()}
            let data=try file.read(upToCount:8388609) ?? Data()
            total+=data.count
            guard total<=33554432 else{throw PackProblem.large}
            let batch=try decode(data)
            for name in Set(batch.map{String($0.id.split(separator:"/")[0])}){
                guard units.insert(name).inserted else{throw PackProblem.duplicate}
            }
            items+=batch
        }
        return items
    }
}
