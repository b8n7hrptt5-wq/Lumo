import Foundation
import WebKit
import CoreGraphics

@MainActor enum BookPaper {
    enum Issue:Error {case unavailable,render}
    static let sheet=CGRect(x:0,y:0,width:595,height:842)
    static func web(_ url:URL)->WKWebView {
        let configuration=WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        let page=WKWebView(frame:sheet,configuration:configuration)
        page.loadFileURL(url,allowingReadAccessTo:url)
        return page
    }
    static func ready(_ web:WKWebView) async throws {
        for _ in 0..<200 {
            try Task.checkCancellation()
            if !web.isLoading, (try? await web.evaluateJavaScript("typeof paperBook==='function'") as? Bool)==true{return}
            try await Task.sleep(for:.milliseconds(50))
        }
        throw Issue.unavailable
    }
    static func call(_ page:WKWebView,_ script:String,arguments:[String:Any])async throws->Any?{
        try await withCheckedThrowingContinuation{continuation in
            page.callAsyncJavaScript(script,arguments:arguments,in:nil,in:.page){result in
                continuation.resume(with:result)
            }
        }
    }
    static func arguments(_ chapters:[Topic],title:String)throws->[String:Any]{
        let items=try chapters.map{t -> [String:Any] in
            var item=t;item.labs=nil
            guard var info=try JSONSerialization.jsonObject(with:JSONEncoder().encode(item)) as? [String:Any] else{throw Issue.render}
            info["printModels"]=try (t.labs ?? []).filter{["xyz","sdf","cif","mmcif","pdb","glb","obj","stl"].contains($0.format)}.map{try JSONSerialization.jsonObject(with:JSONEncoder().encode($0))}
            info["experiments"]=t.labs?.map(\.caption) ?? []
            return info
        }
        return ["title":title,"chapters":items]
    }
    static func make(_ chapters:[Topic],title:String,reader:URL,destination:URL,practice:Bool=false,progress:(Int,Int)->Void) async throws {
        let web=web(reader)
        defer{web.stopLoading()}
        try await ready(web)
        var args=try arguments(chapters,title:title)
        args["practice"]=practice
        let n:Any?=try await call(web,"return paperBook(title,chapters,practice)",arguments:args )
        guard let count=n as? Int,count>0 else{throw Issue.render}
        var rect=sheet
        let attrs=[kCGPDFContextTitle:title,kCGPDFContextCreator:"Lumo Pocket"] as CFDictionary
        guard let output=CGContext(destination as CFURL,mediaBox:&rect,attrs) else{throw Issue.render}
        var closed=false
        defer{if !closed{output.closePDF()}}
        for i in 0..<count {
            try Task.checkCancellation()
            progress(i+1,count)
            _=try await call(web,"return await sheetAt(index)",arguments:["index":i] )
            let cfg=WKPDFConfiguration();cfg.rect=rect
            let data=try await web.pdf(configuration:cfg)
            try autoreleasepool {
                guard let provider=CGDataProvider(data:data as CFData),let document=CGPDFDocument(provider),
                      let page=document.page(at:1) else{throw Issue.render}
                output.beginPDFPage(nil)
                output.saveGState()
                output.concatenate(page.getDrawingTransform(.mediaBox,rect:rect,rotate:0,preserveAspectRatio:true))
                output.drawPDFPage(page)
                output.restoreGState()
                output.endPDFPage()
            }
        }
        output.closePDF();closed=true
        guard let check=CGPDFDocument(destination as CFURL),check.numberOfPages==count else{throw Issue.render}
    }
}
