import Foundation
import JavaScriptCore

struct PhoneCalendarEdit {
    struct Settings:Equatable {
        var dates:[String:RecallBook.Dates]?
        var limits:[String:Int]?
        var daily:Int?
        var view:String
    }
    let owner,day:String
    let before,after:Settings
    let changedDaily:Bool
}
extension Family {
    static let dayKey:DateFormatter = {
        let f=DateFormatter()
        f.locale=Locale(identifier:"en_US_POSIX")
        f.calendar=Calendar(identifier:.gregorian)
        f.timeZone = .autoupdatingCurrent
        f.dateFormat="yyyy-MM-dd"
        return f
    }()
    struct PaperItem:Decodable {
        let plan,name:String
        let minutes:Int
        let active,past:Bool?
    }
    var paperPayload:[String:Any] {
        let fixed:[[String:Any]]=(book.fixedStudy ?? []).map{["day":Self.dayKey.string(from:$0.start),"minutes":$0.minutes]}
        var used=0
        if let student,student.isToday {
            for row in student.tasks where !row.done {used+=row.minutes}
        }
        return ["value":book.paperStudy ?? "", "budget":book.dailyMinutes ?? 60,
                "limits":book.studyLimits ?? [:], "fixed":fixed, "used":used,
                "service":cloud && !demo ? (model.hasPrefix("sf:") ? "硅基流动":"DeepSeek"):""]
    }
    private static let paperProjector:JSValue? = {
        guard let url=Bundle.main.url(forResource:"Schedule",withExtension:"js"),
              let source=try? String(contentsOf:url,encoding:.utf8),let ctx=JSContext() else{return nil}
        return ctx.evaluateScript(source+"\n;(p,d)=>JSON.stringify(StudySchedule.paperDays(p.value,d,p.budget,p.limits,p.fixed,p.used,105).days)")
    }()
    func paperAgenda()->[String:[PaperItem]] {
        guard book.paperStudy != nil,let json=Self.paperProjector?.call(withArguments:[paperPayload,Self.dayKey.string(from:.now)])?.toString() else{return [:]}
        return (try? JSONDecoder().decode([String:[PaperItem]].self,from:Data(json.utf8))) ?? [:]
    }
    private static let calendarParser:JSValue? = {
        guard let url=Bundle.main.url(forResource:"Schedule",withExtension:"js"),
              let source=try? String(contentsOf:url,encoding:.utf8),let ctx=JSContext() else{return nil}
        return ctx.evaluateScript(source+"\nStudySchedule.parseCommand")
    }()
    func calendarCommand(_ text:String)->String? {
        let fmt=Self.dayKey,day=fmt.string(from:.now)
        guard let c=Self.calendarParser?.call(withArguments:[text,Array(Set(topics.map(\.subject))),day])?.toDictionary() else{return nil}
        if let error=c["error"] as? String{return error}
        if c["paper"] != nil {roomRequest="paper:"+text;return "请核对科目、学习天数和时长。"}
        if let d=c["browse"] as? String,let date=fmt.date(from:d){
            calendarJump=date;tab=0;return "已打开 \(d)，默认视图保持原样。"
        }
        openBook()
        let owner=workspaceID,defaults=UserDefaults.standard,key="studyCalendarView"
        let initial=PhoneCalendarEdit.Settings(dates:book.subjectDates,limits:book.studyLimits,daily:book.dailyMinutes,view:defaults.string(forKey:key) ?? "今天")
        var next=initial,reply=""
        let undo=c["undo"] as? Bool==true
        let prior=lastCalendarEdit
        let safe=prior?.owner==owner && prior?.day==day && prior?.after==initial
        if undo {
            guard safe,let prior else{return "没有可撤销的日历调整。"}
            next=prior.before;reply="已撤销上次调整。"
        }else if c["askDaily"] as? Bool==true {
            return "每天安排 \(initial.daily ?? 60) 分钟。"
        }else if let view=c["view"] as? String {
            next.view=view;reply="日历默认显示「\(view)」。"
        }else if let daily=c["daily"] as? Int {
            if c["correction"] as? Bool==true && !(safe && prior?.changedDaily==true){return "请说明每天学多少分钟，原安排未变。"}
            next.daily=daily;reply="以后每天安排 \(daily) 分钟。"
        }else if let d=c["date"] as? String,let minutes=c["minutes"] as? Int {
            var limits=next.limits ?? [:];limits[d]=minutes;next.limits=limits
            reply="\(d) 本机可用 \(minutes) 分钟。"
            if minutes>0,let t=topics.first(where:{book.completed[$0.id]==nil && $0.macDone != true && (datesBySubject[$0.subject]?.exam.map{fmt.string(from:$0)>d} ?? true)}){
                reply+="可以先读「\(t.title)」。"
            }
            if student?.isToday==true{reply+=" Mac 发来的安排单独保留。"}
        }else if let subject=c["subject"] as? String,let field=c["key"] as? String,
                 let value=c["value"] as? String,let date=fmt.date(from:String(value.prefix(10))) {
            var row=datesBySubject[subject] ?? .init(),title=""
            switch field{
            case "learn":row.learn=date;title="学完目标"
            case "review":row.review=date;title="复习目标"
            case "exam":
                let parts=value.dropFirst(11).split(separator:":").compactMap{Int($0)}
                let cal=Calendar.current
                if parts.count==2,let at=cal.date(bySettingHour:parts[0],minute:parts[1],second:0,of:date){row.exam=at;row.timed=true}
                else if row.timed,let prev=row.exam{row.exam=cal.date(bySettingHour:cal.component(.hour,from:prev),minute:cal.component(.minute,from:prev),second:0,of:date)}
                else{row.exam=date;row.timed=false}
                title="考试"
            default:return nil
            }
            let dates=[row.learn,row.review,row.exam].compactMap{$0}
            guard dates.sorted()==dates else{return "请按学完、复习完、考试的顺序设置。原日期未变。"}
            var map=next.dates ?? [:];map[subject]=row;next.dates=map
            reply=subject+title+"已设为 "+value.replacingOccurrences(of:"T",with:" ")+"。"
        }else{return nil}
        guard changeBook({b in b.subjectDates=next.dates;b.studyLimits=next.limits;b.dailyMinutes=next.daily}) else{return "未能保存，原安排仍保留。"}
        defaults.set(next.view,forKey:key)
        lastCalendarEdit=undo ? nil:PhoneCalendarEdit(owner:owner,day:day,before:initial,after:next,changedDaily:c["daily"] != nil)
        return reply
    }
}
