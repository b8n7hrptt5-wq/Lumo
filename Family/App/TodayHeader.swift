import SwiftUI

struct ReadingPaper:View{
    @Environment(\.colorSchemeContrast) var contrast
    var body:some View{
        Canvas{c,size in
            guard contrast != .increased else{return}
            var dots=Path()
            for y in stride(from:10.0,to:size.height,by:20){
                for x in stride(from:10.0,to:size.width,by:20){
                    dots.addEllipse(in:CGRect(x:x,y:y,width:1.7,height:1.7))
                }
            }
            c.fill(dots,with:.color(Color(red:0.73,green:0.79,blue:0.88).opacity(0.47)))
        }.background(Color(uiColor:.systemBackground)).ignoresSafeArea().allowsHitTesting(false).accessibilityHidden(true)
    }
}
struct TodayHeader:View{
    @Environment(\.locale) private var locale
    let greeting:String
    @EnvironmentObject var f:Family
    var body:some View{
        TimelineView(.periodic(from:.now,by:60)){clock in
            let v=f.tile
            VStack(alignment:.leading,spacing:15){
                HStack(spacing:0){
                    VStack(alignment:.leading,spacing:11){
                        Text(clock.date.formatted(.dateTime.month().day().weekday(.wide).locale(locale))).font(.subheadline).foregroundStyle(Color.muted)
                        Text(LocalizedStringKey(greeting)).font(locale.language.languageCode?.identifier == "en" ? .title.weight(.medium):.largeTitle.weight(.medium)).lineLimit(2).minimumScaleFactor(0.82)
                        Button{f.examSheet=true}label:{
                            Label(v.exam==nil ? ui("设置考试日"):(v.subject ?? ui("考试"))+" · "+((v.remaining(clock.date) ?? 0)>0 ? ui("还有 %lld 天",v.remaining(clock.date) ?? 0):ui(v.examLabel(clock.date))),systemImage:"calendar").font(.subheadline).foregroundStyle(Color.luma).frame(minHeight:40)
                        }
                    }.layoutPriority(1)
                    Spacer()
                    Button{f.dress=true}label:{Buddy().frame(maxWidth:158).frame(height:143)}.accessibilityLabel("查看装扮")
                }
                if let n=v.lessons,n>0 {
                    let k=v.completed ?? 0
                    HStack{
                        Text("学习进度").font(.headline.weight(.medium))
                        Spacer()
                        Text("已学完 \(k) / \(n) 节").foregroundStyle(Color.muted).font(.subheadline.monospacedDigit())
                    }
                    ProgressView(value:Double(k),total:Double(n)).tint(Color.luma).scaleEffect(x:1,y:1.6)
                }
                if v.day==DailyTile.key(clock.date) && v.total>0{
                    Text(v.left==0 ? ui("今天的必做任务已完成"):ui("今日必做已完成 %lld / %lld 项 · 还需约 %lld 分钟",v.total-v.left,v.total,v.minutes)).font(.footnote).foregroundStyle(Color.muted)
                }
            }
        }
    }
}
struct ExamPicker:View{
    @EnvironmentObject var f:Family
    @Environment(\.dismiss) var dismiss
    @State private var date=Date()
    var body:some View{
        NavigationStack{
            Form{
                if let exams=f.student?.exams,!exams.isEmpty{
                    Section("Mac 考试计划"){
                        ForEach(exams.indices,id:\.self){i in LabeledContent(exams[i].subject,value:exams[i].date)}
                    }
                }
                Section{
                    DatePicker("选择日期",selection:$date,displayedComponents:.date).datePickerStyle(.graphical)
                    if f.book.exam != nil{
                        Button("清除本机日期"){if f.changeBook({$0.exam=nil}){dismiss()}}
                    }
                }footer:{Text("本机日期优先显示。清除后使用 Mac 最近的考试日，不会修改课表。")}
            }.navigationTitle("考试倒计时").navigationBarTitleDisplayMode(.inline)
            .onAppear{date=f.tile.exam ?? .now}
            .toolbar{
                ToolbarItem(placement:.cancellationAction){Button("取消"){dismiss()}}
                ToolbarItem(placement:.confirmationAction){Button("保存"){if f.changeBook({$0.exam=date}){dismiss()}}}
            }
        }
    }
}

