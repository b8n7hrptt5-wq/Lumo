import SwiftUI

extension Family {
    var classroom:Classroom{
        let df=DateFormatter()
        df.locale=Locale(identifier:"en_US_POSIX");df.dateFormat="yyyy-MM-dd"
        let titles=Dictionary(topics.map{($0.id,[$0.subject,$0.unit,$0.title].joined(separator:" · "))},uniquingKeysWith:{a,_ in a})
        let drills=Dictionary(uniqueKeysWithValues:(student?.drills ?? []).map{($0.id,$0)})
        guard bookOwner==workspaceID else{return Classroom(report)}
        var local=[ClassFact]()
        for row in paperIndex?.studyDays ?? []{
            local.append(.init(date:row.day,topic:"英语 · 实体书",fact:"完成 \(row.parts) 段，实际计时 \(row.seconds) 秒。"))
        }
        for (day,ids) in (book.opened ?? [:]).sorted(by:{$0.key<$1.key}) {
            for id in ids.sorted(){
                if let t=titles[id]{local.append(.init(date:day,topic:t,fact:"在手机打开讲义，未据此判断掌握。"))}
            }
        }
        if let raw=book.practiceRoom {
            if reportRoomCache?.raw != raw{reportRoomCache=(raw,ReportArchive.roomFacts(raw,day:df))}
            for event in reportRoomCache?.events ?? []{
                guard let t=titles[event.topic] else{continue}
                local.append(.init(date:event.date,topic:t,fact:event.fact))
            }
        }
        for (id,date) in book.completed.sorted(by:{$0.key<$1.key}){
            if let t=titles[id]{local.append(.init(date:df.string(from:date),topic:t,fact:"在手机上标为学完。"))}
        }
        for item in book.attempts ?? []{
            guard let d=drills[item.drill],let name=titles[d.topic] else{continue}
            var result=item.right ? "手机重练答对":"手机重练答错"
            if let i=item.choice,d.options.indices.contains(i){result+="，作答「"+d.options[i].prefix(90)+"」"}
            if !item.right,d.options.indices.contains(d.key){result+="，题库答案「"+d.options[d.key].prefix(90)+"」"}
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
    var body:some View{
        let source=f.classroom
        let dates=f.reportDates(source)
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
        ReportLetter(b:b,date:date,packet:packet).id(ReportArchive.key(b.period,date))
        ReportSubjects(source:source,b:b)
        DisclosureGroup("查看最近七天的原始记录",isExpanded:$showRaw){
            Week(detail:$detail)
            Home(detail:$detail)
        }.font(.subheadline).onChange(of:f.selected){anchor=f.day.date}
        DailySummaryControl()
        Button{settings=true}label:{Label("学习提醒与小组件",systemImage:"bell").frame(maxWidth:.infinity,minHeight:44).foregroundStyle(Color.luma)}
            .sheet(isPresented:$settings){NavigationStack{RemindersPage().toolbar{Button("完成"){settings=false}}}}
    }
    func caption(_ b:Briefing,_ date:String)->String{
        if b.period == .day{return date}
        if b.period == .month{return String(date.prefix(7))}
        if b.days.isEmpty{return "周报 · "+date}
        return (b.days.first?.short ?? "")+" – "+(b.days.last?.short ?? "")
    }
}
private struct ReportLetter:View {
    let b:Briefing
    let date:String
    let packet:ReportPacket
    @EnvironmentObject var f:Family
    @StateObject private var voice=QuestionVoice()
    @State private var confirm=false
    @State private var deleting=false
    var key:String{ReportArchive.key(b.period,date)}
    var entry:ReportArchive.Entry?{f.reports.saved[key]}
    var parts:[ReportPacket.Paragraph]{entry?.parts ?? []}
    var pending:Bool{f.reportJobs[key] != nil}
    var body:some View{
        VStack(alignment:.leading,spacing:16){
            HStack(spacing:12){
                CompanionDrawing(outfit:f.wearing,reading:false,report:true).frame(width:67,height:64).accessibilityHidden(true)
                VStack(alignment:.leading,spacing:5){
                    Text(LocalizedStringKey(parts.isEmpty ? "课堂回看":"课后小结")).font(.title3.weight(.medium))
                    Text(parts.isEmpty ? subtitle:(f.demo ? "模拟反馈 · 未调用模型":entry?.model ?? "")).font(.footnote).foregroundStyle(Color.muted)
                }
                Spacer()
                if !parts.isEmpty{
                    Button{voice.speak(parts.map(\.text).joined(separator:"\n"))}label:{Image(systemName:"speaker.wave.2").frame(width:44,height:44)}.accessibilityLabel("朗读课后小结")
                    Button{voice.stop()}label:{Image(systemName:"stop.fill").font(.caption).frame(width:44,height:44)}.accessibilityLabel("停止朗读")
                }
            }
            if !voice.notice.isEmpty{Text(voice.notice).font(.footnote)}
            if packet.items.isEmpty && parts.isEmpty {
                Text("做完每节练习或确认学完，整章完成后就能在这里回看。").foregroundStyle(Color.muted)
                Button("去看讲义"){f.tab=3}.foregroundStyle(Color.luma)
            }else{
                if parts.isEmpty{preview}else{
                    ForEach(parts.indices,id:\.self){i in
                        let p=parts[i]
                        VStack(alignment:.leading,spacing:4){
                            Text(p.text).textSelection(.enabled)
                            if let items=entry?.packet.items,items.indices.contains(p.source-1){
                                DisclosureGroup("查看依据"){fact(items[p.source-1])}.font(.caption).foregroundStyle(Color.muted)
                            }
                        }
                    }
                }
                if let t=b.threads.first,let topic=f.topic(for:t.focus){ReviewAction(topic:topic)}
                if let entry,entry.packet != packet{
                    Text("显示的是上次生成的小结。更新后会采用当前的学习记录。").font(.footnote).foregroundStyle(Color.muted)
                }
                if pending{
                    HStack{ProgressView("正在对照标注和作答…");Spacer();Button("取消"){f.stopReport(key)}}
                }else if (!f.demo || f.canReport) && !packet.items.isEmpty {
                    Button{
                        if f.canReport{confirm=true}else{f.settings=true}
                    }label:{
                        Label(LocalizedStringKey(f.canReport ? (f.reports.notices[key] != nil ? "手动重试":parts.isEmpty ? "生成"+b.period.rawValue:"重新生成"):"设置文字模型"),systemImage:f.canReport ? "doc.text":"slider.horizontal.3")
                            .font(.subheadline.weight(.medium)).frame(maxWidth:.infinity,minHeight:45)
                    }.foregroundStyle(Color.luma).background(Color.luma.opacity(0.09),in:Capsule())
                }
                if !pending,let note=f.reports.notices[key]{Text(note).font(.footnote).foregroundStyle(Color.muted)}
                if entry != nil{
                    Button("删除本期小结",role:.destructive){deleting=true}.font(.subheadline).frame(minHeight:44)
                }
                DisclosureGroup(LocalizedStringKey(packet.partial ? "本次选取的部分依据":"查看本次依据")){
                    ForEach(packet.items.indices,id:\.self){i in fact(packet.items[i])}
                }.font(.subheadline).foregroundStyle(Color.muted)
            }
        }.lineSpacing(5).fixedSize(horizontal:false,vertical:true).padding(19).background(.white,in:RoundedRectangle(cornerRadius:24))
        .confirmationDialog("将本期列出的依据发送给 "+f.serviceName+"（"+f.model+"），按 API 用量计费。生成成功会替换本期旧小结。",isPresented:$confirm,titleVisibility:.visible){
            Button("发送并生成"+b.period.rawValue){voice.stop();f.generateReport(b.period,date,approved:packet)}
        }.confirmationDialog("删除本机的这份小结和对应依据快照？原始学习记录会保留。",isPresented:$deleting,titleVisibility:.visible){
            Button("删除小结",role:.destructive){voice.stop();f.deleteReport(key)}
        }
        .onDisappear{voice.stop()}
        .onChange(of:f.model){confirm=false}
        .onChange(of:packet){confirm=false}
        .onChange(of:entry?.created){voice.stop()}
    }
    var subtitle:String{
        if packet.items.isEmpty{return ui("等你学完第一节")}
        if f.demo{return ui("示例 · 本机回看")}
        if f.cloud{return ui("核对依据后生成")}
        return ui("连接文字模型后可生成")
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

struct ReportArchive:Codable {
    struct Entry:Codable {
        let date,model:String
        let packet:ReportPacket
        let parts:[ReportPacket.Paragraph]
        let created:Date
    }
    var consent:String?
    var claims=[String:String]()
    var notices=[String:String]()
    var saved=[String:Entry]()
    static func key(_ period:ReportPeriod,_ date:String)->String{period.rawValue+period.key(date)}
    static func day(_ date:Date)->String{
        let df=DateFormatter()
        df.locale=Locale(identifier:"en_US_POSIX");df.dateFormat="yyyy-MM-dd"
        return df.string(from:date)
    }
    static func roomFacts(_ raw:String,day:DateFormatter)->[ClassFact]{
        typealias Row=[String:Any]
        guard let data=try? JSONSerialization.jsonObject(with:Data(raw.utf8)) as? Row else{return []}
        var events=[ClassFact]()
        func date(_ ms:Any?)->String?{
            guard let ms=ms as? Double,ms>0,ms<4102444800000 else{return nil}
            return day.string(from:Date(timeIntervalSince1970:ms/1000))
        }
        for row in data["doubts"] as? [Row] ?? []{
            guard let d=date(row["time"]),let topic=row["topic"] as? String,let text=row["text"] as? String else{continue}
            let tag=row["done"] as? Bool==true ? "疑问已处理":"标记没懂"
            events.append(.init(date:d,topic:topic,fact:tag+" · "+text.prefix(175)))
        }
        for row in data["attempts"] as? [Row] ?? [] where row["status"] as? String=="done"{
            guard let d=date(row["finished"]),let questions=row["items"] as? [Row],let answers=row["answers"] as? [Any] else{continue}
            let flags=Set(row["flags"] as? [Int] ?? []),issues=Set(row["issues"] as? [Int] ?? [])
            let retry=(row["prior"] as? String)?.isEmpty==false
            for (i,q) in questions.enumerated(){
                guard let topic=q["topic"] as? String,let stem=q["stem"] as? String else{continue}
                var detail=retry ? "手机试卷重练":"手机交卷"
                let source=q["source"] as? String ?? ""
                let options=q["options"] as? [String] ?? []
                let answer=answers.indices.contains(i) ? answers[i]:nil
                if flags.contains(i){detail+="，标记没把握"}
                if issues.contains(i){detail+="，题目待核，无法判定正误"}
                else if let a=answer as? Int,options.indices.contains(a){
                    detail+="，选「"+options[a].prefix(70)+"」"
                    if let k=q["key"] as? Int,options.indices.contains(k),q["verified"] as? Bool==true,!source.isEmpty,source != "未标明出处"{
                        detail+=a==k ? "，核对答对":"，核对答错，题库答案「"+options[k].prefix(70)+"」"
                    }else{detail+="，来源未核，未判分"}
                }else if let a=answer as? String,!a.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty{
                    detail+="，书面作答（未判分）「"+a.prefix(150)+"」"
                }else{detail+="，未作答"}
                events.append(.init(date:d,topic:topic,fact:detail+" · "+stem.prefix(140)))
            }
        }
        return events
    }
}

struct ReportJob {
    let id:UUID,automatic:Bool
    let task:Task<Void,Never>
}

extension Family {
    func recordOpening(_ id:String){
        let day=ReportArchive.day(.now)
        guard book.opened?[day]?.contains(id) != true else{return}
        changeBook{
            var days=$0.opened ?? [:]
            days[day,default:[]].insert(id)
            $0.opened=days
        }
    }
    var canReport:Bool{
        guard bookOwner==workspaceID else{return false}
        #if DEBUG && targetEnvironment(simulator)
        if demo{return reportMock != nil}
        #endif
        return !demo && cloud
    }
    var autoReports:Bool{canReport && reports.consent==model}
    @discardableResult func changeReports(_ edit:(inout ReportArchive)->Void)->Bool{
        guard bookOwner==workspaceID else{return false}
        var next=reports;edit(&next)
        do{
            if !demo{try LocalPocket.store(next,bookOwner+".reports")}
            reports=next;return true
        }catch{
            self.error="报告未能存入本机，请检查剩余空间。"
            return false
        }
    }
    func setReportConsent(_ on:Bool){
        guard !on || canReport else{return}
        if !on{
            queuedReportDays.removeAll()
            for (key,job) in reportJobs where job.automatic{stopReport(key)}
        }
        if !changeReports({$0.consent=on ? model:nil}),!on{reports.consent=nil}
    }
    func resetReportConsent(){
        stopReports()
        if reports.consent != nil{setReportConsent(false)}
    }
    func stopReports(){
        for job in reportJobs.values{job.task.cancel()}
        reportJobs.removeAll()
        queuedReportDays.removeAll()
    }
    func stopReport(_ key:String){
        reportJobs.removeValue(forKey:key)?.task.cancel()
        queuedReportDays.remove(key)
        changeReports{$0.notices[key]="已取消。已发送的请求仍可能计费。"}
    }
    func deleteReport(_ key:String){
        if reportJobs[key] != nil{stopReport(key)}
        changeReports{$0.saved[key]=nil;$0.notices[key]=nil}
    }
    func scheduleDailyReport(chapter:String,at date:Date){
        let day=ReportArchive.day(date),key=ReportArchive.key(.day,day)
        guard autoReports,reports.claims[chapter] != day,
              book.completed[chapter].map(ReportArchive.day)==day else{return}
        // Persist before dispatch. A crash or a manual deletion must not replay a paid call.
        guard changeReports({$0.claims[chapter]=day;$0.notices[key]="上次更新未完成，请手动重试。"}) else{return}
        if reportJobs[key] != nil{queuedReportDays.insert(key);return}
        generateReport(.day,day,automatic:true)
    }
    func generateReport(_ period:ReportPeriod,_ date:String,automatic:Bool=false,approved:ReportPacket?=nil){
        let key=ReportArchive.key(period,date),owner=workspaceID,provider=model,id=UUID()
        guard canReport,reportJobs[key]==nil,automatic ? autoReports:approved?.items.isEmpty==false else{return}
        func current()->Bool{
            !Task.isCancelled && owner==workspaceID && provider==model && canReport &&
                (!automatic || autoReports) && reportJobs[key]?.id==id
        }
        let task=Task{ @MainActor in
            if automatic{try? await Task.sleep(for:.milliseconds(450))}
            guard current() else{return}
            defer{
                if reportJobs[key]?.id==id{
                    reportJobs[key]=nil
                    if queuedReportDays.remove(key) != nil,autoReports{generateReport(.day,date,automatic:true)}
                }
            }
            let packet:ReportPacket
            if let approved{packet=approved}
            else{
                // Include all chapters completed while waiting to start this request.
                queuedReportDays.remove(key)
                let source=classroom
                packet=source.packet(Briefing(source.days,period,anchor:date))
            }
            guard !packet.items.isEmpty else{
                changeReports{$0.notices[key]="本期没有可用的学习记录。"}
                return
            }
            do{
                let reply:String
                #if DEBUG && targetEnvironment(simulator)
                if demo,let mock=reportMock{reply=try await mock(packet)}
                else{reply=try await Transport.completion(packet.messages(),provider,structured:true)}
                #else
                reply=try await Transport.completion(packet.messages(),provider,structured:true)
                #endif
                guard current() else{return}
                let parts=try packet.parse(reply)
                let entry=ReportArchive.Entry(date:date,model:provider,packet:packet,parts:parts,created:.now)
                changeReports{$0.saved[key]=entry;$0.notices[key]=nil}
            }catch{
                guard current() else{return}
                queuedReportDays.remove(key)
                let text=error is URLError ? "未取得报告，请检查网络、模型名称和额度。":"反馈缺少对应的依据，原记录已保留。"
                changeReports{$0.notices[key]=text+" 不会自动重试。"}
            }
        }
        reportJobs[key]=ReportJob(id:id,automatic:automatic,task:task)
    }
}

extension Family {
    func reportDates(_ source:Classroom)->[String]{
        var dates=source.available(period)
        var seen=Set(dates.map{period.key($0)})
        for entry in reports.saved.values where entry.packet.period==period.rawValue && seen.insert(period.key(entry.date)).inserted{
            dates.append(entry.date)
        }
        return dates.sorted()
    }
}

private struct DailySummaryControl:View {
    @EnvironmentObject var f:Family
    @State private var confirm=false
    var body:some View{
        Toggle(isOn:Binding(get:{f.autoReports},set:{on in
            if !on{f.setReportConsent(false)}
            else if f.canReport{confirm=true}
            else{f.settings=true}
        })){
            VStack(alignment:.leading,spacing:4){
                Text("课后自动总结").font(.headline)
                Text(f.autoReports ? "每学完一章，自动更新当日日报。":"开启后，每学完一章更新日报，按量计费。")
                    .font(.footnote).foregroundStyle(Color.muted)
            }
        }
        .disabled(f.demo && !f.canReport)
        .padding(16).background(.white,in:RoundedRectangle(cornerRadius:20))
        .alert("开启课后自动总结？",isPresented:$confirm){
            Button("取消",role:.cancel){}
            Button("同意并开启"){f.setReportConsent(true)}
        }message:{
            Text("在本课程库首次学完一章时，会把当天的小节、阅读与完成记录、标注原句、手绘所在段落、疑问、题目和作答等发给 "+f.serviceName+"（"+f.model+"）。不发送随手记或图片。\n\n每章最多请求一次，按 API 用量计费。日报保存在这台手机，可随时关闭或删除。关闭不会撤回已发送的请求。")
        }
        .onChange(of:f.model){confirm=false}
        .onChange(of:f.cloud){confirm=false}
    }
}

private struct ReportSubjects:View{
    @EnvironmentObject var f:Family
    let source:Classroom
    let b:Briefing
    private var groups:[String:[ClassFact]]{
        let days=Set(b.days.map(\.date))
        var events=source.facts.filter{days.contains($0.date)}
        for day in b.days{
            for l in day.lessons{
                events.append(.init(date:day.date,topic:[l.subject,l.unit,l.title].joined(separator:" · "),fact:l.facts))
            }
        }
        var seen=Set<ClassFact>()
        let unique=events.filter{seen.insert($0).inserted}.sorted{$0.date>$1.date}
        return Dictionary(grouping:unique){$0.topic.components(separatedBy:" · ").first ?? "其他"}
    }
    var body:some View{
        let data=groups
        let topics=Dictionary(grouping:f.topics){[$0.subject,$0.unit,$0.title].joined(separator:" · ")}
        if !data.isEmpty{
            VStack(alignment:.leading,spacing:12){
                Text("分科回看").font(.headline)
                ForEach(data.keys.sorted(),id:\.self){subject in
                    DisclosureGroup(subject){
                        let byTopic=Dictionary(grouping:data[subject] ?? [],by:\.topic)
                        ForEach(byTopic.keys.sorted(),id:\.self){name in
                            VStack(alignment:.leading,spacing:6){
                                Text(name).font(.subheadline.weight(.medium))
                                ForEach(byTopic[name] ?? [],id:\.self){e in
                                    Text(String(e.date.suffix(5))+"　"+e.fact).font(.footnote).foregroundStyle(Color.muted)
                                }
                                let matches=topics[name] ?? []
                                if let t=matches.first,matches.count==1{
                                    if let note=f.shelf.notes[f.shelf.key(t,workspace:f.workspaceID)]{
                                        DisclosureGroup("随手记 · 仅本机"){Text(note).textSelection(.enabled)}.font(.footnote)
                                    }
                                    ReviewAction(topic:t)
                                }
                            }.frame(maxWidth:.infinity,alignment:.leading).padding(.vertical,8)
                        }
                    }
                }
            }.padding(18).background(.white,in:RoundedRectangle(cornerRadius:20))
        }
    }
}

#if DEBUG && targetEnvironment(simulator)
extension Family{
    func runReportChecks() async {
        guard demo,let t=topics.last else{return}
        tab=1;reportVisible=true;period = .day
        let date=Date(),day=ReportArchive.day(date),key=ReportArchive.key(.day,day)
        var requests=0
        reportMock={ packet in
            requests+=1
            guard !packet.items.isEmpty else{throw URLError(.badServerResponse)}
            try? await Task.sleep(for:.milliseconds(130))
            return #"{"paragraphs":[{"source":1,"text":"今天标记了本章学完。下次先合上讲义，说一说其中一个知识点，再用一道新题检验。"}]}"#
        }
        let mock=reportMock
        func check(_ name:String,_ ok:Bool){print("REPORT_TEST",name,ok ? "PASS":"FAIL");fflush(stdout)}
        func settle()async{
            for _ in 0..<90 where reportJobs[key] != nil{try? await Task.sleep(for:.milliseconds(35))}
        }
        check("default",!autoReports)
        book.completed.removeAll()
        recordOpening(t.id)
        check("read-only",!classroom.packet(Briefing(classroom.days,.day,anchor:day)).items.isEmpty && requests==0)
        setReportConsent(true)
        recordSection(t,generate:false)
        recordSection(t,generate:false)
        await settle()
        check("chapter-once",requests==1 && reports.saved[key] != nil)
        let name="report-test-"+UUID().uuidString
        try? LocalPocket.store(reports,name)
        let restored=LocalPocket.load(ReportArchive.self,name)
        check("protected-roundtrip",restored?.saved[key]?.parts==reports.saved[key]?.parts && restored?.claims[t.id]==day)
        try? LocalPocket.clear(name)
        let packet=classroom.packet(Briefing(classroom.days,.day,anchor:day))
        deleteReport(key)
        scheduleDailyReport(chapter:t.id,at:date)
        check("delete-no-replay",reports.saved[key]==nil && reportJobs.isEmpty && requests==1)
        reportMock={_ in requests+=1;throw URLError(.timedOut)}
        generateReport(.day,day,approved:packet)
        await settle()
        check("failure",requests==2 && reports.notices[key] != nil && reports.saved[key]==nil)
        reportMock=mock
        generateReport(.day,day,approved:packet)
        stopReport(key)
        await settle()
        check("cancel",requests==2 && reports.saved[key]==nil)
        let previous=model
        generateReport(.day,day,approved:packet)
        try? await Task.sleep(for:.milliseconds(25))
        model="mock-replacement"
        try? await Task.sleep(for:.milliseconds(220))
        check("model-switch",!autoReports && reports.saved[key]==nil)
        model=previous
        setReportConsent(true)
        generateReport(.day,day,approved:packet)
        await settle()
        check("retry",reports.notices[key]==nil && reports.saved[key] != nil)
        let count=requests
        let second=Topic(id:"test2/s0",subject:"物理",unit:"第二章",title:"验证不同章节",body:["测试"])
        shelf.topics.append(second)
        recordSection(second,generate:false)
        await settle()
        check("same-day-update",requests==count+1 && reports.claims[second.id]==day && reports.saved[key]?.packet.items.contains(where:{$0.topic.contains("验证不同章节")})==true)
        let previousOwner=bookOwner
        let before=requests
        bookOwner=UUID().uuidString
        generateReport(.day,day,approved:packet)
        check("workspace-guard",reportJobs.isEmpty && requests==before && !autoReports)
        bookOwner=previousOwner
        let raw=#"{"doubts":[{"time":1680000000000,"topic":"test","text":"为什么"}],"attempts":[{"status":"done","finished":1680000000000,"items":[{"stem":"a","topic":"test","source":"原文","verified":true,"options":["错","对"],"key":1},{"stem":"b","topic":"test","options":[]},{"stem":"c","topic":"test","verified":false,"key":1,"options":["x","y"]}],"answers":[0,"文字回答",0],"flags":[1],"issues":[]}]}"#
        let facts=ReportArchive.roomFacts(raw,day:ReportPeriod.isoDay)
        check("evidence",facts.count==4 && facts[1].fact.contains("核对答错") && facts[2].fact.contains("文字回答") && facts[3].fact.contains("未判分"))
        setReportConsent(false)
        check("disable",!autoReports && reports.saved[key] != nil)
        setReportConsent(true)
        try? LocalPocket.store(reports,"report-test-handoff")
        print("REPORT_TEST_END");fflush(stdout)
    }
}
#endif
