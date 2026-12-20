import SwiftUI

extension Topic{
    func sameChapter(as other:Topic)->Bool{
        subject==other.subject && unit==other.unit && volume==other.volume &&
        id.split(separator:"/").first==other.id.split(separator:"/").first
    }
}

extension Family{
    func openBook(){
        guard bookOwner != workspaceID else{return}
        stopReports()
        reportRoomCache=nil
        cardTasks.values.forEach{$0.cancel()}
        cardTasks.removeAll();writing=[];cardIssues=[:]
        if !bookOwner.isEmpty{reviewing=false;examSheet=false}
        bookOwner=workspaceID
        reports=demo ? ReportArchive():LocalPocket.load(ReportArchive.self,bookOwner+".reports") ?? ReportArchive()
        #if DEBUG
        if demo{
            var sample=RecallBook()
            sample.exam=Calendar.current.date(byAdding:.day,value:27,to:.now)
            if let first=topics.first{
                sample.completed[first.id]=Date()
                sample.cards=[RecallCard(topic:first.id,front:"跑完一圈回到起点，位移是多少？",back:"位移为零。起点和终点重合。",quote:"位移只看起点和终点。")]
            }
            if CommandLine.arguments.contains("-countdown-preview"){
                sample.subjectDates=[:]
                for (index,t) in topics.prefix(2).enumerated(){
                    let start=Calendar.current.startOfDay(for:.now)
                    func ahead(_ day:Int)->Date?{Calendar.current.date(byAdding:.day,value:day+index*3,to:start)}
                    sample.subjectDates?[t.subject] = .init(learn:ahead(5),review:ahead(9),exam:ahead(11),timed:false)
                }
            }
            book=sample
            #if targetEnvironment(simulator)
            if CommandLine.arguments.contains("-report-test"){Task{await runReportChecks()}}
            if CommandLine.arguments.contains("-report-reopen"){
                if let stored=LocalPocket.load(ReportArchive.self,"report-test-handoff"){
                    reports=stored
                    try? LocalPocket.clear("report-test-handoff")
                    reportVisible=true;tab=1
                    let key=ReportArchive.key(.day,ReportArchive.day(.now))
                    let loaded=reports.saved[key]
                    let ok=loaded?.parts.isEmpty==false && loaded?.packet.items.isEmpty==false && reportJobs.isEmpty
                    print("REPORT_TEST restart",ok ? "PASS":"FAIL");fflush(stdout)
                }
            }
            if CommandLine.arguments.contains("-report-off"){reportVisible=true;tab=1}
            #endif
            return
        }
        #endif
        book=LocalPocket.load(RecallBook.self,bookOwner+".cards") ?? RecallBook()
    }
    @discardableResult func changeBook(_ edit:(inout RecallBook)->Void)->Bool{
        guard bookOwner==workspaceID else{return false}
        var next=book;edit(&next)
        do{
            if !demo{try LocalPocket.store(next,bookOwner+".cards")}
            book=next;return true
        }catch{self.error="未能保存复习进度，请检查本机空间。";return false}
    }
    func chapter(endingAt last:Topic)->[Topic]{
        let all=topics
        guard let i=all.firstIndex(where:{$0.id==last.id}),!all.indices.contains(i+1) || !last.sameChapter(as:all[i+1]) else{return []}
        var start=i
        while start>0 && last.sameChapter(as:all[start-1]){start-=1}
        return Array(all[start...i])
    }
    func finishChapter(_ last:Topic,generate:Bool){
        let group=chapter(endingAt:last)
        guard !group.isEmpty,group.contains(where:{book.completed[$0.id]==nil}) else{return}
        let date=Date()
        guard changeBook({b in
            if !demo && cloud && b.automatic==nil && group.contains(where:{!$0.pageOnly && !writing.contains($0.id)}){b.automatic=generate}
            for t in group where b.completed[t.id]==nil{b.completed[t.id]=date}
        }) else{return}
        scheduleDailyReport(chapter:last.id,at:date)
        if generate && cloud{makeChapterCards(group)}
    }
    func makeChapterCards(_ group:[Topic]){
        let existing=Set(book.cards.filter{$0.kind != .image}.map(\.topic))
        var previous:Task<Void,Never>?
        for t in group where !t.pageOnly && !existing.contains(t.id) && !writing.contains(t.id){
            makeCards(t,after:previous)
            if let job=cardTasks[t.id]{previous=job}
        }
    }
    func makeCards(_ t:Topic,more:Bool=false,after previous:Task<Void,Never>?=nil){
        let id=t.id,owner=workspaceID
        guard !demo,bookOwner==owner,cloud,!writing.contains(id),more || !book.cards.contains(where:{$0.topic==id && $0.kind != .image}) else{return}
        let table=(t.table ?? []).map{$0.joined(separator:" ")}
        let plain=(t.body+table+(t.after ?? [])).joined(separator:"\n").replacingOccurrences(of:"**",with:"")
        let source=String(plain.prefix(5600))
        guard !t.pageOnly,source.count>=10 else{cardIssues[id]="这一节没有足够的可核对文字。";return}
        let mistakes=reviewDrills.filter{$0.topic==id && progress.scores[$0.id] != true}.prefix(3).map{String($0.stem.prefix(130))}
        let recent=report.history.reversed().lazy.flatMap{$0.lessons}.first{$0.subject==t.subject && $0.unit==t.unit && $0.title==t.title}
        let history=recent?.facts ?? "暂无作答"
        let prompt=RecallBook.prompt+(more ? "\n请优先做挖空、反向回忆或排序，避免重复普通问答。":"")
        let context=t.subject+" · "+t.title+"\n本节表现："+history+"\n待重练题干："+mistakes.joined(separator:"\n")+"\n原文：\n"+source
        writing.insert(id);cardIssues[id]=nil
        let provider=model
        cardTasks[id]=Task{
            defer{if owner==workspaceID && !Task.isCancelled{writing.remove(id);cardTasks[id]=nil}}
            await previous?.value
            guard owner==workspaceID,!Task.isCancelled,cloud,provider==model,topics.contains(t),
                  more || !book.cards.contains(where:{$0.topic==id && $0.kind != .image}) else{return}
            do{
                let reply=try await Transport.completion([["role":"system","content":prompt],["role":"user","content":context]],model,structured:true)
                guard owner==workspaceID,!Task.isCancelled,cloud,provider==model,topics.contains(t) else{return}
                let cards=try RecallBook.parse(reply,topic:id,source:source)
                let old=book.cards.filter{$0.topic==id}
                let fresh=cards.filter{c in !old.contains{$0.front==c.front || ($0.kind==c.kind && $0.back==c.back)}}
                if fresh.isEmpty{cardIssues[id]="这些卡已经有了，原来的进度已保留。"}
                else{changeBook{$0.cards.append(contentsOf:fresh)}}
            }catch{
                guard owner==workspaceID,!Task.isCancelled else{return}
                cardIssues[id]=error is URLError ? "生成失败，请检查网络、密钥和额度。":"没有找到能对上原文的卡片。"
            }
        }
    }
    var activeCards:[RecallCard]{
        let ids=Set(topics.map(\.id))
        return book.cards.filter{ids.contains($0.topic)}
    }
}
struct ChapterEnd:View{
    @EnvironmentObject var f:Family
    let group:[Topic]
    let next:(()->Void)?
    let auto:Bool
    var body:some View{
        let done=group.allSatisfy{f.book.completed[$0.id] != nil}
        let made=Set(f.book.cards.filter{$0.kind != .image}.map(\.topic))
        let pending=group.filter{!$0.pageOnly && !made.contains($0.id)}
        let canMake=f.cloud && !f.demo && !pending.isEmpty
        if !done{
            Button("完成本章"){
                if let last=group.last{f.finishChapter(last,generate:canMake && (f.book.automatic ?? auto))}
            }.buttonStyle(.borderedProminent).buttonBorderShape(.capsule).fontWeight(.medium)
        }else if let next{
            Button("下一章 →",action:next)
        }else{EmptyView()}
    }
}
struct ChapterStatus:View{
    @EnvironmentObject var f:Family
    let group:[Topic]
    @Binding var auto:Bool
    @State private var retry=false
    var body:some View{
        let ids=Set(group.map(\.id))
        let done=group.allSatisfy{f.book.completed[$0.id] != nil}
        let made=Set(f.book.cards.filter{$0.kind != .image}.map(\.topic))
        let pending=group.filter{!$0.pageOnly && !made.contains($0.id)}
        let queued=f.writing.intersection(ids).count
        if !done && f.cloud && !f.demo && !pending.isEmpty && f.book.automatic==nil{
            Toggle(isOn:$auto){
                Text("完成本章后自动制卡").font(.subheadline)
                Text("将讲义和错题交给所选文字模型，最多调用 \(pending.count) 次，按量计费。以后可在制卡设置关闭。").font(.caption).foregroundStyle(.secondary)
            }.padding(.horizontal,18).padding(.vertical,6)
        }else if done{
            HStack{
                if queued>0{ProgressView().controlSize(.small);Text("正在制卡 · 还剩 \(queued) 节")}
                else{
                    Label("已完成 \(group.count) 节",systemImage:"checkmark.circle.fill").foregroundStyle(.secondary)
                    Spacer()
                    if !pending.isEmpty && !f.demo{
                        Button("补齐闪卡"){if f.cloud{retry=true}else{f.settings=true}}
                    }else if !made.isDisjoint(with:ids){Button("复习闪卡"){f.flashcards=true;f.tab=4}}
                }
            }.font(.footnote).padding(.horizontal,18).frame(minHeight:36)
             .confirmationDialog("为剩余 \(pending.count) 节制卡？",isPresented:$retry,titleVisibility:.visible){
                 Button("生成闪卡"){f.makeChapterCards(pending)}
                 Button("取消",role:.cancel){}
             }message:{Text(CardSettings.notice)}
        }
    }
}
struct CardSettings:View{
    @State private var picture=false
    @EnvironmentObject private var f:Family
    static let notice="会把学科、标题、讲义文字、相关错题题干和作答统计发给所选文字模型，按你的 API 账户计费。可在设置中关闭。"
    var body:some View{
        Form{
            Section{
                Toggle("完成本章后自动制卡",isOn:Binding(get:{f.book.automatic==true},set:{v in f.changeBook{$0.automatic=v}}))
                if !f.cloud{Text("请先在设置里开启文字模型。关闭时只记录学完。").foregroundStyle(.secondary)}
            }footer:{Text(Self.notice)}
            Text("每节可生成 1–3 张卡。定义可以挖空、反向回忆，术语可以默写，有先后顺序的过程可以排序。查看答案后，按记忆程度安排下次复习。")
            if !f.topics.isEmpty && !f.demo{
                Section{
                    Button{picture=true}label:{Label("手动添加图片卡",systemImage:"photo")}
                }footer:{Text("想用自己的图练习时，可以遮住图中的答案。自动制卡无需操作。")}
            }
        }.sheet(isPresented:$picture){MaskEditor()}.navigationTitle("课后闪卡")
    }
}

