import SwiftUI
import UniformTypeIdentifiers

struct AnkiFile:FileDocument{
    static var readableContentTypes:[UTType]{[.plainText]}
    let text:String
    init(_ value:String){text=value}
    init(configuration:ReadConfiguration)throws{text=String(decoding:configuration.file.regularFileContents ?? Data(),as:UTF8.self)}
    func fileWrapper(configuration:WriteConfiguration)throws->FileWrapper{FileWrapper(regularFileWithContents:Data(text.utf8))}
}
struct ReviewHeader:View{
    let rows:[Drill]
    @Environment(\.dynamicTypeSize) var type
    @State private var selected:Drill?
    @State private var showCards=false
    @EnvironmentObject var f:Family
    @State private var export=false
    func entry(_ name:String,_ value:String,_ symbol:String,_ tint:Color)->some View{
        VStack(alignment:.leading,spacing:9){
            HStack{Image(systemName:symbol).font(.title2.weight(.light));Spacer();Image(systemName:"arrow.up.right").font(.footnote)}
            Text(LocalizedStringKey(name)).font(.title3.weight(.medium)).lineLimit(2).minimumScaleFactor(0.86).padding(.top,10)
            Text(value).font(.subheadline).foregroundStyle(Color.muted)
        }.frame(maxWidth:.infinity,alignment:.leading).foregroundStyle(Color.ink).padding(18)
        .background(LinearGradient(colors:[tint,.white.opacity(0.92)],startPoint:.topLeading,endPoint:.bottomTrailing),in:RoundedRectangle(cornerRadius:22))
    }
    var body:some View{
        let cards=f.activeCards
        let used=Set(cards.map(\.topic))
        let pending=f.topics.filter{f.book.completed[$0.id] != nil && !used.contains($0.id) && !$0.pageOnly}
        TimelineView(.periodic(from:.now,by:15)){clock in
            let count=cards.filter{$0.due<=clock.date}.count
            let layout=type.isAccessibilitySize ? AnyLayout(VStackLayout(spacing:12)):AnyLayout(HStackLayout(spacing:12))
            layout{
                Button{if let d=rows.first{selected=d}else{f.connect=true}}label:{
                    entry("错题重练",rows.isEmpty ? ui("暂无待练"):ui("%lld 道待练",rows.count),"pencil.and.outline",Color(red:0.97,green:0.89,blue:0.78))
                }.disabled(rows.isEmpty)
                Button{if count>0{f.reviewing=true}else{showCards.toggle()}}label:{
                    entry("课后闪卡",cards.isEmpty ? ui("查看制卡方式"):ui("%lld 张到期",count),"rectangle.stack",Color(red:0.81,green:0.89,blue:1))
                }
            }.buttonStyle(.plain)
            .sheet(item:$selected){d in NavigationStack{Practice(drill:d).toolbar{Button("关闭"){selected=nil}}}}
            if showCards{
                if let next=cards.map(\.due).min(){Text(ui("下次复习")+"  "+next.formatted(.dateTime.month().day().hour().minute())).font(.subheadline)}
                else{Text("在讲义末尾点「学完这节」，就能根据本节和错题出卡。").font(.subheadline);Button("去讲义"){f.tab=3}}
            }
        }
        HStack{
            NavigationLink("制卡设置"){CardSettings()}
            Spacer()
            if !cards.isEmpty{Button("导出到 Anki"){export=true}}
        }.font(.subheadline).frame(minHeight:40)
        .fileExporter(isPresented:$export,document:export ? AnkiFile(RecallBook(cards:cards).anki):nil,contentType:.plainText,defaultFilename:"Lumo 闪卡.txt"){r in
            if case .failure(let e)=r{f.error=e.localizedDescription}
        }
        if !pending.isEmpty{
            DisclosureGroup("还没有制卡 · \(pending.count) 节"){
                ForEach(pending){t in
                    VStack(alignment:.leading,spacing:3){Text(t.title);FinishReading(topic:t)}.frame(maxWidth:.infinity,alignment:.leading).padding(.vertical,8)
                }
            }.font(.subheadline)
        }
    }
}
struct FlashSession:View{
    @EnvironmentObject var f:Family
    @Environment(\.dismiss) var dismiss
    @Environment(\.accessibilityReduceMotion) var reduced
    @State private var shown:UUID?
    @State private var undo:RecallCard?
    var body:some View{
        NavigationStack{
            TimelineView(.periodic(from:.now,by:15)){clock in
                let now=max(clock.date,Date())
                let cards=f.activeCards.filter{$0.due<=now}.sorted{$0.due<$1.due}
                ScrollView{
                    if let c=cards.first{
                        VStack(alignment:.leading,spacing:24){
                            HStack{Text("剩余 \(cards.count) 张");Spacer();Text("AI 制卡")}.font(.subheadline).foregroundStyle(Color.muted)
                            Text(c.front).font(.title2.weight(.medium)).lineSpacing(6)
                            if shown==c.id{
                                Divider()
                                Text(c.back).font(.title3).lineSpacing(7)
                                DisclosureGroup("查看原文"){Text(c.quote).font(.body).padding(.vertical,8).textSelection(.enabled)}
                                Text("刚才想起来了吗？").foregroundStyle(Color.muted).font(.footnote)
                                let layout=AnyLayout(HStackLayout(spacing:6))
                                layout{
                                    ForEach(RecallGrade.allCases,id:\.self){grade in
                                        Button{
                                            guard shown==c.id,let i=f.book.cards.firstIndex(where:{$0.id==c.id}) else{return}
                                            if f.changeBook({$0.cards[i]=c.rated(grade,at:.now)}){undo=c;shown=nil}
                                        }label:{
                                            VStack(spacing:6){Text(LocalizedStringKey(grade.rawValue)).font(.callout);Text(c.interval(grade,at:now)).font(.caption)}
                                                .frame(maxWidth:.infinity,minHeight:66).background(Color.luma.opacity(0.08),in:RoundedRectangle(cornerRadius:15))
                                        }.accessibilityLabel(grade.rawValue+"，"+c.interval(grade,at:now)+"后")
                                    }
                                }
                            }else{
                                Button{shown=c.id}label:{Text("显示答案").frame(maxWidth:.infinity,minHeight:38)}.buttonStyle(.borderedProminent).buttonBorderShape(.capsule)
                            }
                            if let topic=f.topics.first(where:{$0.id==c.topic}){
                                Button{dismiss();f.read(topic)}label:{Label(topic.title,systemImage:"book")}.font(.footnote).multilineTextAlignment(.leading)
                            }
                        }.padding(24).background(.white,in:RoundedRectangle(cornerRadius:28)).padding(16).id(c.id)
                            .transition(.opacity).animation(reduced ? nil:.easeOut(duration:0.2),value:shown)
                    }else{
                        Buddy().frame(height:140).padding(.top,80)
                        Text("这轮复习完成了").font(.title2)
                        if let next=f.activeCards.map(\.due).min(){Text(ui("下次复习")+"  "+next.formatted(.dateTime.month().day().hour().minute())).font(.subheadline).foregroundStyle(Color.muted).padding(.top,8)}
                    }
                }.background(Sky())
            }.navigationTitle("课后闪卡").navigationBarTitleDisplayMode(.inline)
            .toolbar{
                ToolbarItem(placement:.cancellationAction){Button("结束"){dismiss()}}
                ToolbarItem(placement:.confirmationAction){Button("撤回"){
                    if let c=undo,let i=f.book.cards.firstIndex(where:{$0.id==c.id}),f.changeBook({$0.cards[i]=c}){shown=c.id;undo=nil}
                }.disabled(undo==nil)}
            }
        }
    }
}

