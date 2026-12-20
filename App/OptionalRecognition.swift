import AppKit
import AVFoundation
import PDFKit
import UniformTypeIdentifiers

@MainActor final class OptionalRecognition {
    private var key:String?{Silicon.key()}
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
        await withCheckedContinuation{cont in
            ModelWindow.show(in:window){cont.resume()}
        }
        return key != nil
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
    private func receivePhone(_ window:NSWindow,token:String,label:String,valid:()->Bool) async throws->Data? {
        let dir=try PocketFile.folder(token,false)
        let ticket=try AnswerRelay.open(dir,token:token,label:label)
        defer{AnswerRelay.close(dir,ticket)}
        let wait=NSAlert()
        wait.messageText="等待 iPhone 拍照 · "+ticket.code
        wait.informativeText="打开 iPhone 的 Lumo → 今天 → 拍答案给 Mac。没看到请求时，点右上角云朵查看。确认两边编号一致后发送。\n仅使用自用 iCloud 目录，五分钟内有效。收到后还会询问是否识别。"
        wait.addButton(withTitle:"取消")
        var image:Data?
        let poll=Task { @MainActor in
            while !Task.isCancelled && Date()<ticket.expires {
                try? await Task.sleep(for:.seconds(1))
                guard !Task.isCancelled,window.attachedSheet===wait.window else{return}
                if let data=try? await Task.detached(priority:.utility,operation:{try AnswerRelay.receive(dir,ticket)}).value {
                    guard !Task.isCancelled,window.attachedSheet===wait.window else{return}
                    image=data
                    break
                }
            }
            if window.attachedSheet===wait.window {window.endSheet(wait.window,returnCode:.OK)}
        }
        let result=await wait.beginSheetModal(for:window)
        poll.cancel()
        guard result == .OK,valid() else{return nil}
        guard let image else{throw Failure("五分钟内没收到照片。请检查两端的自用同步后再试。")}
        return image
    }
    func handle(_ mode:String,in window:NSWindow,source:AnswerImport.Source?=nil,token:String?=nil,label:String?=nil,valid:()->Bool) async throws->String{
        #if CHECK || RELEASE_CHECK
        throw Failure("测试版不上传资料或录音。")
        #else
        guard !active,NSApp.isActive,window.attachedSheet==nil,["settings","scan","speech","phone","device"].contains(mode) else{throw Failure("请先完成当前识别或关闭弹窗。")}
        active=true;defer{active=false}
        if mode=="phone" && token==nil{throw Failure("请先在「文件 → iCloud 同步 → 我的学习」开启自用同步，并在 iPhone 连接同一文件夹。")}
        if (mode != "phone" && mode != "device" && key==nil) || mode=="settings" {
            guard try await configure(window),mode != "settings" else{return ""}
        }
        guard valid() else{return ""}
        let speech=mode=="speech"
        var data:Data?,doc:PDFDocument?,url:URL?
        var description=""
        var preview:NSImageView?
        if mode=="phone",let token {
            guard let photo=try await receivePhone(window,token:token,label:label ?? "书面题",valid:valid) else{return ""}
            guard let src=CGImageSourceCreateWithData(photo as CFData,nil),
                  let thumb=CGImageSourceCreateThumbnailAtIndex(src,0,[kCGImageSourceCreateThumbnailFromImageAlways:true,kCGImageSourceThumbnailMaxPixelSize:720] as CFDictionary) else{throw Failure("无法读取照片，请重新拍摄。")}
            let view=NSImageView(frame:NSRect(x:0,y:0,width:320,height:220))
            view.image=NSImage(cgImage:thumb,size:.zero);view.imageScaling = .scaleProportionallyUpOrDown
            preview=view;data=photo;description="从 iPhone 收到的答案照片"
        }else if mode=="device",let source {
            let view=NSImageView(frame:NSRect(x:0,y:0,width:320,height:220))
            view.imageScaling = .scaleProportionallyUpOrDown
            switch source{
            case .photo(let photo):
                data=photo;view.image=NSImage(data:photo);description="从系统相机收到的答案图片"
            case .scan(let scan):
                doc=scan;view.image=scan.page(at:0)?.thumbnail(of:NSSize(width:460,height:440),for:.cropBox)
                description="扫描文稿共 \(scan.pageCount) 页，将发送全部页面。预览显示第一页"
            default:return ""
            }
            preview=view
        }else if speech {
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
        if mode=="phone" || mode=="device",key==nil {
            guard valid(),await prompt(window,"答案已收到，配置识图服务？","要把照片转成答案文字，请在 Mac 保存硅基流动密钥。配置后还会请你确认发送。","配置识图",view:preview)==0 else{return ""}
            preview?.removeFromSuperview()
            guard try await configure(window) else{throw Failure("未配置识图服务。请在「模型与声音」保存硅基流动密钥后重新拍照。")}
        }
        guard let key else{throw Failure("请先配置硅基流动密钥。")}
        guard valid(),await prompt(window,"发送到硅基流动识别？",description+"，可能产生费用。识别结果只填入输入框，请核对后再提交。","发送并识别",view:preview)==0 else{return ""}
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
