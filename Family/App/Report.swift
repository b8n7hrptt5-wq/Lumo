import Foundation

struct Lesson: Codable, Hashable {
    let subject, unit, title: String
    var read = true
    var correct = 0, wrong = 0, helped = 0, recovered = 0, retry = 0, written = 0
    var first: Int { correct + wrong + helped }
    var follow: Bool { wrong + helped + retry > 0 }
    var status: String {
        if follow {return "再看一下"}
        if recovered > 0 {return "重练答对"}
        if correct > 0 {return "独立答对"}
        if written > 0 {return "已作答"}
        return "读过"}
    var facts: String {
        var lines=[String]()
        if first>0 {lines.append("首次作答 \(first) 道，独立答对 \(correct) 道")}
        if wrong>0 {lines.append("答错或跳过 \(wrong) 道")}
        if helped>0 {lines.append("看过答案或标蒙 \(helped) 道")}
        if recovered>0 {lines.append("重练独立答对 \(recovered) 道")}
        if retry>0 {lines.append("重练有 \(retry) 道未独立答对")}
        if written>0 {lines.append("另有 \(written) 道书面作答")}
        return lines.isEmpty ? "有阅读记录，还没有可核对的答题记录。" : lines.joined(separator:"，")+"。"
    }
    var advice:String {
        if title=="路程和位移" && subject=="物理" {return "先标起点和终点求位移，再沿实际路线算路程。"}
        if follow {return "把答案盖住重做一次，圈出影响选项的条件。"}
        if recovered>0 {return "这次能自己做对了。隔一天换道新题，看看能不能说清理由。"}
        if correct>0 {return "换一个条件再做，看看原来的结论是否还成立。"}
        return "先合上讲义，试着用自己的例子说明这个概念。"
    }
}
struct StudyDay:Codable,Hashable {
    let date:String
    let seconds:Int
    var lessons:[Lesson]=[]
    var finished:[String]=[]
    var exams:[String]=[]
    var first:Int {lessons.reduce(0){$0+$1.first}}
    var correct:Int {lessons.reduce(0){$0+$1.correct}}
    var focus:Lesson? {lessons.first{$0.follow} ?? lessons.first{$0.recovered>0} ?? lessons.first}
    var active:Bool { seconds>0 || !lessons.isEmpty || !finished.isEmpty || !exams.isEmpty }
    var short:String {String(date.suffix(5)).replacingOccurrences(of:"-",with:"/")}
    var duration:String { seconds>0 && seconds<60 ? "不到 1 分钟" : "\(seconds/60) 分钟" }
    var summary:String {
        if let l=focus {
            let win=lessons.first{$0.recovered>0 && $0.subject != l.subject}
            let lead=win.map{"\($0.subject)的「\($0.title)」有 \($0.recovered) 道重练时独立做对了。"} ?? ""
            let next=l.first>0 ? "「\(l.title)」第一次做了 \(l.first) 道，独立答对 \(l.correct) 道。" : "「\(l.title)」"+l.facts
            return lead+next+(l.follow ? "这部分还值得再练一次。" : l.advice)
        }
        if !exams.isEmpty {return "记录里有 \(exams.count) 次交卷。只有交卷标题，不能推断分数或错因。"}
        if !finished.isEmpty {return "已完成「\(finished[0])」。还没有对应的分题记录，可以回看原卷。"}
        return active ? "还没有对应的题目或标注，暂时无法判断掌握情况。" : "选一节讲义读完后，再来看这一课。"
    }
}
struct Evidence:Codable,Hashable {
    let subject,title:String
    let days:Int
    let verified:Bool
}
struct ClassFact:Codable,Hashable {
    let date,topic,fact:String
}
struct Report:Codable {
    let format:String,version:Int,days:[StudyDay],evidence:[Evidence]
    var earlier:[StudyDay]?=nil
    var classroom:[ClassFact]?
    var partialClassroom:Bool?
    var history:[StudyDay]{(earlier ?? [])+days}
    enum Problem:LocalizedError {
        case invalid
        var errorDescription:String? {"请选择从 Lumo「文件 → 导出家长摘要」保存的完整 JSON，大小不超过 2 MiB。"}
    }
    static func decode(_ data:Data)throws->Report {
        guard data.count<=2097152,let r=try? JSONDecoder().decode(Self.self,from:data),r.version==1,r.format=="luma-family",r.days.count==7,(r.earlier?.count ?? 0)<=86 else{throw Problem.invalid}
        func valid(_ s:String)->Bool {!s.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty && s.count<=500 && s.rangeOfCharacter(from:.controlCharacters)==nil}
        var last:Date?
        let df=DateFormatter();df.locale=Locale(identifier:"en_US_POSIX");df.timeZone=TimeZone(secondsFromGMT:0);df.dateFormat="yyyy-MM-dd"
        for d in r.history {
            guard let dt=df.date(from:d.date),df.string(from:dt)==d.date,last.map({dt.timeIntervalSince($0)==86400}) ?? true,
                  (0...86400).contains(d.seconds), (d.finished+d.exams).allSatisfy(valid) else{throw Problem.invalid}
            last=dt
            for l in d.lessons {
                guard [l.title,l.subject,l.unit].allSatisfy(valid),[l.correct,l.wrong,l.helped,l.recovered,l.retry,l.written].allSatisfy({(0...100000).contains($0)}) else{throw Problem.invalid}
            }
        }
        let dates=Set(r.history.map(\.date))
        if let rows=r.classroom{
            guard rows.count<=1200,rows.allSatisfy({dates.contains($0.date) && valid($0.topic) && valid($0.fact)}) else{throw Problem.invalid}
        }
        guard r.evidence.allSatisfy({valid($0.subject)&&valid($0.title)&&(0...100000).contains($0.days)&&($0.verified == ($0.days>=2))}) else{throw Problem.invalid}
        return r
    }
    struct Review {
        let index:Int,lesson:Lesson,history:[String]
    }
    var reviews:[Review] {
        var seen=Set<[String]>(),items=[Review]()
        for i in days.indices.reversed(){
            for l in days[i].lessons where l.first+l.retry+l.recovered>0{
                guard seen.insert([l.subject,l.unit,l.title]).inserted else{continue}
                let history=timeline(l)
                if l.follow || history.count>1 || l.recovered>0 {items.append(Review(index:i,lesson:l,history:history))}
            }
        }
        return items.sorted{$0.lesson.follow && !$1.lesson.follow}
    }
    func timeline(_ l:Lesson,through date:String="9999-12-31")->[String]{
        days.filter{$0.date<=date}.compactMap{d in
            guard let x=d.lessons.first(where:{$0.subject==l.subject && $0.unit==l.unit && $0.title==l.title}) else{return nil}
            var values=[String]()
            if x.first>0 {values.append("首答 \(x.correct)/\(x.first)")}
            if x.recovered+x.retry>0 {values.append("重练 \(x.recovered)/\(x.recovered+x.retry)")}
            return values.isEmpty ? nil : d.short+"  "+values.joined(separator:"，")
        }
    }
    static var empty:Report{
        let df=DateFormatter();df.locale=Locale(identifier:"en_US_POSIX");df.dateFormat="yyyy-MM-dd"
        let now=Date()
        let dates=(-6...0).map{StudyDay(date:df.string(from:Calendar.current.date(byAdding:.day,value:$0,to:now) ?? now),seconds:0)}
        return Report(format:"luma-family",version:1,days:dates,evidence:[])
    }
    static var sample:Report {
        let calendar=Calendar(identifier:.gregorian)
        let f=DateFormatter();f.locale=Locale(identifier:"en_US_POSIX");f.dateFormat="yyyy-MM-dd"
        let physics=Lesson(subject:"物理",unit:"运动的描述",title:"路程和位移",correct:2,wrong:1)
        let chemistry=Lesson(subject:"化学",unit:"物质及反应的分类",title:"分散系与胶体",correct:2,recovered:1)
        let earth=Lesson(subject:"地理",unit:"从宇宙看地球",title:"地球的自转")
        let prior=Lesson(subject:"物理",unit:"运动的描述",title:"路程和位移",correct:1,wrong:2)
        let first=Lesson(subject:"化学",unit:"物质及反应的分类",title:"分散系与胶体",correct:1,wrong:1)
        let examples:[[Lesson]]=[[earth],[first],[],[prior],[earth],[earth],[physics,chemistry,earth]]
        let week=(0..<7).map { i in
            StudyDay(date:f.string(from:calendar.date(byAdding:.day,value:i-6,to:Date())!),seconds:[22,36,0,28,43,31,45][i]*60,lessons:examples[i])
        }
        return Report(format:"luma-family",version:1,days:week,evidence:[.init(subject:"化学",title:"分散系与胶体",days:2,verified:true)])
    }
}

enum Coach {
    static func reply(_ text:String,day:StudyDay,lesson:Lesson?,report:Report)->String {
        let l=day.lessons.first{text.contains($0.title)} ?? day.lessons.first{text.contains($0.subject)} ?? lesson ?? day.focus
        if text.contains("考试") || text.contains("试卷") {return day.exams.isEmpty ? "这天没有交卷记录。":"交卷记录有"+day.exams.joined(separator:"、")+"。摘要没有分数。"}
        if !text.contains("周") && (text.contains("多久") || text.contains("时间")) {return "\(day.short) 记录了 \(day.duration)。时间只能说明记录时长，不能用来判断专注程度。"}
        if text.contains("这周") || text.contains("一周") {return "这七天有 \(report.days.filter(\.active).count) 天留下学习记录，合计 \(report.days.reduce(0){$0+$1.seconds}/60) 分钟。首答 \(report.days.reduce(0){$0+$1.first}) 道，其中 \(report.days.reduce(0){$0+$1.correct}) 道独立答对。"}
        guard let l else{return day.summary}
        if text.contains("先复习哪一节"){
            let need=day.lessons.filter(\.follow).sorted{$0.wrong+$0.retry+$0.helped > $1.wrong+$1.retry+$1.helped}
            guard let next=need.first else{return "这一天没有待重练的记录。可以先回看「"+l.title+"」。"}
            return "先复习「"+next.title+"」。"+next.facts+"\n\n"+next.advice
        }
        if text.contains("掌握") || text.contains("学会") {
            if let proof=report.evidence.first(where:{$0.subject==l.subject && $0.title==l.title && $0.verified}){
                return "「\(proof.title)」在 \(proof.days) 个不同日期有核实过的独立首答，已达到 Lumo 的考点标准。这个结论只适用于该考点。"}
            return "「\(l.title)」"+l.facts+"还缺少跨日期、不同已核实题目的独立首答证据。"
        }
        if text.contains("进步") || text.contains("变化"){
            let trail=report.timeline(l,through:day.date)
            guard trail.count>1 else{return "「"+l.title+"」还没有两天可比较的答题记录。"}
            return "「"+l.title+"」的独立答对记录\n"+trail.joined(separator:"\n")+"\n题目难度可能不同，先听听他这次怎么想的。"
        }
        if text.contains("明天") && l.title=="路程和位移" && l.subject=="物理"{return "把往返的路线换成只走半程就停下。请他先画出起点和终点，再分别说出路程和位移。"}
        if ["错","哪","明天","复习","练","进步","学了"].contains(where:text.contains){return "「\(l.title)」"+l.facts+l.advice}
        return "本机只能查摘要。可以查待复习的小节、首答变化或最近七天的学习时长。"
    }
}
