import SwiftUI

extension Family {
    var classroom:Classroom{
        let df=DateFormatter()
        df.locale=Locale(identifier:"en_US_POSIX");df.dateFormat="yyyy-MM-dd"
        let titles=Dictionary(topics.map{($0.id,[$0.subject,$0.unit,$0.title].joined(separator:" · "))},uniquingKeysWith:{a,_ in a})
        let drills=Dictionary(uniqueKeysWithValues:(student?.drills ?? []).map{($0.id,$0)})
        var local=[ClassFact]()
        for (id,date) in book.completed.sorted(by:{$0.key<$1.key}){
            if let t=titles[id]{local.append(.init(date:df.string(from:date),topic:t,fact:"在手机上标为学完。"))}
        }
        for item in book.attempts ?? []{
            guard let d=drills[item.drill],let name=titles[d.topic] else{continue}
            let result=item.right ? "手机重练答对":"手机重练答错"
            local.append(.init(date:df.string(from:item.date),topic:name,fact:result+" · "+String(d.stem.prefix(130))))
        }
        return Classroom(report,local:local)
    }
}
struct ReportPage:View {
    @EnvironmentObject private var f:Family
    @Binding var detail:Lesson?
    @State private var anchor:String?
    @State private var showRaw=false
    @State private var settings=false
    @State private var saved=[ReportPacket:[ReportPacket.Paragraph]]()
    var body:some View{
        let source=f.classroom
        let dates=source.available(f.period)
        let index=anchor.flatMap{a in dates.firstIndex{f.period.key($0)==f.period.key(a)}} ?? max(0,dates.count-1)
        let date=dates.isEmpty ? f.day.date:dates[index]
        let b=Briefing(source.days,f.period,anchor:date)
        let packet=source.packet(b)
        Picker("查看学情",selection:$f.period){
            ForEach(ReportPeriod.allCases,id:\.self){Text(LocalizedStringKey($0.rawValue)).tag($0)}
        }.pickerStyle(.segmented).onChange(of:f.period){showRaw=false}
        if !dates.isEmpty{
            HStack {
                Button{if index>0{anchor=dates[index-1]}}label:{Image(systemName:"chevron.left").frame(width:44,height:44)}.disabled(index==0).accessibilityLabel("上一期")
                Spacer()
                Text(caption(b,date)).font(.subheadline.weight(.medium).monospacedDigit())
                Spacer()
                Button{if index+1<dates.count{anchor=dates[index+1]}}label:{Image(systemName:"chevron.right").frame(width:44,height:44)}.disabled(index+1>=dates.count).accessibilityLabel("下一期")
            }
        }
        ReportLetter(b:b,packet:packet,saved:$saved).id(packet)
        DisclosureGroup("查看最近七天的原始记录",isExpanded:$showRaw){
            Week(detail:$detail)
            Home(detail:$detail)
        }.font(.subheadline).onChange(of:f.selected){anchor=f.day.date}
        Button{settings=true}label:{Label("学习提醒与小组件",systemImage:"bell").frame(maxWidth:.infinity,minHeight:44).foregroundStyle(Color.luma)}
            .sheet(isPresented:$settings){NavigationStack{RemindersPage().toolbar{Button("完成"){settings=false}}}}
    }
    func caption(_ b:Briefing,_ date:String)->String{
        if b.period == .day{return date}
        if b.period == .month{return String(date.prefix(7))}
        return (b.days.first?.short ?? "")+" – "+(b.days.last?.short ?? "")
    }
}
private struct ReportLetter:View {
    let b:Briefing
    let packet:ReportPacket
    @Binding var saved:[ReportPacket:[ReportPacket.Paragraph]]
    @EnvironmentObject var f:Family
    @StateObject private var voice=QuestionVoice()
    @State private var confirm=false
    @State private var error=""
    @State private var pending=false
    @State private var request:Task<Void,Never>?
    var parts:[ReportPacket.Paragraph] {saved[packet] ?? []}
    var body:some View{
        VStack(alignment:.leading,spacing:16){
            HStack(spacing:12){
                CompanionDrawing(outfit:f.wearing,reading:false,report:true).frame(width:67,height:64).accessibilityHidden(true)
                VStack(alignment:.leading,spacing:5){
                    Text(LocalizedStringKey(parts.isEmpty ? "课堂回看":"课后小结")).font(.title3.weight(.medium))
                    Text(parts.isEmpty ? subtitle:"Lumo · DeepSeek").font(.footnote).foregroundStyle(Color.muted)
                }
                Spacer()
                if !parts.isEmpty{
                    Button{voice.speak(parts.map(\.text).joined(separator:"\n"))}label:{Image(systemName:"speaker.wave.2").frame(width:44,height:44)}.accessibilityLabel("朗读课后小结")
                    Button{voice.stop()}label:{Image(systemName:"stop.fill").font(.caption).frame(width:44,height:44)}.accessibilityLabel("停止朗读")
                }
            }
            if !voice.notice.isEmpty{Text(voice.notice).font(.footnote)}
            if packet.items.isEmpty {
                Text("读完一节后点「学完这节」，或从 Mac 同步练习和标注，就能在这里回看。").foregroundStyle(Color.muted)
                Button("去看讲义"){f.tab=3}.foregroundStyle(Color.luma)
            }else{
                if parts.isEmpty{preview}else{
                    ForEach(parts.indices,id:\.self){i in
                        let p=parts[i]
                        VStack(alignment:.leading,spacing:4){
                            Text(p.text).textSelection(.enabled)
                            DisclosureGroup("查看依据"){fact(packet.items[p.source-1])}.font(.caption).foregroundStyle(Color.muted)
                        }
                    }
                }
                if let t=b.threads.first,let topic=f.topic(for:t.focus){ReviewAction(topic:topic)}
                if pending{ProgressView("正在对照标记和作答…")}
                else if !f.demo {
                    Button{
                        if f.cloud{confirm=true}else{f.settings=true}
                    }label:{
                        Label(LocalizedStringKey(f.cloud ? (parts.isEmpty ? "生成"+b.period.rawValue:"重新生成"):"设置 DeepSeek"),systemImage:f.cloud ? "doc.text":"slider.horizontal.3")
                            .font(.subheadline.weight(.medium)).frame(maxWidth:.infinity,minHeight:45)
                    }.foregroundStyle(Color.luma).background(Color.luma.opacity(0.09),in:Capsule())
                }
                if !error.isEmpty{Text(error).font(.footnote).foregroundStyle(Color.red)}
                DisclosureGroup(LocalizedStringKey(packet.partial ? "本次选取的部分依据":"查看本次依据")){
                    ForEach(packet.items.indices,id:\.self){i in fact(packet.items[i])}
                }.font(.subheadline).foregroundStyle(Color.muted)
            }
        }.lineSpacing(5).fixedSize(horizontal:false,vertical:true).padding(19).background(.white,in:RoundedRectangle(cornerRadius:24))
        .confirmationDialog("把「本次依据」中列出的内容发给 DeepSeek？可能包含划线原句、手绘所在段落、题目和作答，按 API 用量计费。",isPresented:$confirm,titleVisibility:.visible){
            Button("发送并生成"+b.period.rawValue){explain()}
        }.onDisappear{request?.cancel();voice.stop();pending=false}
        .onChange(of:f.cloud){if !f.cloud{request?.cancel();pending=false}}
        if !b.threads.isEmpty {
            VStack(alignment:.leading,spacing:10){
                Text("按小节回看").font(.headline)
                ForEach(b.threads){t in
                    Divider()
                    DisclosureGroup{
                        VStack(alignment:.leading,spacing:6){
                            ForEach(t.events.indices,id:\.self){i in
                                Text(t.events[i].0+"　"+t.events[i].1.facts).foregroundStyle(Color.muted)
                            }
                            if let topic=f.topic(for:t.focus){ReviewAction(topic:topic)}
                        }.font(.subheadline).lineSpacing(4).padding(.top,9)
                    }label:{
                        VStack(alignment:.leading,spacing:4){
                            Text(t.focus.subject+" · "+t.focus.unit).font(.caption).foregroundStyle(Color.muted)
                            Text(t.focus.title)
                        }
                    }
                }
            }.padding(18).background(.white,in:RoundedRectangle(cornerRadius:20))
        }
    }
    var subtitle:String{
        if packet.items.isEmpty{return ui("等你学完第一节")}
        if f.demo{return ui("示例 · 本机回看")}
        if f.cloud{return ui("核对依据后生成")}
        return ui("连接 DeepSeek 后可生成")
    }
    @ViewBuilder var preview:some View{
        if let entry=packet.items.last(where:{$0.fact.hasPrefix("划") || $0.fact.hasPrefix("手绘")}){
            fact(entry)
        }
        if let attempt=packet.items.last(where:{$0.fact.contains("首次答错") || $0.fact.hasPrefix("手机重练") || $0.fact.contains("同题 ")}){
            fact(attempt)
        }else if let thread=b.threads.first(where:{!$0.tested.isEmpty}){
            let l=thread.focus
            Text(l.subject+" · "+l.title).font(.headline.weight(.medium))
            if let topic=f.topic(for:l),let d=f.reviewDrills.first(where:{$0.topic==topic.id && f.progress.scores[$0.id] != true}){
                Text(d.stem).lineLimit(4)
                Text("这道题在错题本里，可单独重练。").font(.footnote).foregroundStyle(Color.muted)
            }else{Text(thread.observation).fixedSize(horizontal:false,vertical:true)}
        }else if let latest=packet.items.last(where:{!$0.fact.hasPrefix("划") && !$0.fact.hasPrefix("手绘")}){fact(latest)}
    }
    func fact(_ entry:ClassFact)->some View{
        VStack(alignment:.leading,spacing:4){
            Text(String(entry.date.suffix(5))+"  "+entry.topic).font(.caption).foregroundStyle(Color.muted)
            Text(entry.fact).font(.subheadline).foregroundStyle(Color.ink).textSelection(.enabled)
        }.frame(maxWidth:.infinity,alignment:.leading).padding(.vertical,6)
    }
    func explain(){
        guard f.cloud,!pending,!packet.items.isEmpty else{return}
        let owner=f.workspaceID
        pending=true;error=""
        request=Task{
            defer{if !Task.isCancelled{pending=false}}
            do{
                let reply=try await Transport.completion(packet.messages(),f.model,structured:true)
                guard !Task.isCancelled,owner==f.workspaceID,f.cloud else{return}
                let checked=try packet.parse(reply)
                if saved.count>=12{saved.removeAll()}
                saved[packet]=checked
            }catch{
                if !Task.isCancelled{self.error=error is URLError ? "未能取得报告。请检查网络、模型名称和额度。":"反馈缺少对应的依据，已保留原记录。"}
            }
        }
    }
}

extension Family{
    func match(_ l:Lesson)->Topic?{
        let list=topics.filter{$0.subject==l.subject && $0.title==l.title && $0.unit==l.unit}
        return list.count==1 ? list.first:nil
    }
}
struct ReviewAction:View{
    @EnvironmentObject var f:Family
    let topic:Topic
    @State private var drill:Drill?
    var body:some View{
        HStack{
            Button{f.read(topic)}label:{Label("回看讲义",systemImage:"book")}
            if let d=f.reviewDrills.first(where:{$0.topic==topic.id && f.progress.scores[$0.id] != true}){
                Button{drill=d}label:{Label("重练错题",systemImage:"arrow.clockwise")}
            }
        }.font(.subheadline).foregroundStyle(Color.luma).frame(minHeight:44)
        .sheet(item:$drill){d in NavigationStack{Practice(drill:d).toolbar{Button("关闭"){drill=nil}}}}
    }
}
