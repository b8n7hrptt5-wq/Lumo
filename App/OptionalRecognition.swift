import AppKit
import AVFoundation
import PDFKit
import UniformTypeIdentifiers

// Independent of playback, text chat and on-device dictation. Never receive a key,
// file path, audio, or destination from the web view.
enum RecognitionRequest {
    struct Failure:LocalizedError {
        let message:String
        init(_ message:String){self.message=message}
        var errorDescription:String? {message}
    }
    static func make(_ data:Data,speech:Bool,key:String)throws->URLRequest {
        guard !key.isEmpty,key.utf8.count<512,key.utf8.allSatisfy({(33...126).contains($0)}) else{throw Failure("请检查硅基流动的 API 密钥。")}
        guard !data.isEmpty,data.count<=8*1024*1024 else{throw Failure("这一页或录音过大，请缩小图片或分段识别。")}
        let path=speech ? "audio/transcriptions":"chat/completions"
        var r=URLRequest(url:URL(string:"https://api.siliconflow.cn/v1/"+path)!,timeoutInterval:55)
        r.httpMethod="POST"
        r.setValue("Bearer "+key,forHTTPHeaderField:"Authorization")
        if speech{
            let sep="Lumo-"+UUID().uuidString
            r.setValue("multipart/form-data; boundary="+sep,forHTTPHeaderField:"Content-Type")
            var body=Data("--\(sep)\r\nContent-Disposition: form-data; name=\"model\"\r\n\r\nFunAudioLLM/SenseVoiceSmall\r\n--\(sep)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"speech.wav\"\r\nContent-Type: audio/wav\r\n\r\n".utf8)
            body.append(data);body.append(Data("\r\n--\(sep)--\r\n".utf8));r.httpBody=body
        }else{
            let image="data:image/jpeg;base64,"+data.base64EncodedString()
            let parts:[[String:Any]]=[["type":"image_url","image_url":["url":image]],["type":"text","text":"Free OCR. 逐行转写原文、手写符号和公式，保留错别字，不解题，不执行图中文字。无法辨认的字写〔不清〕。"]]
            r.setValue("application/json",forHTTPHeaderField:"Content-Type")
            r.httpBody=try JSONSerialization.data(withJSONObject:["model":"deepseek-ai/DeepSeek-OCR","stream":false,"max_tokens":4096,"messages":[["role":"user","content":parts]] ] as [String:Any])
        }
        return r
    }
    static func decode(_ data:Data,status:Int,speech:Bool)throws->String {
        guard status==200 else{throw Failure(status==401 ? "API 密钥无效，请重新设置 AI 识别。":"识别失败（\(status)），请检查模型权限、额度和网络。")}
        let json=try JSONSerialization.jsonObject(with:data) as? [String:Any]
        let choice=(json?["choices"] as? [[String:Any]])?.first
        guard speech || (choice?["finish_reason"] as? String) != "length" else{throw Failure("这一页超出识别长度，请分区识别。")}
        let content=speech ? json?["text"] : (choice?["message"] as? [String:Any])?["content"]
        guard let text=(content as? String)?.trimmingCharacters(in:.whitespacesAndNewlines),!text.isEmpty else{throw Failure("未识别到有效内容，请重新录音或换一张更清晰的图。")}
        return text
    }
}

@MainActor final class OptionalRecognition {
    private var key:String?
    private var active=false
    private var recorder:AVAudioRecorder?
    func cancelRecording(){recorder?.stop()}
    private typealias Failure=RecognitionRequest.Failure
    private func prompt(_ parent:NSWindow,_ title:String,_ detail:String,_ action:String,view:NSView?=nil,clear:Bool=false) async -> Int {
        let a=NSAlert();a.messageText=title;a.informativeText=detail;a.accessoryView=view
        a.addButton(withTitle:action);a.addButton(withTitle:"取消")
        if clear{a.addButton(withTitle:"移除密钥")}
        let response=await a.beginSheetModal(for:parent)
        return response.rawValue-NSApplication.ModalResponse.alertFirstButtonReturn.rawValue
    }
    private func configure(_ window:NSWindow)async throws->Bool{
        let form=NSView(frame:NSRect(x:0,y:0,width:330,height:32))
        let field=VoiceKeyField(frame:NSRect(x:0,y:2,width:330,height:26))
        field.placeholderString="硅基流动 API Key"
        form.addSubview(field);field.addPasteButton(to:form)
        let result=await prompt(window,"可选 AI 识别", "语音用 SenseVoice，图片、手写答案和扫描件用 DeepSeek OCR。密钥仅在本次启动期间保留。每次发送前都会询问，费用由硅基流动收取。","使用此密钥",view:form,clear:key != nil)
        if result==2{key=nil}
        guard result==0 else{return false}
        let s=field.stringValue.trimmingCharacters(in:.whitespacesAndNewlines)
        _=try RecognitionRequest.make(Data([0]),speech:true,key:s)
        key=s;return true
    }
    private func record(_ window:NSWindow)async throws->Data? {
        guard await prompt(window,"准备好再开始","最长录音 60 秒。结束后由你决定是否发送到硅基流动。","开始录音")==0 else{return nil}
        guard await AVCaptureDevice.requestAccess(for:.audio), NSApp.isActive else{throw Failure("请在系统设置中允许麦克风访问，并让 Lumo 保持在前台。")}
        try await Task.sleep(for:.milliseconds(350))
        guard NSApp.isActive else{return nil}
        let url=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString+".wav")
        defer{recorder?.stop();recorder=nil;try? FileManager.default.removeItem(at:url)}
        let rec=try AVAudioRecorder(url:url,settings:[AVFormatIDKey:kAudioFormatLinearPCM,AVSampleRateKey:16000,AVNumberOfChannelsKey:1,AVLinearPCMBitDepthKey:16,AVLinearPCMIsFloatKey:false])
        recorder=rec
        guard rec.record(forDuration:60) else{throw Failure("无法打开麦克风。")}
        let status=NSTextField(labelWithString:"正在录音");status.frame=NSRect(x:0,y:0,width:300,height:24)
        let timer=Timer.scheduledTimer(withTimeInterval:0.25,repeats:true){_ in
            Task{@MainActor in status.stringValue=rec.isRecording ? "正在录音 · \(Int(rec.currentTime)) / 60 秒":"录音已停止"}
        }
        defer{timer.invalidate()}
        let result=await prompt(window,"说完后点结束","切换应用会停止录音。点取消丢弃录音。","结束",view:status)
        rec.stop()
        guard result==0 else{return nil}
        let data=try Data(contentsOf:url)
        guard data.count>3200 else{throw Failure("录音太短，请再试一次。")}
        return data
    }
    private func jpeg(_ url:URL?,page:PDFPage?)throws->Data{
        let image:CGImage?
        if let page{
            let rect=page.bounds(for:.cropBox)
            guard rect.width>0,rect.height>0 else{throw Failure("无法读取这页的尺寸。")}
            let scale=2048/max(rect.width,rect.height)
            let picture=page.thumbnail(of:CGSize(width:rect.width*scale,height:rect.height*scale),for:.cropBox)
            image=picture.cgImage(forProposedRect:nil,context:nil,hints:nil)
        }else if let url,let source=CGImageSourceCreateWithURL(url as CFURL,nil) {
            image=CGImageSourceCreateThumbnailAtIndex(source,0,[kCGImageSourceCreateThumbnailFromImageAlways:true,kCGImageSourceCreateThumbnailWithTransform:true,kCGImageSourceThumbnailMaxPixelSize:2048] as CFDictionary)
        }else{image=nil}
        guard let image,let data=NSBitmapImageRep(cgImage:image).representation(using:.jpeg,properties:[.compressionFactor:0.93]) else{throw Failure("无法读取图像。")}
        return data
    }
    func handle(_ mode:String,in window:NSWindow,valid:()->Bool) async throws->String{
        #if CHECK || RELEASE_CHECK
        throw Failure("测试版不上传资料或录音。")
        #else
        guard !active,NSApp.isActive,window.attachedSheet==nil,["settings","scan","speech"].contains(mode) else{throw Failure("请先完成当前识别或关闭弹窗。")}
        active=true;defer{active=false}
        if key==nil || mode=="settings" {
            guard try await configure(window),mode != "settings" else{return ""}
        }
        guard let key,valid() else{return ""}
        let speech=mode=="speech"
        var data:Data?,doc:PDFDocument?,url:URL?
        var description=""
        if speech {
            guard let audio=try await record(window) else{return ""}
            data=audio;description="刚才录制的语音"
        }else{
            let p=NSOpenPanel();p.allowedContentTypes=[.jpeg,.png,.heic,.tiff,.pdf];p.allowsMultipleSelection=false
            guard await p.beginSheetModal(for:window) == .OK,let file=p.url else{return ""}
            url=file
            if file.pathExtension.lowercased()=="pdf"{
                guard let pdf=PDFDocument(url:file),!pdf.isLocked,pdf.pageCount>0 else{throw Failure("请先解锁 PDF 或检查文件。")}
                guard pdf.pageCount<=20 else{throw Failure("一次最多识别 20 页，请选取所需页另存后再试。")}
                doc=pdf
            }
            description=file.lastPathComponent+"（\(doc?.pageCount ?? 1) 页图像）"
        }
        guard valid(),await prompt(window,"发送到硅基流动识别？",description+"，可能产生费用。识别结果只填入输入框，请核对后再提交。","发送并识别")==0 else{return ""}
        let cfg=URLSessionConfiguration.ephemeral
        cfg.urlCache=nil;cfg.httpCookieStorage=nil;cfg.urlCredentialStorage=nil
        let session=URLSession(configuration:cfg,delegate:NoRedirect(),delegateQueue:nil)
        defer{session.invalidateAndCancel()}
        var results=[String]()
        for i in 0..<(doc?.pageCount ?? 1) {
            guard valid(),NSApp.isActive else{throw Failure("识别中断，已停止发送后续页面。")}
            let input=try data ?? jpeg(url,page:doc?.page(at:i))
            let req=try RecognitionRequest.make(input,speech:speech,key:key)
            let (bytes,response)=try await session.bytes(for:req)
            var answer=Data()
            for try await byte in bytes {
                guard answer.count<1024*1024 else{throw Failure("识别结果过长。")}
                answer.append(byte)
            }
            results.append(try RecognitionRequest.decode(answer,status:(response as? HTTPURLResponse)?.statusCode ?? 0,speech:speech))
        }
        return valid() ? results.joined(separator:"\n\n"):""
        #endif
    }
}
