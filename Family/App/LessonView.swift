import SwiftUI
import WebKit

/// One local WebKit document per section, including the table and the explanation below it.
struct LessonView: View {
    let topic: Topic
    let size: CGFloat
    @State private var height: CGFloat = 12
    @State private var failure = false
    var body: some View {
        if failure {
            Text("排版加载失败，下面保留讲义原文。").font(.footnote)
            Text((topic.body + (topic.table ?? []).map { $0.joined(separator:"　") } + (topic.after ?? [])).joined(separator:"\n\n"))
        } else {
            LessonPage(topic:topic, size:size, height:$height, failure:$failure)
                .frame(maxWidth:.infinity).frame(height:height)
        }
    }
}
private struct LessonPage: UIViewRepresentable {
    let topic: Topic
    let size: CGFloat
    @Binding var height: CGFloat
    @Binding var failure: Bool
    func makeCoordinator() -> Coordinator { Coordinator(self) }
    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(context.coordinator,name:"height")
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
        page.stopLoading()
        page.configuration.userContentController.removeScriptMessageHandler(forName:"height")
        page.navigationDelegate=nil
    }
    final class Coordinator: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
        var view: LessonPage
        var ready=false
        init(_ view:LessonPage) {self.view=view}
        func show(_ page:WKWebView) {
            var t=view.topic
            t.labs=nil
            guard let bytes=try? JSONEncoder().encode(t),let obj=try? JSONSerialization.jsonObject(with:bytes) else {view.failure=true;return}
            page.callAsyncJavaScript("lesson(topic,size)",arguments:["topic":obj,"size":Double(view.size)],in:nil,in:.page) { [weak self] result in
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
