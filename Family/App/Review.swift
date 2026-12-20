import SwiftUI
import UniformTypeIdentifiers

struct AnkiFile:FileDocument{
    static var readableContentTypes:[UTType]{[.plainText]}
    let text:String
    init(_ value:String){text=value}
    init(configuration:ReadConfiguration)throws{text=String(decoding:configuration.file.regularFileContents ?? Data(),as:UTF8.self)}
    func fileWrapper(configuration:WriteConfiguration)throws->FileWrapper{FileWrapper(regularFileWithContents:Data(text.utf8))}
}
private final class DeckShare:Identifiable {
    let id=UUID()
    let url:URL
    init(_ data:Data)throws{
        let dir=FileManager.default.temporaryDirectory.appendingPathComponent(id.uuidString)
        url=dir.appendingPathComponent("Lumo.apkg")
        try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:false)
        try data.write(to:url,options:[.atomic,.completeFileProtection])
    }
    deinit{try? FileManager.default.removeItem(at:url.deletingLastPathComponent())}
}
private struct DeckActivity:UIViewControllerRepresentable {
    let file:DeckShare
    func makeUIViewController(context:Context)->UIActivityViewController{
        let share=UIActivityViewController(activityItems:[file.url],applicationActivities:nil)
        share.completionWithItemsHandler={ [file] _,_,_,_ in _=file.url }
        return share
    }
    func updateUIViewController(_ controller:UIActivityViewController,context:Context){}
}
struct ReviewHeader:View{
    @Environment(\.accessibilityReduceMotion) private var reduce
    @Environment(\.dynamicTypeSize) var type
    @State private var showCards=false
    @EnvironmentObject var f:Family
    @State private var export=false
    @State private var cloze=false
    @State private var creating=false
    @State private var package:DeckShare?
    @State private var includePhotos=false
    @State private var shareError=""

    private func prepare(_ cards:[RecallCard]){
        guard !creating,!cards.isEmpty else{return}
        let owner=f.workspaceID
        creating=true
        Task{
            defer{creating=false}
            do{
                let data=try await Task.detached(priority:.userInitiated){
                    try AnkiPackage.make(cards){LocalPocket.load(Data.self,"mask-"+$0.uuidString)}
                }.value
                guard owner==f.workspaceID else{return}
                package=try DeckShare(data)
            }catch AnkiPackage.Issue.missingPhoto{shareError="有一张图片卡缺少原图。请先检查图片卡，或只导出文字卡。"}
            catch AnkiPackage.Issue.tooLarge{shareError="牌组太大，请只导出文字卡。"}
            catch{shareError="无法制作 Anki 牌组，请检查剩余空间后再试。"}
        }
    }
    func entry(_ name:String,_ value:String,_ symbol:String,_ tint:Color)->some View{
        VStack(alignment:.leading,spacing:9){
            HStack{
                Image(systemName:symbol).font(.title3.weight(.medium)).foregroundStyle(Color.ink)
                    .frame(width:40,height:40).background(tint.opacity(0.62),in:Circle())
                Spacer()
                Image(systemName:"chevron.right").font(.footnote.weight(.medium)).foregroundStyle(Color.muted)
            }
            Text(LocalizedStringKey(name)).font(.title3.weight(.medium)).lineLimit(2).minimumScaleFactor(0.86).padding(.top,10)
            Text(value).font(.subheadline).foregroundStyle(Color.muted)
        }.frame(maxWidth:.infinity,alignment:.leading).foregroundStyle(Color.ink).padding(18)
        .background(.white.opacity(0.96),in:RoundedRectangle(cornerRadius:22,style:.continuous))
        .shadow(color:Color.ink.opacity(0.035),radius:12,y:5)
    }
    var body:some View{
        let cards=f.activeCards
        let used=Set(cards.filter{$0.kind != .image}.map(\.topic))
        let pending=f.topics.filter{f.book.completed[$0.id] != nil && !used.contains($0.id) && !f.writing.contains($0.id) && !$0.pageOnly}
        TimelineView(.periodic(from:.now,by:15)){clock in
            let count=cards.filter{$0.due<=clock.date}.count
            Button{if count>0{f.reviewing=true}else{withAnimation(reduce ? nil:.smooth(duration:0.25)){showCards.toggle()}}}label:{
                entry(count>0 ? "开始复习":"课后闪卡",cards.isEmpty ? ui("查看制卡方式"):ui("%lld 张到期",count),"rectangle.stack",Color(red:0.81,green:0.89,blue:1))
            }.buttonStyle(.plain)
            if showCards{
                if let next=cards.map(\.due).min(){Text(ui("下次复习")+"  "+next.formatted(.dateTime.month().day().hour().minute())).font(.subheadline)}
                else{Text("读到最后一节，点底部的「完成本章」，就可以按整章制卡。").font(.subheadline);Button("去讲义"){f.tab=3}}
            }
        }
        HStack{
            NavigationLink{CardSettings()}label:{Label("制卡设置",systemImage:"slider.horizontal.3").frame(minHeight:44)}
            Spacer()
            if !cards.isEmpty{
                if creating{ProgressView()}
                Button("导出到 Anki"){
                    if cards.contains(where:{$0.kind == .image}){includePhotos=true}
                    else{prepare(cards)}
                }.disabled(creating)
            }
            if cards.contains(where:{$0.kind != .image}){
                Menu{
                    Button("全部文字卡 · 正反面"){cloze=false;export=true}
                    if !RecallBook(cards:cards).clozeRows.isEmpty{
                        Button("挖空卡 · Cloze"){cloze=true;export=true}
                    }
                    if cards.contains(where:{$0.kind == .image}){Text("文字导出不含图片")}
                }label:{Image(systemName:"ellipsis.circle").frame(width:44,height:44)}.accessibilityLabel("导出文本")
            }
        }.font(.subheadline).frame(minHeight:40)
        .confirmationDialog("将图片卡的原图一起导出？",isPresented:$includePhotos,titleVisibility:.visible){
            Button("包含原图"){prepare(cards)}
            if cards.contains(where:{$0.kind != .image}){Button("只导出文字卡"){prepare(cards.filter{$0.kind != .image})}}
            Button("取消",role:.cancel){}
        }
        .sheet(item:$package){file in DeckActivity(file:file)}
        .alert(Text(ui(shareError)),isPresented:Binding(get:{!shareError.isEmpty},set:{if !$0{shareError=""}})){Button("好"){}}

        .fileExporter(isPresented:$export,document:export ? AnkiFile(cloze ? RecallBook(cards:cards).clozeAnki:RecallBook(cards:cards).anki):nil,contentType:.plainText,defaultFilename:cloze ? "Lumo Cloze.txt":"Lumo 闪卡.txt"){r in
            if case .failure(let e)=r{f.error=e.localizedDescription}
        }
        if !pending.isEmpty{
            DisclosureGroup("还没有制卡 · \(pending.count) 节"){
                ForEach(pending){t in
                    Button{f.read(f.topics.last{$0.sameChapter(as:t)} ?? t)}label:{
                        VStack(alignment:.leading){Text(t.title);Text(f.cardIssues[t.id] ?? t.unit).font(.caption).foregroundStyle(.secondary)}
                    }.frame(minHeight:44)
                }
            }.font(.subheadline)
        }
    }
}
struct FlashSession:View{
    @EnvironmentObject var f:Family
    @Environment(\.dismiss) var dismiss
    @Environment(\.accessibilityReduceMotion) var reduced
    @Environment(\.dynamicTypeSize) private var type
    @State private var shown:UUID?
    @State private var undo:RecallCard?
    @State private var deleting:RecallCard?
    var body:some View{
        NavigationStack{
            TimelineView(.periodic(from:.now,by:15)){clock in
                let now=max(clock.date,Date())
                let cards=f.activeCards.filter{$0.due<=now}.sorted{$0.due<$1.due}
                ScrollView{
                    if let c=cards.first{
                        VStack(alignment:.leading,spacing:24){
                            HStack{Text("剩余 \(cards.count) 张");Spacer();Text(ui(c.kind.label))}.font(.subheadline).foregroundStyle(Color.muted)
                            CardExercise(card:c,shown:shown==c.id){
                                withAnimation(reduced ? nil:.smooth(duration:0.28)){shown=c.id}
                            }.frame(maxWidth:.infinity,minHeight:180,alignment:.leading)
                            if shown==c.id{
                                if !c.quote.isEmpty{DisclosureGroup("查看原文"){Text(c.quote).font(.body).padding(.vertical,8).textSelection(.enabled)}}
                                Text("刚才想起来了吗？").foregroundStyle(Color.muted).font(.footnote)
                                let layout=type.isAccessibilitySize ? AnyLayout(VStackLayout(spacing:6)):AnyLayout(HStackLayout(spacing:6))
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
                            }
                            Button(c.kind == .image ? "删除图片卡":"删除这张卡",role:.destructive){deleting=c}.font(.footnote)
                            if let topic=f.topics.first(where:{$0.id==c.topic}){
                                Button{dismiss();f.read(topic)}label:{Label(topic.title,systemImage:"book")}.font(.footnote).multilineTextAlignment(.leading)
                            }
                        }.padding(24).background(.white,in:RoundedRectangle(cornerRadius:26,style:.continuous))
                            .shadow(color:Color.ink.opacity(0.04),radius:15,y:6).padding(16).id(c.id)
                            .transition(reduced ? .identity:.asymmetric(insertion:.opacity.combined(with:.offset(x:20)),removal:.opacity.combined(with:.offset(x:-24))))
                    }else{
                        Buddy().frame(height:140).padding(.top,80)
                        Text("这轮复习完成了").font(.title2)
                        if let next=f.activeCards.map(\.due).min(){Text(ui("下次复习")+"  "+next.formatted(.dateTime.month().day().hour().minute())).font(.subheadline).foregroundStyle(Color.muted).padding(.top,8)}
                    }
                }.background(Sky()).animation(reduced ? nil:.smooth(duration:0.28),value:cards.first?.id)
            }.navigationTitle("课后闪卡").navigationBarTitleDisplayMode(.inline)
            .alert(deleting?.kind == .image ? "删除这张卡和本机图片？":"仅删除这张卡？原文和作答会保留。",isPresented:Binding(get:{deleting != nil},set:{if !$0{deleting=nil}}),presenting:deleting){c in
                Button("删除",role:.destructive){
                    if f.changeBook({$0.cards.removeAll{$0.id==c.id}}){
                        if c.kind == .image{do{try LocalPocket.clear("mask-"+c.id.uuidString)}catch{f.error="无法移除本机图片"}}
                        shown=nil;undo=nil
                    }
                }
                Button("取消",role:.cancel){}
            }
            .toolbar{
                ToolbarItem(placement:.cancellationAction){Button("结束"){dismiss()}}
                ToolbarItem(placement:.confirmationAction){Button("撤回"){
                    if let c=undo,let i=f.book.cards.firstIndex(where:{$0.id==c.id}),f.changeBook({$0.cards[i]=c}){shown=c.id;undo=nil}
                }.disabled(undo==nil)}
            }
        }
    }
}

