import SwiftUI
import UniformTypeIdentifiers

#if DEBUG
enum Samples{
    static let snapshot:Snapshot={
        let report=Report.sample
        var topics=report.days[6].lessons.enumerated().map{Topic(id:"unit/s\($0.offset)",subject:$0.element.subject,unit:$0.element.unit,title:$0.element.title,body:$0.offset==0 ? ["从起点向东走 6 m，再沿原路返回。走过的路线有多长？最后离起点有多远？","**路程**是实际走过的路径长度。两段各走了 6 m，路程一共是 12 m。","**位移**只看起点和终点。回到出发点时，起点和终点重合，位移为零。"]:["这是界面预览。"])}
        let drill=Drill(id:"q1",topic:topics[0].id,stem:"从起点出发，向东走 6 m，再向西走 6 m。回到起点时，位移的大小是多少？",options:["0 m","6 m","12 m"],key:0,reason:"终点与起点重合。",detail:"",source:"界面测试")
        #if targetEnvironment(simulator)
        if CommandLine.arguments.contains("-written-check"){
            let sample=Data(#"{"section":"s0","kind":"written","subtype":"问答题","stem":"从起点向东走 6 m，再沿原路返回。求全程路程并说明理由。","reference":"12 m","reason":"两段路程相加，6 m + 6 m = 12 m。","source":"界面测试 · 路程和位移"}"#.utf8)
            do{
                let q=try JSONDecoder().decode(LocalQuestion.self,from:sample)
                let item=try JSONDecoder().decode(LocalQuestion.self,from:JSONEncoder().encode(q))
                precondition(item==q && item.kind=="written" && item.subtype=="问答题" && item.options==nil && item.reference=="12 m")
                topics[0].localQuestions=[item]
            }catch{preconditionFailure("Invalid simulator question")}
        }
        #endif
        let a=Student(date:report.days[6].date,topics:topics,drills:[drill],tasks:topics.enumerated().map{Assignment(topic:$0.element.id,kind:"learn",minutes:12,done:$0.offset==2,optional:false)},resume:topics[0].id,streak:4,unlocked:["星星邮差"])
        return Snapshot(version:1,role:.student,token:UUID().uuidString,revision:Int(Date().timeIntervalSince1970*1000),payload:.init(report:report,student:a))
    }()
}
#endif
extension Family {
    var phoneReading:Topic?{shelf.topics.first{$0.id==shelf.recent} ?? student?.topic(progress.topic)}
    func resumeTopic(_ subject:String?)->Topic?{
        topics.first{(subject==nil || $0.subject==subject) && !isFinished($0) && !isPaused($0)}
    }
    var currentTopic:Topic?{resumeTopic(phoneReading?.subject) ?? resumeTopic(nil) ?? phoneReading.flatMap{isPaused($0) ? nil:$0} ?? topics.first{!isPaused($0)}}
    func studentReply(_ text:String)->String{
        if text.contains("错题"){return "共 \(reviewDrills.count) 道可重练的题。手机最近答对 \(reviewDrills.filter{progress.scores[$0.id]==true}.count) 道。"}
        if text.contains("接着读"){return currentTopic.map{"可以从「\($0.title)」继续。"} ?? "还没有阅读位置。"}
        if text.contains("今天") || text.contains("计划"){
            guard let s=calendarSnapshot else{return todaySummary}
            let remaining=s.tasks.filter{!$0.done && !$0.optional}
            if remaining.isEmpty{return s.tasks.isEmpty ? "今天还没生成计划。":"今天的必做任务已完成。"}
            return "还有 \(remaining.count) 项必做，约 \(remaining.reduce(0){$0+$1.minutes}) 分钟。"+(s.topic(remaining[0].topic).map{"先看「\($0.title)」。"} ?? "")
        }
        if let t=context ?? topics.first(where:{text.contains($0.title)}){
            let words=text.components(separatedBy:CharacterSet(charactersIn:"，。？ 、")).filter{$0.count>1}
            let matches=(t.body+(t.after ?? [])).first{line in words.contains{line.contains($0)}}
            return "讲义摘录 · "+t.title+"\n"+String((matches ?? t.body[0]).prefix(200)).replacingOccurrences(of:"**",with:"")+"\n\n要针对问题讲解，可以在设置里开启文字模型。"
        }
        return "本机可以查进度、安排和讲义。需要我讲解题目时，请先在设置里开启文字模型。"
    }
}
extension Student {
    var isToday:Bool{let fmt=DateFormatter();fmt.locale=Locale(identifier:"en_US_POSIX");fmt.dateFormat="yyyy-MM-dd";return date==fmt.string(from:Date())}
}
struct CloudButton:View{
    @EnvironmentObject var f:Family
    var body:some View{
        Button{f.connect=true}label:{CircleIcon(name:f.status.isEmpty ? (f.link==nil ? "icloud":"checkmark.icloud"):"exclamationmark.icloud")}.accessibilityLabel("iCloud 同步")
    }
}
struct SyncNote:View{
    @EnvironmentObject var f:Family
    var body:some View{
        Button{f.connect=true}label:{
            Label(f.status,systemImage:"exclamationmark.icloud").font(.footnote).foregroundStyle(Color.muted)
        }
    }
}
struct StudyHome:View{
    @EnvironmentObject var f:Family

    var body:some View{
        NavigationStack{
            ZStack{
                Sky()
                ScrollView{
                    VStack(alignment:.leading,spacing:21){
                        HStack {
                            Text("日历").font(.largeTitle.bold())
                            if f.demo { Text("示例").font(.caption).foregroundStyle(.secondary) }
                            Spacer()
                            Button{f.settings=true}label:{CircleIcon(name:"slider.horizontal.3")}.accessibilityLabel("设置")
                        }
                        StudyCalendar()
                        if let link=f.link,link.role == .student,!f.demo,!f.connect {
                            AnswerCamera(link:link).id(link.token)
                        }
                        if !f.status.isEmpty{SyncNote()}
                    }.padding(.horizontal,16).padding(.bottom,24)
                }.refreshable{f.update(force:true)}
            }.foregroundStyle(Color.ink).buttonStyle(.plain).toolbar(.hidden,for:.navigationBar)
        }
    }
}

private struct CourseGuide:View{
    @State private var choice=0
    @State private var copied=false
    @State private var guide=""
    @Environment(\.dismiss) private var dismiss
    private let options=[
        ("看过资料再商量",""),
        ("从看懂到会做","采用「从看懂到会做」的四个环节，互动与练习单独确认。"),
        ("自选其中几项","请先让我多选「从看懂到会做」的环节，只采用我选中的部分。"),
        ("按我的要求或样稿","不采用「从看懂到会做」，请根据我的目标和样稿来设计。")
    ]
    private var prompt:String{choice==0 ? guide:options[choice].1+"\n\n"+guide}
    var body:some View{
        NavigationStack{
            Form{
                Section{
                    Picker("讲解方式",selection:$choice){
                        ForEach(options.indices,id:\.self){i in Text(options[i].0).tag(i)}
                    }.pickerStyle(.inline).labelsHidden()
                }header:{Text("讲解方式")}footer:{
                    Text(choice==1 || choice==2 ? "先看问题，拆开关键一步，对照条件，再自己检验。":"复制给能制作文件的 AI，再指定资料。它会先提问，等你确认后再生成。支持弹窗时可分轮选择。")
                }
                Section{
                    Button{
                        UIPasteboard.general.setItems([["public.utf8-plain-text":prompt]],options:[.localOnly:true])
                        copied=true
                    }label:{Label(copied ? "已复制制课指令":"复制制课指令",systemImage:copied ? "checkmark":"doc.on.doc")}
                    DisclosureGroup("查看指令"){Text(prompt).font(.footnote).textSelection(.enabled)}
                }footer:{Text(guide.isEmpty ? "无法载入制课指令。":"完成后，在「讲义」里点文件夹加号，打开 JSON 或 JSONL 文件。")}
                .disabled(guide.isEmpty)
            }.navigationTitle("AI 制课").navigationBarTitleDisplayMode(.inline)
                .toolbar{Button("完成"){dismiss()}}
                .onChange(of:choice){_,_ in copied=false}
                .onAppear{if let url=Bundle.main.url(forResource:"CourseGuide",withExtension:"md"){guide=(try? String(contentsOf:url,encoding:.utf8)) ?? ""}}
        }
    }
}

struct CountdownPage:View{
    var body:some View{ScrollView{StudyCalendar(deadlinesOnly:true).padding(.horizontal,20).padding(.vertical,12)}.background(Sky())}
}

struct PocketLibrary:View{
    @State private var showPauses=false
    @State private var pauseSubject=""
    @State private var showGuide=false
    @Environment(\.accessibilityReduceMotion) private var reduced
    @EnvironmentObject var f:Family
    @State private var search=""
    @State private var filter=0
    @State private var subject=""
    @State private var opened=Set<String>()
    @State private var lists=false
    @State private var picker=false
    @State private var loading=false
    @State private var batch=[Topic]()
    @State private var confirm=false
    private struct Removal {
        let workspace:String
        let subject:String?
        let topics:[Topic]
        var title:String{subject.map{"删除「\($0)」的本机讲义？"} ?? "移除所有本机导入的讲义？"}
    }
    @State private var pendingRemoval:Removal?
    private func requestRemoval(_ name:String?){
        let items=f.shelf.topics.filter{name==nil || $0.subject==name}
        guard !items.isEmpty else{return}
        pendingRemoval=Removal(workspace:f.workspaceID,subject:name,topics:items)
    }
    private func remove(_ request:Removal){
        let name=request.subject
        let affected=f.shelf.topics.filter{name==nil || $0.subject==name}
        guard f.workspaceID==request.workspace,affected==request.topics else{
            f.error="课程已变化，请重新选择学科。"
            return
        }
        var next=f.shelf
        next.topics.removeAll{name==nil || $0.subject==name}
        do{
            try f.replaceCourses(next)
            opened.subtract(affected.map(\.id))
            if name==nil || subject==name{subject="";filter=0;search=""}
        }catch{f.error="删除失败，本机讲义已保留。"}
    }
    @ViewBuilder private var removalMenu:some View{
        let names=Set(f.shelf.topics.map(\.subject)).sorted()
        if !names.isEmpty{
            Divider()
            Menu{
                ForEach(names,id:\.self){name in
                    Button(name,role:.destructive){requestRemoval(name)}
                }
            }label:{Label("删除学科",systemImage:"trash")}.disabled(loading)
            if names.count>1{
                Button("移除本机导入的讲义",role:.destructive){requestRemoval(nil)}.disabled(loading)
            }
        }
    }
    private func load(_ urls:[URL]){
        loading=true
        Task{
            defer{loading=false}
            do{batch=try await Task.detached(priority:.userInitiated){try LocalCourse.read(urls)}.value;confirm=true}
            catch{f.error=error.localizedDescription}
        }
    }
    struct Chapter{let start:String;var items:[Topic]}
    func grouped(_ rows:[Topic])->[Chapter]{
        var list=[Chapter]()
        for t in rows{
            if let prev=list.last?.items.last,prev.sameChapter(as:t){
                list[list.count-1].items.append(t)
            }else{list.append(Chapter(start:t.id,items:[t]))}
        }
        return list
    }
    @ViewBuilder func chapter(_ g:Chapter,current:String?)->some View{
        let first=g.items[0],done=g.items.filter{f.book.completed[$0.id] != nil || $0.macDone==true}.count
        let expanded=opened.contains(g.start) || !search.isEmpty || filter != 0
        VStack(alignment:.leading,spacing:0){
            Button{
                if g.items.count==1 && filter==0 && search.isEmpty{f.read(first)}
                else {
                    withAnimation(reduced ? nil:.smooth(duration:0.28)){
                        if !opened.insert(g.start).inserted{opened.remove(g.start)}
                    }
                }
            }label:{
                HStack(spacing:14){
                    RoundedRectangle(cornerRadius:3).fill(Color.luma.opacity(done>0 ? 0.8:0.25)).frame(width:4,height:40)
                    VStack(alignment:.leading,spacing:5){
                        Text(first.subject+"  ·  已学 \(done)/\(g.items.count) 节"+(g.start.hasPrefix("local:") ? " · 本机":"")).font(.caption).foregroundStyle(Color.muted)
                        Text(first.unit).font(.body.weight(.medium)).lineSpacing(3)
                    }
                    Spacer(minLength:4)
                    Image(systemName:"chevron.right").font(.footnote).foregroundStyle(Color.muted).rotationEffect(.degrees(expanded ? 90:0))
                }.padding(.vertical,16).contentShape(Rectangle())
            }.buttonStyle(.plain).disabled(!search.isEmpty || filter != 0)
            .accessibilityValue(expanded ? "已展开":"已收起")
            if expanded{
                ForEach(g.items){t in
                    Divider()
                    NavigationLink(value:t.id){
                        VStack(alignment:.leading,spacing:4){
                            Text(t.title).foregroundStyle(current==t.id ? Color.luma:Color.ink)
                            if let note=f.shelf.notes[f.shelf.key(t,workspace:f.workspaceID)]{
                                Text(note).lineLimit(1).font(.caption).foregroundStyle(Color.muted)
                            }
                        }.padding(.leading,18).padding(.vertical,13).frame(maxWidth:.infinity,alignment:.leading).contentShape(Rectangle())
                    }.buttonStyle(.plain).transition(reduced ? .identity:.opacity.combined(with:.offset(y:-5)))
                }
            }
        }.multilineTextAlignment(.leading).padding(.horizontal,16)
        .background(.white.opacity(0.94),in:RoundedRectangle(cornerRadius:20,style:.continuous))
        .clipShape(RoundedRectangle(cornerRadius:20,style:.continuous))
        .shadow(color:Color.ink.opacity(expanded ? 0.043:0.018),radius:10,y:3)
    }
    func visible(_ t:Topic)->Bool{
        let key=f.shelf.key(t,workspace:f.workspaceID)
        let star=f.shelf.stars[key] ?? f.progress.favorites[t.id] ?? t.starred
        let note=f.shelf.notes[key] ?? ""
        return (subject.isEmpty || t.subject==subject) && (filter==0 || (filter==1 && star) || (filter==2 && !note.isEmpty)) &&
            (search.isEmpty || (t.title+t.unit+t.subject+note).localizedCaseInsensitiveContains(search) || t.body.contains{$0.localizedCaseInsensitiveContains(search)})
    }
    var body:some View{
        NavigationStack(path:$f.readingPath){
            let items=f.topics
            let paper=f.paperIndex
            let physical=filter==0 ? paper?.filter(subject,search):nil
            let rows=items.filter(visible)
            let groups=grouped(rows)
            let current=f.currentTopic
            ScrollView{
                LazyVStack(alignment:.leading,spacing:15){
                    if search.isEmpty,filter==0,subject.isEmpty {
                        HStack(spacing:12){
                            NavigationLink { CountdownPage().navigationTitle("备考倒计时") } label: {
                                QuickLink(title:"备考倒计时",symbol:"timer")
                            }
                            Button{f.roomRequest="paper:home"}label:{QuickLink(title:"实体书计划",symbol:"books.vertical")}
                        }.buttonStyle(.plain)
                    }
                    if search.isEmpty,filter==0,subject.isEmpty,let t=current{
                        NavigationLink(value:t.id){
                            HStack(spacing:8){
                                VStack(alignment:.leading,spacing:9){
                                    Text(ui("接着读")+" · "+t.subject).font(.footnote).foregroundStyle(Color.luma)
                                    Text(t.title).font(.title3.weight(.medium)).multilineTextAlignment(.leading).lineLimit(3)
                                    Label("打开讲义",systemImage:"book").font(.subheadline).foregroundStyle(Color.muted)
                                }.frame(maxWidth:.infinity,alignment:.leading)
                                Buddy().frame(width:130,height:121)
                            }.padding(.leading,19).padding(.trailing,8).padding(.vertical,8)
                            .background(.white.opacity(0.88),in:RoundedRectangle(cornerRadius:24))
                        }.buttonStyle(.plain)
                    }
                    Button{lists=true}label:{
                        HStack{
                            Label("背诵讲义",systemImage:"doc.richtext")
                            Spacer()
                            RecitationStatus(job:f.recitationJob,owner:f.workspaceID)
                            Image(systemName:"chevron.right").font(.caption)
                        }.frame(minHeight:44).padding(.horizontal,14).background(.thinMaterial,in:RoundedRectangle(cornerRadius:16))
                    }
                    if items.isEmpty && paper==nil{
                        Buddy().frame(height:146)
                        Text("从第一份讲义开始").font(.title2)
                        Text("打开 Lumo 课程包（JSON 或 JSONL），可以一次选多份。").foregroundStyle(Color.muted)
                        Button("打开课程包"){picker=true}.disabled(loading)
                    }else{
                        HStack{
                            Menu{Button("全部学科"){subject=""};ForEach(Set(items.map(\.subject)+(paper?.subjects ?? [])).sorted(),id:\.self){s in Button(s){subject=s}}}label:{
                                HStack{Text(subject.isEmpty ? ui("全部学科"):subject);Image(systemName:"chevron.down").font(.caption)}
                            }.frame(minHeight:44)
                            Spacer()
                            Picker("范围",selection:$filter){
                                Text("全部").tag(0);Text("收藏").tag(1);Text("笔记").tag(2)
                            }.pickerStyle(.segmented).frame(maxWidth:205)
                        }
                        if !subject.isEmpty{
                            let rule=f.pauseRules["subject:"+subject] ?? ""
                            Button{
                                pauseSubject=subject;showPauses=true
                            }label:{
                                Label(rule > Family.dayKey.string(from:.now) ? "整科已暂停 · "+(rule=="manual" ? "手动恢复":rule+" 恢复"):"暂停整科",systemImage:"pause.circle")
                                    .font(.subheadline).frame(minHeight:44)
                            }.accessibilityHint("调整"+subject+"全部课程的排课")
                        }
                        if let index=physical{PaperShelf(index:index,search:search)}
                        if rows.isEmpty && physical==nil{Text("没有匹配的小节。")}
                        ForEach(groups,id:\.start){g in
                            chapter(g,current:current?.id)
                        }
                    }
                    if loading{ProgressView("正在读取讲义…")}
                }.padding(.horizontal,20).padding(.bottom,32)
            }.background(Sky()).navigationTitle("讲义").searchable(text:$search,prompt:"搜索书名、单元、正文或笔记")
            #if DEBUG && targetEnvironment(simulator)
            .onAppear{if f.demo && CommandLine.arguments.contains("-guide-preview"){showGuide=true}}
            #endif
            .sheet(isPresented:$showGuide){CourseGuide()}
            .sheet(isPresented:$showPauses){StudyPausesView(subject:pauseSubject).environmentObject(f)}
            .fullScreenCover(isPresented:$lists){MemoryLists(job:f.recitationJob).environmentObject(f)}
            .navigationDestination(for:String.self){id in Reading(start:id)}
            .toolbar{
                ToolbarItemGroup(placement:.topBarTrailing){
                    Button{picker=true}label:{Image(systemName:"folder.badge.plus")}.accessibilityLabel("打开课程包").disabled(loading)
                    Button("AI 制课"){showGuide=true}
                    Menu{
                        Button{f.roomRequest="find"}label:{Label("查原文",systemImage:"text.magnifyingglass")}
                        Button{f.dress=true}label:{Label("衣橱",systemImage:"tshirt")}
                        Button{pauseSubject="";showPauses=true}label:{Label("暂停与恢复",systemImage:"pause.circle")}
                        removalMenu
                    }label:{Image(systemName:"ellipsis")}.accessibilityLabel("更多讲义操作")
                    CloudButton()
                }
            }
            .fileImporter(isPresented:$picker,allowedContentTypes:[.json,UTType(filenameExtension:"jsonl") ?? .data],allowsMultipleSelection:true){result in
                if case let .success(urls)=result{load(urls)}
            }
            .alert("加入 "+String(batch.count)+" 节讲义？",isPresented:$confirm){
                Button("加入"){
                    do{
                        let next=try f.shelf.adding(batch)
                        try f.replaceCourses(next)
                        filter=0;subject="";search=""
                    }catch{f.error=error.localizedDescription}
                    batch=[]
                }
                Button("取消",role:.cancel){batch=[]}
            }message:{Text("读取讲义、表格与内嵌演示。同科、同册、同名单元会更新，保留同编号小节的笔记。本机导入不包含整卷和外部模型文件夹。")}
            .alert(pendingRemoval?.title ?? "",isPresented:Binding(get:{pendingRemoval != nil},set:{if !$0{pendingRemoval=nil}}),presenting:pendingRemoval){request in
                Button("删除",role:.destructive){remove(request)}
                Button("取消",role:.cancel){}
            }message:{request in
                Text("将删除本机导入的 \(request.topics.count) 节讲义，包括筛选后没显示的内容。保留笔记、收藏、学习记录、实体书计划和 Mac 同步的讲义。")
            }

        }
    }
}
struct Reading:View{
    @EnvironmentObject var f:Family
    let start:String
    @State private var notes=false
    @State private var here:String?
    @State private var autoCards=false
    @State private var exercises=false
    private func move(_ topic:Topic){
        withAnimation(reduced ? nil:.smooth(duration:0.26)){here=topic.id}
    }
    @AppStorage("readerSize") private var points=19.0
    @ScaledMetric private var base:CGFloat=19
    @Environment(\.accessibilityReduceMotion) private var reduced
    var body:some View{
        let topics=f.topics
        if let i=topics.firstIndex(where:{$0.id==(here ?? start)}){
            let t=topics[i]
            let group=f.chapter(endingAt:t)
            let pending=group.first{!f.isFinished($0) && !f.isPaused($0)}
            let finished=f.isFinished(t)
            let generate=f.book.automatic ?? autoCards
            let key=f.shelf.key(t,workspace:f.workspaceID)
            let starred=f.shelf.stars[key] ?? f.progress.favorites[t.id] ?? t.starred
            VStack(spacing:0){
                HStack{
                    ReadLesson(topic:t).id(t.id)
                    Spacer()
                    Button{f.ask(t)}label:{Buddy().frame(width:54,height:48)}.accessibilityLabel("就本节问 Lumo")
                }.padding(.horizontal,20)
                LessonView(topic:t,size:base*points/19,interactiveReader:true,family:f).id(t.id).frame(maxWidth:.infinity,maxHeight:.infinity)
                    .transition(reduced ? .identity:.asymmetric(insertion:.opacity.combined(with:.offset(y:8)),removal:.opacity))
                VStack(spacing:0){
                    if !group.isEmpty{ChapterStatus(group:group,auto:$autoCards)}
                    HStack(spacing:0){
                        Button{move(topics[max(0,i-1)])}label:{Image(systemName:"chevron.left").frame(width:44,height:44)}
                            .disabled(i==0).accessibilityLabel("上一节")
                        Button{notes=true}label:{Image(systemName:"square.and.pencil").frame(width:44,height:44)}.accessibilityLabel("笔记")
                        Spacer(minLength:0)
                        if !t.exercises.isEmpty{
                            Button("练习"){exercises=true}.frame(minWidth:48,minHeight:44).accessibilityLabel("本节练习")
                        }
                        Spacer(minLength:0)
                        if !finished{
                            Button("确认学完"){f.recordSection(t,generate:generate)}
                                .buttonStyle(.borderedProminent).buttonBorderShape(.capsule).frame(minHeight:44)
                                .accessibilityLabel("确认学完本节")
                        }else if let pending{
                            Button("补学前节"){move(pending)}.frame(minHeight:44)
                        }else if group.contains(where:{!f.isFinished($0)}){
                            Text("本节已完成").font(.subheadline)
                        }else{
                            Label("已学完",systemImage:"checkmark.circle.fill").foregroundStyle(.secondary)
                        }
                        Spacer(minLength:0)
                        Button{if i+1<topics.count{move(topics[i+1])}}label:{Image(systemName:"chevron.right").frame(width:44,height:44)}
                            .disabled(i+1>=topics.count).accessibilityLabel(group.isEmpty ? "下一节":"下一章")
                    }.font(.subheadline).frame(minHeight:50).padding(.horizontal,6)
                }.background(.regularMaterial)
            }.background(ReadingPaper()).toolbar(.hidden,for:.tabBar).modifier(ReadingReminder()).navigationTitle(t.subject).navigationBarTitleDisplayMode(.inline)
            .sheet(isPresented:$exercises){LessonExercises(topic:t,generate:generate).environmentObject(f)}
            .sheet(isPresented:$notes){
                NavigationStack{
                    ScrollView{
                        VStack(alignment:.leading,spacing:18){
                            Button{notes=false;f.ask(t)}label:{Label("问问 Lumo",systemImage:"bubble.left").frame(minHeight:44)}
                            PocketNote(noteKey:key).id(key)
                        }.padding()
                    }.navigationTitle(t.title).navigationBarTitleDisplayMode(.inline).toolbar{Button("收起"){notes=false}}
                }
            }
            .onAppear{f.readerVisible=true}
            .onDisappear{f.readerVisible=false}
            .onChange(of:t.id,initial:true){_,v in
                f.recordOpening(v)
                if v.hasPrefix("local:"){f.mutateShelf{$0.recent=v}}
                else{if f.shelf.recent != nil{f.mutateShelf{$0.recent=nil}};f.progress.topic=v;f.saveProgress()}
            }
            .toolbar{
                Menu{
                    ForEach([16,18,19,21,24,28],id:\.self){n in Button{points=Double(n)}label:{Label("\(n) 磅",systemImage:points==Double(n) ? "checkmark":"textformat.size")}}
                }label:{Image(systemName:"textformat.size")}.accessibilityLabel("正文字号")
                Button{f.mutateShelf{$0.stars[key] = !starred}}label:{Image(systemName:starred ? "bookmark.fill":"bookmark")}.accessibilityLabel(starred ? "取消收藏":"收藏本节")
            }
        }else{Text("小节已更新，请返回重新选择。")}
    }
}
struct PocketReview:View{
    @Environment(\.accessibilityReduceMotion) private var reduce
    @EnvironmentObject var f:Family
    @State private var onlyPending=true
    @State private var deleted=false
    @State private var pending:Drill?
    @State private var owner:String?
    var body:some View{
        NavigationStack{
            let active=f.reviewDrills
            let archived=(f.student?.drills ?? []).filter{f.progress.removed($0)}
            let due=active.filter{f.progress.scores[$0.id] != true}
            let inBin=deleted && !archived.isEmpty
            let rows=inBin ? archived : (onlyPending ? due:active)
            ScrollView{
                LazyVStack(alignment:.leading,spacing:18){
                HStack(spacing:12){
                    Button{f.roomRequest="build"}label:{QuickLink(title:"生成试卷",symbol:"doc.badge.plus",primary:true)}
                    Button{f.roomRequest=""}label:{QuickLink(title:"试卷记录",symbol:"doc.text.magnifyingglass")}
                }.buttonStyle(.plain)
                Picker("复习内容",selection:$f.flashcards){
                    Text("错题本").tag(false)
                    Text("课后闪卡").tag(true)
                }.pickerStyle(.segmented)
                if f.flashcards{
                    ReviewHeader()
                    Button{f.roomRequest="sheets"}label:{QuickLink(title:"背诵摘录",symbol:"text.book.closed")}.buttonStyle(.plain)
                }else{
                HStack{
                    Text(inBin ? "已删除 \(rows.count) 道":"待练 \(due.count) 道").font(.headline)
                    Spacer()
                    if !archived.isEmpty {
                        Button(LocalizedStringKey(inBin ? "返回错题本":"已删除")){deleted = !inBin}.font(.subheadline)
                    }
                    if !inBin{
                        Button{withAnimation(reduce ? nil:.smooth(duration:0.24)){onlyPending.toggle()}}label:{Label(LocalizedStringKey(onlyPending ? "待重练":"全部"),systemImage:"line.3.horizontal.decrease.circle")}.font(.subheadline)
                    }
                }
                if rows.isEmpty{Text(LocalizedStringKey(f.student==nil ? "连接 Mac 自用文件夹后，可以在这里练习文字错题。":"暂时没有要重练的文字错题。")).font(.subheadline).foregroundStyle(Color.muted)}
                ForEach(rows){d in
                    HStack(alignment:.top,spacing:10){
                    NavigationLink(value:d){
                        VStack(alignment:.leading,spacing:7){
                            Text(f.student?.topic(d.topic)?.title ?? "单元练习").font(.caption).foregroundStyle(Color.muted)
                            Text(d.stem).lineLimit(3).lineSpacing(4).foregroundStyle(Color.ink).multilineTextAlignment(.leading)
                        }.padding(.vertical,4).frame(maxWidth:.infinity,alignment:.leading)
                    }.disabled(inBin)
                    if inBin{
                        Button("还原"){
                            f.changeReview(d,remove:false,owner:f.snapshot?.token)
                            onlyPending=false
                            if archived.count==1{deleted=false}
                        }.frame(minHeight:44)
                    }else{
                        Button{owner=f.snapshot?.token;pending=d}label:{
                            Image(systemName:"trash").font(.body).foregroundStyle(Color.muted).frame(width:44,height:44)
                        }.accessibilityLabel("删除错题").accessibilityHint(Text(d.stem))
                    }
                    }
                    .padding(.leading,16).padding(.trailing,6).padding(.vertical,11)
                    .background(.white.opacity(0.94),in:RoundedRectangle(cornerRadius:18,style:.continuous))
                }
                Button{f.roomRequest="notes"}label:{QuickLink(title:"待解疑问",symbol:"questionmark.bubble")}.buttonStyle(.plain)
                }
                }.padding(.horizontal,20).padding(.bottom,24)
            }.alert("删除错题",isPresented:Binding(get:{pending != nil},set:{if !$0{pending=nil}}),presenting:pending){d in
                Button("删除",role:.destructive){f.changeReview(d,remove:true,owner:owner)}
                Button("取消",role:.cancel){}
            } message:{d in Text(String(d.stem.prefix(55))+"\n"+ui("只从本机错题本删除。保留作答记录，不改变 Mac 课表。"))}
            .onChange(of:f.snapshot?.token){_,_ in pending=nil;deleted=false}
            .background(Sky()).navigationTitle("复习").toolbar{CloudButton()}.navigationDestination(for:Drill.self){d in Practice(drill:d)}
        }
    }
}
struct Practice:View{
    @EnvironmentObject var f:Family
    let drill:Drill
    @State private var pick:Int?
    @State private var submitted=false
    @State private var variant:Drill?
    @State private var busy=false
    @State private var note=""
    var body:some View{
        ScrollView{
            VStack(alignment:.leading,spacing:18){
                Text(drill.source).font(.caption).foregroundStyle(Color.muted)
                Text(drill.stem).font(.title3)
                ForEach(drill.options.indices,id:\.self){i in
                    Button{if pick != i{LumoTouch.emit(.select)};pick=i}label:{
                        HStack{Text(String(UnicodeScalar(65+i)!)).font(.headline);Text(drill.options[i]);Spacer()}
                            .padding().background((pick==i ? Color.luma.opacity(0.13):Color.paper),in:RoundedRectangle(cornerRadius:16))
                    }.buttonStyle(.plain).disabled(submitted)
                }
                if submitted,let pick{
                    Text(pick==drill.key ? ui("答对了"):ui("参考答案")+" "+String(UnicodeScalar(65+drill.key)!)).font(.headline)
                    Text(drill.reason)
                    if !drill.detail.isEmpty && drill.detail != drill.reason{DisclosureGroup("看推导"){Text(drill.detail)}}
                    NavigationLink("回看讲义"){Reading(start:drill.topic)}
                    if !drill.id.hasPrefix("generated:"){
                        if let variant{NavigationLink("练一道变式"){Practice(drill:variant)}}
                        else if f.cloud{
                            Button(LocalizedStringKey(busy ? "正在生成和复核…":"生成变式 · 2 次 AI 请求")){
                                busy=true
                                Task{
                                    do{variant=try await Transport.variation(drill,f.model)}
                                    catch{note="没有通过复核的变式，请检查网络和模型，或继续练原题。"}
                                    busy=false
                                }
                            }.disabled(busy)
                        }else{Text("在设置里开启文字模型 后可以生成变式。").font(.footnote)}
                        Text(note)
                    }
                }else{
                    Button("核对答案"){
                        guard let pick else{return}
                        submitted=true
                        LumoTouch.emit(pick==drill.key ? .success:.warning)
                        if !drill.id.hasPrefix("generated:"){f.progress.scores[drill.id]=pick==drill.key
                            f.changeBook{book in
                                var logs=book.attempts ?? []
                                logs.append(.init(date:Date(),drill:drill.id,right:pick==drill.key,choice:pick))
                                book.attempts=Array(logs.suffix(800))
                            }
                            f.saveProgress()}
                    }.buttonStyle(.borderedProminent).disabled(pick==nil)
                }
            }.lineSpacing(5).padding(22)
        }.navigationTitle("重练").navigationBarTitleDisplayMode(.inline)
    }
}

struct PocketNote:View{
    @EnvironmentObject var f:Family
    let noteKey:String
    @State private var deleting=false
    @State private var draft=""
    var body:some View{
        VStack(alignment:.leading,spacing:10){
            HStack{Text("随手记").font(.headline);Spacer();Text("仅保存在这台手机").font(.caption).foregroundStyle(Color.muted)}
            TextField("记下一句话，或还想问的问题",text:$draft,axis:.vertical)
                .lineLimit(2...8).padding(14).background(Color.paper,in:RoundedRectangle(cornerRadius:14))
                .onAppear{draft=f.shelf.notes[noteKey] ?? ""}
                .onChange(of:draft){_,value in
                    if value.count>4000{draft=String(value.prefix(4000));return}
                    if value != (f.shelf.notes[noteKey] ?? "") {f.mutateShelf{$0.notes[noteKey]=value.isEmpty ? nil:value}}
                }
            if f.shelf.notes[noteKey] != nil {
                Button("删除本节笔记",role:.destructive){deleting=true}
                    .alert("只删除本节笔记？",isPresented:$deleting){
                        Button("取消",role:.cancel){}
                        Button("确认删除",role:.destructive){
                            f.mutateShelf{$0.notes[noteKey]=nil}
                            if f.shelf.notes[noteKey]==nil{draft=""}
                        }
                    }message:{Text("讲义、收藏和作答都会保留。")}
            }
        }
    }
}


struct StudyPausesView:View {
    var subject=""
    var paper=false
    @EnvironmentObject var f:Family
    @Environment(\.dismiss) private var dismiss
    @State private var items=[StudyPauseTarget]()
    @State private var search=""
    @State private var scope="学科"
    @State private var path=[StudyPauseTarget]()
    @State private var result=""
    private var visible:[StudyPauseTarget]{
        items.filter { item in
            let matches=scope=="已暂停" ? !item.until.isEmpty : scope=="实体书" ? item.kind.contains("书"):scope==item.kind
            return matches && (search.isEmpty || (item.subject+item.unit+item.title).localizedCaseInsensitiveContains(search))
        }
    }
    var body:some View {
        NavigationStack(path:$path){
            List {
                Picker("范围",selection:$scope){
                    ForEach(["学科","小节","实体书","已暂停"],id:\.self){Text($0)}
                }.pickerStyle(.segmented).listRowBackground(Color.clear).listRowInsets(EdgeInsets())
                if !result.isEmpty{Text(result).font(.callout).foregroundStyle(.secondary).accessibilityAddTraits(.isStaticText)}
                let rows=visible
                Section {
                    if rows.isEmpty{Text(search.isEmpty ? (scope=="已暂停" ? "没有暂停的课程":"暂无可选课程"):"没有匹配的课程").foregroundStyle(.secondary)}
                    ForEach(rows){item in
                        NavigationLink(value:item){
                            VStack(alignment:.leading,spacing:4){
                                if !item.subtitle.isEmpty{Text(item.subtitle).font(.caption).foregroundStyle(.secondary)}
                                Text(item.title)
                                if !item.status.isEmpty{Label(item.status,systemImage:"pause.circle").font(.subheadline).foregroundStyle(Color.accentColor)}
                            }
                        }
                    }
                } footer:{Text("暂停期间保留学习记录。恢复整科后，单独暂停的小节仍按各自的设置执行。")}
            }
            .navigationTitle("暂停与恢复").navigationBarTitleDisplayMode(.inline)
            .searchable(text:$search,prompt:"搜索学科、书名或小节")
            .toolbar{ToolbarItem(placement:.confirmationAction){Button("完成"){dismiss()}}}
            .navigationDestination(for:StudyPauseTarget.self){item in
                PauseOptions(item:item){message in
                    items=f.pauseTargets();result=message;path=[]
                }
            }
        }.onAppear{
            f.openBook();items=f.pauseTargets()
            if paper{scope="实体书"}
            if let item=items.first(where:{$0.key=="subject:"+subject}){path=[item]}
        }
    }
}
private struct PauseOptions:View {
    @EnvironmentObject var f:Family
    let item:StudyPauseTarget
    let saved:(String)->Void
    private static var tomorrow:Date{Calendar.current.date(byAdding:.day,value:1,to:Calendar.current.startOfDay(for:.now))!}
    @State private var date=tomorrow
    @State private var prompt=false
    @State private var message=""
    @State private var token:UUID?
    private func choose(_ until:String){
        let old=f.pendingCalendar?.id
        let response=f.proposePause("",choice:["key":item.key,"until":until])
        if let p=f.pendingCalendar,p.id != old{message=p.detail;token=p.id}
        else{message=response;token=nil}
        prompt=true
    }
    private func cancel(){
        if let token,token==f.pendingCalendar?.id{_ = f.finishCalendar(false)}
    }
    var body:some View{
        Form{
            Section {
                if !item.subtitle.isEmpty{Text(item.subtitle).font(.subheadline).foregroundStyle(.secondary)}
                Text(item.title+(item.kind=="学科" ? " · 整科":"")).font(.headline)
                if item.kind=="学科"{Text("同时调整本科目的讲义和实体书。").font(.subheadline).foregroundStyle(.secondary)}
                if !item.status.isEmpty{
                    Text(item.status).foregroundStyle(.secondary)
                    Button("立即恢复"){choose("")}
                }
            }
            Section("暂停后自动恢复"){
                ForEach([1,7,30],id:\.self){n in
                    Button(n==1 ? "明天恢复":n==7 ? "一周后恢复":"一个月后恢复"){
                        let target=Calendar.current.date(byAdding:n==30 ? .month:.day,value:n==30 ? 1:n,to:.now)!
                        choose(Family.dayKey.string(from:target))
                    }
                }
                DatePicker("恢复日期",selection:$date,in:Self.tomorrow...,displayedComponents:.date)
                Button("按所选日期恢复"){choose(Family.dayKey.string(from:date))}
            }
            Section{
                Button("暂停，等我说再恢复"){choose("manual")}
            }footer:{Text("可告诉 Lumo「恢复"+item.title+"排课」，也可以回到这里恢复。")}
        }.navigationTitle("排课设置")
        .alert(token==nil ? "提示":"确认调整排课？",isPresented:$prompt){
            if let token {
                Button("取消",role:.cancel){cancel()}
                Button("确认"){
                    guard token==f.pendingCalendar?.id else{saved("安排已变化，请重新选择。");return}
                    saved(f.finishCalendar(true))
                }
            }else{Button("知道了",role:.cancel){}}
        }message:{Text(message)}
        .onDisappear{cancel()}
    }
}
