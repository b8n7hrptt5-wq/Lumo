import SwiftUI
import WidgetKit

struct DayEntry:TimelineEntry{let date:Date;let value:DailyTile}
struct PocketProvider:TimelineProvider{
    func placeholder(in context:Context)->DayEntry{
        let now=Date()
        return DayEntry(date:now,value:DailyTile(day:DailyTile.key(now),total:4,left:1,minutes:15,streak:4,look:"纸船船长",next:"复习",exam:Calendar.current.date(byAdding:.day,value:23,to:now),subject:"物理",completed:18,lessons:24,resume:"路程和位移",reviews:[now,now,now],deckSize:12))
    }
    func getSnapshot(in context:Context,completion:@escaping(DayEntry)->Void){
        completion(context.isPreview ? placeholder(in:context):DayEntry(date:.now,value:DailyTile.load() ?? .blank))
    }
    func getTimeline(in context:Context,completion:@escaping(Timeline<DayEntry>)->Void){
        let now=Date(),v=DailyTile.load() ?? .blank
        let tomorrow=Calendar.current.startOfDay(for:Calendar.current.date(byAdding:.day,value:1,to:now)!)
        var dates=[now]
        for due in v.reviews ?? [] where due>now && due<tomorrow && dates.count<48{
            if due.timeIntervalSince(dates.last!)>=300{dates.append(due)}
            else if dates.count==1{dates.append(now.addingTimeInterval(300))}
        }
        dates.append(tomorrow)
        completion(Timeline(entries:Array(Set(dates)).sorted().map{DayEntry(date:$0,value:v)},policy:.after(min(tomorrow,now.addingTimeInterval(3600)))))
    }
}
enum Lens:String,CaseIterable{
    case today="LumaToday",exam="LumaExam",progress="LumaProgress",review="LumaRecall",resume="LumaReading",closet="LumaLook"
    var label:String{
        switch self{case .today:return "今天和 Lumo";case .exam:return "考试倒计时";case .progress:return "学习进度";case .review:return "到期闪卡";case .resume:return "接着读";case .closet:return "Lumo 的衣橱"}
    }
    var icon:String{
        switch self{case .today:return "sun.max";case .exam:return "calendar";case .progress:return "chart.bar";case .review:return "rectangle.stack";case .resume:return "book";case .closet:return "tshirt"}
    }
    var sizes:[WidgetFamily]{
        switch self{
        case .today:return [.systemSmall,.systemMedium,.systemLarge,.accessoryCircular,.accessoryRectangular,.accessoryInline]
        case .exam,.progress,.review:return [.systemSmall,.systemMedium,.accessoryCircular,.accessoryRectangular,.accessoryInline]
        case .resume:return [.systemSmall,.systemMedium,.accessoryRectangular,.accessoryInline]
        case .closet:return [.systemSmall,.systemMedium]
        }
    }
    func text(_ e:DayEntry)->(String,String,String){
        let v=e.value,now=e.date,current=v.day==DailyTile.key(now)
        let count=v.due(now)
        switch self{
        case .today:
            return (v.title(at:now),current && v.total>0 ? v.left==0 ? "查看今日小结":"约 \(v.minutes) 分钟 · "+v.next:"打开今日安排",current && v.total>0 ? "\(v.left)":"–")
        case .exam:
            return (v.examLabel(now),v.exam.map{(v.subject ?? "考试")+" · "+$0.formatted(.dateTime.month().day())} ?? "轻点选择日期",v.remaining(now).map{$0>=0 ? String($0):"–"} ?? "–")
        case .progress:
            let n=v.lessons ?? 0,k=v.completed ?? 0
            return (n>0 ? "\(100*k/n)%":"打开讲义","已学完 \(k) / \(n) 节",n>0 ? "\(100*k/n)%":"–")
        case .review:
            return (count>0 ? "\(count) 张":"暂无到期",v.reviews?.first(where:{$0>now}).map{"下次 "+$0.formatted(.dateTime.month().day().hour().minute())} ?? ((v.deckSize ?? 0)>0 ? "共有 \(v.deckSize ?? 0) 张":"学完一节后制卡"),String(count))
        case .resume:return (v.resume ?? "打开讲义","回到上次的位置","")
        case .closet:return (v.look,current && v.streak>0 ? "连续完成 \(v.streak) 天":"去换装","")
        }
    }
    func url(_ e:DayEntry)->URL?{
        let done=self == .today && e.value.day==DailyTile.key(e.date) && e.value.left==0 && e.value.total>0
        return URL(string:"lumapocket://"+(done ? "daily":String(describing:self)))
    }
}
struct TodayFace:View{
    let entry:DayEntry
    let lens:Lens
    @Environment(\.widgetFamily) private var size
    var body:some View{
        let v=entry.value,info=lens.text(entry)
        Group{
            switch size{
            case .accessoryInline:Label(lens.label+" · "+info.0,systemImage:lens.icon)
            case .accessoryCircular:
                ZStack{AccessoryWidgetBackground();VStack(spacing:1){Image(systemName:lens.icon).font(.caption);Text(info.2).font(.headline).minimumScaleFactor(0.5)}}
                .accessibilityLabel(lens.label+"，"+info.0)
            case .accessoryRectangular:
                VStack(alignment:.leading){Label(lens.label,systemImage:lens.icon).font(.caption);Text(info.0).font(.headline).lineLimit(2)}
            default:
                VStack(alignment:.leading,spacing:10){
                    HStack(spacing:4){
                        VStack(alignment:.leading,spacing:4){
                            Label(lens.label,systemImage:lens.icon).labelStyle(.titleAndIcon).font(.caption.weight(.medium)).foregroundStyle(Color.muted).lineLimit(1).minimumScaleFactor(0.72)
                            if size == .systemSmall && (lens == .today || lens == .closet){CompanionDrawing(outfit:v.look).frame(maxWidth:.infinity)}
                            else{Spacer(minLength:1)}
                            Text(info.0).font(lens == .resume || size == .systemSmall ? .title3.weight(.medium):.title2.weight(.medium)).lineLimit(lens == .resume ? 2:1).minimumScaleFactor(0.6)
                            if lens == .progress || (lens == .today && v.day==DailyTile.key(entry.date) && v.total>0 && size != .systemSmall){
                                ProgressView(value:Double(lens == .progress ? v.completed ?? 0:v.total-v.left),total:Double(max(1,lens == .progress ? v.lessons ?? 0:v.total))).tint(Color.luma)
                            }
                            if size != .systemSmall || (lens != .today && lens != .closet){Text(info.1).font(.caption).foregroundStyle(Color.muted).lineLimit(2).minimumScaleFactor(0.75)}
                        }.frame(maxWidth:.infinity,alignment:.leading)
                        if size != .systemSmall{CompanionDrawing(outfit:v.look,reading:lens != .closet,report:lens == .exam).frame(width:120)}
                    }
                    if size == .systemLarge{
                        ForEach([Lens.exam,.progress,.review,.resume],id:\.self){item in
                            Divider()
                            Link(destination:item.url(entry)!){
                                HStack{Label(item.label,systemImage:item.icon);Spacer();Text(item.text(entry).0).foregroundStyle(Color.muted).lineLimit(1)}
                            }.font(.subheadline)
                        }
                    }
                }.foregroundStyle(Color.ink)
            }
        }.privacySensitive().widgetURL(lens.url(entry))
        .containerBackground(for:.widget){LinearGradient(colors:[Color(red:0.90,green:0.95,blue:1),.white],startPoint:.topLeading,endPoint:.bottomTrailing)}
    }
}
struct PocketWidget:Widget{
    var lens:Lens
    init(){lens = .today}
    init(lens:Lens){self.lens=lens}
    var body:some WidgetConfiguration{
        StaticConfiguration(kind:lens.rawValue,provider:PocketProvider()){TodayFace(entry:$0,lens:lens)}
            .configurationDisplayName(lens.label).description("轻点打开「"+lens.label+"」。").supportedFamilies(lens.sizes)
    }
}
@main struct LumaWidgets:WidgetBundle{
    var body:some Widget{
        PocketWidget(lens:.today)
        PocketWidget(lens:.exam)
        PocketWidget(lens:.progress)
        PocketWidget(lens:.review)
        PocketWidget(lens:.resume)
        PocketWidget(lens:.closet)
    }
}

