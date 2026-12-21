import SwiftUI

extension Family {
    var datesBySubject:[String:RecallBook.Dates] {
        var result=book.subjectDates ?? [:]
        let fmt=DateFormatter()
        fmt.locale=Locale(identifier:"en_US_POSIX")
        fmt.dateFormat="yyyy-MM-dd"
        for row in student?.exams ?? [] where result[row.subject]==nil {
            guard var exam=fmt.date(from:row.date) else {continue}
            let parts=(row.clock ?? "").split(separator:":").compactMap{Int($0)}
            if parts.count==2, let at=Calendar.current.date(bySettingHour:parts[0],minute:parts[1],second:0,of:exam){exam=at}
            result[row.subject]=RecallBook.Dates(learn:row.learn.flatMap{fmt.date(from:$0)},review:row.review.flatMap{fmt.date(from:$0)},exam:exam,timed:parts.count==2)
        }
        return result
    }
    var localReplan:Bool {book.replanDay==Self.dayKey.string(from:.now)}
    var retainedTasks:[Assignment] {
        guard localReplan,let student,student.isToday else{return []}
        return student.tasks.filter{$0.kind != "learn" || $0.done}
    }
    // Mac assigns whole chapters. The phone can finish individual sections while
    // that plan is still current. Never use its old opening page as completion.
    func resumedPlan(_ snapshot:Student)->Student{
        var plan=snapshot
        let byID=Dictionary(uniqueKeysWithValues:snapshot.topics.map{($0.id,$0)})
        func unit(_ id:String)->String{String(id.prefix(while:{$0 != "/"}))}
        var order=[String:[String]](),pending=[String:Topic]()
        for t in snapshot.topics where !isFinished(t){
            let key=unit(t.id)
            if pending[key]==nil{pending[key]=t;order[t.subject,default:[]].append(key)}
        }
        var indices=[String:Int]()
        plan.tasks=snapshot.tasks.compactMap{task in
            guard !task.done,let t=byID[task.topic] else{return task}
            let key=unit(t.id)
            if task.kind=="focus",snapshot.manualOrder != true,pending[key] != nil,order[t.subject]?.first != key{return nil}
            guard task.kind=="learn" else{return task}
            guard var next=pending[key] else{return Assignment(topic:t.id,kind:"learn",minutes:task.minutes,done:true,optional:task.optional)}
            if snapshot.manualOrder != true,let queue=order[t.subject]{
                let i=indices[t.subject,default:0]
                guard i<queue.count,let first=pending[queue[i]] else{return nil}
                indices[t.subject]=i+1
                next=first
            }
            return Assignment(topic:next.id,kind:"learn",minutes:task.minutes,done:false,optional:task.optional)
        }
        return plan
    }
    var calendarSnapshot:Student? {
        guard !localReplan,let student,student.isToday,!student.tasks.isEmpty else{return nil}
        return resumedPlan(student)
    }
    var todayTopics:[Topic] {
        let day=Calendar.current.startOfDay(for:.now)
        return (phonePlan(datesBySubject,paper:paperAgenda())[day] ?? []).filter{book.completed[$0.id]==nil && $0.macDone != true}
    }
    var todaySummary:String {
        let paper=(paperAgenda()[Self.dayKey.string(from:.now)] ?? []).filter{$0.past != true}.map(\.name)
        let list=paper+todayTopics.map{$0.subject+" · "+$0.title}
        return list.isEmpty ? "今天没有待学的新课。":"今天先学"+list.prefix(3).joined(separator:"、")+"。"
    }
    func phonePlan(_ dates:[String:RecallBook.Dates],paper:[String:[Family.PaperItem]])->[Date:[Topic]]{
        let cal=Calendar.current,today=cal.startOfDay(for:Date()),f=self
        let snapshot=calendarSnapshot,budget=max(1,min(480,book.dailyMinutes ?? 60))
        func move(_ d:Date,_ step:Int)->Date{cal.date(byAdding:.day,value:step,to:d) ?? d}
        func completed(_ t:Topic)->Bool{book.completed[t.id] != nil || t.macDone==true}
        func duration(_ t:Topic)->Int{max(3,2+t.body.reduce(0){$0+$1.count}/220)}
        var tasks=[Date:[Topic]](),minutes=0,offsetDays=0
        let fixed=Set((snapshot?.tasks ?? retainedTasks).filter{$0.kind=="learn"}.map{$0.topic.prefix(while:{$0 != "/"})})
        if snapshot != nil {offsetDays=1}
        else{minutes=retainedTasks.filter{!$0.done}.reduce(0){$0+$1.minutes}}
        let queue=f.topics.enumerated().filter{!completed($0.element) && !fixed.contains($0.element.id.prefix(while:{$0 != "/"}))}.sorted{a,b in
            func end(_ t:Topic)->Date{
                let x=dates[t.subject]
                return x?.learn ?? x?.review ?? x?.exam ?? .distantFuture
            }
            let x=end(a.element),y=end(b.element)
            return x==y ? a.offset<b.offset:x<y
        }
        for item in queue{
            let t=item.element
            var left=duration(t)
            while left>0 && offsetDays<730 {
                let d=move(today,offsetDays)
                let reserved=(f.book.fixedStudy ?? []).filter{cal.isDate($0.start,inSameDayAs:d)}.reduce(0){$0+$1.minutes}
                let cap=(f.book.studyLimits?[Family.dayKey.string(from:d)] ?? budget)-reserved-(paper[Family.dayKey.string(from:d)] ?? []).reduce(0){$0+$1.minutes}
                if cap<=minutes{offsetDays+=1;minutes=0;continue}
                let allowed=min(left,cap-minutes)
                if let exam=dates[t.subject]?.exam,d>=cal.startOfDay(for:exam){break}
                tasks[d,default:[]].append(t)
                left-=allowed;minutes+=allowed
            }
        }
        if let student=snapshot{
            for item in student.tasks where item.kind=="learn" && !item.done {
                if let t=student.topic(item.topic){tasks[today,default:[]].append(t)}
            }
        }
        for t in f.topics {
            if let time=f.book.completed[t.id],!cal.isDateInToday(time){tasks[cal.startOfDay(for:time),default:[]].append(t)}
        }
        return tasks
    }
    var upcomingExam:(name:String,date:Date)? {
        let names=Set(topics.map(\.subject))
        return datesBySubject.compactMap { name,item -> (name:String,date:Date)? in
            guard names.contains(name),let date=item.exam,date >= Calendar.current.startOfDay(for:.now) else{return nil}
            return (name,date)
        }.min{$0.date<$1.date}
    }
}

struct StudyCalendar:View {
    @EnvironmentObject private var f:Family
    @AppStorage("studyCalendarView") private var initial="今天"
    @State private var mode="今天"
    @State private var day=Date()
    @State private var editing:String?
    var deadlinesOnly=false
    private let cal=Calendar.current
    private let modes=["今天","日","周","月","年"]
    private var today:Date{cal.startOfDay(for:.now)}
    private var chosen:Date{mode=="今天" ? today:cal.startOfDay(for:day)}
    private func move(_ d:Date,_ step:Int)->Date{cal.date(byAdding:.day,value:step,to:d) ?? d}
    private func offset(_ d:Date)->Int{cal.dateComponents([.day],from:today,to:cal.startOfDay(for:d)).day ?? 0}
    private func label(_ d:Date?,timed:Bool=false)->String {
        guard let d else{return "未设置"}
        let n=offset(d)
        var delta=n==0 ? "今天":n>0 ? "还剩 \(n) 天":"已过 \(-n) 天"
        if n==0 && timed {
            let minutes=Int(ceil(d.timeIntervalSinceNow/60))
            delta=minutes>0 ? "还剩 \(minutes/60) 小时 \(minutes%60) 分":"已开考"
        }
        return d.formatted(date:.abbreviated,time:timed ? .shortened:.omitted)+" · "+delta
    }
    private func completed(_ t:Topic)->Bool{f.book.completed[t.id] != nil || t.macDone==true}
    private var budget:Int{max(1,min(480,f.book.dailyMinutes ?? 60))}
    private var snapshot:Student? {f.calendarSnapshot}
    var body:some View{
        let dates=f.datesBySubject
        let groups=Dictionary(grouping:f.topics,by:\.subject)
        let names=Set(groups.keys).union(dates.filter{!$0.value.empty}.keys)
        let paper=f.paperAgenda()
        let tasks=f.phonePlan(dates,paper:paper)
        Group{
            if deadlinesOnly {
                VStack(alignment:.leading,spacing:16){
                if names.isEmpty {Text("添加课程后，可以为每科设置学习目标和考试时间。").foregroundStyle(.secondary)}
                Stepper("每天 \(budget) 分钟",value:Binding(get:{budget},set:{n in _=f.changeBook{$0.dailyMinutes=n}}),in:1...480,step:5)
                ForEach(names.sorted{a,b in
                    let x=dates[a],y=dates[b]
                    let u=x?.exam ?? x?.review ?? x?.learn ?? .distantFuture
                    let v=y?.exam ?? y?.review ?? y?.learn ?? .distantFuture
                    return u==v ? a<b:u<v
                },id:\.self){name in
                    let group=groups[name] ?? []
                    let left=group.filter{!completed($0)},x=dates[name] ?? .init()
                    let due=x.learn ?? x.review ?? x.exam.map{move($0,-1)}
                    let available=tasks.filter{$0.key>=today && $0.key<=cal.startOfDay(for:due ?? .distantFuture)}
                    let placed=Set(available.values.joined().filter{$0.subject==name}.map(\.id))
                    let late=Set(tasks.filter{$0.key>cal.startOfDay(for:due ?? .distantFuture)}.values.joined().map(\.id))
                    let pressed=due != nil && left.contains{!placed.contains($0.id) || late.contains($0.id)}
                    let relaxed=(due.map{offset($0)>14} ?? false) && !pressed
                    Button{editing=name}label:{
                        DeadlineCard(name:name,dates:x,left:left.count,total:group.count,pressed:pressed,relaxed:relaxed)
                    }.buttonStyle(.plain).accessibilityHint("修改这科的目标与考试时间")
                }
                Text("按本机小节篇幅估算。考试日不排新课。本机修改优先于 Mac 传来的日期。").font(.caption).foregroundStyle(.secondary)
            }
            } else {
            Tile{
            Picker("日历视图",selection:$mode){ForEach(modes,id:\.self){Text($0).tag($0)}}.pickerStyle(.segmented)
            HStack{
                if mode=="今天" {
                    Text(today.formatted(.dateTime.month().day().weekday(.wide))).font(.headline)
                } else {Button("回到今天"){day=today;mode="今天"}}
                Spacer()
                Button(initial==mode ? "默认视图":"设为默认"){initial=mode}.disabled(initial==mode)
            }.font(.subheadline)
            if mode != "今天" && mode != "月" {
                DatePicker("查看日期",selection:$day,displayedComponents:.date)
            }
            if mode=="年"{
                LazyVGrid(columns:Array(repeating:GridItem(.flexible()),count:3)){
                    ForEach(1...12,id:\.self){n in
                        let d=cal.date(from:DateComponents(year:cal.component(.year,from:day),month:n,day:1)) ?? day
                        let count=dates.values.compactMap(\.exam).filter{cal.isDate($0,equalTo:d,toGranularity:.month)}.count
                        Button("\(n) 月"+(count>0 ? " · \(count) 考":"")){day=d;mode="月"}.frame(minHeight:44)
                    }
                }
            }else{
                if mode=="月"{DatePicker("月历",selection:$day,displayedComponents:.date).datePickerStyle(.graphical).labelsHidden()}
                if mode=="周"{
                    let first=move(chosen,-((cal.component(.weekday,from:chosen)+5)%7))
                    HStack(spacing:0){
                        ForEach(0..<7,id:\.self){i in
                            let d=move(first,i)
                            Button{day=d}label:{
                                VStack{Text("\(cal.component(.day,from:d))");Text("\( (tasks[d]?.count ?? 0) + (paper[Family.dayKey.string(from:d)]?.count ?? 0)) 节").font(.caption2)}
                                    .frame(maxWidth:.infinity,minHeight:44).background(d==chosen ? Color.luma.opacity(0.13):Color.clear,in:RoundedRectangle(cornerRadius:8))
                            }
                        }
                    }
                }
                if mode != "今天" { Text(chosen<today ? "本机完成记录":"预计安排").font(.headline) }
                ForEach(dates.keys.sorted(),id:\.self){name in
                    let x=dates[name]!
                    if let exam=x.exam,cal.isDate(exam,inSameDayAs:chosen){Text(name+"开考 · "+label(exam,timed:x.timed))}
                    if let d=x.learn,cal.isDate(d,inSameDayAs:chosen){Text(name+" · 学完新课")}
                    if let d=x.review,cal.isDate(d,inSameDayAs:chosen){Text(name+" · 复习目标")}
                }
                ForEach(Array((paper[Family.dayKey.string(from:chosen)] ?? []).enumerated()),id:\.offset){_,row in
                    Button{
                        if chosen==today && row.past != true {f.beginPaper(row.plan)}else{f.roomRequest="paper:home"}
                    }label:{
                        VStack(alignment:.leading){
                            Label(row.name+" · "+String(row.minutes)+" 分钟",systemImage:"book")
                            Text(row.past==true ? "已学完":row.active==true ? "继续陪学":chosen==today ? "请拿出实体书，开始陪学":"实体书 · 预计").font(.caption)
                        }.frame(minHeight:44)
                    }.buttonStyle(.borderless)
                }
                if let student=f.student,chosen==today{
                    let retained=snapshot?.tasks ?? f.retainedTasks
                    ForEach(Array(retained.enumerated()),id:\.offset){_,task in
                        if let topic=student.topic(task.topic){
                            Button{
                                if task.kind=="review"{f.flashcards=false;f.tab=4}else{f.read(topic)}
                            }label:{
                                HStack{
                                    Image(systemName:task.done ? "checkmark.circle.fill":"circle")
                                    VStack(alignment:.leading,spacing:4){
                                        Text(topic.subject+" · "+topic.title).multilineTextAlignment(.leading)
                                        Text((task.kind=="review" ? "重练":task.kind=="focus" ? "加强":"阅读")+(task.optional ? " · 选做":"")).font(.caption).foregroundStyle(.secondary)
                                    }
                                    Spacer()
                                    Text("\(task.minutes) 分钟").font(.footnote).foregroundStyle(.secondary)
                                }.frame(minHeight:44)
                            }
                        }
                    }
                }
                if chosen != today || snapshot==nil {
                let list=tasks[chosen] ?? []
                if list.isEmpty && (paper[Family.dayKey.string(from:chosen)] ?? []).isEmpty && (chosen != today || f.retainedTasks.isEmpty){Text(chosen<today ? "没有完成记录":"当天暂无新课").foregroundStyle(.secondary)}
                ForEach(list){t in Button{f.read(t)}label:{
                    Label(t.subject+" · "+t.title,systemImage:completed(t) ? "checkmark.circle":"book")
                        .frame(maxWidth:.infinity,minHeight:48,alignment:.leading).multilineTextAlignment(.leading)
                }}
                }
                FixedAgenda(day:chosen)
                if chosen>=today {
                    let key=Family.dayKey.string(from:chosen)
                    let limit=f.book.studyLimits?[key]
                    DisclosureGroup("当天可用 "+String(limit ?? budget)+" 分钟"){
                        Stepper("调整时长",value:Binding(get:{limit ?? budget},set:{n in
                            _=f.changeBook{b in var all=b.studyLimits ?? [:];all[key]=n;b.studyLimits=all}
                        }),in:0...480,step:5)
                        if limit != nil{Button("恢复日常时长"){_=f.changeBook{$0.studyLimits?[key]=nil}}}
                        if chosen==today && snapshot != nil {Text("此设置用于本机估算，保留 Mac 已发来的安排。").font(.caption)}
                    }
                }
            }
            }
        }
        }
        .onAppear{
            guard !deadlinesOnly else{return}
            mode=modes.contains(initial) ? initial:"今天"
            if let d=f.calendarJump{day=d;mode="日";f.calendarJump=nil}
        }
        .onChange(of:f.calendarJump){_,d in if !deadlinesOnly,let d{day=d;mode="日";f.calendarJump=nil}}
        .sheet(isPresented:Binding(get:{editing != nil},set:{if !$0{editing=nil}})){
            if let name=editing{SubjectDateSheet(name:name,value:dates[name] ?? .init())}
        }
    }
}
private struct SubjectDateSheet:View{
    @EnvironmentObject var f:Family
    @Environment(\.dismiss) var dismiss
    let name:String
    @State var value:RecallBook.Dates
    @State var error=""
    func field(_ title:String,_ date:Binding<Date?>)->some View{
        Group{
            Toggle(title,isOn:Binding(get:{date.wrappedValue != nil},set:{date.wrappedValue=$0 ? .now:nil}))
            if let d=date.wrappedValue{DatePicker(title,selection:Binding(get:{date.wrappedValue ?? d},set:{date.wrappedValue=$0}),displayedComponents:.date)}
        }
    }
    var body:some View{
        NavigationStack{
            Form{
                field("学完新课",$value.learn)
                field("复习完",$value.review)
                field("考试日期",$value.exam)
                if let d=value.exam{
                    Toggle("已知开考时间",isOn:$value.timed)
                    if value.timed{DatePicker("开考时间",selection:Binding(get:{value.exam ?? d},set:{value.exam=$0}),displayedComponents:.hourAndMinute)}
                }
                if !error.isEmpty{Text(error).foregroundStyle(.red)}
                Button("清空这科日期",role:.destructive){value = .init()}
            }.navigationTitle(name).toolbar{
                ToolbarItem(placement:.cancellationAction){Button("取消"){dismiss()}}
                ToolbarItem(placement:.confirmationAction){Button("保存"){
                    let dates=[value.learn,value.review,value.exam].compactMap{$0}.map{Calendar.current.startOfDay(for:$0)}
                    guard dates==dates.sorted() else{error="请按学完、复习完、考试的顺序填写。";return}
                    if value.exam==nil{value.timed=false}
                    if f.changeBook({book in
                        var map=book.subjectDates ?? [:];map[name]=value;book.subjectDates=map
                    }){dismiss()}
                }}
            }
        }
    }
}

private struct DeadlineCard:View {
    let name:String
    let dates:RecallBook.Dates
    let left,total:Int
    let pressed,relaxed:Bool
    @Environment(\.dynamicTypeSize) private var type
    private func remaining(_ date:Date)->String{
        let cal=Calendar.current
        let n=cal.dateComponents([.day],from:cal.startOfDay(for:.now),to:cal.startOfDay(for:date)).day ?? 0
        if n==0 && dates.timed && dates.exam==date && date <= .now{return "已开考"}
        return n==0 ? "今天":n<0 ? "已过 \(-n) 天":"还剩 \(n) 天"
    }
    private func dateCell(_ label:String,_ date:Date?)->some View{
        VStack(alignment:.leading,spacing:4){
            Text(label).font(.caption).foregroundStyle(Color.muted)
            if let date{
                Text(date.formatted(.dateTime.month().day())).font(.subheadline.weight(.medium))
                if label=="考试" && dates.timed{Text(date.formatted(date:.omitted,time:.shortened)).font(.caption)}
            }else{Text("未设置").font(.subheadline).foregroundStyle(Color.muted)}
        }.frame(maxWidth:.infinity,alignment:.leading)
    }
    var body:some View{
        let target=dates.exam ?? dates.review ?? dates.learn
        let layout=type.isAccessibilitySize ? AnyLayout(VStackLayout(alignment:.leading,spacing:12)):AnyLayout(HStackLayout(alignment:.top,spacing:10))
        Tile{
            layout{
                HStack(spacing:10){
                    DeadlineFace(urgent:pressed,relaxed:relaxed).frame(width:36,height:36)
                    VStack(alignment:.leading,spacing:4){
                        Text(name).font(.title3.bold())
                        Text(total==0 ? (dates.paper==true ? "实体书":"自主学习"):left==0 ? "已学完 \(total) 节":"剩 \(left) / \(total) 节").font(.footnote).foregroundStyle(Color.muted)
                    }
                }.frame(maxWidth:.infinity,alignment:.leading)
                if let target{
                    VStack(alignment:type.isAccessibilitySize ? .leading:.trailing,spacing:4){
                        Text(dates.exam != nil ? "距考试":dates.review != nil ? "距复习目标":"距学完目标").font(.caption).foregroundStyle(Color.muted)
                        Text(remaining(target)).font(.headline.monospacedDigit()).foregroundStyle(pressed ? Color(red:0.71,green:0.24,blue:0.05):Color.luma)
                    }
                }else{
                    Label("设置日期",systemImage:"calendar.badge.plus").font(.subheadline).foregroundStyle(Color.luma)
                }
            }
            if target != nil{
                layout{
                    dateCell("学完",dates.learn)
                    dateCell("复习完",dates.review)
                    dateCell("考试",dates.exam)
                }.padding(12).background(Color.paper,in:RoundedRectangle(cornerRadius:15,style:.continuous))
                if left>0{Text(pressed ? "按当前时间排不完":relaxed ? "时间宽裕":"按当前计划来得及").font(.footnote).foregroundStyle(Color.muted)}
            }
        }.multilineTextAlignment(.leading)
    }
}

private struct DeadlineFace:View {
    let urgent:Bool,relaxed:Bool
    var body:some View{
        Canvas{c,size in
            c.scaleBy(x:size.width/40,y:size.height/40)
            c.stroke(Path(ellipseIn:CGRect(x:2,y:4,width:33,height:33)),with:.foreground,lineWidth:1.8)
            var p=Path()
            for x in [CGFloat(12),24]{
                p.move(to:CGPoint(x:x-2,y:18))
                if relaxed{
                    p.addQuadCurve(to:CGPoint(x:x+3,y:18),control:CGPoint(x:x,y:13))
                }else if urgent{
                    p.addLine(to:CGPoint(x:x+2,y:16))
                    p.addLine(to:CGPoint(x:x-2,y:14))
                }else{p.addLine(to:CGPoint(x:x,y:14))}
            }
            p.move(to:CGPoint(x:14,y:25))
            p.addQuadCurve(to:CGPoint(x:23,y:25),control:CGPoint(x:18,y:urgent ? 19:30))
            c.stroke(p,with:.foreground,style:StrokeStyle(lineWidth:2,lineCap:.round,lineJoin:.round))
            if urgent{c.fill(Path(ellipseIn:CGRect(x:32,y:12,width:6,height:9)),with:.color(.blue))}
        }.accessibilityHidden(true)
    }
}

private struct FixedAgenda:View{
    @EnvironmentObject var f:Family
    let day:Date
    @State private var adding=false
    @State private var removing:RecallBook.Fixed?
    @State private var title=""
    @State private var time=Date()
    @State private var minutes=20
    @State private var issue=""
    @State private var owner=""
    private var rows:[RecallBook.Fixed]{
        (f.book.fixedStudy ?? []).filter{Calendar.current.isDate($0.start,inSameDayAs:day)}.sorted{$0.start<$1.start}
    }
    var body:some View {
        ForEach(rows){row in
            HStack{
                VStack(alignment:.leading){
                    Text(row.title)
                    Text(row.start.formatted(date:.omitted,time:.shortened)+" · 固定 "+String(row.minutes)+" 分钟").font(.caption).foregroundStyle(.secondary)
                }
                Spacer()
                Button(role:.destructive){owner=f.workspaceID;removing=row}label:{Image(systemName:"trash").frame(width:44,height:44)}
                    .accessibilityLabel("删除固定安排 "+row.title)
            }
        }
        if day>=Calendar.current.startOfDay(for:.now){
            Button{title="";time=day;minutes=20;owner=f.workspaceID;issue="";adding=true}label:{
                Label("固定安排",systemImage:"plus").frame(minHeight:44)
            }
            .sheet(isPresented:$adding){
                NavigationStack{
                    Form{
                        Text(day.formatted(date:.abbreviated,time:.omitted))
                        TextField("事项名称",text:$title)
                        DatePicker("开始时间",selection:$time,displayedComponents:.hourAndMinute)
                        Stepper("占用 \(minutes) 分钟",value:$minutes,in:1...480)
                        Text("重排时保留此项。剩余时间用于本机排课。").font(.footnote)
                        if !issue.isEmpty{Text(issue).foregroundStyle(.red)}
                    }.navigationTitle("固定安排").toolbar{
                        ToolbarItem(placement:.cancellationAction){Button("取消"){adding=false}}
                        ToolbarItem(placement:.confirmationAction){Button("固定"){store()}}
                    }
                }
            }
        }
        Color.clear.frame(height:0).alert("删除这项固定安排？",isPresented:Binding(get:{removing != nil},set:{if !$0{removing=nil}}),presenting:removing){row in
            Button("取消",role:.cancel){}
            Button("确认删除",role:.destructive){
                if owner==f.workspaceID{_=f.changeBook{$0.fixedStudy?.removeAll{$0.id==row.id}}}
            }
        }message:{row in Text(row.title+" · 保留考试日期和学习记录。")}
    }
    private func store(){
        let name=title.trimmingCharacters(in:.whitespacesAndNewlines)
        let cal=Calendar.current
        guard name.utf16.count<=90,!name.isEmpty,let d=cal.date(bySettingHour:cal.component(.hour,from:time),minute:cal.component(.minute,from:time),second:0,of:day) else{issue="请填写不超过 90 个字的事项。";return}
        let row=RecallBook.Fixed(title:name,start:d,minutes:minutes)
        guard cal.isDate(row.end.addingTimeInterval(-1),inSameDayAs:d),
              !rows.contains(where:{$0.start<row.end && row.start<$0.end}) else{issue="请在当天选择没有重叠的时段。";return}
        guard owner==f.workspaceID,f.changeBook({$0.fixedStudy=($0.fixedStudy ?? [])+[row]}) else{issue="未保存，请检查当前课程库和本机空间。";return}
        adding=false
    }
}

struct SubjectMeters:View{
    @EnvironmentObject var f:Family
    @Environment(\.dynamicTypeSize) private var type
    private func finished(_ t:Topic)->Bool{t.macDone==true || f.book.completed[t.id] != nil}
    var body:some View{
        let subjects=Dictionary(grouping:f.topics,by:\.subject)
        if !subjects.isEmpty {
            ForEach(subjects.keys.sorted(),id:\.self){name in
                let ts=subjects[name] ?? []
                let units=Dictionary(grouping:ts,by:{[$0.volume ?? "",$0.unit]})
                let done=units.values.filter{$0.allSatisfy(finished)}.count
                let count=max(1,units.count)
                let next=ts.first(where:{!finished($0)}) ?? ts.first
                if let next{
                    Button{f.read(next)}label:{
                        Tile{
                            let ratio=Double(done)/Double(count)
                            let layout=type.isAccessibilitySize ? AnyLayout(VStackLayout(alignment:.leading,spacing:8)):AnyLayout(HStackLayout(spacing:12))
                            layout{
                                HStack(spacing:10){
                                    SubjectMark(subject:name).accessibilityHidden(true)
                                    VStack(alignment:.leading,spacing:4){
                                        Text(name).font(.title3.bold())
                                        Text("完成 \(done) / \(count) 单元").font(.footnote).foregroundStyle(Color.muted)
                                    }
                                }.frame(maxWidth:.infinity,alignment:.leading)
                                Text("\(Int((100*ratio).rounded()))%").font(.title2.weight(.semibold).monospacedDigit()).foregroundStyle(done==count ? Color.mint:Color.luma)
                            }
                            HStack(spacing:10){
                                Text(done==count ? "回读":"接着读").font(.footnote.weight(.medium)).foregroundStyle(Color.luma)
                                Text(next.title).font(.subheadline).lineLimit(2).frame(maxWidth:.infinity,alignment:.leading)
                                Image(systemName:"chevron.right").font(.caption).foregroundStyle(Color.muted)
                            }.padding(12).background(Color.paper,in:RoundedRectangle(cornerRadius:15,style:.continuous))
                        }.multilineTextAlignment(.leading)
                    }
                }
            }
        }
    }
}
