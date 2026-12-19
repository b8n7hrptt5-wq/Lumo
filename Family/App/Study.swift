import SwiftUI
import UniformTypeIdentifiers

#if DEBUG
enum Samples{
    static let snapshot:Snapshot={
        let report=Report.sample
        let topics=report.days[6].lessons.enumerated().map{Topic(id:"unit/s\($0.offset)",subject:$0.element.subject,unit:$0.element.unit,title:$0.element.title,body:$0.offset==0 ? ["从起点向东走 6 m，再沿原路返回。走过的路线有多长？最后离起点有多远？","**路程**是实际走过的路径长度。两段各走了 6 m，路程一共是 12 m。","**位移**只看起点和终点。回到出发点时，起点和终点重合，位移为零。"]:["这是界面预览。"])}
        let drill=Drill(id:"q1",topic:topics[0].id,stem:"从起点出发，向东走 6 m，再向西走 6 m。回到起点时，位移的大小是多少？",options:["0 m","6 m","12 m"],key:0,reason:"终点与起点重合。",detail:"",source:"界面测试")
        let a=Student(date:report.days[6].date,topics:topics,drills:[drill],tasks:topics.enumerated().map{Assignment(topic:$0.element.id,kind:"learn",minutes:12,done:$0.offset==2,optional:false)},resume:topics[0].id,streak:4,unlocked:["星星邮差"])
        return Snapshot(version:1,role:.student,token:UUID().uuidString,revision:Int(Date().timeIntervalSince1970*1000),payload:.init(report:report,student:a))
    }()
}
#endif
extension Family {
    var phoneReading:Topic?{shelf.topics.first{$0.id==shelf.recent} ?? student?.topic(progress.topic)}
    var currentTopic:Topic?{phoneReading ?? topics.first}
    func studentReply(_ text:String)->String{
        let s=student ?? Student(date:day.date,topics:[],drills:[],tasks:[],streak:0,unlocked:[])
        if text.contains("错题"){return "共 \(reviewDrills.count) 道可重练的题。手机最近答对 \(reviewDrills.filter{progress.scores[$0.id]==true}.count) 道。"}
        if text.contains("接着读"){return currentTopic.map{"可以从「\($0.title)」继续。"} ?? "还没有阅读位置。"}
        if text.contains("今天") || text.contains("计划"){
            let remaining=s.tasks.filter{!$0.done && !$0.optional}
            guard s.isToday else{return "最近一份计划是 \(s.date)。请先在 Mac 打开今天的课表。"}
            if remaining.isEmpty{return s.tasks.isEmpty ? "今天还没生成计划。":"今天的必做任务已完成。"}
            return "还有 \(remaining.count) 项必做，约 \(remaining.reduce(0){$0+$1.minutes}) 分钟。"+(s.topic(remaining[0].topic).map{"先看「\($0.title)」。"} ?? "")
        }
        if let t=context ?? topics.first(where:{text.contains($0.title)}){
            let words=text.components(separatedBy:CharacterSet(charactersIn:"，。？ 、")).filter{$0.count>1}
            let matches=(t.body+(t.after ?? [])).first{line in words.contains{line.contains($0)}}
            return "讲义摘录 · "+t.title+"\n"+String((matches ?? t.body[0]).prefix(200)).replacingOccurrences(of:"**",with:"")+"\n\n要针对问题讲解，可以在设置里开启 DeepSeek。"
        }
        return "本机可以查进度、安排和讲义。需要我讲解题目时，请先在设置里开启 DeepSeek。"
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
                        HStack{
                            Text("Lumo").font(.title2.weight(.semibold))
                            if f.demo && f.student != nil{Text("示例").font(.caption)}
                            Spacer()
                            Button{f.dress=true}label:{
                                Label("衣橱",systemImage:"tshirt").font(.subheadline.weight(.medium))
                                .padding(.horizontal,13).frame(minHeight:36).background(.thinMaterial,in:Capsule())
                                .overlay(Capsule().stroke(.white.opacity(0.86)))
                            }.frame(minHeight:44)
                            CloudButton()
                            Button{f.settings=true}label:{CircleIcon(name:"slider.horizontal.3")}.accessibilityLabel("设置")
                        }
                        if !f.status.isEmpty{SyncNote()}
                        TodayHeader(greeting:greeting)
                        if let t=f.phoneReading{
                            Button{f.read(t)}label:{
                                VStack(alignment:.leading,spacing:12){
                                    HStack{
                                        Label("接着读",systemImage:"book").foregroundStyle(Color.luma)
                                        Spacer()
                                        Text(t.subject).foregroundStyle(Color.muted)
                                    }.font(.subheadline)
                                    HStack(spacing:16){
                                        Text(t.title).font(.title2.weight(.medium)).multilineTextAlignment(.leading)
                                        Spacer()
                                        Image(systemName:"arrow.right").frame(width:41,height:41).background(Color.luma,in:Circle()).foregroundStyle(.white)
                                    }
                                    Text(t.unit).font(.footnote).foregroundStyle(Color.muted)
                                }.padding(21).background(.white,in:RoundedRectangle(cornerRadius:24)).shadow(color:Color.luma.opacity(0.07),radius:16,y:6)
                            }
                        }else if f.topics.isEmpty{
                            Tile{
                                Text("把讲义带在身边").font(.title3)
                                Button("连接 iCloud 云盘"){f.connect=true}.foregroundStyle(Color.luma)
                                Button("打开本机课程包"){f.tab=3}.foregroundStyle(Color.luma)
                            }
                        }
                        if let s=f.student{
                            Text("学习安排").font(.title3.weight(.medium))
                            if !s.isToday{Text("还没收到今天的安排，下面是 \(s.date) 的记录。").font(.footnote)}
                            Tile{
                                if s.tasks.isEmpty{Text("还没有学习安排，可以先去读讲义。").foregroundStyle(Color.muted)}
                                ForEach(s.tasks.indices,id:\.self){i in
                                    let task=s.tasks[i]
                                    if let t=s.topic(task.topic){
                                        if i>0{Divider()}
                                        Button {
                                            if task.kind=="review"{f.tab=4}else{selected=t}
                                        }label:{
                                            HStack(spacing:12){
                                                Image(systemName:task.done ? "checkmark.circle.fill":"circle").foregroundStyle(task.done ? Color.mint:Color.muted)
                                                VStack(alignment:.leading,spacing:5){
                                                    Text(task.kind=="learn" ? t.unit:t.title).lineLimit(2)
                                                    Text(t.subject+" · "+ui(task.kind=="review" ? "重练":task.kind=="focus" ? "加强":"阅读")+(task.optional ? " · "+ui("选做"):"")).font(.caption).foregroundStyle(Color.muted)
                                                }
                                                Spacer()
                                                Text("\(task.minutes) 分钟").font(.footnote).foregroundStyle(Color.muted)
                                            }.contentShape(Rectangle())
                                        }
                                    }
                                }
                            }
                        }
                        if f.day.focus != nil{
                            Button{f.weekly=false;f.tab=1}label:{
                                Tile{
                                    HStack{Text(f.day.short+"  "+ui("课后小结")).font(.headline);Spacer();Image(systemName:"arrow.up.right")}
                                    if let focus=f.day.focus{
                                        Text(focus.subject+" · "+focus.title).font(.body)
                                        Text(LocalizedStringKey(focus.follow ? "回看错题和重练过程":"查看本节的课堂依据")).font(.subheadline).foregroundStyle(Color.muted)
                                    }
                                }
                            }
                        }
                        HStack{
                            Button("查看这一周"){f.weekly=true;f.tab=1}
                            Spacer()
                            Button("和 Lumo 聊聊"){f.begin(f.day.focus)}
                        }.foregroundStyle(Color.luma).padding(.horizontal,6)
                    }.padding(21).padding(.bottom,24)
                }.refreshable{f.update(force:true)}
            }.foregroundStyle(Color.ink).buttonStyle(.plain).toolbar(.hidden,for:.navigationBar)
            .navigationDestination(item:$selected){t in Reading(start:t.id)}

        }
    }
    private var greeting:String{
        switch Calendar.current.component(.hour,from:Date()){
        case 5..<11:return "早上好"
        case 11..<14:return "中午好"
        case 14..<18:return "下午好"
        default:return "晚上好"
        }
    }
    @State private var selected:Topic?
}
struct PocketLibrary:View{
    @EnvironmentObject var f:Family
    @State private var search=""
    @State private var filter=0
    @State private var subject=""
    @State private var opened=Set<String>()
    @State private var picker=false
    @State private var loading=false
    @State private var batch=[Topic]()
    @State private var confirm=false
    @State private var remove=false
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
            if let prev=list.last?.items.last,prev.unit==t.unit,prev.subject==t.subject,prev.id.split(separator:"/").first==t.id.split(separator:"/").first{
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
                else if !opened.insert(g.start).inserted{opened.remove(g.start)}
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
                    }.buttonStyle(.plain)
                }
            }
        }.multilineTextAlignment(.leading).padding(.horizontal,16)
        .background(.white.opacity(0.9),in:RoundedRectangle(cornerRadius:19))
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
            let rows=items.filter(visible)
            let groups=grouped(rows)
            let current=f.currentTopic
            ScrollView{
                LazyVStack(alignment:.leading,spacing:15){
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
                    if items.isEmpty{
                        Buddy().frame(height:146)
                        Text("从第一份讲义开始").font(.title2)
                        Text("打开 Lumo 课程包（JSON 或 JSONL），可以一次选多份。").foregroundStyle(Color.muted)
                        Button("打开课程包"){picker=true}.disabled(loading)
                    }else{
                        HStack{
                            Menu{Button("全部学科"){subject=""};ForEach(Set(items.map(\.subject)).sorted(),id:\.self){s in Button(s){subject=s}}}label:{
                                HStack{Text(subject.isEmpty ? ui("全部学科"):subject);Image(systemName:"chevron.down").font(.caption)}
                            }.frame(minHeight:44)
                            Spacer()
                            Picker("范围",selection:$filter){
                                Text("全部").tag(0);Text("收藏").tag(1);Text("笔记").tag(2)
                            }.pickerStyle(.segmented).frame(maxWidth:205)
                        }
                        if rows.isEmpty{Text("没有匹配的小节。")}
                        ForEach(groups,id:\.start){g in
                            chapter(g,current:current?.id)
                        }
                    }
                    if loading{ProgressView("正在读取讲义…")}
                    if !f.shelf.topics.isEmpty{Button("移除本机导入的讲义",role:.destructive){remove=true}.font(.footnote).frame(minHeight:44)}
                }.padding(.horizontal,20).padding(.bottom,32)
            }.background(Sky()).navigationTitle("讲义").searchable(text:$search,prompt:"搜正文、标题或笔记")
            .navigationDestination(for:String.self){id in Reading(start:id)}
            .toolbar{
                ToolbarItemGroup(placement:.topBarTrailing){
                    Button{picker=true}label:{Image(systemName:"folder.badge.plus")}.accessibilityLabel("打开课程包").disabled(loading)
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
            }message:{Text("仅在手机读取基础讲义与表格。同科、同册、同名单元会更新，保留同编号小节的笔记。练习与模型请在电脑使用。")}
            .alert("移除所有本机导入的讲义？",isPresented:$remove){
                Button("移除",role:.destructive){do{var next=f.shelf;next.topics=[];try f.replaceCourses(next);subject=""}catch{f.error="未能移除本机讲义。"}}
                Button("取消",role:.cancel){}
            }message:{Text("保留本机笔记和收藏。不会删除云盘或原件。")}

        }
    }
}
struct Reading:View{
    @EnvironmentObject var f:Family
    let start:String
    @State private var here:String?
    @AppStorage("readerSize") private var points=19.0
    @ScaledMetric private var base:CGFloat=19
    @Environment(\.accessibilityReduceMotion) private var reduced
    func paragraph(_ line:String)->Text{
        line.components(separatedBy:"**").enumerated().reduce(Text("")){text,pair in
            text + (pair.offset%2==1 ? Text(pair.element).fontWeight(.semibold).foregroundColor(.luma):Text(pair.element))
        }
    }
    var body:some View{
        let topics=f.topics
        if let i=topics.firstIndex(where:{$0.id==(here ?? start)}){
            let t=topics[i]
            let key=f.shelf.key(t,workspace:f.workspaceID)
            let starred=f.shelf.stars[key] ?? f.progress.favorites[t.id] ?? t.starred
            ScrollView{
                VStack(alignment:.leading,spacing:20){
                    HStack(alignment:.center,spacing:4){
                        VStack(alignment:.leading,spacing:8){
                            Text(t.unit).font(.footnote).foregroundStyle(Color.muted)
                            Text(t.title).font(.title2.weight(.medium)).lineSpacing(2)
                        }.frame(maxWidth:.infinity,alignment:.leading)
                        Button{f.ask(t)}label:{Buddy().frame(width:88,height:82)}.accessibilityLabel("就本节问 Lumo")
                    }
                    ReadLesson(topic:t).id(t.id)
                    Divider()
                    if t.pageOnly || t.interactive{Text("原页图片或互动演示请在 Mac 查看。").font(.footnote).foregroundStyle(Color.muted)}
                    ForEach(t.body.indices,id:\.self){j in paragraph(t.body[j]).font(.system(size:base*points/19)).lineSpacing(3)}
                    if let rows=t.table{
                        ScrollView(.horizontal){
                            Grid(alignment:.leading,horizontalSpacing:22,verticalSpacing:14){
                                ForEach(rows.indices,id:\.self){r in
                                    GridRow{ForEach(rows[r].indices,id:\.self){c in paragraph(rows[r][c]).fontWeight(r==0 ? .semibold:.regular).frame(maxWidth:240,alignment:.leading)}}
                                    Divider()
                                }
                            }.font(.callout).padding(14)
                        }.background(Color.paper,in:RoundedRectangle(cornerRadius:16))
                    }
                    if let lines=t.after{ForEach(lines.indices,id:\.self){j in paragraph(lines[j]).font(.system(size:base*points/19)).lineSpacing(3)}}
                    Divider()
                    FinishReading(topic:t).id(t.id)
                    Button{f.ask(t)}label:{Label("问问 Lumo",systemImage:"bubble.left").frame(minHeight:44)}
                    PocketNote(noteKey:key).id(key)
                    HStack{
                        if i>0{Button("上一节"){here=topics[i-1].id}}
                        Spacer()
                        if i+1<topics.count{Button(LocalizedStringKey(topics[i+1].unit==t.unit ? "下一节 →":"下一单元 →")){here=topics[i+1].id}}
                    }
                }.lineSpacing(6).textSelection(.enabled).frame(maxWidth:.infinity,alignment:.leading).padding(22).padding(.bottom,40)
            }.id(t.id).background(ReadingPaper()).transition(.opacity).animation(reduced ? nil:.easeOut(duration:0.2),value:here).modifier(ReadingReminder()).navigationTitle(t.subject).navigationBarTitleDisplayMode(.inline)
            .onChange(of:t.id,initial:true){_,v in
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
                ReviewHeader(rows:due)
                HStack{
                    Text(LocalizedStringKey(inBin ? "已删除":"错题重练")).font(.title3.weight(.medium))
                    Spacer()
                    if !archived.isEmpty {
                        Button(LocalizedStringKey(inBin ? "返回错题本":"已删除")){deleted = !inBin}.font(.subheadline)
                    }
                    if !inBin{
                        Button{onlyPending.toggle()}label:{Label(LocalizedStringKey(onlyPending ? "待重练":"全部"),systemImage:"line.3.horizontal.decrease.circle")}.font(.subheadline)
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
                    Divider()
                }
                }.padding(21)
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
                    Button{pick=i}label:{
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
                        }else{Text("在设置里开启 DeepSeek 后可以生成变式。").font(.footnote)}
                        Text(note)
                    }
                }else{
                    Button("核对答案"){
                        guard let pick else{return}
                        submitted=true
                        if !drill.id.hasPrefix("generated:"){f.progress.scores[drill.id]=pick==drill.key
                            f.changeBook{book in
                                var logs=book.attempts ?? []
                                logs.append(.init(date:Date(),drill:drill.id,right:pick==drill.key))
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
    @State private var draft=""
    var body:some View{
        VStack(alignment:.leading,spacing:10){
            HStack{Text("随手记").font(.headline);Spacer();Text("仅保存在这台手机").font(.caption).foregroundStyle(Color.muted)}
            TextField("记下一句话，或还想问的问题",text:$draft,axis:.vertical)
                .lineLimit(2...8).padding(14).background(Color.paper,in:RoundedRectangle(cornerRadius:14))
                .onAppear{draft=f.shelf.notes[noteKey] ?? ""}
                .onChange(of:draft){_,value in
                    if value.count>4000{draft=String(value.prefix(4000));return}
                    f.mutateShelf{$0.notes[noteKey]=value.isEmpty ? nil:value}
                }
        }
    }
}

