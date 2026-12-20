import Foundation

enum LabPage {
    static func document(_ html:String)->String {
        let controls="""
        <script>
        (()=>{let paused=false,delay=0,at=0;
        const frame=window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame=fn=>{function run(t){if(paused)frame(run);else fn(t-delay)}return frame(run)};
        const repeat=window.setInterval.bind(window);
        window.setInterval=(fn,n,...args)=>repeat(()=>{if(!paused && typeof fn==='function')fn(...args)},n);
        addEventListener('message',e=>{
          if(e.source!==parent || !['pause','play'].includes(e.data))return;
          if(paused===(e.data==='pause'))return;
          paused=!paused;if(paused)at=performance.now();else delay+=performance.now()-at;
          for(const a of document.getAnimations())paused?a.pause():a.play();
          window.dispatchEvent(new CustomEvent('luma-playback',{detail:{paused}}));
        });
        })();
        </script>
        """
        let encoded=Data((controls+html).utf8).base64EncodedString()
        let timed=html.range(of:#"requestAnimationFrame|setInterval|setTimeout|luma-playback|\.animate\s*\(|animation\s*[:\-]|<animate"#,options:[.regularExpression,.caseInsensitive]) != nil
        let shell="""
        <!doctype html><meta charset=utf-8><meta name="viewport" content="width=device-width,initial-scale=1">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-src 'self' about:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; worker-src 'none'">
        <style>
        body{margin:0;display:flex;flex-direction:column;height:100dvh;font:14px system-ui;color:#415068;background:#f8fbff}
        header{order:1;padding:4px 12px;border-top:1px solid #17233514}
        button{font:inherit;color:inherit;border:none;background:transparent;min-height:40px;padding:6px 14px;border-radius:10px}
        button:hover{background:#e9eff9}
        iframe{border:none;width:100%;flex:1;min-height:0;display:block}
        @media(prefers-reduced-motion:no-preference){iframe{animation:reveal .24s ease-out}@keyframes reveal{from{opacity:0;transform:translateY(5px)}}}
        </style>
        <header hidden><button id="press">暂停</button><button id="reset">重置</button></header>
        <iframe sandbox="allow-scripts" allow="camera 'none';microphone 'none';geolocation 'none';display-capture 'none'" title="互动实验"></iframe>
        <script>
        const frame=document.querySelector('iframe'),press=document.querySelector('#press');let paused=false;
        const body=new TextDecoder().decode(Uint8Array.from(atob('\(encoded)'),c=>c.charCodeAt(0)));
        document.querySelector('header').hidden=!(\(timed ? "true":"false"));
        function load(){paused=false;press.textContent='暂停';frame.srcdoc=body}
        press.onclick=()=>{paused=!paused;press.textContent=paused?'继续':'暂停';frame.contentWindow.postMessage(paused?'pause':'play','*')};
        document.querySelector('#reset').onclick=load;load()
        </script>
        """
        return shell
    }
}

#if canImport(WebKit)
import WebKit
// A sibling browsing context. Never install the host's bridge in the experiment.
@MainActor final class LabPane:NSObject,WKNavigationDelegate {
    private var viewer:WKWebView?
    private weak var parent:WKWebView?
    private var serial:Int?
    private var site:URL?
    func stop(_ id:Int?=nil){
        guard id==nil || serial==id else{return}
        viewer?.stopLoading();viewer?.navigationDelegate=nil;viewer?.removeFromSuperview()
        viewer=nil;serial=nil;site=nil;parent=nil
    }
    func open(_ id:Int,over page:WKWebView,html:String?=nil,official:URL?=nil)async throws{
        stop();serial=id;parent=page;site=official
        let cfg=WKWebViewConfiguration()
        cfg.websiteDataStore = .nonPersistent()
        cfg.preferences.javaScriptCanOpenWindowsAutomatically=false
        let allow=official==nil ? "":#",{"trigger":{"url-filter":"^https://phet[.]colorado[.]edu/"},"action":{"type":"ignore-previous-rules"}}"#
        let rules=#"[{"trigger":{"url-filter":".*"},"action":{"type":"block"}},{"trigger":{"url-filter":"^about:"},"action":{"type":"ignore-previous-rules"}}"# + allow + "]"
        let key=official==nil ? "LumoInlineLab":"LumoPhETLab"
        guard let block=try await WKContentRuleListStore.default().compileContentRuleList(forIdentifier:key,encodedContentRuleList:rules),
              serial==id,parent===page else{throw URLError(.cancelled)}
        cfg.userContentController.add(block)
        let child=WKWebView(frame:.zero,configuration:cfg)
        #if os(macOS)
        child.wantsLayer=true;child.layer?.cornerRadius=14;child.layer?.masksToBounds=true
        #else
        child.layer.cornerRadius=14;child.layer.masksToBounds=true
        #endif
        child.navigationDelegate=self;viewer=child;page.addSubview(child)
        if let html{child.loadHTMLString(LabPage.document(html),baseURL:nil)}
        else if let official{child.load(URLRequest(url:official))}
    }
    func position(_ r:[String:Any]){
        guard let n=r["n"] as? Int,n==serial,let parent,let v=viewer,
              let x=r["x"] as? Double,let y=r["y"] as? Double,
              let w=r["w"] as? Double,let h=r["h"] as? Double else{return}
        var box=CGRect(x:x,y:y,width:w,height:h)
        #if os(macOS)
        if !parent.isFlipped{box.origin.y=parent.bounds.height-y-h}
        #endif
        box=box.intersection(parent.bounds)
        v.frame=box.isNull ? .zero:box
    }
    func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping(WKNavigationActionPolicy)->Void){
        let url=action.request.url
        let safe=["about:blank","about:srcdoc"].contains(url?.absoluteString ?? "") || (site != nil && url==site)
        decisionHandler(action.targetFrame != nil && safe ? .allow:.cancel)
    }
    func webView(_ webView:WKWebView,didFailProvisionalNavigation navigation:WKNavigation!,withError error:Error){failed(webView)}
    func webView(_ webView:WKWebView,didFail navigation:WKNavigation!,withError error:Error){failed(webView)}
    func webViewWebContentProcessDidTerminate(_ webView:WKWebView){failed(webView)}
    private func failed(_ v:WKWebView){
        guard v===viewer,let serial else{return}
        parent?.evaluateJavaScript("ReadingLab.failed(\(serial))")
        stop()
    }
}
#endif
