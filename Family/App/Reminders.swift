import SwiftUI
import UserNotifications
import WidgetKit

extension Family {
    var tile:DailyTile{
        let required=student?.tasks.filter{!$0.optional} ?? [],pending=required.filter{!$0.done}
        var tile=DailyTile(day:student?.date ?? "",total:required.count,left:pending.count,minutes:pending.reduce(0){$0+$1.minutes},streak:student?.streak ?? 0,look:wearing,next:pending.first.map{$0.kind=="review" ? "复习":"阅读"} ?? "")
        guard bookOwner==workspaceID else{return .blank}
        let today=DailyTile.key(.now)
        let event=student?.exams?.first{$0.date>=today}
        if let exam=book.exam{tile.exam=exam}
        else if let event{
            let fmt=DateFormatter();fmt.locale=Locale(identifier:"en_US_POSIX");fmt.dateFormat="yyyy-MM-dd"
            tile.exam=fmt.date(from:event.date);tile.subject=event.subject
        }
        let all=topics
        tile.completed=all.filter{book.completed[$0.id] != nil || $0.macDone==true}.count
        tile.lessons=all.count
        tile.resume=currentTopic.map{String($0.title.prefix(48))}
        let cards=activeCards
        tile.deckSize=cards.count
        tile.reviews=cards.map(\.due).sorted()
        return tile
    }
}
final class NoticeRouter:NSObject,UNUserNotificationCenterDelegate {
    static let shared=NoticeRouter()
    var open:((String)->Void)?
    func userNotificationCenter(_ center:UNUserNotificationCenter,willPresent notification:UNNotification,withCompletionHandler completionHandler:@escaping (UNNotificationPresentationOptions)->Void){completionHandler([.banner,.sound])}
    func userNotificationCenter(_ center:UNUserNotificationCenter,didReceive response:UNNotificationResponse,withCompletionHandler completionHandler:@escaping ()->Void){
        let id=response.notification.request.identifier
        DispatchQueue.main.async{self.open?(id);completionHandler()}
    }
}
@MainActor enum Notices{
    static let center=UNUserNotificationCenter.current()
    static func reschedule()async throws{
        let defaults=UserDefaults.standard
        for (name,title,message,minute) in [("study","准备好开始了吗？","打开 Lumo，看看今天先学哪一节。",1140),("review","留几分钟回想一下","试着合上书，讲一讲今天记住的一个知识点。",1230)]{
            let id="luma."+name
            center.removePendingNotificationRequests(withIdentifiers:[id])
            if !defaults.bool(forKey:id){continue}
            let m=defaults.object(forKey:id+".minutes") as? Int ?? minute
            let content=UNMutableNotificationContent()
            content.title=title;content.body=message;content.sound = .default
            let trigger=UNCalendarNotificationTrigger(dateMatching:DateComponents(hour:m/60,minute:m%60),repeats:true)
            try await center.add(UNNotificationRequest(identifier:id,content:content,trigger:trigger))
        }
    }
    static func reading(_ active:Bool){
        let id="luma.rest"
        center.removePendingNotificationRequests(withIdentifiers:[id])
        guard active,UserDefaults.standard.bool(forKey:id) else{return}
        let duration=UserDefaults.standard.object(forKey:"luma.interval") as? Int ?? 25
        let content=UNMutableNotificationContent()
        content.title="放松一下";content.body="读了好一会儿了。站起来走走，再接着看吧。";content.sound = .default
        center.add(UNNotificationRequest(identifier:id,content:content,trigger:UNTimeIntervalNotificationTrigger(timeInterval:Double(max(1,duration))*60,repeats:false)),withCompletionHandler:nil)
    }
}
struct CompanionUpdates:ViewModifier {
    @EnvironmentObject var f:Family
    func body(content:Content)->some View{
        content.onChange(of:f.tile,initial:true){_,tile in
            guard !f.demo,f.bookOwner==f.workspaceID else{return}
            let router=NoticeRouter.shared
            router.open={ [weak model=f] name in
                guard let f=model,name != "luma.rest" else{return}
                f.tab=name=="luma.review" ? 4:0
            }
            Notices.center.delegate=router
            if DailyTile.load() != tile,tile.write(){WidgetCenter.shared.reloadAllTimelines()}
        }.onOpenURL{url in
            guard url.scheme=="lumapocket" else{return}
            switch url.host{
            case "daily": f.period = .day;f.select(6);f.tab=1
            case "today": f.tab=0
            case "exam": f.tab=0;f.examSheet=true
            case "review": f.tab=4;f.reviewing=f.activeCards.contains{$0.due<=Date()}
            case "resume": if let t=f.currentTopic{f.read(t)}else{f.tab=3}
            case "progress": f.readingPath=[];f.tab=3
            case "closet": f.dress=true
            default:break
            }
        }
    }
}
struct RemindersPage:View{
    @AppStorage("luma.study") private var study=false
    @AppStorage("luma.review") private var review=false
    @AppStorage("luma.rest") private var rest=false
    @AppStorage("luma.interval") private var interval=25
    @AppStorage("luma.study.minutes") private var start=1140
    @AppStorage("luma.review.minutes") private var end=1230
    @State private var denied=false
    @State private var issue=""
    @State private var updating=false
    @Environment(\.scenePhase) private var phase
    @Environment(\.openURL) private var open
    func permission(_ binding:Binding<Bool>)->Binding<Bool>{
        Binding(get:{binding.wrappedValue},set:{on in
            Task{@MainActor in
                updating=true;defer{updating=false}
                if on{
                    do{let allowed=try await Notices.center.requestAuthorization(options:[.alert,.sound]);denied = !allowed;if !allowed{return}}
                    catch{issue="无法获取通知权限，请检查系统设置。";return}
                }
                binding.wrappedValue=on
                if !rest{Notices.reading(false)}
                await schedule()
            }
        })
    }
    func schedule()async{
        do{try await Notices.reschedule();issue=""}catch{issue="未能保存提醒，请重新设置。"}
    }
    func clock(_ value:Binding<Int>)->Binding<Date>{
        Binding(get:{let m=value.wrappedValue;return Calendar.current.date(bySettingHour:m/60,minute:m%60,second:0,of:Date()) ?? Date()},set:{d in
            value.wrappedValue=Calendar.current.component(.hour,from:d)*60+Calendar.current.component(.minute,from:d)
            Task{await schedule()}
        })
    }
    var body:some View{
        Form{
            if denied{
                Section{Text("系统通知已关闭。打开通知后，回来选择提醒。")
                    Button("打开系统设置"){open(URL(string:UIApplication.openSettingsURLString)!)}}
            }
            if !issue.isEmpty{Text(issue)}
            Section{
                Toggle("开始学习",isOn:permission($study))
                if study{DatePicker("学习时间",selection:clock($start),displayedComponents:.hourAndMinute)}
                Toggle("晚间复习",isOn:permission($review))
                if review{DatePicker("复习时间",selection:clock($end),displayedComponents:.hourAndMinute)}
            }header:{Text("每天提醒")}footer:{Text("按手机当地时间每天提醒，完成当天计划后仍会提醒。通知不显示课程内容。")}.disabled(updating)
            Section{
                Toggle("阅读休息",isOn:permission($rest))
                if rest{Stepper("阅读 \(interval) 分钟后",value:$interval,in:5...90,step:5)}
            }footer:{Text("进入讲义后提醒一次，离开阅读页或切到后台即取消。")}.disabled(updating)
            Section("桌面小组件"){
                Text("长按主屏幕空白处，点「编辑」再选「添加小组件」，搜索 Lumo。选今天、倒计时、进度、闪卡、续读或装扮。")
                Text("锁屏长按后点「自定义」，在日期或时间下方添加。续读会显示小节名，其他人可能看到。").font(.footnote).foregroundStyle(.secondary)
            }
        }.navigationTitle("提醒与小组件").navigationBarTitleDisplayMode(.inline)
        .task(id:phase){if phase == .active{denied=await Notices.center.notificationSettings().authorizationStatus == .denied}}
    }
}
struct ReadingReminder:ViewModifier {
    @Environment(\.scenePhase) var phase
    func body(content:Content)->some View{
        content.onChange(of:phase,initial:true){_,v in Notices.reading(v == .active)}.onDisappear{Notices.reading(false)}
    }
}
