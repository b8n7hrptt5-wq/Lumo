import Foundation

// Retain only identifiers. A paused original-paper attempt is never a submitted record.
enum DeletedSubmissions {
    typealias Row=[String:Any]

    private static func apply(_ old:Row, to incoming:inout Row, practice:Bool)throws {
        func ids(_ row:Row)throws->[String] {
            guard let raw=row["erased"] else{return []}
            guard let list=raw as? [String],list.allSatisfy({!$0.isEmpty && $0.utf8.count<=256}) else{throw SnapshotError.damage}
            return list
        }
        let erased=Set(try ids(old)+ids(incoming))
        guard !erased.isEmpty else{return}
        guard let rows=incoming["attempts"] as? [Row] else{throw SnapshotError.damage}
        incoming["erased"]=erased.sorted()
        incoming["attempts"]=rows.filter { row in
            if practice {return !erased.contains(row["id"] as? String ?? "")}
            guard row["status"] as? String=="submitted",let paper=row["paper"] as? String,
                  let started=row["started"] as? NSNumber else{return true}
            let ended=(row["ended"] as? NSNumber)?.stringValue ?? "0"
            let key=row["attemptID"] as? String ?? "\(paper):\(started.stringValue):\(ended)"
            return !erased.contains(key)
        }
    }

    static func protect(_ state:inout Row,existing:Row,local:Bool)throws {
        var exams=state["exams"] as? Row ?? ["attempts":[],"later":[]]
        try apply(existing["exams"] as? Row ?? [:],to:&exams,practice:false)
        if exams["erased"] != nil {state["exams"]=exams}
        let keys=["practiceRoom","fixedStudy","studyDeck","doubts","paperStudy"]
        // Remote snapshots omit private study material. Keep the local copy intact.
        if !local {
            for key in keys {state[key]=existing[key]}
            return
        }
        func room(_ value:Any?)throws->Row {
            if value == nil || value as? String == "" {return ["attempts":[],"links":[],"doubts":[],"sheets":[]]}
            guard let json=value as? String,let obj=try JSONSerialization.jsonObject(with:Data(json.utf8)) as? Row,
                  ["attempts","links","doubts","sheets"].allSatisfy({obj[$0] is [Row]}) else{throw SnapshotError.damage}
            return obj
        }
        let old=try room(existing["practiceRoom"])
        var next=try room(state["practiceRoom"])
        try apply(old,to:&next,practice:true)
        if next["erased"] != nil {
            let text=String(decoding:try JSONSerialization.data(withJSONObject:next,options:[.sortedKeys,.withoutEscapingSlashes]),as:UTF8.self)
            guard text.utf16.count<=4_000_000 else{throw SnapshotError.size}
            state["practiceRoom"]=text
        }
    }
}
