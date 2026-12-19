import Foundation

enum RecallGrade:String,CaseIterable {
    case again="重来", hard="困难", good="良好", easy="简单"
}
struct RecallCard:Codable,Identifiable,Equatable {
    var id=UUID()
    let topic,front,back,quote:String
    var due=Date()
    var days=0,step=0,ease=2.5,reviews=0,lapses=0
    // Learning steps followed by an ease-based schedule. Intervals use local calendar days.
    func rated(_ grade:RecallGrade,at now:Date,calendar:Calendar = .current)->Self{
        var c=self
        c.reviews+=1
        var minutes=0
        switch grade {
        case .again:
            if days>0{c.lapses+=1;c.ease=max(1.3,ease-0.2)}
            c.days=0;c.step=0;minutes=1
        case .hard:
            if days==0{minutes=step==0 ? 6:10}
            else{c.days=max(days+1,Int((Double(days)*1.2).rounded()));c.ease=max(1.3,ease-0.15)}
        case .good:
            if days==0 && step==0{minutes=10;c.step=1}
            else{c.days=days==0 ? 1:max(days+1,Int((Double(days)*ease).rounded()))}
        case .easy:
            c.days=days==0 ? 4:max(days+2,Int((Double(days)*ease*1.3).rounded()))
            c.ease=min(3,ease+0.15)
        }
        c.days=min(3650,c.days)
        c.due=minutes>0 ? now.addingTimeInterval(Double(minutes*60)) : (calendar.date(byAdding:.day,value:c.days,to:now) ?? now.addingTimeInterval(86400))
        return c
    }
    func interval(_ grade:RecallGrade,at now:Date)->String{
        let c=rated(grade,at:now)
        return c.days>0 ? "\(c.days) 天":"\(Int(c.due.timeIntervalSince(now)/60)) 分"
    }
}
struct RecallBook:Codable,Equatable{
    struct Attempt:Codable,Equatable {
        let date:Date
        let drill:String
        let right:Bool
    }
    var attempts:[Attempt]?
    var exam:Date?
    var completed=[String:Date]()
    var cards=[RecallCard]()
    var automatic:Bool?
    func due(_ now:Date)->[RecallCard]{
        cards.filter{$0.due<=now}.sorted{ $0.due<$1.due }
    }
    var anki:String{
        func field(_ s:String)->String{
            let line=s.components(separatedBy:.whitespacesAndNewlines).filter{!$0.isEmpty}.joined(separator:" ")
            return "\""+line.replacingOccurrences(of:"\"",with:"\"\"")+"\""
        }
        return "#separator:Tab\n#html:false\n#columns:Front\tBack\n"+cards.map{field($0.front)+"\t"+field($0.back)}.joined(separator:"\n")+"\n"
    }
    struct Pair:Decodable {let question,answer,quote:String}
    static func parse(_ reply:String,topic:String,source:String,now:Date = Date()) throws->[RecallCard]{
        struct Output:Decodable{let cards:[Pair]}
        let clean=reply.trimmingCharacters(in:.whitespacesAndNewlines)
        let json=clean.hasPrefix("```json") && clean.hasSuffix("```") ? String(clean.dropFirst(7).dropLast(3)):clean
        let output=try JSONDecoder().decode(Output.self,from:Data(json.utf8))
        var cards=[RecallCard]()
        for p in output.cards.prefix(3){
            let a=p.answer.trimmingCharacters(in:.whitespacesAndNewlines),q=p.question.trimmingCharacters(in:.whitespacesAndNewlines),proof=p.quote.trimmingCharacters(in:.whitespacesAndNewlines)
            guard (5...70).contains(q.count),(1...90).contains(a.count),(4...110).contains(proof.count),
                  q.hasSuffix("？") || q.hasSuffix("?"),!q.contains(a),!source.contains(q),source.contains(proof),
                  !source.components(separatedBy:"\n").contains(where:{$0.count>28 && a.contains($0)}),
                  !cards.contains(where:{$0.front==q || $0.back==a}) else{continue}
            cards.append(RecallCard(topic:topic,front:q,back:a,quote:proof,due:now))
        }
        guard !cards.isEmpty else{throw CocoaError(.fileReadCorruptFile)}
        return cards
    }
}

