import Foundation

// Build with Recitation.swift and the Foundation-only Topic declaration in Sync.swift.
@main enum CheckRecitation {
    @MainActor static func main() async throws {
        let text="向东走 6 米，再沿原路返回。起点和终点重合，位移为零。"
        let item=Topic(id:"A",subject:"物理",unit:"运动",title:"位移",body:[text],model:"motion")
        let four=(1...4).map{Topic(id:"U/s\($0)",subject:"物理",unit:"第一章",title:"节\($0)",body:[text])}
        let another=Topic(id:"B/s1",subject:"化学",unit:"第一章",title:"相同章名",body:[text])
        let groups=RecitationPicker.groups(four+[another])
        var selection=Set([another.id])
        RecitationPicker.toggle(groups[0].topics,in:&selection)
        precondition(groups.count==2 && selection.count==5)
        RecitationPicker.toggle(groups[0].topics,in:&selection)
        precondition(selection==Set([another.id]))
        let prose=try Recitation.parse("## 时间 位移\n- **时刻**：时间轴上的点。\n1. 位移：$\\Delta x=x_2-x_1$ 表示位置的变化。\n路程是实际轨迹的长度。",source:"位移 Δx=x₂−x₁。时间轴与路程")
        precondition(prose.count==3 && prose[1].statement.contains("x_2"))
        let web=try Recitation.parse("补充·标量：只有大小的量。",source:text,lookup:"标量\t只有大小")
        precondition(web.first?.evidence.contains("《标量》")==true)
        precondition((try? Recitation.parse("补充·标量：只有大小的量。",source:text))==nil)
        print("PASS 4-section chapter, subject separation, prose, Markdown, equivalent formula and online supplements")
        let part=try Recitation.chunks(item)[0]
        let ok=#"{"items":[{"label":"返回起点","statement":"起点与终点重合，位移为零。","keyword":"零","evidence":"起点和终点重合，位移为零。"}]}"#
        let result=try Recitation.parse(ok,source:part.source)
        let cue=try Recitation.parse("1｜｜往返后【位移】为零。",source:text)
        precondition(cue.first?.label=="位移")
        let table=try Recitation.parse("| 1 | 往返 | 位移为零。 |",source:text)
        precondition(table.first?.statement=="位移为零。")
        for bad in ["没有找到可背诵的内容。","缺少提示或背诵句。",ok.replacingOccurrences(of:"起点和终点",with:"原文没有这一句"),ok.replacingOccurrences(of:"起点与",with:"900米，起点与"),"{}"] {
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
        try await batch.run(plan,request:{ chunk,_ in
            calls.append(chunk.id)
            return chunk.id=="2" ? "{}":ok
        },progress:{_,_ in})
        precondition(calls==["1","2","2","2","3","4"] && batch.count(plan)==3)
        try await batch.run(plan,request:{ chunk,issue in
            calls.append(chunk.id)
            precondition(issue != nil && Recitation.messages(chunk,repair:issue)[0]["content"]!.contains("只重写"))
            return "```json\n"+ok+"\n```"
        },progress:{_,_ in})
        precondition(calls.suffix(1)==["2"] && batch.count(plan)==4 && batch.issues.isEmpty)
        let stopped=Recitation.Batch()
        do {
            try await stopped.run(plan,request:{chunk,_ in
                if chunk.id=="2"{throw URLError(.notConnectedToInternet)}
                return ok
            },progress:{_,_ in})
            preconditionFailure()
        }catch is URLError { precondition(stopped.count(plan)==1) }
        let checkpoint=stopped.draft(plan,name:"测试",model:"A",models:true,search:false)
        let reload=try JSONDecoder().decode(Recitation.Draft.self,from:JSONEncoder().encode(checkpoint))
        let resumed=Recitation.Batch()
        resumed.restore(reload,plan:plan)
        precondition(resumed.count(plan)==1)
        let edited=Recitation.Chunk(id:"1",title:"Section",source:"改版")
        precondition(resumed.count([edited])==0)
        calls=[]
        try await resumed.run(plan,request:{chunk,_ in
            calls.append(chunk.id)
            if chunk.id=="2"{
                return "1｜往返｜回到起点时位移为【零】。\n1｜行程｜去程走了 6 米。"
            }
            return ok
        },progress:{_,_ in})
        precondition(calls==["2","3","4"] && resumed.verified[plan[1]]?.count==2)
        let recovered=Recitation.Batch()
        var n=0
        try await recovered.run([plan[0]],request:{_,_ in
            n+=1
            return n==1 ? "{}":ok
        },progress:{_,_ in})
        precondition(n==2 && recovered.count(plan)==1)
        book.models=true;book.offline=book.chapters([item]);book.text=nil
        let disconnected=try JSONDecoder().decode(MemoryList.self,from:JSONEncoder().encode(book))
        precondition(disconnected.chapters([])==[rendered])
        let old=Recitation.Draft(name:"旧草稿",model:"test",models:false,search:false,selection:[item.id],completed:[:],provisional:[part.token:result],misses:[])
        let restored=Recitation.Batch()
        restored.restore(old,plan:[part])
        precondition(restored.remaining([part])==0 && Recitation.preview(old,topics:[item]) != nil)
        let physics=Recitation.Batch()
        let sections=try four.flatMap{try Recitation.chunks($0)}
        var runs=0
        let replies=["质点：物体大小、形状可忽略时，可以用有质量的点代替物体。","**时间间隔**：两个时刻之间的时间。\n位移：从初位置指向末位置。","平均速度等于位移除以相应的时间间隔。","加速度：速度变化量与时间间隔之比。"]
        try await physics.run(sections,request:{_,_ in defer{runs+=1};return replies[runs]},progress:{_,_ in})
        precondition(runs==4 && physics.count(sections)==4)
        let packet=Recitation.Chunk(id:"t",title:"运动",source:"位移是位置的变化。平均速度等于位移与相应时间间隔之比。加速度是速度变化量与时间间隔之比。")
        let partial="位移：物体位置的变化。"
        let wrongReply="平均速度：平均速度等于路程与时间间隔之比。"
        precondition((try? Recitation.parse(wrongReply,source:packet.source))==nil)
        let fill=Recitation.Batch()
        var requests=0
        try await fill.run([packet],request:{_,issue in
            requests+=1
            if requests==1{return partial}
            guard case .gap(let keys)=issue else{preconditionFailure()}
            precondition(keys==["平均速度","加速度"])
            return "平均速度：位移与相应时间间隔之比。\n加速度：速度变化量与时间间隔之比。"
        },progress:{_,_ in})
        precondition(requests==2 && fill.verified[packet]?.count==3 && fill.verified[packet]?.first?.missing==nil)
        let failedFill=Recitation.Batch()
        try await failedFill.run([packet],request:{_,issue in
            if issue==nil{return partial}
            throw URLError(.timedOut)
        },progress:{_,_ in})
        precondition(failedFill.count([packet])==1 && failedFill.verified[packet]?.first?.missing?.count==2)
        print("PASS missing concepts, contradiction, nonblocking supplemental request")
        print("PASS four sections in four calls and legacy provisional reuse")
        print("PASS single-pass rewrite, repair, TeX, model checks, saved draft resume, offline snapshots")
    }
}
