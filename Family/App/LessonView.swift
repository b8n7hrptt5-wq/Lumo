import SwiftUI
import WebKit
import CryptoKit

/// One local WebKit document per section, including the table and the explanation below it.
struct LessonView: View {
    let topic: Topic
    let size: CGFloat
    var interactiveReader=false
    var family:Family?=nil
    @State private var height: CGFloat = 12
    @State private var failure = false
    var body: some View {
        if failure {
            Text("排版加载失败，下面保留讲义原文。").font(.footnote)
            Text((topic.body + (topic.table ?? []).map { $0.joined(separator:"　") } + (topic.after ?? [])).joined(separator:"\n\n"))
        } else {
            LessonPage(topic:topic, size:size,interactiveReader:interactiveReader,family:family, height:$height, failure:$failure)
                .frame(maxWidth:.infinity).frame(height:interactiveReader ? nil:height)
        }
    }
}
private struct LessonPage: UIViewRepresentable {
    let topic: Topic
    let size: CGFloat
    let interactiveReader:Bool
    let family:Family?
    @Binding var height: CGFloat
    @Binding var failure: Bool
    func makeCoordinator() -> Coordinator { Coordinator(self) }
    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        if interactiveReader {
            config.userContentController.addScriptMessageHandler(context.coordinator,contentWorld:.page,name:"studyLab")
        }else{config.userContentController.add(context.coordinator,name:"height")}
        let page = WKWebView(frame:.zero,configuration:config)
        page.isOpaque = false
        page.backgroundColor = .clear
        page.scrollView.backgroundColor = .clear
        page.scrollView.isScrollEnabled = false
        page.navigationDelegate = context.coordinator
        if let url = Bundle.main.url(forResource:"Lesson",withExtension:"html") {
            page.loadFileURL(url,allowingReadAccessTo:url)
        } else { DispatchQueue.main.async { failure=true } }
        return page
    }
    func updateUIView(_ page: WKWebView,context: Context) {
        let c=context.coordinator
        let redraw = c.view.size != size || c.view.topic != topic
        c.view=self
        if c.ready && redraw { c.show(page) }
    }
    static func dismantleUIView(_ page: WKWebView,coordinator: Coordinator) {
        coordinator.pane.stop()
        page.configuration.userContentController.removeScriptMessageHandler(forName:"studyLab",contentWorld:.page)
        page.stopLoading()
        page.configuration.userContentController.removeScriptMessageHandler(forName:"height")
        page.navigationDelegate=nil
    }
    final class Coordinator: NSObject, WKNavigationDelegate, WKScriptMessageHandler,WKScriptMessageHandlerWithReply {
        let pane=LabPane()
        func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage,replyHandler reply:@escaping (Any?,String?)->Void){
            guard message.frameInfo.isMainFrame,let page=message.webView,let r=message.body as? [String:Any] else{reply(nil,"无效请求");return}
            let n=r["n"] as? Int
            switch r["op"] as? String {
            case "sceneRead","sceneSave","sketch":
                guard view.interactiveReader,let f=view.family,!f.demo,!view.topic.pageOnly,r["topic"] as? String==view.topic.id else{reply(nil,"请重新打开这节讲义。");return}
                let scope=f.workspaceID+"\n"+view.topic.id+"\n"+(view.topic.edition ?? "")
                let name="animation-"+SHA256.hash(data:Data(scope.utf8)).map{String(format:"%02x",$0)}.joined()
                if r["op"] as? String=="sceneRead"{reply(LocalPocket.load(String.self,name) ?? "[]",nil);return}
                if r["op"] as? String=="sceneSave"{
                    guard let raw=r["raw"] as? String,raw.utf8.count<=3145728,(try? JSONSerialization.jsonObject(with:Data(raw.utf8))) is [Any] else{reply(nil,"动画文件无效或超过 3 MiB。");return}
                    do{try LocalPocket.store(raw,name);reply(true,nil)}catch{reply(nil,"动画未能保存，请检查可用空间。")}
                    return
                }
                guard f.cloud else{reply(nil,"请在「模型与声音」开启文字模型。");return}
                guard let text=r["passage"] as? String,(1...1400).contains(text.count),let focus=r["focus"] as? String,focus.count<=160,
                      let data=try? JSONEncoder().encode(["passage":text,"focus":focus]) else{reply(nil,"请选择正文段落。");return}
                let provider=f.model,owner=f.workspaceID
                Task{@MainActor in
                    do{
                        guard owner==f.workspaceID,provider==f.model,f.cloud else{reply(nil,"模型或课程库已更换。");return}
                        let output=try await Transport.completion([["role":"system","content":LessonSketchPrompt.guide],["role":"user","content":String(decoding:data,as:UTF8.self)]],provider,structured:true,sketch:true)
                        guard owner==f.workspaceID else{reply(nil,"课程库已更换。");return}
                        reply(output,nil)
                    }catch{reply(nil,"文字模型暂时不可用，请检查网络和模型设置。")}
                }
                return
            case "doubt":
                guard let f=view.family,view.interactiveReader,f.workspaceID==f.bookOwner,
                      r["topic"] as? String==view.topic.id,let snap=r["snap"] as? [String:String],
                      let quote=snap["quote"],let model=snap["model"],let values=snap["values"],quote.count<=500,values.count<=650 else{
                    reply(nil,"请重新打开本节课程。");return
                }
                do {
                    let raw=f.book.practiceRoom ?? #"{"attempts":[],"doubts":[],"links":[],"sheets":[]}"#
                    guard var packet=try JSONSerialization.jsonObject(with:Data(raw.utf8)) as? [String:Any],
                          var notes=packet["doubts"] as? [[String:Any]] else{reply(nil,"原记录无法读取");return}
                    let t=view.topic
                    if !notes.contains(where:{$0["topic"] as? String==t.id && $0["text"] as? String==quote && $0["values"] as? String==values && $0["model"] as? String==model && $0["done"] as? Bool != true}){
                        let id=UUID().uuidString.replacingOccurrences(of:"-",with:"").lowercased()
                        notes.insert(["id":id,"time":Date().timeIntervalSince1970*1000,"topic":t.id,"title":t.subject+" · "+t.unit+" / "+t.title,
                                      "model":model,"text":quote,"values":values,"picture":snap["picture"] ?? ""],at:0)
                        packet["doubts"]=notes
                        let next=String(decoding:try JSONSerialization.data(withJSONObject:packet),as:UTF8.self)
                        guard next.utf16.count<=4000000,f.changeBook({$0.practiceRoom=next}) else{reply(nil,"未保存疑问");return}
                    }
                }catch{reply(nil,"未保存疑问");return}
            case "remember":
                if let w=r["ratio"] as? Double,let h=r["height"] as? Double,(0.3...0.62).contains(w),(0.3...0.78).contains(h){
                    UserDefaults.standard.set(["ratio":w,"height":h],forKey:"readingLabSize")
                }
            case "stop":pane.stop(n)
            case "position":pane.position(r)
            case "open":
                guard let i=r["index"] as? Int,let n,let list=view.topic.labs,list.indices.contains(i) else{reply(nil,"小节已更新");return}
                let item=list[i]
                Task{@MainActor in
                    do{
                        if item.format=="html" {
                            guard item.data.count<=5592408,let data=Data(base64Encoded:item.data),data.count<=4194304,
                                  let text=String(data:data,encoding:.utf8) else{throw URLError(.cannotDecodeContentData)}
                            try await pane.open(n,over:page,html:text)
                        }else if item.format=="phet" {
                            guard let url=PocketExperiments.official(item.data) else{throw URLError(.badURL)}
                            try await pane.open(n,over:page,official:url)
                        }else{
                            guard item.data.count<=11184812 else{throw URLError(.dataLengthExceedsMaximum)}
                            reply(["format":item.format,"caption":item.caption,"data":item.data],nil);return
                        }
                        reply(["format":item.format],nil)
                    }catch{reply(nil,"模型暂时打不开，请检查资源文件或网络。")}
                }
                return
            default:reply(nil,"不支持的操作");return
            }
            reply(true,nil)
        }
        var view: LessonPage
        var ready=false
        init(_ view:LessonPage) {self.view=view}
        func show(_ page:WKWebView) {
            var t=view.topic
            if view.interactiveReader{
                t.labs=t.labs?.map{LessonAttachment(format:$0.format,caption:$0.caption,data:"",modelID:$0.modelID)}
            }else{t.labs=nil}
            guard let bytes=try? JSONEncoder().encode(t),var obj=try? JSONSerialization.jsonObject(with:bytes) as? [String:Any] else {view.failure=true;return}
            obj["doubts"]=view.interactiveReader && view.family != nil
            obj["sketch"]=view.interactiveReader && view.family?.demo==false && !t.pageOnly
            var script=view.interactiveReader ? "await readerLesson(topic,size,prefs)":"lesson(topic,size)"
            #if targetEnvironment(simulator)
            if CommandLine.arguments.contains("-labPreview"){script+=";document.querySelector('.labLink')?.click()"}
            #endif
            page.callAsyncJavaScript(script,arguments:["topic":obj,"size":Double(view.size),"prefs":UserDefaults.standard.dictionary(forKey:"readingLabSize") ?? [:]],in:nil,in:.page) { [weak self] result in
                if case .failure = result {self?.view.failure=true}
            }
        }
        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            ready=true;show(webView)
        }
        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation:WKNavigation!,withError error:Error){view.failure=true}
        func webViewWebContentProcessDidTerminate(_ webView:WKWebView){view.failure=true}
        func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage) {
            guard message.frameInfo.isMainFrame,let n=message.body as? NSNumber,n.doubleValue>0 else{return}
            view.height = CGFloat(n.doubleValue)+2
        }
    }
}

struct PocketExperiments: View {
    let labs:[LessonAttachment]
    @State private var selected:Int?
    var body:some View {
        ForEach(labs.indices,id:\.self){i in
            let item=labs[i]
            if item.format=="phet" {
                if let url=Self.official(item.data) {
                    Link(destination:url){Label(item.caption+" · PhET ↗",systemImage:"safari")}
                        .frame(minHeight:44)
                }
            } else {
                Button {selected=i} label: {
                    Label(item.caption,systemImage:item.format=="html" ? "slider.horizontal.3":"cube")
                        .frame(maxWidth:.infinity,alignment:.leading).padding(.vertical,10)
                }.buttonStyle(.bordered)
            }
        }
        .sheet(isPresented:Binding(get:{selected != nil},set:{if !$0{selected=nil}})){
            if let i=selected,labs.indices.contains(i) {
                let lab=labs[i]
                NavigationStack {
                    Group {
                        if lab.format=="html" { OfflineExperiment(item:lab) }
                        else { ScrollView { LessonView(topic:Topic(id:"model",subject:"",unit:"",title:"",body:[],demo:lab),size:18).padding() } }
                    }.navigationTitle(lab.caption).navigationBarTitleDisplayMode(.inline)
                    .toolbar {Button("完成"){selected=nil}}
                }
            }
        }
    }
    static func official(_ raw:String)->URL? {
        guard let c=URLComponents(string:raw),c.scheme=="https",c.host=="phet.colorado.edu",
              c.user==nil,c.password==nil,c.port==nil,c.fragment==nil,c.query==nil,
              c.percentEncodedPath.range(of:"^/(?:[a-zA-Z_-]+/simulations/[a-z0-9-]+|sims/html/[a-z0-9-]+/latest/[a-z0-9_-]+[.]html)$",options:.regularExpression) != nil else{return nil}
        return c.url
    }
}

struct OfflineExperiment: UIViewRepresentable {
    let item:LessonAttachment
    func makeCoordinator()->Guard {Guard()}
    func makeUIView(context:Context)->WKWebView {
        let config=WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.preferences.javaScriptCanOpenWindowsAutomatically=false
        let page=WKWebView(frame:.zero,configuration:config)
        page.navigationDelegate=context.coordinator
        page.isOpaque=false
        Task { @MainActor [weak page] in
            guard let page else{return}
            let rules = #"[{"trigger":{"url-filter":".*"},"action":{"type":"block"}},{"trigger":{"url-filter":"^about:blank$"},"action":{"type":"ignore-previous-rules"}},{"trigger":{"url-filter":"^about:srcdoc$"},"action":{"type":"ignore-previous-rules"}}]"#
            guard item.data.count <= 5592408, let data=Data(base64Encoded:item.data),let source=String(data:data,encoding:.utf8),
                  let block=try? await WKContentRuleListStore.default().compileContentRuleList(forIdentifier:"PocketLocalOnly",encodedContentRuleList:rules)
            else { page.loadHTMLString("<p>无法安全打开这个实验，请在 Mac 查看。</p>",baseURL:nil);return }
            page.configuration.userContentController.add(block)
            page.loadHTMLString(LabPage.document(source),baseURL:nil)
        }
        return page
    }
    func updateUIView(_ page:WKWebView,context:Context){}
    final class Guard:NSObject,WKNavigationDelegate{
        func webView(_ view:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping(WKNavigationActionPolicy)->Void){
            let url=action.request.url?.absoluteString ?? ""
            decisionHandler(action.targetFrame != nil && ["about:blank","about:srcdoc"].contains(url) ? .allow:.cancel)
        }
    }
}
