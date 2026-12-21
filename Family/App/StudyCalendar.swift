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
    // A pause is a scheduling constraint. Reading and answer records never change here.
    var pauseRules:[String:String] {book.studyPauses ?? student?.studyPauses ?? [:]}
    func readyDay(_ topic:Topic)->String {
        let rules=pauseRules
        return max(rules["subject:"+topic.subject] ?? "",rules["lesson:"+topic.id] ?? "")
    }
    func isPaused(_ t:Topic,on day:String?=nil)->Bool{
        readyDay(t) > (day ?? Self.dayKey.string(from:.now))
    }
    var deferredToday:Bool {
        let key=Self.dayKey.string(from:.now)
        return (book.deferredStudy?.from==key && book.studyLimits?[key]==0) ||
            (!localReplan && student?.isToday==true && student?.deferredToday==true)
    }
    var localReplan:Bool {
        let key=Self.dayKey.string(from:.now)
        if student?.isToday==true && student?.deferredToday==true && book.replanDay != key{return false}
        return book.replanDay==key || book.deferredStudy?.target==key || pauseRules.values.contains{$0>key}
    }
    func carriedPractice(_ key:String)->[Assignment] {
        guard let move=book.deferredStudy,move.target==key else{return []}
        return move.tasks.filter{ task in
            task.kind != "learn" && student?.topic(task.topic).map{!isPaused($0,on:key)}==true
        }
    }
    var retainedTasks:[Assignment] {
        guard localReplan else{return []}
        let today=Self.dayKey.string(from:.now)
        let rows=student?.isToday==true ? student?.tasks ?? [] : []
        if deferredToday{return rows.filter(\.done)}
        var result=rows.filter{row in
            row.done || (row.kind != "learn" && student?.topic(row.topic).map{!isPaused($0,on:today)}==true)
        }
        for row in carriedPractice(today) where !result.contains(where:{$0.topic==row.topic && $0.kind==row.kind}){result.append(row)}
        return result
    }
    // Mac assigns whole chapters. The phone can finish individual sections while
    // that plan is still current. Never use its old opening page as completion.
    func resumedPlan(_ snapshot:Student)->Student{
        var plan=snapshot
        let byID=Dictionary(uniqueKeysWithValues:snapshot.topics.map{($0.id,$0)})
        func unit(_ id:String)->String{String(id.prefix(while:{$0 != "/"}))}
        var order=[String:[String]](),pending=[String:Topic]()
        for t in snapshot.topics where !isFinished(t) && !isPaused(t){
            let key=unit(t.id)
            if pending[key]==nil{pending[key]=t;order[t.subject,default:[]].append(key)}
        }
        var indices=[String:Int]()
        plan.tasks=snapshot.tasks.compactMap{task in
            guard !task.done,let t=byID[task.topic] else{return task}
            if isPaused(t){return nil}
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
        guard !localReplan,let student,student.isToday,student.deferredToday==true || !student.tasks.isEmpty else{return nil}
        return resumedPlan(student)
    }
    var todayTopics:[Topic] {
        let day=Calendar.current.startOfDay(for:.now)
        return (phonePlan(datesBySubject,paper:paperAgenda())[day] ?? []).filter{book.completed[$0.id]==nil && $0.macDone != true}
    }
    var todaySummary:String {
        if deferredToday{return "今天未完成的任务已顺延到明天。现在也可以直接打开讲义。"}
        let paper=(paperAgenda()[Self.dayKey.string(from:.now)] ?? []).filter{$0.past != true}.map(\.name)
        let reviews=retainedTasks.filter{!$0.done && $0.kind != "learn"}.compactMap{student?.topic($0.topic)?.title}
        let list=paper+reviews+todayTopics.map{$0.subject+" · "+$0.title}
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
        let moveOrder=(book.deferredStudy?.target ?? "") >= Self.dayKey.string(from:today) ? book.deferredStudy?.tasks.filter{$0.kind=="learn"}.map(\.topic) ?? [] : []
        let queue=f.topics.enumerated().filter{readyDay($0.element) != "manual" && !completed($0.element) && !fixed.contains($0.element.id.prefix(while:{$0 != "/"}))}.sorted{a,b in
            func end(_ t:Topic)->Date{
                let x=dates[t.subject]
                return x?.learn ?? x?.review ?? x?.exam ?? .distantFuture
            }
            let ia=moveOrder.firstIndex(of:a.element.id) ?? Int.max
            let ib=moveOrder.firstIndex(of:b.element.id) ?? Int.max
            if ia != ib{return ia<ib}
            let x=end(a.element),y=end(b.element)
            return x==y ? a.offset<b.offset:x<y
        }
        // Among eligible topics keep deadline and catalogue order. A future
        // release must not consume today's time or block another subject.
        var waiting=queue.map{($0.element,readyDay($0.element),duration($0.element))}
        while !waiting.isEmpty && offsetDays<730 {
            let d=move(today,offsetDays),key=Self.dayKey.string(from:d)
            let reserved=(f.book.fixedStudy ?? []).filter{cal.isDate($0.start,inSameDayAs:d)}.reduce(0){$0+$1.minutes}
            let practice=d==today ? 0 : carriedPractice(key).reduce(0){$0+$1.minutes}
            let cap=(f.book.studyLimits?[key] ?? budget)-reserved-practice-(paper[key] ?? []).reduce(0){$0+$1.minutes}
            var i=0
            while minutes<cap && i<waiting.count {
                let (t,ready,left)=waiting[i]
                if let exam=dates[t.subject]?.exam,d>=cal.startOfDay(for:exam){waiting.remove(at:i);continue}
                if ready>key{i+=1;continue}
                let amount=min(left,cap-minutes)
                tasks[d,default:[]].append(t)
                minutes+=amount
                if left==amount{waiting.remove(at:i)}else{waiting[i].2-=amount}
            }
            offsetDays+=1;minutes=0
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
                        if row.block != nil{
                            f.roomRequest="paper:chain:"+Family.dayKey.string(from:chosen)
                        } else if chosen==today && row.past != true {f.beginPaper(row.plan)}else{f.roomRequest="paper:home"}
                    }label:{
                        VStack(alignment:.leading){
                            if let rows=row.rows{
                                HStack{
                                    Text("英语 · 纸书").font(.headline)
                                    Spacer()
                                    Text((row.at ?? "")+"–"+(row.end ?? "")).font(.caption.monospacedDigit())
                                }
                                ForEach(rows){line in
                                    Label(line.name,systemImage:line.done ? "checkmark.circle.fill":"circle")
                                        .font(.subheadline).multilineTextAlignment(.leading).padding(.vertical,3)
                                }
                                if let clash=row.clash,!clash.isEmpty{Text("时间冲突 · 整段改期").foregroundStyle(.orange)}
                            }else{
                            Label(row.name+" · "+String(row.minutes)+" 分钟",systemImage:"book")
                            Text(row.past==true ? "已学完":row.active==true ? "继续陪学":chosen==today ? "请拿出实体书，开始陪学":"实体书 · 预计").font(.caption)
                            }
                        }.frame(minHeight:44)
                    }.buttonStyle(.borderless)
                }
                let retained=chosen==today ? (snapshot?.tasks ?? f.retainedTasks) : f.carriedPractice(Family.dayKey.string(from:chosen))
                if let student=f.student,!retained.isEmpty{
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
                if list.isEmpty && (paper[Family.dayKey.string(from:chosen)] ?? []).isEmpty && retained.isEmpty{Text(chosen<today ? "没有完成记录":"当天暂无新课").foregroundStyle(.secondary)}
                ForEach(list){t in Button{f.read(t)}label:{
                    Label(t.subject+" · "+t.title,systemImage:completed(t) ? "checkmark.circle":"book")
                        .frame(maxWidth:.infinity,minHeight:48,alignment:.leading).multilineTextAlignment(.leading)
                }}
                }
                FixedAgenda(day:chosen)
                if chosen>=today {
                    let key=Family.dayKey.string(from:chosen)
                    let limit=f.book.studyLimits?[key]
                    let items=paper[key] ?? []
                    let books=items.reduce(0){$0+$1.minutes}
                    let fixed=(f.book.fixedStudy ?? []).filter{cal.isDate($0.start,inSameDayAs:chosen)}.reduce(0){$0+$1.minutes}
                    let remaining=max(0,(limit ?? budget)-books-fixed)
                    let caption=books>0 ? "纸书 "+String(books)+" 分钟 · 其他课程可排 "+String(remaining)+" 分钟":"当天可用 "+String(limit ?? budget)+" 分钟"
                    DisclosureGroup(caption){
                        Stepper("当天预算 "+String(limit ?? budget)+" 分钟",value:Binding(get:{limit ?? budget},set:{n in
                            _=f.changeBook{b in var all=b.studyLimits ?? [:];all[key]=n;b.studyLimits=all}
                        }),in:0...480,step:5)
                        if books>0 && limit==nil && books>budget{Text("已安排的纸书超过日常预算，本机不再加排新课。").font(.caption).foregroundStyle(Color.muted)}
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

private struct MeterTile:View {
    let name:String,done:Int,total:Int,unit:String,next:String
    @Environment(\.dynamicTypeSize) private var type
    var body:some View{
        let percent=done==total ? 100:min(99,Int((100*Double(done)/Double(max(1,total))).rounded()))
        Tile{
            let layout=type.isAccessibilitySize ? AnyLayout(VStackLayout(alignment:.leading,spacing:8)):AnyLayout(HStackLayout(spacing:12))
            layout{
                HStack(spacing:10){
                    DeadlineFace(urgent:false,relaxed:done==total).frame(width:36,height:36)
                    Text(name).font(.title3.bold()).fixedSize(horizontal:false,vertical:true)
                }.frame(maxWidth:.infinity,alignment:.leading)
                Text(done>0 && done*100<total ? "<1%":"\(percent)%").font(.title3.weight(.semibold).monospacedDigit()).foregroundStyle(Color.luma)
            }
            Text("已完成 \(done) / \(total) \(unit)").font(.subheadline).foregroundStyle(Color.muted)
            HStack{
                Text(next).font(.subheadline).frame(maxWidth:.infinity,alignment:.leading)
                Image(systemName:"chevron.right").font(.caption).foregroundStyle(Color.muted).accessibilityHidden(true)
            }
        }.multilineTextAlignment(.leading).contentShape(Rectangle()).accessibilityElement(children:.combine)
    }
}
private struct SubjectOutline {
    struct Unit:Identifiable{
        let id:String,title:String,lessons:[Topic],count:Int
        var done:Bool{count==lessons.count}
    }
    let name:String,units:[Unit],next:Topic
    var done:Int {units.filter(\.done).count}
    init?(_ name:String,_ topics:[Topic],_ completed:(Topic)->Bool){
        guard let first=topics.first else{return nil}
        self.name=name
        let groups=Dictionary(grouping:topics,by:{[$0.volume ?? "",$0.unit]})
        units=topics.compactMap{item in
            guard let rows=groups[[item.volume ?? "",item.unit]],rows.first?.id==item.id else{return nil}
            let title=[item.volume ?? "",item.unit].filter{!$0.isEmpty}.joined(separator:" · ")
            return Unit(id:item.id,title:title,lessons:rows,count:rows.filter(completed).count)
        }
        next=topics.first{!completed($0)} ?? first
    }
}
struct SubjectMeters:View{
    @EnvironmentObject var f:Family
    var body:some View{
        let subjects=Dictionary(grouping:f.topics,by:\.subject)
        ForEach(subjects.keys.sorted(),id:\.self){name in
            if let index=SubjectOutline(name,subjects[name] ?? [],{t in t.macDone==true || f.book.completed[t.id] != nil}) {
                NavigationLink{MeterPage(name:name,paper:false)}label:{
                    MeterTile(name:name,done:index.done,total:index.units.count,unit:"单元",next:index.next.title)
                }
            }
        }
        if let physical=f.paperIndex {
            ForEach(Set(physical.subjects).sorted(),id:\.self){name in
                if let item=physical.filter(name,""){
                    let finite = !item.books.isEmpty
                    let done=finite ? item.done:item.ordinary.filter{$0.state=="done"}.count
                    let total=finite ? item.total:item.ordinary.count
                    let current=finite ? item.current:(item.ordinary.first(where:{$0.state != "done"})?.title ?? "")
                    NavigationLink{MeterPage(name:name,paper:true)}label:{
                        MeterTile(name:name+" · 实体书",done:done,total:total,unit:finite ? "项":"本",next:current.isEmpty ? "已完成":current)
                    }
                }
            }
        }
    }
}
private struct MeterPage:View{
    @EnvironmentObject var f:Family
    let name:String,paper:Bool
    @State private var expanded=true
    private func finished(_ t:Topic)->Bool{t.macDone==true || f.book.completed[t.id] != nil}
    private func unit(_ u:SubjectOutline.Unit)->some View{
        DisclosureGroup{
            ForEach(u.lessons){t in
                Button{f.read(t)}label:{
                    HStack{
                        Image(systemName:finished(t) ? "checkmark.circle.fill":"circle").accessibilityHidden(true)
                        Text(t.title).frame(maxWidth:.infinity,alignment:.leading).foregroundStyle(Color.ink)
                        Text(finished(t) ? "已完成":"未完成").font(.caption).foregroundStyle(Color.muted)
                    }.frame(minHeight:44).contentShape(Rectangle())
                }.buttonStyle(.plain)
            }
        }label:{
            HStack{
                Text(u.title).font(.body.weight(.medium)).frame(maxWidth:.infinity,alignment:.leading)
                Text((u.done ? "已完成":u.count==0 ? "未学习":"学习中")+" · \(u.count)/\(u.lessons.count) 节")
                    .font(.footnote.monospacedDigit()).foregroundStyle(Color.muted)
            }.frame(minHeight:44)
        }
    }
    private func outline(_ i:SubjectOutline)->some View{
        Tile{
            HStack{
                Text(name).font(.headline)
                Spacer()
                Text("\(i.done) / \(i.units.count) 单元").font(.subheadline.monospacedDigit()).foregroundStyle(Color.luma)
            }
            ProgressView(value:Double(i.done),total:Double(i.units.count)).accessibilityLabel("单元完成进度")
            Text(i.done==i.units.count ? "全部单元已完成":"还剩 \(i.units.count-i.done) 个单元").font(.footnote).foregroundStyle(Color.muted)
            Button{f.read(i.next)}label:{
                HStack{
                    Text(i.done==i.units.count ? "回看":"接着读").font(.footnote.weight(.medium))
                    Text(i.next.title).font(.subheadline).frame(maxWidth:.infinity,alignment:.leading)
                    Image(systemName:"chevron.right").font(.caption)
                }.padding(12).frame(minHeight:44).foregroundStyle(Color.luma).background(Color.paper,in:RoundedRectangle(cornerRadius:14))
            }.buttonStyle(.plain)
            DisclosureGroup(isExpanded:$expanded){
                if expanded{ForEach(i.units){u in unit(u)}}
            }label:{Text("课程目录 · \(i.units.count) 个单元").font(.subheadline.weight(.medium)).frame(minHeight:44)}
        }.multilineTextAlignment(.leading)
    }
    var body:some View{
        ZStack{
            Sky()
            ScrollView{
                VStack(alignment:.leading,spacing:14){
                    if paper,let item=f.paperIndex?.filter(name,""){PaperShelf(index:item)}
                    else if !paper,let i=SubjectOutline(name,f.topics.filter{$0.subject==name},finished){outline(i)}
                    else{ContentUnavailableView("没有课程",systemImage:"books.vertical")}
                }.padding(20)
            }
        }.navigationTitle("学习进度").navigationBarTitleDisplayMode(.inline)
        .foregroundStyle(Color.ink).tint(Color.luma)
    }
}

// Reuse the timetable's chronological index; opening a title previews its day,
// never advances to a later lesson or changes its completion state.
struct PaperIndex:Decodable {
    struct Line:Decodable,Identifiable {
        let id,label,day:String
        let done,current:Bool
        let part,size:Int
    }
    struct Volume:Decodable,Identifiable {
        let id,title,subject:String
        let series:String?
        let done:Int
        let lines:[Line]
        var total:Int {lines.count}
    }
    struct Plan:Decodable,Identifiable {
        let id,title,subject,detail,state:String
        let titles:[String]
    }
    struct StudyDay:Decodable {let day:String,seconds:Int,parts:Int}
    let studyDays:[StudyDay]
    var books:[Volume],ordinary:[Plan]
    let total,done,completedDays,days:Int
    let current,day:String
    var subjects:[String]{books.map(\.subject)+ordinary.map(\.subject)}
    func filter(_ subject:String,_ text:String)->PaperIndex?{
        let words=text.split(whereSeparator:\.isWhitespace).map{String($0)}
        func matches(_ s:String)->Bool{words.allSatisfy{s.localizedCaseInsensitiveContains($0)}}
        var copy=self
        copy.books=books.filter{b in
            let title=b.subject+" "+b.title+" 实体书"
            return (subject.isEmpty || subject==b.subject) && (matches(title) || b.lines.contains{matches(title+" "+$0.label+" "+$0.day)})
        }
        copy.ordinary=ordinary.filter{(subject.isEmpty || subject==$0.subject) && matches(([$0.subject,$0.title,"实体书",$0.detail]+$0.titles).joined(separator:" "))}
        return copy.books.isEmpty && copy.ordinary.isEmpty ? nil:copy
    }
}
extension Family {
    var paperIndex:PaperIndex?{
        guard bookOwner==workspaceID,let source=book.paperStudy else{return nil}
        if source != paperIndexSource {
            let text=blockCall("catalog")["catalog"] as? String
            paperIndexCache=text.flatMap{try? JSONDecoder().decode(PaperIndex.self,from:Data($0.utf8))}
            paperIndexSource=source
        }
        return paperIndexCache?.filter("","")
    }
}
struct PaperShelf:View {
    @EnvironmentObject var f:Family
    let index:PaperIndex
    var search=""
    @State private var expanded=false
    @State private var openTitles=Set<String>()
    @State private var openSeries=Set<String>()
    @ViewBuilder private var directory:some View{
        let titles=index.books.reduce(into:[String]()){names,book in
            let s=book.series ?? ""
            if !names.contains(s){names.append(s)}
        }
        ForEach(titles,id:\.self){name in
            let matching=index.books.filter{($0.series ?? "")==name}
            if name.isEmpty || !search.isEmpty{
                ForEach(matching){b in volume(b)}
            }else{
                let show=Binding(get:{openSeries.contains(name)},set:{v in
                    if v{openSeries.insert(name)}else{openSeries.remove(name)}
                })
                DisclosureGroup(isExpanded:show){
                    if show.wrappedValue{ForEach(matching){b in volume(b)}}
                }label:{Text(name).font(.body.weight(.medium)).frame(minHeight:44)}
            }
        }
    }
    private func unit(_ line:PaperIndex.Line)->some View{
        Button{f.roomRequest="paper:chain:"+line.day}label:{
            HStack(alignment:.firstTextBaseline,spacing:10){
                Image(systemName:line.done ? "checkmark.circle.fill":line.current ? "arrow.right.circle":"circle").accessibilityHidden(true)
                VStack(alignment:.leading,spacing:3){
                    Text(line.label).foregroundStyle(Color.ink)
                    Text(line.day+" · "+(line.done ? "已完成":line.current ? "接着学":"未学习")+(line.size>1 ? " · \(line.part)/\(line.size) 段":""))
                        .font(.caption).foregroundStyle(Color.muted)
                }.frame(maxWidth:.infinity,alignment:.leading)
            }.padding(.vertical,6).frame(minHeight:44).contentShape(Rectangle())
        }.buttonStyle(.plain).foregroundStyle(line.done || line.current ? Color.luma:Color.muted)
    }
    private func volume(_ b:PaperIndex.Volume)->some View{
        let words=search.split(whereSeparator:\.isWhitespace).map{String($0)}
        let prefix=b.subject+" "+b.title+" 实体书 "
        let showing=Binding(get:{openTitles.contains(b.id)},set:{v in
            if v {openTitles.insert(b.id)}else{openTitles.remove(b.id)}
        })
        return DisclosureGroup(isExpanded:showing){
            if showing.wrappedValue{
                LazyVStack(alignment:.leading,spacing:4){
                    ForEach(b.lines.filter{line in words.allSatisfy{(prefix+line.label+" "+line.day).localizedCaseInsensitiveContains($0)}}){line in unit(line)}
                }.padding(.leading,6)
            }
        }label:{
            HStack{
                Text(b.title).font(.body.weight(.medium)).frame(maxWidth:.infinity,alignment:.leading)
                Text("\(b.done) / \(b.total) 项").font(.footnote.monospacedDigit()).foregroundStyle(Color.muted)
            }.frame(minHeight:44)
        }
    }
    var body:some View{
        if !index.books.isEmpty{
            Tile{
                HStack{
                    Text("英语 · 实体书").font(.headline)
                    Spacer()
                    Text("\(index.done) / \(index.total) 项").font(.subheadline.monospacedDigit()).foregroundStyle(Color.luma)
                }
                ProgressView(value:Double(index.done),total:Double(max(1,index.total))).tint(Color.luma).accessibilityLabel("英语实体书进度")
                Text("已完成 \(index.completedDays) / \(index.days) 天　剩余 \(index.total-index.done) 项").font(.footnote).foregroundStyle(Color.muted)
                if !index.current.isEmpty{
                    Button{f.roomRequest="paper:chain:"+index.day}label:{
                        HStack{
                            VStack(alignment:.leading,spacing:4){
                                Text(index.day).font(.caption).foregroundStyle(Color.muted)
                                Text(index.current).font(.subheadline.weight(.medium)).foregroundStyle(Color.luma)
                            }.frame(maxWidth:.infinity,alignment:.leading)
                            Image(systemName:"chevron.right").font(.caption)
                        }.padding(12).background(Color.paper,in:RoundedRectangle(cornerRadius:14))
                    }.buttonStyle(.plain)
                }
                DisclosureGroup(isExpanded:$expanded){
                    if expanded{
                        directory
                    }
                }label:{Text("课程目录 · \(index.books.count) 册").font(.subheadline.weight(.medium)).frame(minHeight:44)}
            }.multilineTextAlignment(.leading).tint(Color.luma)
            .onChange(of:search,initial:true){_,text in
                if !text.isEmpty{expanded=true}
                if !text.isEmpty && index.books.count==1,let first=index.books.first{openTitles=[first.id]}
            }
        }
        ForEach(index.ordinary){b in
            Button{f.roomRequest="paper:plan:"+b.id}label:{
                Tile{
                    Text(b.title==b.subject ? b.title:b.subject+" · "+b.title).font(.headline)
                    Text(b.detail).font(.footnote).foregroundStyle(Color.muted)
                }.multilineTextAlignment(.leading)
            }.buttonStyle(.plain)
        }
    }
}
