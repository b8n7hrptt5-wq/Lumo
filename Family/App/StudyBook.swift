import SwiftUI
import WebKit
import PDFKit

struct StudyBook:View {
    let list:MemoryList
    let source:[Topic]
    @State private var chapters=[Topic]()
    @State private var progress=""
    @State private var failed=false
    @State private var preview=false
    @State private var practice=false
    @State private var job=0
    @State private var pdf:URL?
    @State private var lab:LessonAttachment?
    @State private var webError=false
    @ScaledMetric private var pointSize:CGFloat=19
    @AppStorage("readerSize") private var size=19.0
    @State private var directory=URL.temporaryDirectory.appendingPathComponent("Lumo-"+UUID().uuidString,isDirectory:true)
    private var safeName:String{
        let title=list.title.components(separatedBy:CharacterSet(charactersIn:"/:\\").union(.newlines)).joined(separator:" ")
        return String(title.prefix(48))+(practice ? "（含默写）":"")+".pdf"
    }
    var body:some View{
        VStack(spacing:0){
            if chapters.isEmpty && !failed {ProgressView("正在整理讲义…").frame(maxHeight:.infinity)}
            else if webError || chapters.isEmpty {
                ContentUnavailableView("无法打开背诵讲义",systemImage:"doc.text",description:Text("请检查原讲义是否仍在当前课程库。"))
            }else{
                if chapters.count != list.topics.count {
                    Text("有 \(list.topics.count-chapters.count) 节原文暂时找不到，恢复后才能导出完整 PDF。").font(.footnote).padding()
                }
                if let n=list.searchMisses,n>0{
                    Text("有 \(n) 节未取得检索摘要，已按讲义编写。").font(.footnote).foregroundStyle(.secondary)
                }
                let missing=chapters.flatMap{$0.recitation ?? []}.flatMap{$0.missing ?? []}
                if !missing.isEmpty {
                    Text("本次可能遗漏 "+missing.prefix(6).joined(separator:"、")).font(.footnote).foregroundStyle(.secondary)
                }
                let skipped=chapters.flatMap{$0.recitation ?? []}.compactMap(\.skipped).reduce(0,+)
                if skipped>0{
                    Text("有 \(skipped) 条内容无法读取，已略过。")
                        .font(.footnote).foregroundStyle(.secondary).padding(.horizontal)
                }
                BookScroll(chapters:chapters,title:list.title,size:pointSize*size/19,lab:$lab,error:$webError)
            }
            Divider()
            HStack(spacing:18){
                if let pdf {
                    Button {preview=true} label:{Label("预览 PDF",systemImage:"doc.richtext")}
                    Spacer()
                    Button{printFile(pdf)}label:{Label("打印",systemImage:"printer")}
                    ShareLink(item:pdf){Image(systemName:"square.and.arrow.up")}.accessibilityLabel("保存或分享 PDF")
                }else if failed{
                    Text("PDF 未能生成").font(.footnote)
                    Spacer();Button("重试"){job+=1}
                }else if chapters.count != list.topics.count && !chapters.isEmpty{
                    Button("重新读取讲义"){job+=1}
                }else{
                    ProgressView().controlSize(.small);Text(progress).font(.footnote)
                }
            }.frame(minHeight:50).padding(.horizontal,20).background(.thinMaterial)
        }.navigationTitle("背诵讲义").navigationBarTitleDisplayMode(.inline)
        .toolbar{
            ToolbarItem(placement:.primaryAction){
                Menu{
                    Toggle("PDF 附加默写页和答案",isOn:$practice)
                }label:{Image(systemName:"ellipsis.circle")}.accessibilityLabel("打印选项")
            }
        }
        .onChange(of:practice){_,_ in pdf=nil;job+=1}
        .task(id:job){await prepare()}
        .onDisappear{
            if !preview && lab==nil {try? FileManager.default.removeItem(at:directory)}
        }
        .sheet(isPresented:$preview){
            if let pdf {
                NavigationStack{
                    BookPDF(url:pdf).navigationTitle("A4 打印预览").navigationBarTitleDisplayMode(.inline)
                    .toolbar{
                        ToolbarItem(placement:.cancellationAction){Button("完成"){preview=false}}
                        ToolbarItemGroup(placement:.primaryAction){
                            Button{printFile(pdf)}label:{Image(systemName:"printer")}.accessibilityLabel("打印")
                            ShareLink(item:pdf){Image(systemName:"square.and.arrow.up")}
                        }
                    }
                }
            }
        }
        .sheet(isPresented:Binding(get:{lab != nil},set:{if !$0{lab=nil}})){
            if let item=lab {
                NavigationStack{
                    Group{
                        if item.format=="html"{OfflineExperiment(item:item)}
                        else{ScrollView {LessonView(topic:Topic(id:"lab",subject:"",unit:"",title:"",body:[],demo:item),size:18).padding()}}
                    }.navigationTitle(item.caption).navigationBarTitleDisplayMode(.inline)
                    .toolbar{Button("完成"){lab=nil}}
                }
            }
        }
    }
    @MainActor private func prepare()async{
        failed=false;webError=false;progress="正在排版 A4 讲义…"
        let selection=list,items=source
        let data=await Task.detached(priority:.userInitiated){selection.chapters(items)}.value
        guard !Task.isCancelled else{return}
        chapters=data
        if data.isEmpty{failed=true;return}
        guard data.count==selection.topics.count else{return}
        do{
            guard let reader=Bundle.main.url(forResource:"Lesson",withExtension:"html") else{throw BookPaper.Issue.unavailable}
            let dir=directory
            try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true)
            let file=dir.appendingPathComponent(safeName)
            try await BookPaper.make(data,title:selection.title,reader:reader,destination:file,practice:practice){i,n in progress="正在排版第 \(i) / \(n) 页"}
            try Task.checkCancellation()
            try FileManager.default.setAttributes([.protectionKey:FileProtectionType.complete],ofItemAtPath:file.path)
            pdf=file
        }catch {if !Task.isCancelled {failed=true}}
    }
    @MainActor private func printFile(_ url:URL){
        let printer=UIPrintInteractionController.shared
        let info=UIPrintInfo(dictionary:nil);info.jobName=list.title;info.outputType = .general
        printer.printInfo=info;printer.printingItem=url;printer.showsPaperSelectionForLoadedPapers=true
        if UIDevice.current.userInterfaceIdiom == .pad,
           let root=(UIApplication.shared.connectedScenes.compactMap{$0 as? UIWindowScene}.first{$0.activationState == .foregroundActive})?.keyWindow?.rootViewController?.view {
            printer.present(from:CGRect(x:root.bounds.midX,y:root.bounds.maxY-60,width:1,height:1),in:root,animated:true)
        }else{printer.present(animated:true)}
    }
}

private struct BookScroll:UIViewRepresentable {
    let chapters:[Topic]
    let title:String
    let size:CGFloat
    @Binding var lab:LessonAttachment?
    @Binding var error:Bool
    func makeCoordinator()->Handler { Handler(self) }
    func makeUIView(context:Context)->WKWebView {
        guard let url=Bundle.main.url(forResource:"Lesson",withExtension:"html") else{return WKWebView()}
        let page=BookPaper.web(url)
        page.configuration.userContentController.add(context.coordinator,name:"experiment")
        page.scrollView.alwaysBounceVertical=true
        return page
    }
    func updateUIView(_ page:WKWebView,context:Context){
        let handler=context.coordinator;handler.owner=self
        guard handler.size != size else{return}
        handler.size=size;handler.task?.cancel()
        handler.task=Task { @MainActor in
            do{
                try await BookPaper.ready(page)
                var args=try BookPaper.arguments(chapters,title:title);args["size"]=Double(size)
                try Task.checkCancellation()
                _ = try await BookPaper.call(page,"readBook(title,chapters,size)",arguments:args )
            }catch{if !Task.isCancelled{self.error=true}}
        }
    }
    static func dismantleUIView(_ page:WKWebView,coordinator:Handler){
        coordinator.task?.cancel()
        page.configuration.userContentController.removeScriptMessageHandler(forName:"experiment")
    }
    final class Handler:NSObject,WKScriptMessageHandler {
        var owner:BookScroll
        var task:Task<Void,Never>?
        var size:CGFloat?
        init(_ owner:BookScroll){self.owner=owner}
        func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage){
            guard message.frameInfo.isMainFrame,let ids=message.body as? [Int],ids.count==2,
                  owner.chapters.indices.contains(ids[0]),let labs=owner.chapters[ids[0]].labs,
                  labs.indices.contains(ids[1]) else{return}
            let item=labs[ids[1]]
            if item.format=="phet"{
                if let url=PocketExperiments.official(item.data){UIApplication.shared.open(url)}
            }else{owner.lab=item}
        }
    }
}
private struct BookPDF:UIViewRepresentable {
    let url:URL
    func makeUIView(context:Context)->PDFView{
        let view=PDFView()
        view.displayMode = .singlePageContinuous;view.displayDirection = .vertical
        view.document=PDFDocument(url:url);view.autoScales=true
        return view
    }
    func updateUIView(_ view:PDFView,context:Context){}
}
