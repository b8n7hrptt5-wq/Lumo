import Foundation

// Build with Recitation.swift and the Foundation-only Topic declaration in Sync.swift.
@main enum CheckRecitation {
    @MainActor static func main() async throws {
        let text="向东走 6 米，再沿原路返回。起点和终点重合，位移为零。"
        let item=Topic(id:"A",subject:"物理",unit:"运动",title:"位移",body:[text],model:"motion")
        let part=try Recitation.chunks(item)[0]
        let ok=#"{"items":[{"label":"返回起点","statement":"起点与终点重合，位移为零。","keyword":"零","evidence":"起点和终点重合，位移为零。"}]}"#
        let result=try Recitation.parse(ok,source:part.source)
        for bad in [ok.replacingOccurrences(of:"起点和终点",with:"原文没有这一句"),ok.replacingOccurrences(of:"起点与",with:"900米，起点与"),"{}"] {
            precondition((try? Recitation.parse(bad,source:text))==nil)
        }
        var book=MemoryList([item],title:"练习",models:true)
        book.text=[ReciteChapter(id:item.id,lines:result)]
        let saved=try JSONDecoder().decode(MemoryList.self,from:JSONEncoder().encode(book))
        let rendered=saved.chapters([item])[0]
        precondition(rendered.body.isEmpty && rendered.recitation==result && rendered.model=="motion")
        book.models=false
        precondition(book.chapters([item])[0].model==nil)
        var long=item;long.body=Array(repeating:text,count:220)
        let segments=try Recitation.chunks(long)
        precondition(segments.count>1 && segments.allSatisfy{$0.source.count<=1800})
        let ground="乘客坐着不动，只能说明他相对车厢静止。\n要描述运动，先要选定某个物体作为对照，这个被选作参考、假定不动的物体叫作参考系。"
        let rewritten=#"{"items":[{"source":2,"label":"描述运动前要做什么","statement":"描述运动前，先选定【参照物】。"},{"source":"[1]","label":"乘客相对谁静止","statement":"乘客相对车厢静止。","keyword":"另一种说法"},{"source":99,"label":"不存在","statement":"未知"}]}"#
        let clean=try Recitation.parse(rewritten,source:ground)
        precondition(clean.count==2 && clean[0].evidence.hasPrefix("要描述运动") && clean[0].keyword=="参照物" && clean[0].skipped==1)
        precondition(clean[1].statement.contains(clean[1].keyword))
        let formula=#"{"items":[{"source":1,"label":"位移","statement":"位移为 $x_2-x_1$。","keyword":"x_2"}]}"#
        let math=try Recitation.parse(formula,source:"公式为 $x_2 - x_1$。")
        precondition(math[0].keyword=="$x_2-x_1$")
        precondition((try? Recitation.parse(formula,source:"公式为 $x_2 + x_1$。"))==nil)
        let slider="滑块沿斜面下滑，位移为 10 米。"
        let physical=#"{"items":[{"label":"运动","statement":"滑块沿斜面下滑，位移为 10 米。","keyword":"滑块","evidence":"滑块沿斜面下滑，位移为 10 米。"}]}"#
        let parsed=try Recitation.parse(physical,source:slider)
        precondition(parsed[0].keyword=="滑块")
        let wrong=physical.replacingOccurrences(of:"位移为 10 米。\",",with:"位移为 1 米。\",")
        precondition((try? Recitation.parse(wrong,source:slider))==nil)
        let plan=(1...4).map{Recitation.Chunk(id:String($0),title:"Section",source:text)}
        let latex=#"加速度 $a=\frac{\Delta v}{\Delta t}$。"#+"\n方向由速度变化量决定。"
        let point=#"1,2｜加速度｜加速度 $a=\frac{\Delta v}{\Delta t}$，方向与【速度变化量】相同。"#
        let decoded=try Recitation.parse(point,source:latex)
        precondition(decoded[0].keyword=="速度变化量" && decoded[0].evidence==latex)
        let batch=Recitation.Batch()
        var calls=[String]()
        try await batch.run(plan,request:{ chunk,_,first in
            calls.append(chunk.id)
            return chunk.id=="2" ? "{}":(first==nil ? ok:"完整")
        },progress:{_,_ in})
        precondition(calls==["1","1","2","2","2","3","3","4","4"] && batch.count(plan)==3)
        try await batch.run(plan,request:{ chunk,issue,first in
            calls.append(chunk.id)
            if first != nil{return "完整"}
            precondition(issue != nil && Recitation.messages(chunk,repair:issue)[0]["content"]!.contains("只重写"))
            return "```json\n"+ok+"\n```"
        },progress:{_,_ in})
        precondition(calls.suffix(2)==["2","2"] && batch.count(plan)==4 && batch.issues.isEmpty)
        let stopped=Recitation.Batch()
        do {
            try await stopped.run(plan,request:{chunk,_,first in
                if chunk.id=="2" && first != nil{throw URLError(.notConnectedToInternet)}
                return first == nil ? ok:"完整"
            },progress:{_,_ in})
            preconditionFailure()
        }catch is URLError { precondition(stopped.count(plan)==1) }
        let checkpoint=stopped.draft(plan,name:"测试",model:"A",models:true,search:false)
        let reload=try JSONDecoder().decode(Recitation.Draft.self,from:JSONEncoder().encode(checkpoint))
        let resumed=Recitation.Batch()
        resumed.restore(reload,plan:plan)
        precondition(resumed.provisional[plan[1]]==result && resumed.count(plan)==1)
        let edited=Recitation.Chunk(id:"1",title:"Section",source:"改版")
        precondition(resumed.count([edited])==0)
        calls=[]
        try await resumed.run(plan,request:{chunk,_,first in
            calls.append(chunk.id)
            if chunk.id=="2"{
                precondition(first != nil)
                return "1｜往返｜回到起点时位移为【零】。\n1｜行程｜去程走了 6 米。"
            }
            return first==nil ? ok:"完整"
        },progress:{_,_ in})
        precondition(calls==["2","3","3","4","4"] && resumed.verified[plan[1]]?.count==2)
        let recovered=Recitation.Batch()
        var n=0
        try await recovered.run([plan[0]],request:{_,_,_ in
            n+=1
            return n==1 ? "{}":n==2 ? ok:"完整"
        },progress:{_,_ in})
        precondition(n==3 && recovered.count(plan)==1)
        book.models=true;book.offline=book.chapters([item]);book.text=nil
        let disconnected=try JSONDecoder().decode(MemoryList.self,from:JSONEncoder().encode(book))
        precondition(disconnected.chapters([])==[rendered])
        print("PASS two-pass rewrite, repair, TeX, model checks, saved draft resume, offline snapshots")
    }
}
