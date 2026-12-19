import Foundation

enum ReportPeriod:String,CaseIterable {
    case day="日报",week="周报",month="月报"
    static let isoDay:DateFormatter={
        let df=DateFormatter()
        df.locale=Locale(identifier:"en_US_POSIX");df.timeZone=TimeZone(secondsFromGMT:0)
        df.dateFormat="yyyy-MM-dd"
        return df
    }()
    func key(_ iso:String)->String {
        switch self {
        case .day:return iso
        case .month:return String(iso.prefix(7))
        case .week:
            let df=Self.isoDay
            guard let date=df.date(from:iso) else{return iso}
            var cal=Calendar(identifier:.gregorian);cal.timeZone=df.timeZone
            let delta=(cal.component(.weekday,from:date)+5)%7
            return df.string(from:date.addingTimeInterval(-Double(delta)*86400))
        }
    }
}
struct Briefing {
    struct Thread:Identifiable {
        let id:[String]
        var events:[(String,Lesson)]
        var latest:Lesson{events.last!.1}
        var tested:[(String,Lesson)]{events.filter{$0.1.first+$0.1.recovered+$0.1.retry>0}}
        var focus:Lesson{tested.last?.1 ?? latest}
        var priority:Int{focus.follow ? 0 : focus.recovered>0 ? 1 : focus.correct>0 ? 2 : 3}
        var observation:String{
            let last=focus
            if last.follow {
                if last.retry>0{return "重练时还有 \(last.retry) 道没能独立做对。可以先把第一次需要提示的步骤单独练一遍。"}
                if last.wrong>0{return "有 \(last.wrong) 道题答错或跳过。重做时先标出题目给的条件，再看选项。"}
                return "有 \(last.helped) 道题看过答案或标记了猜测。重做时可以先遮住选项，写出判断依据。"
            }
            if last.recovered>0 {
                if let prior=tested.dropLast().last(where:{$0.1.follow}){
                    return "\(prior.0) 这部分还需要帮助。到 \(tested.last!.0) 的重练，已有 \(last.recovered) 道能自己答对。再换一道不同问法的题，才能看出会不会迁移。"
                }
                return "重练时有 \(last.recovered) 道独立答对。能把练过的题做出来是好迹象，下次可以换个条件再试。"
            }
            if last.correct>0 {
                let days=Set(tested.filter{$0.1.correct>0}.map{$0.0}).count
                return days>1 ? "有 \(days) 天留下了首次独立答对的记录。换一个条件再做，才能判断能否灵活运用。" : "第一次做就独立答对了 \(last.correct) 道。这个结果值得肯定，过几天再试一次，更能看出记住了多少。"
            }
            if events.contains(where:{$0.1.written>0}){return "有书面作答记录，但摘要没有给出每一步的得分。可以对照原题检查关键步骤。"}
            return "这部分有阅读记录，暂时没有可核对的作答。可以先做一道对应的练习。"
        }
    }
    let days:[StudyDay]
    let threads:[Thread]
    let period:ReportPeriod
    init(_ history:[StudyDay],_ period:ReportPeriod,anchor:String){
        self.period=period
        let key=period.key(anchor)
        days=history.filter{period.key($0.date)==key}
        var entries=[[String]:[(String,Lesson)]]()
        for day in days {for l in day.lessons{entries[[l.subject,l.unit,l.title],default:[]].append((day.short,l))}}
        threads=entries.map{Thread(id:$0.key,events:$0.value)}.sorted{
            if $0.priority != $1.priority{return $0.priority<$1.priority}
            if $0.events.last!.0 != $1.events.last!.0{return $0.events.last!.0>$1.events.last!.0}
            return $0.id.lexicographicallyPrecedes($1.id)
        }
    }
    var active:Int{days.filter(\.active).count}
    var headline:String{
        guard let t=threads.first else{return "这段时间还没有可分析的课堂内容。"}
        return "「"+t.focus.title+"」"+t.observation
    }
    var change:String? {
        guard period != .day else{return nil}
        let comparable=threads.filter{Set($0.tested.map{$0.0}).count>1}
        guard let sample=comparable.first(where:{$0.tested.first!.1.follow && !$0.focus.follow}) ?? comparable.first else{
            return active==0 ? nil:"还没有同一知识点在不同日期的作答可以对照。挑一个练过的知识点，隔天换道题再试，下一次就有依据了。"
        }
        let first=sample.tested.first!,last=sample.tested.last!
        func result(_ row:(String,Lesson))->String{
            let x=row.1
            if x.first==0{return row.0+" 重练独立答对 \(x.recovered) 道"}
            return row.0+" 首答做对 \(x.correct)/\(x.first) 道"
        }
        return "「"+sample.focus.title+"」"+result(first)+"，"+result(last)+"。"+(last.1.follow ? "下次先重做没能独立答对的题。":"两次题目可能不同，可以再换一道检验。")
    }
}
