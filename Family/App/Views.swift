import SwiftUI
import UniformTypeIdentifiers

struct Root:View {
    @AppStorage(InterfaceLanguage.key) private var language="zh-Hans"
    @EnvironmentObject var f:Family
    @State private var incoming:Report?
    @State private var picker=false
    @State private var detail:Lesson?
    @Environment(\.scenePhase) var phase
    var body:some View {
        TabView(selection:$f.tab){
                StudyHome().tabItem{Label{Text("日历")}icon:{Image(systemName:"calendar")}}.tag(0)
                PocketLibrary().tabItem{Label{Text("讲义")}icon:{Image(uiImage:PocketMark.image("讲义"))}}.tag(3)
                PocketReview().tabItem{Label{Text("复习")}icon:{Image(uiImage:PocketMark.image("重练"))}}.tag(4)
            NavigationStack{
            page("学情"){
                HStack(spacing:12){
                    Button{f.roomRequest="overview"}label:{QuickLink(title:"知识图谱",symbol:"point.3.connected.trianglepath.dotted")}
                    Button{f.assistantSheet = .mastery}label:{QuickLink(title:"考点掌握",symbol:"checkmark.seal")}
                }
                Picker("查看学情",selection:$f.reportVisible){
                    Text("课程进度").tag(false)
                    Text("学习报告").tag(true)
                }.pickerStyle(.segmented)
                if f.reportVisible && f.bookOwner==f.workspaceID{ReportPage(detail:$detail)}
                else{
                    if f.paperIndex==nil && f.topics.isEmpty{ContentUnavailableView("还没有课程",systemImage:"books.vertical",description:Text("添加实体书或导入讲义后就能查看进度。"))}
                    SubjectMeters()
                }
            }
            }.tabItem{Label{Text("学情")}icon:{Image(uiImage:PocketMark.image("学情"))}}.tag(1)
            Conversation().tabItem{Label{Text("Lumo")}icon:{Image(uiImage:PocketMark.image("聊一聊"))}}.tag(2)
        }.id(f.workspaceID)
        .onChange(of:f.workspaceID,initial:true){_,_ in f.openBook();f.updateBlocks("pause");f.refreshBlocks()}
        .onChange(of:f.roomRequest){_,new in if new==nil{f.refreshBlocks()}}
        .onChange(of:phase){_,p in if p != .active {f.updateBlocks("pause")}}
        .confirmationDialog("两端都修改了英语进度",isPresented:Binding(get:{f.blockConflict != nil},set:{if !$0{f.blockConflict=nil}}),titleVisibility:.visible,presenting:f.blockConflict){remote in
            Button("保留本机修改"){f.updateBlocks("merge",remote:remote,choice:"local")}
            Button("保留 Mac 修改"){f.updateBlocks("merge",remote:remote,choice:"incoming")}
            Button("稍后",role:.cancel){}
        }
        .modifier(CompanionUpdates())
        .sheet(isPresented:$f.examSheet){ExamPicker().presentationDetents([.large])}
        .fullScreenCover(isPresented:Binding(get:{f.roomRequest != nil},set:{if !$0{f.roomRequest=nil}})){
            if f.roomRequest=="studyPauses"{StudyPausesView(paper:true).environmentObject(f)}
            else{PracticeRoomView(f:f).interactiveDismissDisabled()}
        }
        .sheet(isPresented:$f.reviewing){FlashSession()}
        .sheet(item:$f.assistantSheet){AssistantDestination(page:$0)}
        .sheet(isPresented:$f.dress){Closet()}
        .task(id:phase == .active){
            guard phase == .active else{return}
            f.refreshBlocks()
            f.update(force:true)
            while !Task.isCancelled {
                do{try await Task.sleep(for:.seconds(15))}catch{return}
                f.updateBlocks("tick");f.refreshBlocks();f.update()
            }
        }.sheet(isPresented:$f.connect){CloudGuide()}
        .tint(.luma).preferredColorScheme(f.readerVisible ? nil:.light)
        .sheet(isPresented:$f.settings){Settings(open:{f.settings=false;DispatchQueue.main.asyncAfter(deadline:.now()+0.4){picker=true}})}
        .sheet(isPresented:Binding(get:{detail != nil},set:{if !$0{detail=nil}})){
            if let l=detail{Details(l:l){detail=nil;f.begin(l)}.presentationDetents([.medium,.large]).presentationDragIndicator(.visible)}
        }
        .fileImporter(isPresented:$picker,allowedContentTypes:[.json]){result in
            do{incoming=try f.load(result.get())}catch{f.error=error.localizedDescription}
        }
        .alert("导入家长摘要？",isPresented:Binding(get:{incoming != nil},set:{if !$0{incoming=nil}}),presenting:incoming){r in
            Button("导入"){f.install(r)};Button("取消",role:.cancel){}
        } message:{r in Text("\(r.days[0].date) 至 \(r.days[6].date)，共 \(r.days.filter(\.active).count) 天有记录。将替换手机上的摘要并清空本次对话，不会改动电脑。")}
        .alert("Lumo Pocket",isPresented:Binding(get:{f.error != nil},set:{if !$0{f.error=nil}})){Button("好"){} } message:{Text(f.error ?? "")}
        .environment(\.locale,Locale(identifier:language))
    }
    func page<Body:View>(_ name:String,@ViewBuilder _ body:()->Body)->some View{
        ZStack{
            Sky()
            ScrollView{
                VStack(alignment:.leading,spacing:17){
                    HStack(spacing:10){
                        Text(LocalizedStringKey(name)).font(.largeTitle.bold())
                        if f.demo{Text("示例").font(.caption.weight(.medium)).foregroundStyle(Color.muted).padding(.horizontal,9).padding(.vertical,5).background(.white.opacity(0.64),in:Capsule())}
                        Spacer()
                        CloudButton()
                        Button{f.settings=true}label:{CircleIcon(name:"slider.horizontal.3")}.accessibilityLabel("设置")
                    }
                    if !f.status.isEmpty{SyncNote()}
                    body()
                    if f.link==nil && !f.demo{Button{f.connect=true}label:{Label("连接 iCloud 学情记录",systemImage:"macbook.and.iphone").font(.subheadline).frame(maxWidth:.infinity,minHeight:44).foregroundStyle(Color.luma)}}
                }.padding(.horizontal,20).padding(.top,9).padding(.bottom,30)
            }
        }.foregroundStyle(Color.ink).buttonStyle(.plain)
    }
}
struct Home:View {
    @EnvironmentObject var f:Family
    @Binding var detail:Lesson?
    @Environment(\.accessibilityReduceMotion) var reduce
    var body:some View {
        let d=f.day
        VStack(spacing:18){
            HStack(spacing:0){
                ForEach(f.report.days.indices,id:\.self){i in
                    let day=f.report.days[i],on=i==f.selected
                    Button{withAnimation(reduce ? nil:.snappy(duration:0.23)){f.select(i)}}label:{
                        VStack(spacing:5){
                            Text(weekday(day.date)).font(.caption)
                            Text(String(day.date.suffix(2))).font(.body.weight(.medium)).monospacedDigit()
                            Circle().fill(day.active ? (on ? Color.white : Color.luma) : Color.clear).frame(width:4,height:4)
                        }.frame(maxWidth:.infinity).padding(.vertical,8)
                            .foregroundStyle(on ? Color.white : Color.ink)
                            .background(on ? Color.luma:Color.clear,in:Capsule())
                    }.accessibilityLabel(day.date+(day.active ? "，有记录":"，无记录")).accessibilityAddTraits(on ? .isSelected:[])
                }
            }.padding(5).background(.white.opacity(0.47),in:RoundedRectangle(cornerRadius:27))
            HStack(spacing:0){
                VStack(alignment:.leading,spacing:9){
                    Text(d.date.replacingOccurrences(of:"-",with:".")).font(.subheadline).foregroundStyle(Color.muted)
                    Text(d.active ? "这一天，\n我们学了什么" : "这天还没有\n学习记录").font(.system(.title,design:.rounded,weight:.semibold)).lineSpacing(3).fixedSize(horizontal:false,vertical:true)
                    Text(d.duration+"  ·  "+String(Set(d.lessons.map(\.subject)).count)+" 科").font(.subheadline).foregroundStyle(Color.muted)
                }.frame(maxWidth:.infinity,alignment:.leading)
                Button{f.dress=true}label:{Buddy(report:true).frame(width:143,height:146)}.accessibilityLabel("打开衣橱")
            }.padding(.horizontal,5)
            Tile{
                HStack(spacing:8){
                    Text("课后反馈").font(.headline)
                    Spacer()
                    if d.first>0{Text("全科独立首答 \(d.correct)/\(d.first)").font(.caption).foregroundStyle(Color.muted)}
                }
                Text(d.summary).lineSpacing(6).font(.body).fixedSize(horizontal:false,vertical:true)
                Button{f.begin(d.focus)}label:{
                    HStack{Text("和 Lumo 聊聊");Spacer();Image(systemName:"arrow.right")}
                        .font(.subheadline.weight(.semibold)).padding(.horizontal,19).frame(minHeight:49).foregroundStyle(.white)
                        .background(Color.luma,in:Capsule())
                }
            }
            if !d.lessons.isEmpty{
                HStack{Text("学了什么").font(.title3.weight(.semibold));Spacer();Text("\(d.lessons.count) 个小节").font(.subheadline).foregroundStyle(Color.muted)}.padding(.horizontal,3)
                Tile{
                    ForEach(d.lessons.indices,id:\.self){i in
                        if i>0{Divider()}
                        let l=d.lessons[i]
                        Button{detail=l}label:{LessonLine(l:l)}
                    }
                }
            }
            if let focus=d.focus{
                Tile{
                    Text(focus.title).font(.headline)
                    Text(focus.advice).font(.subheadline).foregroundStyle(Color.muted)
                    Button("追问「"+focus.title+"」"){f.begin(focus)}.foregroundStyle(Color.luma)
                }
            }
            if !d.finished.isEmpty || !d.exams.isEmpty {
                Tile{
                    Text("完成记录").font(.headline)
                    ForEach(d.finished.indices,id:\.self){i in Label(d.finished[i],systemImage:"checkmark.circle")}
                    ForEach(d.exams.indices,id:\.self){i in Label("已交卷 · "+d.exams[i],systemImage:"doc.text")}
                }
            }
        }
    }
    func weekday(_ date:String)->String {
        let f=DateFormatter();f.locale=Locale(identifier:"en_US_POSIX");f.dateFormat="yyyy-MM-dd"
        guard let d=f.date(from:date) else{return ""}
        return ["日","一","二","三","四","五","六"][Calendar(identifier:.gregorian).component(.weekday,from:d)-1]
    }
}
struct LessonLine:View{
    let l:Lesson
    var body:some View{
        HStack(spacing:11){
            SubjectMark(subject:l.subject)
            VStack(alignment:.leading,spacing:4){
                Text(l.title).font(.body.weight(.medium)).lineLimit(2)
                Text(l.subject+" · "+l.unit).font(.caption).foregroundStyle(Color.muted).lineLimit(2)
            }
            Spacer(minLength:3)
            Text(l.status).font(.caption.weight(.medium)).foregroundStyle(l.follow ? Color(red:0.67,green:0.37,blue:0.06):Color.muted)
            Image(systemName:"chevron.right").font(.caption).foregroundStyle(.tertiary)
        }.contentShape(Rectangle())
    }
}
struct Details:View{
    let l:Lesson
    var ask:()->Void
    @EnvironmentObject var f:Family
    @Environment(\.dismiss) var dismiss
    var body:some View{
        ScrollView{
            VStack(alignment:.leading,spacing:18){
                HStack{SubjectMark(subject:l.subject);Text(l.subject+" · "+f.day.short);Spacer();Button{dismiss()}label:{Image(systemName:"xmark.circle.fill").font(.title2).foregroundStyle(.secondary)}.accessibilityLabel("关闭")}
                Text(l.title).font(.title2.weight(.semibold))
                Text(l.facts).lineSpacing(5)
                if let e=f.report.evidence.first(where:{$0.subject==l.subject && $0.title==l.title && $0.verified}){
                    Text("已核实 · \(e.days) 个不同日期有独立首答证据").foregroundStyle(Color.mint)
                }else{Text("还没有足够的跨日证据来确认掌握。").font(.subheadline).foregroundStyle(Color.muted)}
                let trail=f.report.timeline(l,through:f.day.date)
                if trail.count>1{Text(trail.joined(separator:"\n")).font(.subheadline).monospacedDigit().foregroundStyle(Color.muted)}
                Divider()
                if let t=f.topic(for:l){
                    Button("阅读这一节"){dismiss();f.read(t)}.foregroundStyle(Color.luma)
                }
                Group{
                    Text("复习建议").font(.headline)
                }
                Button("继续聊这个知识点",action:ask).buttonStyle(.borderedProminent).buttonBorderShape(.capsule).controlSize(.large)
            }.frame(maxWidth:.infinity,alignment:.leading).padding(25)
        }
    }
}
struct Week:View {
    @EnvironmentObject var f:Family
    @Binding var detail:Lesson?
    var body:some View {
        let days=f.report.days,peak=max(1,days.map(\.seconds).max() ?? 0)
        Tile{
            Text(days[0].short+" – "+days[6].short).font(.subheadline).foregroundStyle(Color.muted)
            HStack(alignment:.firstTextBaseline){Text("\(days.reduce(0){$0+$1.seconds}/60)").font(.system(size:42,weight:.medium,design:.rounded));Text("分钟");Spacer();Text("\(days.filter(\.active).count) 天有记录").font(.subheadline).foregroundStyle(Color.muted)}
            HStack(alignment:.bottom,spacing:8){
                ForEach(days.indices,id:\.self){i in
                    let d=days[i]
                    Button{f.select(i);f.weekly=false}label:{
                        VStack(spacing:8){
                            Text("\(d.seconds/60)").font(.caption)
                            Capsule().fill(f.selected==i ? Color.luma:Color.luma.opacity(0.24)).frame(width:22,height:max(3,95*CGFloat(d.seconds)/CGFloat(peak)))
                            Text(String(d.date.suffix(2))).font(.caption).foregroundStyle(Color.muted)
                        }.frame(maxWidth:.infinity)
                    }.accessibilityLabel(d.date+"，"+d.duration)
                }
            }
        }
        SubjectBreakdown()
        Text("知识点变化").font(.title3.weight(.semibold))
        let rows=f.report.reviews
        Tile{
            Text("数字表示独立答对数 / 作答数。首答和重练分开看。").font(.subheadline).foregroundStyle(Color.muted)
            if rows.isEmpty{Text("这七天还没有可比较的答题记录。").foregroundStyle(Color.muted)}
            ForEach(rows.indices,id:\.self){n in
                let row=rows[n]
                if n>0{Divider()}
                Button{f.select(row.index);detail=row.lesson}label:{
                    HStack{SubjectMark(subject:row.lesson.subject);VStack(alignment:.leading,spacing:5){Text(row.lesson.title);Text(row.history.suffix(2).joined(separator:"  →  ")).font(.caption).foregroundStyle(Color.muted)};Spacer();Image(systemName:"chevron.right").font(.caption)}
                }
            }
        }
        Tile{
            Text("考点掌握 · 累计").font(.headline)
            Text("只有在不同日期首次独立答对两道不同的已核实题目，才算掌握。").font(.subheadline).foregroundStyle(Color.muted)
            if f.report.evidence.isEmpty{Text("暂无已核实的考点。")}
            ForEach(f.report.evidence.indices,id:\.self){i in
                let e=f.report.evidence[i]
                HStack{Text(e.subject+" · "+e.title);Spacer();Text(e.verified ? "已掌握":"待验证").foregroundStyle(e.verified ? Color.mint:Color.muted)}
            }
        }
    }
}


struct SubjectBreakdown:View{
    @EnvironmentObject var f:Family
    var body:some View{
        let all=f.report.days.flatMap{$0.lessons}
        let grouped=Dictionary(grouping:all,by:\.subject)
        if !all.isEmpty{
            Tile{
                Text("各科独立首答").font(.headline)
                ForEach(grouped.keys.sorted(),id:\.self){subject in
                    let lessons=grouped[subject] ?? []
                    let count=lessons.reduce(0){$0+$1.first}
                    let right=lessons.reduce(0){$0+$1.correct}
                    let follow=lessons.filter{$0.follow}
                    let recovered=lessons.reduce(0){$0+$1.recovered}
                    DisclosureGroup{
                        VStack(alignment:.leading,spacing:10){
                            Text("重练时独立答对 "+String(recovered)+" 道").font(.subheadline)
                            if let last=follow.last{
                                Text("可以回看「"+last.title+"」").font(.subheadline)
                                if let t=f.topic(for:last){Button("打开讲义"){f.read(t)}.foregroundStyle(Color.luma)}
                                Button("聊聊这次作答"){
                                    if let i=f.report.days.lastIndex(where:{$0.lessons.contains(last)}){f.select(i)}
                                    f.begin(last)
                                }.foregroundStyle(Color.luma)
                            }else{Text(count==0 ? "还没有单选首答记录。":"这周没有需要重看的作答。").font(.footnote)}
                        }.frame(maxWidth:.infinity,alignment:.leading).padding(.vertical,8)
                    }label:{
                        HStack{SubjectMark(subject:subject);Text(subject);Spacer();Text(count>0 ? String(right)+" / "+String(count):"暂无首答").foregroundStyle(Color.muted).monospacedDigit()}
                    }
                }
            }
        }
    }
}
