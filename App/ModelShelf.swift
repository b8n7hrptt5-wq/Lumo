import AppKit
import WebKit

struct ModelShelf {
    struct Entry:Decodable {
        let subject,unit,section,title:String
        let volume,file,url:String?
        static func trusted(_ value:String)->URL?{
            guard let c=URLComponents(string:value),c.scheme=="https",c.host=="phet.colorado.edu",
                  c.user==nil,c.password==nil,c.port==nil,c.fragment==nil,c.query==nil,
                  c.percentEncodedPath.range(of:"^/(?:[a-zA-Z_-]+/simulations/[a-z0-9-]+|sims/html/[a-z0-9-]+/latest/[a-z0-9_-]+[.]html)$",options:.regularExpression) != nil else{return nil}
            return c.url
        }
    }
    private struct Manifest:Decodable{let version:Int;let models:[Entry]}
    let root:URL
    var record:URL{root.appendingPathComponent("model-folder.v1")}
    func folder()throws->URL?{
        guard FileManager.default.fileExists(atPath:record.path) else{return nil}
        var stale=false
        return try URL(resolvingBookmarkData:DocumentImport.read(record,limitMB:1),options:[.withoutUI,.withoutMounting],relativeTo:nil,bookmarkDataIsStale:&stale)
    }
    func entries(_ dir:URL)throws->[Entry]{
        let manifest=try JSONDecoder().decode(Manifest.self,from:DocumentImport.read(dir.appendingPathComponent("models.json"),limitMB:1))
        guard manifest.version==1,(1...2000).contains(manifest.models.count) else{throw Issue.invalid}
        for item in manifest.models{
            guard [item.title,item.subject,item.section,item.unit].allSatisfy({!$0.isEmpty && $0.count<=240}), (item.url==nil) != (item.file==nil) else{throw Issue.invalid}
            if let link=item.url{guard Entry.trusted(link) != nil else{throw Issue.site}}
            if let name=item.file {
                guard !name.hasPrefix("."),!name.contains("/"),!name.contains("\\"),!name.contains("\0"),
                      (DocumentImport.modelFormats+["html","htm"]).contains((name as NSString).pathExtension.lowercased()) else{throw Issue.invalid}
            }
        }
        return manifest.models
    }
    func bind(_ manifest:URL)throws->Int{
        guard manifest.lastPathComponent=="models.json" else{throw Issue.invalid}
        let dir=manifest.deletingLastPathComponent()
        let count=try entries(dir).count
        try dir.bookmarkData(options:.minimalBookmark,includingResourceValuesForKeys:nil,relativeTo:nil).write(to:record,options:.atomic)
        return count
    }
    enum Issue:LocalizedError{
        case site,invalid,changed
        var errorDescription:String?{
            switch self{
            case .site:return "在线演示仅允许 PhET 官网的 HTTPS 仿真实验地址。"
            case .invalid:return "请检查 models.json 的版本、学科、单元、小节和同目录文件名。"
            case .changed:return "目录已变化，重新打开本节演示即可。"
            }
        }
    }
}

// This window has no Lumo message handlers, website data, file access or network loads.
@MainActor final class OfflineLab:NSObject,WKNavigationDelegate,NSWindowDelegate {
    private var window:NSWindow?
    private var viewer:WKWebView?
    func show(_ html:String,title:String)async throws{
        let cfg=WKWebViewConfiguration()
        cfg.websiteDataStore = .nonPersistent()
        cfg.preferences.javaScriptCanOpenWindowsAutomatically=false
        let rules=#"[{"trigger":{"url-filter":".*"},"action":{"type":"block"}},{"trigger":{"url-filter":"^about:blank$"},"action":{"type":"ignore-previous-rules"}},{"trigger":{"url-filter":"^about:srcdoc$"},"action":{"type":"ignore-previous-rules"}}]"#
        let block=try await WKContentRuleListStore.default().compileContentRuleList(forIdentifier:"LumaOfflineOnly",encodedContentRuleList:rules)
        guard let block else{throw ModelShelf.Issue.invalid}
        cfg.userContentController.add(block)
        window?.close()
        let w=NSWindow(contentRect:NSRect(x:0,y:0,width:900,height:650),styleMask:[.titled,.closable,.resizable,.miniaturizable],backing:.buffered,defer:false)
        let v=WKWebView(frame:w.contentView!.bounds,configuration:cfg)
        v.navigationDelegate=self;v.autoresizingMask=[.width,.height]
        w.title=title+" · 离线演示";w.isReleasedWhenClosed=false;w.delegate=self
        w.contentView=v;w.center();w.makeKeyAndOrderFront(nil);window=w;viewer=v
        let shell=LabPage.document(html)
        v.loadHTMLString(shell,baseURL:nil)
    }
    func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping (WKNavigationActionPolicy)->Void){
        let url=action.request.url?.absoluteString ?? ""
        decisionHandler(action.targetFrame != nil && ["about:blank","about:srcdoc"].contains(url) ? .allow:.cancel)
    }
    func windowWillClose(_ notification:Notification){
        viewer?.stopLoading();viewer?.navigationDelegate=nil;window?.contentView=nil;viewer=nil;window=nil
    }
}

