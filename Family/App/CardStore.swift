import SwiftUI
import CryptoKit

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
        blockRevision=nil;blockConflict=nil;sentBlocks=nil;paperIndexSource=nil;paperIndexCache=nil;paperCache=nil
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
    func isFinished(_ t:Topic)->Bool{t.macDone==true || book.completed[t.id] != nil}

    // Only one lesson can receive credit. Earlier or later previews never get swept in.
    @discardableResult func recordSection(_ t:Topic,answer:(index:Int,text:String)?=nil,generate:Bool)->Bool{
        guard let current=topics.first(where:{$0.id==t.id}),current==t else{return false}
        var responses=book.sectionResponses?[t.id] ?? [:]
        let questions=t.exercises
        if let answer{
            guard questions.indices.contains(answer.index) else{return false}
            let q=questions[answer.index],text=answer.text.trimmingCharacters(in:.whitespacesAndNewlines)
            guard !text.isEmpty,text.count<=5000,responses[q.key]==nil else{return false}
            if let choices=q.item.options,!choices.isEmpty{
                guard let i=Int(text),choices.indices.contains(i) else{return false}
            }
            responses[q.key]=text
        }else if isFinished(t){return true}
        let fullSet = !questions.isEmpty && t.sectionQuestionCount==questions.count && questions.allSatisfy{responses[$0.key] != nil}
        let finish = !isFinished(t) && (answer==nil || fullSet)
        let group=topics.filter{$0.sameChapter(as:t)}
        let chapterDone=finish && group.allSatisfy{$0.id==t.id || isFinished($0)}
        let date=Date(),make=chapterDone && !demo && cloud && generate
        guard changeBook({b in
            if answer != nil {
                if b.sectionResponses==nil{b.sectionResponses=[:]}
                b.sectionResponses?[t.id]=responses
            }
            if finish{b.completed[t.id]=date}
            if chapterDone && !demo && cloud && b.automatic==nil && group.contains(where:{!$0.pageOnly}){b.automatic=generate}
        }) else{return false}
        if chapterDone{
            scheduleDailyReport(chapter:t.id,at:date)
            if make{makeChapterCards(group)}
        }
        return true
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
extension Topic {
    struct Exercise:Identifiable{
        let key:String,item:LocalQuestion
        var id:String{key}
    }
    var exercises:[Exercise]{
        (localQuestions ?? []).enumerated().compactMap{index,q in
            guard q.kind != "skip",q.disputed != true,!q.stem.isEmpty else{return nil}
            if q.kind != "written" {
                guard let options=q.options,let correct=q.key,options.indices.contains(correct),options.count>=2 else{return nil}
            }
            let content=[String(index),q.stem]+(q.options ?? [])
            let key=SHA256.hash(data:Data(content.joined(separator:"\u{1f}").utf8)).map{String(format:"%02x",$0)}.joined()
            return Exercise(key:key,item:q)
        }
    }
}

struct LessonExercises:View{
    @EnvironmentObject var f:Family
    @Environment(\.dismiss) private var dismiss
    let topic:Topic
    let generate:Bool
    @State private var drafts=[String:String]()
    @State private var failed=false
    var body:some View{
        let questions=topic.exercises
        let saved=f.book.sectionResponses?[topic.id] ?? [:]
        NavigationStack{
            List{
                ForEach(Array(questions.enumerated()),id:\.element.id){i,row in
                    let q=row.item,response=saved[row.key],value=response ?? drafts[row.key] ?? ""
                    Section("第 \(i+1) 题"){
                        Text(q.stem).textSelection(.enabled)
                        if let choices=q.options,!choices.isEmpty {
                            ForEach(choices.indices,id:\.self){index in
                                Button{drafts[row.key]=String(index)}label:{
                                    Label(choices[index],systemImage:value==String(index) ? "checkmark.circle.fill":"circle")
                                        .frame(minHeight:40).multilineTextAlignment(.leading)
                                }.disabled(response != nil).buttonStyle(.borderless)
                            }
                        }else if let response{Text(response)}
                        else{
                            TextField("写下你的答案",text:Binding(get:{value},set:{drafts[row.key]=String($0.prefix(5000))}),axis:.vertical).lineLimit(3...10)
                        }
                        if response != nil{
                            if let choices=q.options,let key=q.key,choices.indices.contains(key){Text("参考答案　"+choices[key])}
                            else if let reference=q.reference{Text("参考答案　"+reference)}
                            if let detail=q.reason ?? q.detail{Text(detail).foregroundStyle(.secondary)}
                            if let source=q.source{Text(source).font(.footnote).foregroundStyle(.secondary)}
                        }else{
                            Button("提交本题"){
                                failed = !f.recordSection(topic,answer:(i,value),generate:generate)
                            }.disabled(value.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty)
                        }
                    }
                }
                if f.isFinished(topic){Label("本节已学完",systemImage:"checkmark.circle.fill")}
                else if topic.sectionQuestionCount==nil{
                    Text("旧讲义没有记录原题总数。学完后请回到正文确认本节进度。").font(.footnote)
                }else if topic.sectionQuestionCount != questions.count{
                    Text("部分原题不在这台设备上。学完后可以回到正文确认本节进度。").font(.footnote)
                }
            }.navigationTitle("本节练习").navigationBarTitleDisplayMode(.inline)
                .toolbar{Button("回到正文"){dismiss()}}
                .alert("未能保存本题",isPresented:$failed){Button("好",role:.cancel){}}
        }
    }
}

struct ChapterStatus:View{
    @EnvironmentObject var f:Family
    let group:[Topic]
    @Binding var auto:Bool
    @State private var retry=false
    var body:some View{
        let ids=Set(group.map(\.id))
        let done=group.allSatisfy{f.isFinished($0)}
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

