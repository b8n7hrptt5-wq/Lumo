import Foundation
import PDFKit
import Vision
import CryptoKit
import ImageIO
import Darwin
import zlib

private struct ImportIssue: LocalizedError {
    let errorDescription: String?
    init(_ message:String){errorDescription=message}
    static let damaged=ImportIssue("文件结构不完整或格式不受支持，请核对原件。")
    static let unsafeArchive=ImportIssue("压缩包包含异常路径、加密内容或不安全的条目，未导入。")
    static let oversized=ImportIssue("资料过大或结构过于复杂，请按学科或单元拆分后导入。")
    static let unsafeXML=ImportIssue("文档包含不支持的 XML 声明或实体，未读取外部内容。")
}

enum DocumentImport {
    static let extensions=["doc","pdf","docx","pptx","xlsx"]
    static let imageExtensions=["png","jpg","jpeg","heic","webp","tif","tiff","bmp","gif"]
    static let paperExtensions=extensions+imageExtensions+["txt","md","markdown","rtf","csv","tsv"]
    static let maxImagePages=20
    static let maxPDFPages=20
    private static let maxUnitBytes=7*1024*1024
    private static let subjects=["信息技术","物理","化学","生物","政治","历史","地理","数学","英语","语文"]
    // The user chooses the page interval after opening the file. Retain the bytes, not
    // a path or a mutable PDFKit object; rendering cannot switch to another file later.
    struct PDFSource:Sendable {
        let name:String
        let pageCount:Int
        fileprivate let data:Data
    }

    static func prepare(_ input:[URL],reading:Bool=false)throws->[String:any Sendable] {
        let urls=input.sorted{$0.lastPathComponent.localizedStandardCompare($1.lastPathComponent) == .orderedAscending}
        let courses=urls.filter{["json","jsonl"].contains($0.pathExtension.lowercased())}
        let images=urls.filter{imageExtensions.contains($0.pathExtension.lowercased())}
        var docs=[[String:String]](),errors=[String](),bytes=0
        func add(_ batch:[[String:String]])throws{
            let length=batch.reduce(0){$0+($1["raw"]?.utf8.count ?? 0)}
            guard length+bytes<=(reading ? 128:16)*1024*1024 else{throw ImportIssue("本批资料过大，请分批选择或按页打开 PDF。")}
            bytes+=length;docs+=batch
        }
        for url in urls {
            do {
                if courses.contains(url){
                    if url==courses.first{try add(courseFiles(courses))}
                }else if reading && url.pathExtension.lowercased()=="pdf"{
                    let pdf=try openPDF(url)
                    var parts=[[String:String]](),start=1,used=0
                    while start<=pdf.pageCount{
                        var end=min(pdf.pageCount,start+maxPDFPages-1)
                        while true{
                            do{
                                let item=try autoreleasepool{try pdfUnit(pdf,first:start,last:end)}
                                used+=item["raw"]?.utf8.count ?? 0
                                parts.append(item);start=end+1;break
                            }catch{
                                if end==start || Task.isCancelled{throw error}
                                end=(start+end)/2
                            }
                        }
                        guard used<=128*1024*1024 else{throw ImportIssue("原页图超过 128 MB，请从文件菜单按页打开 PDF。")}
                    }
                    try add(parts)
                }else if images.contains(url){
                    if url==images.first{try add([imageUnit(images,recognize:true)])}
                }else{
                    let doc=extensions.contains(url.pathExtension.lowercased())
                    let text=try doc ? extract(url,recognize:true) : looseText(url)
                    try add([["raw":text,"origin":url.lastPathComponent,"name":url.deletingPathExtension().lastPathComponent,"pdfSource":url.pathExtension.lowercased()=="pdf" ? "yes":"no","ext":"md","id":SHA256.hash(data:Data(text.utf8)).map{String(format:"%02x",$0)}.joined()]])
                }
            }catch{errors.append(url.lastPathComponent+" · "+error.localizedDescription)}
        }
        return ["items":docs,"errors":errors,"atomic":!courses.isEmpty || images.count==urls.count,"images":images.count==urls.count,"multiCourse":courses.count>1,"loose":courses.count != urls.count]
    }

    // One paper can be a document or a numbered set of photographs. Never pass image bytes to the model.
    static func paper(_ input:[URL])throws->[String:String]{
        let urls=input.sorted{$0.lastPathComponent.localizedStandardCompare($1.lastPathComponent) == .orderedAscending}
        guard let first=urls.first else{throw ImportIssue("请选择试卷。")}
        let kind=first.pathExtension.lowercased()
        let text:String
        if urls.allSatisfy({imageExtensions.contains($0.pathExtension.lowercased())}){
            guard urls.count<=maxImagePages else{throw ImportIssue("一份试卷最多选 20 张照片。")}
            var pages=[String]()
            for (i,url) in urls.enumerated(){
                let lines=try autoreleasepool{try ocr(imagePage(read(url,limitMB:48),url.pathExtension.lowercased(),i+1,urls.count))}
                guard !lines.isEmpty else{throw ImportIssue("「"+url.lastPathComponent+"」没有识别到文字，请换清晰的图片。")}
                pages.append("## 第 \(i+1) 页\n"+lines.joined(separator:"\n"))
            }
            text=pages.joined(separator:"\n")
        }else{
            guard urls.count==1,paperExtensions.contains(kind) else{throw ImportIssue("请选择一份文档，或按页码命名的同一份试卷照片。已整理的 JSON 请单独选择。")}
            text=try extensions.contains(kind) ? extract(first,recognize:true):looseText(first)
        }
        guard !text.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty else{throw ImportIssue("试卷中没有文字。")}
        return ["pdf":text,"title":first.deletingPathExtension().lastPathComponent,"origin":urls.map(\.lastPathComponent).joined(separator:"、")]
    }

    static let modelFormats=["sdf","cif","mmcif","glb","xyz","pdb","obj","stl","gif","webp","mp4","mov","m4v","webm"]
    static func demonstration(_ url:URL,embedded:Bool)throws->[String:String]{
        let ext=url.pathExtension.lowercased()
        guard modelFormats.contains(ext) else{throw ImportIssue("无法读取这个演示格式。")}
        let data=try read(url,limitMB:embedded ? 4:48)
        guard !data.isEmpty else{throw ImportIssue("演示文件是空的。")}
        return ["format":ext,"caption":String(url.lastPathComponent.prefix(150)),"data":data.base64EncodedString()]
    }
    static func looseText(_ url:URL)throws->String{
        let data=try read(url,limitMB:8)
        let ext=url.pathExtension.lowercased()
        if ext=="rtf" {
            guard data.starts(with:Data("{\\rtf".utf8)),let doc=NSAttributedString(rtf:data,documentAttributes:nil) else{throw ImportIssue.damaged}
            return doc.string
        }
        let plain:String?
        if data.starts(with:[255,254]) || data.starts(with:[254,255]) {
            plain=String(data:data,encoding:.utf16)
        } else {
            plain=String(data:data,encoding:.utf8) ?? (["txt","csv","tsv","md","markdown"].contains(ext) ? String(data:data,encoding:.init(rawValue:CFStringConvertEncodingToNSStringEncoding(CFStringEncoding(CFStringEncodings.GB_18030_2000.rawValue)))) : nil)
        }
        guard let text=plain,!text.isEmpty,!text.unicodeScalars.contains(where:{$0.value<32 && ![9,10,12,13].contains($0.value)}) else{throw ImportIssue("读不出正文。可以把文字粘贴到 Lumo，或把原件导出成 PDF。")}
        return text
    }

    static func extract(_ url:URL,recognize:Bool=false)throws->String{
        let kind=url.pathExtension.lowercased()
        guard extensions.contains(kind),url.isFileURL else {throw ImportIssue("请选择 PDF、Word、PPTX 或 XLSX 文件。")}
        let data=try read(url,limitMB:48)
        do {
            let doc=Report()
            try doc.line("# "+url.deletingPathExtension().lastPathComponent.replacingOccurrences(of:"\n",with:" "))
            try doc.line("原件 · "+url.lastPathComponent.replacingOccurrences(of:"\n",with:" "))
            if kind=="pdf"{try pdf(data,doc,recognize)}
            else if kind=="doc"{
                guard data.starts(with:[0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1]),data.count<=16*1024*1024 else{throw ImportIssue("旧版 Word 需要标准 DOC 文件且不超过 16 MB，可另存为 DOCX。")}
                let raw=try NSAttributedString(data:data,options:[.documentType:NSAttributedString.DocumentType.docFormat],documentAttributes:nil).string
                guard !raw.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty else{throw ImportIssue("没有可读文字，扫描件请导出 PDF。")}
                try doc.line("【需对照原件】旧版 Word 只提取文字。请核对表格、图形和公式。")
                for line in raw.components(separatedBy:.newlines){try doc.paragraph(line)}
            }
            else if kind=="xlsx"{try workbook(data,doc)}
            else{try office(data,doc,kind=="pptx")}
            return try doc.finish(pdf:kind=="pdf")
        }catch let error as ImportIssue {throw error}
        catch{throw ImportIssue.damaged}
    }
    static func read(_ url:URL,limitMB:Int)throws->Data{
        let fd=Darwin.open(url.path,O_RDONLY|O_NONBLOCK|O_NOFOLLOW|O_CLOEXEC)
        guard fd>=0 else {throw ImportIssue("无法打开原件。请确认文件已下载且不是符号链接。")}
        defer{Darwin.close(fd)}
        var s=stat()
        guard fstat(fd,&s)==0,(s.st_mode & S_IFMT)==S_IFREG,s.st_size>0 else {throw ImportIssue("请选择有内容的普通文件。")}
        guard s.st_size<=limitMB*1024*1024 else {
            if url.pathExtension.lowercased()=="jsonl" {throw ImportIssue("JSONL 文件超过 \(limitMB) MB。请按完整单元分成几个文件。")}
            if imageExtensions.contains(url.pathExtension.lowercased()) {throw ImportIssue("单张图片不能超过 \(limitMB) MB，请先缩小原图。")}
            if limitMB==48,url.pathExtension.lowercased()=="pdf",s.st_size<=192*1024*1024 {
                throw ImportIssue("文字导入限 48 MB。请改用「导入 PDF 原页」，按页码分批导入。")
            }
            throw ImportIssue("文档超过 \(limitMB) MB，请先按页分成较小的文件再导入。")
        }
        do {
            let handle=FileHandle(fileDescriptor:fd,closeOnDealloc:false)
            guard let data=try handle.read(upToCount:Int(s.st_size)+1),data.count==s.st_size else {throw ImportIssue.damaged}
            return data
        }catch let error as ImportIssue {throw error}
        catch{throw ImportIssue.damaged}
    }
    private static func document(_ data:Data)throws->PDFDocument{
        guard data.starts(with:Data("%PDF-".utf8)),let pdf=PDFDocument(data:data) else {throw ImportIssue.damaged}
        guard !pdf.isLocked,pdf.allowsCopying else {throw ImportIssue("PDF 已锁定或限制复制，请选择有权提取内容的副本。")}
        guard pdf.pageCount>0 else{throw ImportIssue("PDF 没有可读页面。")}
        return pdf
    }
    private static func pdf(_ data:Data,_ out:Report,_ recognize:Bool)throws{
        let pdf=try document(data)
        guard pdf.pageCount<=450 else {throw ImportIssue("这份 PDF 共 \(pdf.pageCount) 页，全文提取上限为 450 页。请用「导入 PDF 原页」，从第 1–\(maxPDFPages) 页开始分批导入。")}
        try out.line("【需对照原件】PDF 文字提取。各页图表、公式排布、分栏顺序及手写批注均请以原页为准。")
        var scans=0
        for i in 0..<pdf.pageCount{
            try out.check()
            try autoreleasepool {
                let whereAt="第 \(i+1) 页"
                try out.line("## "+whereAt)
                guard let page=pdf.page(at:i) else {throw ImportIssue(whereAt+" 无法读取，请核对原卷。")}
                guard page.numberOfCharacters<=150000 else {throw ImportIssue.oversized}
                let body=page.string?.trimmingCharacters(in:.whitespacesAndNewlines) ?? ""
                guard !body.isEmpty else {
                    if recognize,let ref=page.pageRef {
                        scans+=1
                        guard scans<=20 else{throw ImportIssue("扫描页超过 20 页。请在「文件 → 导入 PDF 原页」里分段选择。")}
                        let lines=ocr(try render(ref,i+1,pdf.pageCount))
                        if !lines.isEmpty {
                            try out.warn(whereAt,"本机识别文字，请对照原页核对符号和段落")
                            for line in lines{try out.paragraph(line)}
                            return
                        }
                    }
                    try out.warn(whereAt,"没有文字层，可能是扫描页或空白页");return
                }
                if needsCheck(page,body){
                    try out.warn(whereAt,"有图形、特殊符号或文字较少，请检查图线和上下标")
                }
                for line in body.components(separatedBy:.newlines){try out.paragraph(line)}
            }
        }
    }
    private static func needsCheck(_ page:PDFPage,_ body:String)->Bool{
        let hasPictures=page.pageRef?.dictionary.map{dict in
            var resources:CGPDFDictionaryRef?,objects:CGPDFDictionaryRef?
            guard CGPDFDictionaryGetDictionary(dict,"Resources",&resources),let resources,
                CGPDFDictionaryGetDictionary(resources,"XObject",&objects),let objects else{return false}
            return CGPDFDictionaryGetCount(objects)>0
        } ?? false
        return body.utf16.count<35||hasPictures||body.contains("\u{fffd}")||body.contains("\0") ||
            body.range(of:"[√∑∫∆≤≥₀-₉⁰-⁹→⇌]",options:.regularExpression) != nil
    }
    private static func workbook(_ data:Data,_ out:Report)throws{
        let zip=try OfficeZIP(data)
        let types=try zip.xml("[Content_Types].xml")
        guard !types.lowercased().contains("macroenabled") else{throw ImportIssue.unsafeArchive}
        func root(_ path:String)throws->XMLElement{
            let raw=try zip.xml(path)
            guard let node=try XMLDocument(xmlString:raw,options:[.nodeLoadExternalEntitiesNever]).rootElement() else{throw ImportIssue.damaged}
            return node
        }
        let book=try root("xl/workbook.xml")
        let rels=try root("xl/_rels/workbook.xml.rels")
        var sources=[String:String]()
        for rel in rels.elements(forName:"Relationship"){
            guard let key=rel.attribute(forName:"Id")?.stringValue,let to=rel.attribute(forName:"Target")?.stringValue,rel.attribute(forName:"TargetMode")?.stringValue != "External" else{continue}
            let file=to.hasPrefix("/") ? String(to.dropFirst()):"xl/"+to
            if file.hasPrefix("xl/worksheets/") && !file.contains(".."){sources[key]=file}
        }
        let strings=try zip.parts["xl/sharedStrings.xml"]==nil ? [] : root("xl/sharedStrings.xml").elements(forName:"si").map{$0.stringValue ?? ""}
        var index=0
        for sheet in book.elements(forName:"sheets").flatMap({$0.elements(forName:"sheet")}){
            try out.check()
            guard (sheet.attribute(forName:"state")?.stringValue ?? "visible")=="visible" else{continue}
            guard let id=sheet.attribute(forName:"r:id")?.stringValue,let path=sources[id] else{throw ImportIssue.damaged}
            let name=sheet.attribute(forName:"name")?.stringValue ?? "表格"
            let doc=try root(path)
            var count=0
            for row in doc.elements(forName:"sheetData").flatMap({$0.elements(forName:"row")}) {
                if row.attribute(forName:"hidden")?.stringValue=="1"{continue}
                var values=[String]()
                for c in row.elements(forName:"c"){
                    let type=c.attribute(forName:"t")?.stringValue
                    var value=c.elements(forName:type=="inlineStr" ? "is":"v").first?.stringValue ?? ""
                    if type=="s"{
                        guard let n=Int(value),strings.indices.contains(n) else{throw ImportIssue.damaged}
                        value=strings[n]
                    }
                    if value.isEmpty{continue}
                    let addr=c.attribute(forName:"r")?.stringValue ?? ""
                    values.append(addr+" "+value.replacingOccurrences(of:"\n",with:" "))
                }
                if values.isEmpty{continue}
                if count%60==0{
                    index+=1
                    try out.line("## "+name+" · 第 \(count/60+1) 组")
                    try out.warn(name,"按单元格读取，包括隐藏列，公式只取缓存值。请检查日期、单位、合并单元格及缺失值")
                }
                try out.paragraph(values.joined(separator:"　"));count+=1
            }
        }
        if index==0{throw ImportIssue("没有读到可见工作表的单元格。可将表格导出为 PDF 再试。")}
    }
    private static func office(_ data:Data,_ out:Report,_ slides:Bool)throws{
        let zip=try OfficeZIP(data)
        guard zip.parts["[Content_Types].xml"] != nil else {throw ImportIssue.damaged}
        let types=try zip.xml("[Content_Types].xml")
        guard types.range(of:"macroEnabled",options:.caseInsensitive)==nil else {throw ImportIssue("不支持包含宏的 Office 文件。")}
        if slides {
            let order=OfficeParser(out,.presentation)
            try order.run(zip.xml("ppt/presentation.xml"),root:"presentation")
            let links=OfficeParser(out,.relations)
            try links.run(zip.xml("ppt/_rels/presentation.xml.rels"),root:"Relationships")
            guard !order.ids.isEmpty,order.ids.count<=450,Set(order.ids).count==order.ids.count else {throw ImportIssue.damaged}
            try out.line("【需对照原件】按放映顺序提取幻灯片正文。每页按对象存放顺序阅读，位置、母版和播放时序未保留。")
            var seenSlidePaths=Set<String>()
            for (i,rid) in order.ids.enumerated(){
                let label="第 \(i+1) 页"
                guard let target=links.links[rid],target.range(of:"^(/ppt/)?slides/slide[0-9]+[.]xml$",options:.regularExpression) != nil else {throw ImportIssue("\(label) 的幻灯片引用无效，未导入外部文件。")}
                let path=target.hasPrefix("/") ? String(target.dropFirst()):"ppt/"+target
                guard seenSlidePaths.insert(path).inserted else{throw ImportIssue("\(label) 重复引用同一张幻灯片，请检查放映列表。")}
                let rels="ppt/slides/_rels/"+path.split(separator:"/").last!+".rels"
                try out.line("## "+label)
                let before=out.count
                let item=OfficeParser(out,.slide)
                item.page=label
                try item.run(zip.xml(path),root:"sld")
                if let _=zip.parts[rels],try zip.xml(rels).contains("/notesSlide"){
                    item.issues.insert("演讲者备注未导入")
                }
                if before==out.count{item.issues.insert("无可用正文，可能整页为图片")}
                if !item.issues.isEmpty{try out.warn(label,item.issues.sorted().joined(separator:"、"))}
            }
        }else{
            let doc=OfficeParser(out,.word)
            if zip.parts["word/styles.xml"] != nil{
                let styles=OfficeParser(out,.styles)
                try styles.run(zip.xml("word/styles.xml"),root:"styles")
                doc.headings=styles.headings
            }
            try out.line("【需对照原件】按文档段落定位。页码随版式变化，页眉、页脚、批注及修订内容不作正文。")
            let extra=zip.parts.keys.filter{$0.hasPrefix("word/header")||$0.hasPrefix("word/footer")||["word/endnotes.xml","word/footnotes.xml","word/comments.xml"].contains($0)}.sorted()
            if !extra.isEmpty{try out.warn("附属内容",extra.prefix(12).joined(separator:"、"))}
            try doc.run(zip.xml("word/document.xml"),root:"document")
            if !doc.issues.isEmpty{try out.warn("文档",doc.issues.sorted().joined(separator:"、"))}
        }
    }
}

extension DocumentImport {
    static func openPDF(_ url:URL)throws->PDFSource{
        guard url.isFileURL,url.pathExtension.lowercased()=="pdf" else {throw ImportIssue("请选择本地 PDF 文件。")}
        let data=try read(url,limitMB:192)
        let count=try autoreleasepool{try document(data).pageCount}
        let name=url.lastPathComponent.components(separatedBy:.newlines).joined(separator:" ")
        return PDFSource(name:name,pageCount:count,data:data)
    }

    /// Original PDF ordinals, inclusive. Never return a partial interval to the caller.
    static func pdfUnit(_ source:PDFSource,first:Int,last:Int,recognize:Bool=false)throws->[String:String]{
        let total=source.pageCount
        guard first>=1,first<=last,last<=total else{
            throw ImportIssue("这份 PDF 共 \(total) 页。请填写 1 至 \(total) 之间的原页码，起始页不能大于结束页。")
        }
        guard last-first<maxPDFPages else{
            let end=first+maxPDFPages-1
            throw ImportIssue("一次最多导入 \(maxPDFPages) 页。请先选第 \(first)–\(end) 页，再从第 \(end+1) 页继续。")
        }
        let pdf=try document(source.data)
        let range=first==last ? "第 \(first) 页":"第 \(first)–\(last) 页"
        let name=(source.name as NSString).deletingPathExtension
        let title=String(name.prefix(120))+" · "+range
        let origin=source.name+" · "+range+"（共 \(total) 页）· PDF 原页，文字层的公式、图表和分栏请以图为准。"
        let started=ProcessInfo.processInfo.systemUptime
        var sections=[[String:Any]](),pageBytes=0,characters=0,firstText=""
        func retry(_ n:Int,_ reason:String)->ImportIssue{
            if first==n {return ImportIssue("第 \(n) 页\(reason)，请单独导出该页或降低原件分辨率。")}
            return ImportIssue("处理到第 \(n) 页时\(reason)，未导入本批。请先选第 \(first)–\(n-1) 页，再从第 \(n) 页继续。")
        }
        func checkTime(_ n:Int)throws{
            if Task.isCancelled{throw ImportIssue("已取消本批导入。")}
            if ProcessInfo.processInfo.systemUptime-started>40 {throw retry(n,"处理时间过长")}
        }
        for n in first...last {
            try checkTime(n)
            try autoreleasepool {
                guard let page=pdf.page(at:n-1),let ref=page.pageRef else {throw ImportIssue("无法打开第 \(n) 页，请核对原文件。")}
                var image=try render(ref,n,total)
                try checkTime(n)
                var (body,hasText)=pageText(page,n)
                if recognize && !hasText {
                    let lines=ocr(image)
                    if !lines.isEmpty {
                        body=["【需对照原件】第 \(n) 页为本机识别文字，请核对原图。"]+lines
                        hasText=true
                    }
                }
                image["hasText"]=hasText
                if n==first{firstText=String(body.joined().prefix(80))}
                let block:[String:Any]=["id":"p\(n)","title":"第 \(n) 页","originalPage":image,"body":body]
                let size=try JSONSerialization.data(withJSONObject:block,options:.withoutEscapingSlashes).count
                pageBytes+=size+1
                characters+=body.reduce(0){$0+$1.utf16.count+1}
                if pageBytes>maxUnitBytes-4096 {throw retry(n,"图文合计超过 7 MB")}
                if characters>498000 {throw retry(n,"文字超过单个单元的上限")}
                sections.append(block)
            }
        }
        try checkTime(last)
        let subject=subjects.first{source.name.contains($0)} ?? subjects.first{firstText.contains($0)} ?? "自选资料"
        let unit:[String:Any]=["version":1,"title":title,"subject":subject,"source":origin,"sections":sections,"questions":[]]
        let bytes=try JSONSerialization.data(withJSONObject:unit,options:[.sortedKeys,.withoutEscapingSlashes])
        guard bytes.count<=maxUnitBytes else{throw retry(last,"图文合计超过 7 MB")}
        return packet(source.name,bytes)
    }

    private static func pageText(_ page:PDFPage,_ n:Int)->([String],Bool){
        let tooLong=(["【需对照原件】第 \(n) 页文字过多，仅保留原页图。"],false)
        guard page.numberOfCharacters<=150000 else{return tooLong}
        let raw=page.string ?? ""
        guard raw.utf16.count<=150000 else{return tooLong}
        let lines=raw.replacingOccurrences(of:"\0",with:"").split(whereSeparator:\.isNewline)
          .map{$0.trimmingCharacters(in:.whitespacesAndNewlines)}.filter{!$0.isEmpty}
        guard lines.count<=6000 else{return tooLong}
        if lines.isEmpty {return (["【需对照原件】第 \(n) 页没有可提取的文字，请查看原页图。"],false)}
        if needsCheck(page,raw) {
            return (["【需对照原件】第 \(n) 页有图形、特殊符号或文字较少，请核对原页图。"]+lines,true)
        }
        return (lines,true)
    }

    // Bound declared image sizes before Core Graphics starts decoding XObjects.
    // A page can reuse resources via its page tree or nested form objects.
    private static func checkImages(_ ref:CGPDFPage,_ page:Int)throws{
        var seen=Set<CGPDFDictionaryRef>(),remaining=4096,valid=true
        func visit(_ dict:CGPDFDictionaryRef,_ depth:Int){
            guard valid,seen.insert(dict).inserted else{return}
            guard depth<=16 else{valid=false;return}
            var resources:CGPDFDictionaryRef?,objects:CGPDFDictionaryRef?
            if !CGPDFDictionaryGetDictionary(dict,"Resources",&resources) {
                var parent:CGPDFDictionaryRef?
                if CGPDFDictionaryGetDictionary(dict,"Parent",&parent),let parent{visit(parent,depth+1)}
                return
            }
            guard let resources,CGPDFDictionaryGetDictionary(resources,"XObject",&objects),let objects else{return}
            CGPDFDictionaryApplyBlock(objects,{_,item,_ in
                remaining-=1
                if remaining<0 {valid=false;return false}
                var stream:CGPDFStreamRef?,type:UnsafePointer<CChar>?
                guard CGPDFObjectGetValue(item,.stream,&stream), let stream,
                      let entry=CGPDFStreamGetDictionary(stream),
                      CGPDFDictionaryGetName(entry,"Subtype",&type),let type else{return true}
                if strcmp(type,"Form")==0 {visit(entry,depth+1)}
                if strcmp(type,"Image")==0 {
                    var w:CGPDFInteger=0,h:CGPDFInteger=0
                    valid=CGPDFDictionaryGetInteger(entry,"Width",&w) && CGPDFDictionaryGetInteger(entry,"Height",&h)
                       && (1...40000).contains(w) && (1...40000).contains(h) && w*h<=100000000
                }
                return valid
            },nil)
        }
        if let dict=ref.dictionary{visit(dict,0)}
        guard valid else{throw ImportIssue("第 \(page) 页包含尺寸异常或结构过于复杂的图片，请降低分辨率后再导入。")}
    }

    // Draw only the visible page content. No navigation, annotations, attachments or links.
    private static func render(_ ref:CGPDFPage,_ n:Int,_ total:Int)throws->[String:Any]{
        let box=ref.getBoxRect(.cropBox).intersection(ref.getBoxRect(.mediaBox))
        let failure=ImportIssue("第 \(n) 页无法生成清晰的原页图，请检查尺寸或单独导出该页。")
        try checkImages(ref,n)
        guard !box.isNull,!box.isEmpty,
              [box.minX,box.minY,box.maxX,box.maxY].allSatisfy({$0.isFinite && abs($0)<1e7}),
              min(box.width,box.height)>=1,max(box.width,box.height)/min(box.width,box.height)<=20,
              let space=CGColorSpace(name:CGColorSpace.sRGB) else{throw failure}
        let rotated=ref.rotationAngle%180 != 0
        for (edge,quality) in [(2400,0.88),(2000,0.79),(1680,0.72)] {
            let ratio=CGFloat(edge)/max(box.width,box.height)
            let w=Int(((rotated ? box.height:box.width)*ratio).rounded())
            let h=Int(((rotated ? box.width:box.height)*ratio).rounded())
            let rect=CGRect(x:0,y:0,width:w,height:h)
            let matrix=ref.getDrawingTransform(.cropBox,rect:rect,rotate:0,preserveAspectRatio:true)
            guard [matrix.a,matrix.b,matrix.c,matrix.d,matrix.tx,matrix.ty].allSatisfy(\.isFinite),
                  let ctx=CGContext(data:nil,width:w,height:h,bitsPerComponent:8,bytesPerRow:0,space:space,
                                    bitmapInfo:CGImageAlphaInfo.noneSkipLast.rawValue) else{throw failure}
            ctx.setFillColor(red:1,green:1,blue:1,alpha:1)
            ctx.fill(rect)
            ctx.interpolationQuality = .high
            ctx.concatenate(matrix)
            ctx.clip(to:box)
            ctx.drawPDFPage(ref)
            if let output=try encodedPage(ctx,n,total,quality){return output}
        }
        throw failure
    }
    private static func encodedPage(_ ctx:CGContext,_ n:Int,_ total:Int,_ quality:Double)throws->[String:Any]?{
        // Encode only new sRGB pixels. Never copy camera EXIF, location, XMP or thumbnails.
        let output=NSMutableData()
        guard let page=ctx.makeImage(),let dest=CGImageDestinationCreateWithData(output,"public.jpeg" as CFString,1,nil)
        else {throw ImportIssue("第 \(n) 页无法编码为图片。")}
        CGImageDestinationAddImage(dest,page,[kCGImageDestinationLossyCompressionQuality:quality] as CFDictionary)
        guard CGImageDestinationFinalize(dest),output.length>0 else{throw ImportIssue("第 \(n) 页图片未生成。")}
        guard output.length<=2250000 else{return nil}
        return ["page":n,"total":total,"width":page.width,"height":page.height,"jpeg":(output as Data).base64EncodedString()]
    }
    private static func packet(_ name:String,_ bytes:Data)->[String:String]{
        let id=SHA256.hash(data:bytes).map{String(format:"%02x",$0)}.joined()
        return ["name":name,"id":id,"ext":"json","raw":String(decoding:bytes,as:UTF8.self)]
    }
}

extension DocumentImport {
    /// Files selected together become a single unit. A failed page aborts the complete batch.
    private static func ocr(_ page:[String:Any])->[String]{
        guard let jpeg=page["jpeg"] as? String,let bytes=Data(base64Encoded:jpeg) else{return []}
        let request=VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.recognitionLanguages=["zh-Hans","en-US"]
        request.usesLanguageCorrection=false
        do{try VNImageRequestHandler(data:bytes,options:[:]).perform([request])}catch{return []}
        let text=(request.results ?? []).compactMap{$0.topCandidates(1).first?.string}
        return text.count<=5000 && text.joined().utf16.count<=100000 ? text : []
    }
    static func imageUnit(_ urls:[URL],recognize:Bool=false)throws->[String:String]{
        guard (1...maxImagePages).contains(urls.count) else{throw ImportIssue("一次请选择 1 至 \(maxImagePages) 张图片。")}
        guard urls.allSatisfy({$0.isFileURL && imageExtensions.contains($0.pathExtension.lowercased())}) else{
            throw ImportIssue("请选择本地 PNG、JPG、JPEG 或 HEIC 图片。")
        }
        let sorted=urls.sorted{a,b in
            let order=a.lastPathComponent.localizedStandardCompare(b.lastPathComponent)
            return order == .orderedSame ? a.path<b.path:order == .orderedAscending
        }
        let names=sorted.map{$0.lastPathComponent.components(separatedBy:.newlines).joined(separator:" ")}
        let stem=String((names[0] as NSString).deletingPathExtension.prefix(120))
        let title=names.count==1 ? stem:stem+" 等 \(names.count) 张"
        let origin="本机图片 · "+names.joined(separator:"、")
        let until=ProcessInfo.processInfo.systemUptime+40
        var sections=[[String:Any]](),used=0
        for (i,url) in sorted.enumerated(){
            let name=names[i],n=i+1
            do {
                let section:[String:Any]=try autoreleasepool {
                    guard !Task.isCancelled else{throw ImportIssue("已取消本批导入。")}
                    let data=try read(url,limitMB:48)
                    var image=try imagePage(data,url.pathExtension.lowercased(),n,names.count)
                    let lines=recognize ? ocr(image) : []
                    image["hasText"] = !lines.isEmpty
                    return ["id":"p\(n)","title":"第 \(n) 页 · "+name,"originalPage":image,"references":[name],
                            "body":lines.isEmpty ? ["【需对照原件】第 \(n) 页为图片，请查看原页图。"] : ["【需对照原件】第 \(n) 页为本机识别文字，请核对原图。"]+lines]
                }
                used+=try JSONSerialization.data(withJSONObject:section,options:.withoutEscapingSlashes).count+1
                if used>maxUnitBytes {throw ImportIssue("本批超过 7 MB，请从这张起另选一批。")}
                guard !Task.isCancelled,ProcessInfo.processInfo.systemUptime<=until else{throw ImportIssue("已取消或用时过长，请减少本批图片数量。")}
                sections.append(section)
            }catch let e as ImportIssue{throw ImportIssue("第 \(n) 张「\(name)」· "+e.localizedDescription)}
        }
        let subject=subjects.first{origin.contains($0)} ?? "自选资料"
        let unit:[String:Any]=["version":1,"title":title,"subject":subject,"source":origin,"sections":sections,"questions":[]]
        let bytes=try JSONSerialization.data(withJSONObject:unit,options:[.sortedKeys,.withoutEscapingSlashes])
        guard bytes.count<=maxUnitBytes else{throw ImportIssue("本批图片和来源信息合计超过 7 MB，请少选一张后重试。")}
        return packet(title,bytes)
    }

    private static func imagePage(_ data:Data,_ ext:String,_ n:Int,_ total:Int)throws->[String:Any]{
        let allowed=["png":"public.png","jpg":"public.jpeg","jpeg":"public.jpeg","heic":"public.heic","webp":"org.webmproject.webp","tiff":"public.tiff","tif":"public.tiff","gif":"com.compuserve.gif","bmp":"com.microsoft.bmp"]
        let corrupt=ImportIssue("图片不完整、格式与扩展名不符，或不是单幅静态图片。")
        let heic=ImportIssue("本机无法解码这张 HEIC。请检查文件，或用「预览」导出 JPEG、PNG 后再导入。")
        if ext=="heic",!(CGImageSourceCopyTypeIdentifiers() as NSArray).contains("public.heic"){throw heic}
        let options=[kCGImageSourceShouldCache:false] as CFDictionary
        guard let source=CGImageSourceCreateWithData(data as CFData,options),
              let type=CGImageSourceGetType(source),type as String==allowed[ext],
              CGImageSourceGetCount(source)==1,CGImageSourceGetStatus(source) == .statusComplete,
              let meta=CGImageSourceCopyPropertiesAtIndex(source,0,options) as? [CFString:Any],
              let w=meta[kCGImagePropertyPixelWidth] as? Int,let h=meta[kCGImagePropertyPixelHeight] as? Int else{throw corrupt}
        if ext=="png" {
            guard data.suffix(12).elementsEqual([0,0,0,0,73,69,78,68,174,66,96,130]) else{throw corrupt}
        }else if ext=="jpg"||ext=="jpeg" {
            guard data.starts(with:[255,216,255]),data.suffix(2).elementsEqual([255,217]) else{throw corrupt}
        }
        guard (1...40000).contains(w),(1...40000).contains(h),w*h<=100000000 else {
            throw ImportIssue("图片尺寸超限，最长边不超过 40000 像素，总像素不超过 1 亿。")
        }
        let thumbnailOptions:[CFString:Any]=[kCGImageSourceCreateThumbnailFromImageAlways:true,
            kCGImageSourceCreateThumbnailWithTransform:true,kCGImageSourceThumbnailMaxPixelSize:min(2400,max(w,h)),
            kCGImageSourceShouldCacheImmediately:true]
        guard let pixels=CGImageSourceCreateThumbnailAtIndex(source,0,thumbnailOptions as CFDictionary),
              CGImageSourceGetStatusAtIndex(source,0) == .statusComplete,
              let space=CGColorSpace(name:CGColorSpace.sRGB) else{throw ext=="heic" ? heic:corrupt}
        for (edge,quality) in [(2400,0.9),(2000,0.8),(1680,0.72)] {
            let scale=min(1,CGFloat(edge)/CGFloat(max(pixels.width,pixels.height)))
            let width=max(1,Int((CGFloat(pixels.width)*scale).rounded()))
            let height=max(1,Int((CGFloat(pixels.height)*scale).rounded()))
            let rect=CGRect(x:0,y:0,width:width,height:height)
            guard let ctx=CGContext(data:nil,width:width,height:height,bitsPerComponent:8,bytesPerRow:0,
                                    space:space,bitmapInfo:CGImageAlphaInfo.noneSkipLast.rawValue) else{throw corrupt}
            ctx.setFillColor(red:1,green:1,blue:1,alpha:1)
            ctx.fill(rect)
            ctx.interpolationQuality = .high
            ctx.draw(pixels,in:rect)
            if let page=try encodedPage(ctx,n,total,quality){return page}
        }
        throw ImportIssue("这张图片压缩后仍然过大，请缩小后重试。")
    }
}

extension DocumentImport {
    /// Return nothing on the first invalid row. The caller must also run Core.parse on every
    /// result before staging the batch; that layer owns model, media and question policy.
    static func courseFiles(_ urls:[URL])throws->[[String:String]]{
        guard (1...20).contains(urls.count) else{throw ImportIssue("一次可选 1 至 20 份课程文件。")}
        var rows=[[String:String]](),bytes=0
        for url in urls.sorted(by:{$0.lastPathComponent.localizedStandardCompare($1.lastPathComponent) == .orderedAscending}) {
            do {
                let group:[[String:String]]
                switch url.pathExtension.lowercased() {
                case "jsonl": group=try jsonLines(url)
                case "json":
                    let data=try read(url,limitMB:8)
                    guard String(data:data,encoding:.utf8) != nil else{throw ImportIssue("请使用 UTF-8 编码。")}
                    group=[packet(url.lastPathComponent,data)]
                default:throw ImportIssue("课程包只支持 JSON 和 JSONL。")
                }
                bytes += group.reduce(0){$0+($1["raw"]?.utf8.count ?? 0)}
                guard bytes<=32*1024*1024 else{throw ImportIssue("本批课程内容超过 32 MiB，请分批选择。")}
                rows.append(contentsOf:group)
            }catch{throw ImportIssue(url.lastPathComponent+" · "+error.localizedDescription)}
        }
        return rows
    }

    static func jsonLines(_ url:URL)throws->[[String:String]]{
        guard url.isFileURL,url.pathExtension.lowercased()=="jsonl" else{throw ImportIssue("请选择本地 JSONL 文件。")}
        let data=try read(url,limitMB:8)
        let filename=url.lastPathComponent.components(separatedBy:.newlines).joined(separator:" ")
        var results=[[String:String]](),line=0
        var start=data.starts(with:[0xef,0xbb,0xbf]) ? 3:0
        // Scan LF bytes directly so CRLF counts as one break and a Unicode line separator
        // inside a JSON string is not misread as a new record.
        while start<data.count {
            if Task.isCancelled {throw ImportIssue("已取消 JSONL 导入。")}
            line+=1
            let end=data[start...].firstIndex(of:10) ?? data.count
            var lo=start,hi=end
            start=end+1
            while lo<hi && (data[lo]==32 || data[lo]==9 || data[lo]==13){lo+=1}
            while hi>lo && (data[hi-1]==32 || data[hi-1]==9 || data[hi-1]==13){hi-=1}
            if lo==hi{continue}
            let whereAt="第 \(line) 行"
            guard results.count<20 else{throw ImportIssue("\(whereAt) 超出 20 个单元的上限，请分批导入。")}
            let bytes=Data(data[lo..<hi])
            let file=try autoreleasepool{()throws->[String:String] in
                guard bytes.first==123,String(data:bytes,encoding:.utf8) != nil,
                      let unit=(try? JSONSerialization.jsonObject(with:bytes)) as? [String:Any] else{
                    throw ImportIssue("\(whereAt) 无法读取。请使用 UTF-8 编码，每行写一个完整的单元对象。")
                }
                guard isUnit(unit) else{
                    throw ImportIssue("\(whereAt) 不是完整的 Lumo 单元。请检查版本、科目、标题、来源、小节和练习清单。逐题登记不能直接导入。")
                }
                return packet(filename+" · "+whereAt,bytes)
            }
            results.append(file)
        }
        guard !results.isEmpty else{throw ImportIssue("JSONL 文件没有可导入的单元。")}
        return results
    }
    private static func isUnit(_ unit:[String:Any])->Bool{
        func text(_ v:Any?)->Bool{
            guard let s=v as? String else{return false}
            return !s.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty
        }
        func integer(_ v:Any?)->Int?{
            guard let n=v as? NSNumber,CFGetTypeID(n) != CFBooleanGetTypeID() else{return nil}
            return n as? Int
        }
        guard integer(unit["version"])==1,["subject","title","source"].allSatisfy({text(unit[$0])}),
              let sections=unit["sections"] as? [[String:Any]],(1...500).contains(sections.count),
              let questions=unit["questions"] as? [[String:Any]] else{return false}
        var ids=Set<String>(),questionIDs=Set<String>()
        for item in sections {
            guard let id=item["id"] as? String,text(id),ids.insert(id).inserted,text(item["title"]),
                  let body=item["body"] as? [String],!body.isEmpty,body.allSatisfy(text) else{return false}
        }
        for q in questions {
            guard let id=q["id"] as? String,text(id),questionIDs.insert(id).inserted,
                  let section=q["section"] as? String,ids.contains(section),
                  text(q["source"]),text(q["stem"]) else{return false}
            if q["kind"] as? String == "written" {
                guard q["options"] == nil,q["key"] == nil,
                      ["evidence","hint","reason","detail","reference"].allSatisfy({q[$0] == nil || text(q[$0])})
                else{return false}
                if let value=q["rubric"] {
                    guard let points=value as? [String],!points.isEmpty,points.allSatisfy(text) else{return false}
                }
                continue
            }
            guard ["evidence","hint","reason","detail"].allSatisfy({text(q[$0])}),
                  let options=q["options"] as? [String],(2...9).contains(options.count),options.allSatisfy(text),
                  let key=integer(q["key"]),options.indices.contains(key) else{return false}
        }
        return true
    }
}

private final class Report {
    var count=0,characters=0,sections=0,nodes=0
    private var lines=[String](),hints=[String]()
    private let until=ProcessInfo.processInfo.systemUptime+40
    func check()throws{
        if ProcessInfo.processInfo.systemUptime>until||Task.isCancelled{throw ImportIssue("提取已取消或用时过长，请按单元拆分后重试。")}
    }
    func line(_ s:String)throws{
        if s.hasPrefix("#"){sections+=1}
        characters+=s.utf16.count+1
        guard characters<499000,sections<=499,lines.count<=60000 else {throw ImportIssue.oversized}
        lines.append(s)
    }
    func warn(_ place:String,_ issue:String)throws{
        if hints.count<3{hints.append(place)}
        try line("【需对照原件】\(place) · \(issue)。")
    }
    func paragraph(_ s:String)throws{
        let v=s.replacingOccurrences(of:"\0",with:"").trimmingCharacters(in:.whitespacesAndNewlines)
        if v.isEmpty{return}
        let plain=v.replacingOccurrences(of:"〔原件图形〕",with:"").replacingOccurrences(of:"〔原件公式〕",with:"")
        if plain.unicodeScalars.contains(where:CharacterSet.alphanumerics.contains){count+=1}
        try line(v.hasPrefix("#") ? "＃"+String(v.dropFirst()):v)
    }
    func finish(pdf:Bool=false)throws->String{
        guard count>0 else{
            let location=hints.isEmpty ? "" : "（"+hints.joined(separator:"、")+"）"
            if pdf {throw ImportIssue("没有可提取的正文\(location)。可用「导入 PDF 原页」保留图像。需要文字时，请先在本机 OCR 并核对。")}
            throw ImportIssue("没有可提取的正文\(location)。若为扫描件，请先在本机 OCR 并核对。")
        }
        return lines.joined(separator:"\n")
    }
}

// Decode only explicitly requested XML entries, never extract files or open embedded objects.
private struct OfficeZIP {
    struct Part {let offset:Int,compressed:Int,size:Int,method:Int,crc:UInt32}
    var parts=[String:Part]()
    private let data:Data
    init(_ bytes:Data)throws{
        data=bytes
        guard bytes.count>=22 else{throw ImportIssue.damaged}
        try bytes.withUnsafeBytes{(raw:UnsafeRawBufferPointer) in
            func small(_ i:Int)->Int{Int(UInt16(littleEndian:raw.loadUnaligned(fromByteOffset:i,as:UInt16.self)))}
            func word(_ i:Int)->UInt32{UInt32(littleEndian:raw.loadUnaligned(fromByteOffset:i,as:UInt32.self))}
            let n=raw.count
            guard let end=stride(from:n-22,through:max(n-65557,0),by:-1).first(where:{word($0)==0x06054b50 && $0+22+small($0+20)==n}),
                  word(end+4)==0,small(end+8)==small(end+10),small(end+10)>0,small(end+10)<=4096 else{throw ImportIssue.damaged}
            let central=Int(word(end+16))
            guard central+Int(word(end+12))==end else{throw ImportIssue.damaged}
            var i=central,total=0,keys=Set<String>(),ranges=[Range<Int>]()
            for _ in 0..<small(end+10){
                guard i+46<=end,word(i)==0x02014b50 else {throw ImportIssue.damaged}
                let size=Int(word(i+24)),packed=Int(word(i+20)),nameLen=small(i+28),flags=small(i+8),method=small(i+10)
                let next=i+46+nameLen+small(i+30)+small(i+32)
                guard next<=end,nameLen>0,nameLen<=512,flags & 0xf7f1 == 0,method==0||method==8,
                      small(i+34)==0,(word(i+38)>>16)&0xf000 != 0xa000,
                      let name=String(bytes:raw[i+46..<i+46+nameLen],encoding:.utf8),
                      !name.hasPrefix("/"),!name.contains("\\"),!name.contains(":"),!name.contains("\0"),
                      !name.split(separator:"/").contains(where:{$0=="."||$0==".."}),
                      keys.insert(name.lowercased()).inserted else{throw ImportIssue.unsafeArchive}
                if name.lowercased().hasSuffix("vbaproject.bin"){throw ImportIssue("不支持包含宏的 Office 文件。")}
                total+=size
                guard total<=128*1024*1024,size<=max(1024*1024,packed*250) else{throw ImportIssue.oversized}
                let local=Int(word(i+42))
                guard local+30<=central,word(local)==0x04034b50,small(local+6)==flags,small(local+8)==method,
                      small(local+26)==nameLen else {throw ImportIssue.damaged}
                let start=local+30+nameLen+small(local+28)
                guard start+packed<=central,raw[local+30..<local+30+nameLen].elementsEqual(raw[i+46..<i+46+nameLen]),
                      flags&8 != 0 || (word(local+14)==word(i+16)&&Int(word(local+18))==packed&&Int(word(local+22))==size)
                    else{throw ImportIssue.damaged}
                ranges.append(local..<start+packed)
                parts[name]=Part(offset:start,compressed:packed,size:size,method:method,crc:word(i+16))
                i=next
            }
            guard i==end else{throw ImportIssue.damaged}
            ranges.sort{$0.lowerBound<$1.lowerBound}
            for (a,b) in zip(ranges,ranges.dropFirst()) where a.upperBound>b.lowerBound{throw ImportIssue.damaged}
        }
    }
    func xml(_ name:String)throws->String{
        guard let p=parts[name],p.size>0,p.compressed>0 else {throw ImportIssue("缺少文档内容 \(name)，请检查原件。")}
        guard p.size<=12*1024*1024 else{throw ImportIssue.oversized}
        var dst=Data(count:p.size+1)
        try dst.withUnsafeMutableBytes{(out:UnsafeMutableRawBufferPointer) in
            try data.withUnsafeBytes{(raw:UnsafeRawBufferPointer) in
                let input=raw.baseAddress!.advanced(by:p.offset)
                if p.method==0{
                    guard p.size==p.compressed else {throw ImportIssue.damaged}
                    out.baseAddress!.copyMemory(from:input,byteCount:p.size)
                }else{
                    var z=z_stream()
                    guard inflateInit2_(&z,-MAX_WBITS,ZLIB_VERSION,Int32(MemoryLayout<z_stream>.size))==Z_OK else{throw ImportIssue.damaged}
                    defer{inflateEnd(&z)}
                    z.next_in=UnsafeMutablePointer(mutating:input.assumingMemoryBound(to:Bytef.self))
                    z.avail_in=uInt(p.compressed);z.next_out=out.bindMemory(to:Bytef.self).baseAddress
                    z.avail_out=uInt(out.count)
                    guard inflate(&z,Z_FINISH)==Z_STREAM_END,z.total_in==p.compressed,z.total_out==p.size else{throw ImportIssue.damaged}
                }
                guard crc32(0,out.bindMemory(to:Bytef.self).baseAddress,uInt(p.size))==p.crc else{throw ImportIssue.damaged}
            }
        }
        dst.removeLast()
        guard let s=String(data:dst,encoding:.utf8),!s.contains("\0"),!s.contains("<!DOCTYPE"),!s.contains("<!ENTITY") else{throw ImportIssue.unsafeXML}
        return s
    }
}

// The parser processes XML text nodes only. Hyperlinks, field codes, drawings and external parts are inert.
private final class OfficeParser:NSObject,XMLParserDelegate {
    enum Mode{case word,styles,presentation,relations,slide}
    let out:Report,mode:Mode
    var page="",issues=Set<String>(),headings=Set<String>(),ids=[String](),links=[String:String]()
    private var depth=0,skip=0,paragraphNo=0,nextBlockAt=1,textNode=false,inParagraph=false,isHeading=false
    private var current="",style="",scriptStyle="",tableDepth=0,cells=[String](),cell=[String]()
    private var failure:Error?,expected="",found=false
    init(_ out:Report,_ mode:Mode){self.out=out;self.mode=mode}
    func run(_ s:String,root:String)throws{
        expected=root
        try out.check()
        let parser=XMLParser(data:Data(s.utf8))
        parser.delegate=self
        parser.shouldResolveExternalEntities=false
        parser.externalEntityResolvingPolicy = .never
        let ok=parser.parse()
        if let error=failure{throw error}
        guard ok,found,depth==0 else{throw ImportIssue("文档 XML 结构不完整，请检查"+(page.isEmpty ? "原件":page)+"。")}
    }
    private func emit(_ parser:XMLParser,_ f:()throws->Void){
        do{try f()}catch{failure=error;parser.abortParsing()}
    }
    private func heading(_ s:String)->Bool{
        let name=s.lowercased().replacingOccurrences(of:" ",with:"")
        return name.hasPrefix("heading")||name.hasPrefix("标题")||name=="title"
    }
    // Word files can have no structural headings. Use a source paragraph as a locator, never infer a page number.
    private func locator(_ number:Int)throws{
        if mode == .word && number>=nextBlockAt{
            try out.line("## 原件第 \(number) 段起")
            nextBlockAt=number+35
        }
    }
    func parser(_ parser:XMLParser,didStartElement element:String,namespaceURI:String?,qualifiedName:String?,attributes values:[String:String]){
        depth+=1;out.nodes+=1
        let tag=String(element.split(separator:":").last ?? "")
        if depth==1{found=tag==expected}
        guard depth<=90,out.nodes<=350000,values.count<=128 else{
            failure=ImportIssue.oversized;parser.abortParsing();return
        }
        if out.nodes%1024==0{emit(parser){try out.check()}}
        if skip>0{return}
        func attr(_ key:String)->String{values["w:"+key] ?? values[key] ?? ""}
        switch mode{
        case .presentation:
            if tag=="sldId"{
                let rid=values["r:id"] ?? ""
                if rid.isEmpty{failure=ImportIssue.damaged;parser.abortParsing()}else{ids.append(rid)}
            }
            return
        case .relations:
            if tag=="Relationship",values["Type"]?.hasSuffix("/slide")==true,let id=values["Id"],let target=values["Target"]{
                guard links[id]==nil,values["TargetMode"] != "External" else{failure=ImportIssue.unsafeArchive;parser.abortParsing();return}
                links[id]=target
            }
            return
        case .styles:
            if tag=="style"{style=attr("styleId")}
            if tag=="name",heading(attr("val")),!style.isEmpty{headings.insert(style)}
            return
        default:break
        }
        switch tag{
        case "p":
            paragraphNo+=1;current="";inParagraph=true;isHeading=false
        case "t":textNode=inParagraph
        case "tab","br","cr":if inParagraph{current+="　"}
        case "vertAlign":
            let v=attr("val")
            scriptStyle=["subscript","superscript"].contains(v) ? v : ""
        case "rPr":
            if mode == .slide,let n=Int(attr("baseline")),n != 0{
                scriptStyle=n<0 ? "subscript":"superscript"
            }
        case "pStyle":isHeading=heading(attr("val"))||headings.contains(attr("val"))
        case "outlineLvl":if (Int(attr("val")) ?? 10)<9{isHeading=true}
        case "tbl":
            if tableDepth>0{issues.insert("嵌套表格");skip=depth}
            else{
                emit(parser){try locator(paragraphNo+1)}
                tableDepth=1;issues.insert("表格已按行展开，请核对合并单元格")
            }
        case "tr":cells=[]
        case "tc":cell=[]
        case "oMath","oMathPara":
            issues.insert("公式")
            if inParagraph{current+="〔原件公式〕"}
            skip=depth
        case "drawing","pict","pic","object","oleObj","chart","relIds","altChunk","control","txbxContent","sym":
            issues.insert("图片、图表或嵌入对象")
            if inParagraph{current+="〔原件图形〕"}
            skip=depth
        case "blip","videoFile","audioFile","timing","transition":issues.insert("背景图形、多媒体或动画")
        case "fldChar","instrText","fldSimple":issues.insert("动态域或自动生成内容")
        case "numPr":issues.insert("自动编号")
        case "footnoteReference","endnoteReference","commentReference":issues.insert("脚注、尾注或批注")
        case "del","moveFrom","Fallback":skip=depth
        default:break
        }
    }
    func parser(_ parser:XMLParser,foundCharacters value:String){
        guard textNode,skip==0 else{return}
        guard current.utf8.count+value.utf8.count<=1_500_000 else{
            failure=ImportIssue.oversized;parser.abortParsing();return
        }
        if scriptStyle.isEmpty{current+=value}
        else{
            let digits=Array(scriptStyle=="subscript" ? "₀₁₂₃₄₅₆₇₈₉₊₋":"⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻")
            for c in value{
                if let v=c.wholeNumberValue,v<10{current.append(digits[v])}
                else if c=="+"||c=="-"||c=="−"{current.append(digits[c=="+" ? 10:11])}
                else{current.append(c)}
            }
            issues.insert("上下标")
        }
    }
    func parser(_ parser:XMLParser,foundCDATA data:Data){
        if let value=String(data:data,encoding:.utf8){self.parser(parser,foundCharacters:value)}
    }
    func parser(_ parser:XMLParser,didEndElement element:String,namespaceURI:String?,qualifiedName:String?){
        defer{depth-=1}
        if skip>0{if depth==skip{skip=0};return}
        guard mode == .word||mode == .slide else{return}
        let tag=String(element.split(separator:":").last ?? "")
        switch tag{
        case "t":textNode=false
        case "r":scriptStyle=""
        case "tc":cells.append(cell.joined(separator:"／"))
        case "tr":
            if !cells.isEmpty{emit(parser){try out.paragraph(cells.joined(separator:" ｜ "))}}
        case "tbl":tableDepth=0
        case "p":
            textNode=false;inParagraph=false
            emit(parser){
                let s=current.trimmingCharacters(in:.whitespacesAndNewlines)
                if tableDepth>0{if !s.isEmpty{cell.append(s)}}
                else if mode == .word&&isHeading && !s.isEmpty{
                    try out.line("## "+s)
                    nextBlockAt=paragraphNo+35
                }
                else if !s.isEmpty{
                    try locator(paragraphNo)
                    try out.paragraph(s)
                }
                if mode == .word && !issues.isEmpty{
                    try out.warn("原件第 \(paragraphNo) 段",issues.sorted().joined(separator:"、"))
                    issues.removeAll()
                }
            }
        default:break
        }
    }
}

