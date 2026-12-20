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


extension ModelShelf.Entry {
    var identity:String { "asset-"+CourseProof.digest(Data((file ?? url ?? "").utf8)) }
}

extension ModelShelf {
    struct LinkFile:Decodable {
        let version:Int
        let links:[Link]
        struct Link:Decodable {
            let id,subject,unit,section,edition,file:String
            let volume:String?
            let anchor:[String:String]
        }
    }
    func links(in dir:URL)throws->[LinkFile.Link]{
        let file=dir.appendingPathComponent("anchors.json")
        guard FileManager.default.fileExists(atPath:file.path) else{return []}
        let doc=try JSONDecoder().decode(LinkFile.self,from:DocumentImport.read(file,limitMB:1))
        guard doc.version==1,doc.links.count<=2000,Set(doc.links.map(\.id)).count==doc.links.count else{throw Issue.invalid}
        return doc.links
    }
    func editURL(_ r:[String:Any])throws->URL{
        let key=try JSONEncoder().encode(["subject","volume","unit","edition"].map{r[$0] as? String ?? ""})
        return root.appendingPathComponent("lab-"+CourseProof.digest(key)+".json")
    }
    func saveLinks(_ r:[String:Any])throws{
        guard let list=r["edits"] as? [[String:Any]],list.count<=2000 else{throw Issue.invalid}
        let bytes=try JSONSerialization.data(withJSONObject:list)
        guard bytes.count<=1024*1024 else{throw Issue.invalid}
        try bytes.write(to:editURL(r),options:.atomic)
    }
    func index(_ r:[String:Any])throws->[String:Any]{
        var items=[[String:Any]](),links=[[String:String]](),counts=[String:Int]()
        let volume=r["volume"] as? String ?? "",edition=r["edition"] as? String ?? "基础"
        for folder in try sources(){
            let list=try entries(folder).filter{$0.subject==r["subject"] as? String && $0.unit==r["unit"] as? String && ($0.volume==nil || $0.volume==volume)}
            for e in list{
                let i=counts[e.section,default:0]
                items.append(["section":e.section,"id":e.identity,"title":e.title,"index":i])
                counts[e.section]=i+1
            }
            for a in (try? self.links(in:folder)) ?? [] where a.edition==edition && (a.volume==nil || a.volume==volume){
                guard let e=list.first(where:{$0.subject==a.subject && $0.unit==a.unit && $0.section==a.section && $0.file==a.file}),
                      let quote=a.anchor["quote"],!quote.isEmpty else{continue}
                var l=a.anchor.filter{["quote","before","after","block","label","kind","note","sources"].contains($0.key)}
                l["model"]=e.identity;l["id"]=a.id;l["section"]=a.section;l["edition"]=edition;l["label"]=l["label"] ?? e.title
                links.append(l)
            }
        }
        let url=try editURL(r)
        let edits=(try? JSONSerialization.jsonObject(with:DocumentImport.read(url,limitMB:1)) as? [[String:Any]]) ?? []
        return ["items":items,"links":links,"edits":edits]
    }
}
