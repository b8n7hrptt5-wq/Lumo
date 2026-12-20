import Foundation

// Build the unmodified, Foundation-only archive type without SwiftUI.
// { echo 'import Foundation'; sed -n '/^struct ReportArchive:Codable {/,/^}/p' Family/App/ReportPage.swift; } > .build/qa/ReportArchive.swift
// swiftc Family/App/{Report,Briefing,Classroom}.swift .build/qa/ReportArchive.swift Tests/CheckDigestArchive.swift -o .build/qa/digest-archive
@main struct CheckDigestArchive {
    static func main() throws {
        let df=DateFormatter()
        df.locale=Locale(identifier:"en_US_POSIX")
        df.timeZone=TimeZone(secondsFromGMT:0)
        df.dateFormat="yyyy-MM-dd"
        let ms=1_798_243_200_000
        let original:[String:Any]=["topic":"A","stem":"已核对题","options":["甲","乙"],"verified":true,"source":"示例","key":1]
        var unknown=original
        unknown["verified"]=false
        let written:[String:Any]=["topic":"B","stem":"书面题","options":[]]
        let exam:[String:Any]=[
            "status":"done","finished":ms,"items":[original,original,unknown,written,original,original],
            "answers":[0,1,0,"文字作答",1,NSNull()],"issues":[4],"flags":[0],"prior":"prior"
        ]
        var paused=exam
        paused["status"]="paused"
        let issue:[String:Any]=["time":ms,"topic":"A","text":"原题哪里不懂","done":false]
        let data=try JSONSerialization.data(withJSONObject:["attempts":[exam,paused],"doubts":[issue]])
        let facts=ReportArchive.roomFacts(String(decoding:data,as:UTF8.self),day:df)
        precondition(facts.count==7)
        precondition(facts[0].fact.contains("原题哪里不懂"))
        precondition(facts[1].fact.contains("没把握") && facts[1].fact.contains("答错") && facts[1].fact.contains("乙"))
        precondition(facts[2].fact.contains("重练") && facts[2].fact.contains("答对"))
        precondition(facts[3].fact.contains("未判分"))
        precondition(facts[4].topic=="B" && facts[4].fact.contains("文字作答") && facts[4].fact.contains("未判分"))
        precondition(facts[5].fact.contains("待核") && !facts[5].fact.contains("答对"))
        precondition(facts[6].fact.contains("未作答") && !facts[6].fact.contains("答错"))
        precondition(ReportArchive.roomFacts("not json",day:df).isEmpty)
        var ledger=ReportArchive()
        precondition(ledger.consent==nil && ledger.claims.isEmpty)
        ledger.consent="local-fixture";ledger.claims["A"]=facts[0].date
        let copy=try JSONDecoder().decode(ReportArchive.self,from:JSONEncoder().encode(ledger))
        precondition(copy.consent==ledger.consent && copy.claims==ledger.claims)
        precondition(ReportArchive.key(.week,"2026-12-31")==ReportArchive.key(.week,"2027-01-01"))
        precondition(ReportArchive.key(.month,"2026-12-31") != ReportArchive.key(.month,"2027-01-01"))
        print("PASS evidence handling, pending exams, default consent, archive roundtrip and period keys")
    }
}
