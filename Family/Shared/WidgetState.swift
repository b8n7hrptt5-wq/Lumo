import Foundation
import Security

struct DailyTile:Codable,Equatable {
    var day:String
    var total:Int
    var left:Int
    var minutes:Int
    var streak:Int
    var look:String
    var next:String
    var exam:Date?
    var subject:String?
    var completed:Int?
    var lessons:Int?
    var resume:String?
    var reviews:[Date]?
    var deckSize:Int?
    func remaining(_ now:Date)->Int?{
        let cal=Calendar.current
        return exam.flatMap{cal.dateComponents([.day],from:cal.startOfDay(for:now),to:cal.startOfDay(for:$0)).day}
    }
    func examLabel(_ now:Date)->String{
        guard let d=remaining(now) else{return "设置考试日"}
        return d<0 ? "考试已过":d==0 ? "今天考试":"还有 \(d) 天"
    }
    func due(_ now:Date)->Int{reviews?.filter{$0<=now}.count ?? 0}
    static let blank=DailyTile(day:"",total:0,left:0,minutes:0,streak:0,look:"日常",next:"")
    static func key(_ date:Date)->String{
        let f=DateFormatter();f.locale=Locale(identifier:"en_US_POSIX");f.calendar=Calendar(identifier:.gregorian);f.dateFormat="yyyy-MM-dd"
        return f.string(from:date)
    }
    func title(at date:Date)->String{
        if day.isEmpty{return "打开 Lumo"}
        if day != Self.key(date){return "刷新今日计划"}
        if total==0{return "自由阅读"}
        return left==0 ? "今日已完成":"还有 \(left) 项"
    }
    private static var query:[String:Any]?{
        guard let group=Bundle.main.object(forInfoDictionaryKey:"LumaDataGroup") as? String,!group.isEmpty else{return nil}
        return [kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:"Luma.Today.v1",kSecAttrAccount as String:"snapshot",kSecAttrAccessGroup as String:group]
    }
    static func load()->Self?{
        guard var q=query else{return nil}
        q[kSecReturnData as String]=true
        var result:CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary,&result)==errSecSuccess,let d=result as? Data else{return nil}
        return try? JSONDecoder().decode(Self.self,from:d)
    }
    func write()->Bool{
        guard let q=Self.query,let bytes=try? JSONEncoder().encode(self) else{return false}
        let patch=[kSecValueData as String:bytes,kSecAttrAccessible as String:kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly] as [String:Any]
        let status=SecItemUpdate(q as CFDictionary,patch as CFDictionary)
        if status==errSecItemNotFound{return SecItemAdd(q.merging(patch){$1} as CFDictionary,nil)==errSecSuccess}
        return status==errSecSuccess
    }
}
