import SwiftUI
import AVFoundation
import PDFKit

@MainActor final class ShortRecording:ObservableObject{
    @Published var recording=false
    @Published var audio:Data?
    @Published var error=""
    private var rec:AVAudioRecorder?
    private var limit:Task<Void,Never>?
    private var token=UUID()
    func start()async{
        stop(discard:true)
        let current=token
        error=""
        guard await AVCaptureDevice.requestAccess(for:.audio) else{error="请在系统设置允许麦克风访问。";return}
        guard current==token,UIApplication.shared.applicationState == .active else{return}
        let session=AVAudioSession.sharedInstance()
        do{
            try session.setCategory(.record,mode:.default)
            try session.setActive(true)
            let url=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString+".wav")
            rec=try AVAudioRecorder(url:url,settings:[AVFormatIDKey:kAudioFormatLinearPCM,AVSampleRateKey:16000,AVNumberOfChannelsKey:1,AVLinearPCMBitDepthKey:16,AVLinearPCMIsFloatKey:false])
            guard rec?.record(forDuration:60)==true else{throw URLError(.cannotCreateFile)}
            recording=true
            limit=Task{ do{try await Task.sleep(for:.seconds(60))}catch{return};self.stop() }
        }catch{stop(discard:true);try? session.setActive(false);self.error="无法开始录音。"}
    }
    func stop(discard:Bool=false){
        token=UUID();limit?.cancel();limit=nil
        if discard{audio=nil}
        guard let rec else{return}
        rec.stop();self.rec=nil;recording=false
        try? AVAudioSession.sharedInstance().setActive(false,options:.notifyOthersOnDeactivation)
        if !discard{audio=try? Data(contentsOf:rec.url)}
        rec.deleteRecording()
    }
}

struct SiliconInput:View{
    let insert:(String)->Void
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var phase
    @StateObject private var mic=ShortRecording()
    @State private var pdf:PDFDocument?
    @State private var page=1
    @State private var picking=false
    @State private var image:Data?
    @State private var text=""
    @State private var note=""
    @State private var confirm=false
    @State private var job:Task<Void,Never>?
    @State private var saved=Silicon.key() != nil
    private func show(_ i:UIImage?){
        mic.stop(discard:true);text="";image=i.flatMap{AnswerPhoto.jpeg($0)}
        note=image==nil ? "无法读取图片":""
    }
    private func render(){
        guard let p=pdf?.page(at:page-1) else{show(nil);return}
        show(p.thumbnail(of:CGSize(width:1750,height:2200),for:.cropBox))
    }
    private func recognize(){
        guard let data=mic.audio ?? image,let key=Silicon.key(),job==nil else{return}
        let speech=mic.audio != nil
        note=""
        job=Task{
            defer{job=nil}
            do{
                let req=try RecognitionRequest.make(data,speech:speech,key:key)
                let config=URLSessionConfiguration.ephemeral
                config.urlCache=nil;config.httpCookieStorage=nil;config.urlCredentialStorage=nil
                let session=URLSession(configuration:config,delegate:NoRedirect(),delegateQueue:nil)
                defer{session.invalidateAndCancel()}
                let (bytes,response)=try await session.bytes(for:req)
                var result=Data()
                for try await byte in bytes{
                    guard result.count<1048576 else{throw URLError(.dataLengthExceedsMaximum)}
                    result.append(byte)
                }
                try Task.checkCancellation()
                text=try RecognitionRequest.decode(result,status:(response as? HTTPURLResponse)?.statusCode ?? 0,speech:speech)
            }catch{if !Task.isCancelled{note=error.localizedDescription}}
        }
    }
    var body:some View{
        Form{
            if !saved{
                NavigationLink("设置硅基流动密钥"){PhoneModels().onDisappear{saved=Silicon.key() != nil}}
            }else{
                Section{
                    Button{if mic.recording{mic.stop()}else{image=nil;pdf=nil;text="";note="";Task{await mic.start()}}}label:{
                        Label(mic.recording ? "结束录音":"录音 · 最长 60 秒",systemImage:mic.recording ? "stop.circle":"mic")
                    }
                    if mic.audio != nil{Label("录音已就绪",systemImage:"waveform")}
                    if !mic.error.isEmpty{Text(ui(mic.error)).foregroundStyle(.secondary)}
                    PhotoActions{pdf=nil;show($0)}.disabled(mic.recording)
                    Button("选取扫描 PDF",systemImage:"doc.viewfinder"){picking=true}.disabled(mic.recording)
                    if let pdf{
                        Stepper("\(page) / \(pdf.pageCount)",value:$page,in:1...pdf.pageCount).onChange(of:page){_,_ in render()}
                    }
                    if let image,let pic=UIImage(data:image){
                        Image(uiImage:pic).resizable().scaledToFit().frame(maxHeight:220)
                    }
                }.disabled(job != nil)
                Text(mic.audio != nil ? Silicon.Service.asr.current:Silicon.Service.ocr.current).font(.footnote).foregroundStyle(.secondary)
                if job != nil{ProgressView("正在识别…")}
                else if image != nil || mic.audio != nil{
                    Button("发送并识别"){confirm=true}
                }
                if !note.isEmpty{Text(ui(note)).foregroundStyle(.secondary)}
                if !text.isEmpty{
                    Section{
                        TextEditor(text:$text).frame(minHeight:145)
                        Button("填入提问框"){insert(text)}.disabled(text.count>600 || job != nil)
                        if text.count>600{Text("问题超过 600 字，请删减后再发。").font(.footnote)}
                    }header:{Text("检查文字和公式")}
                }
            }
            Link(destination:Silicon.recharge){Label("充值与余额",systemImage:"creditcard")}
        }.navigationTitle("硅基流动 · AI 识别").navigationBarTitleDisplayMode(.inline)
        .toolbar{ToolbarItem(placement:.cancellationAction){Button("关闭"){dismiss()}}}
        .fileImporter(isPresented:$picking,allowedContentTypes:[.pdf]){r in
            do{
                let u=try r.get(),access=u.startAccessingSecurityScopedResource()
                defer{if access{u.stopAccessingSecurityScopedResource()}}
                guard (try u.resourceValues(forKeys:[.fileSizeKey]).fileSize ?? Int.max)<=40*1024*1024,
                      let d=PDFDocument(data:try Data(contentsOf:u)),!d.isLocked,d.pageCount>0 else{throw URLError(.cannotDecodeContentData)}
                pdf=d;page=1;render()
            }catch{pdf=nil;show(nil);note="请选取未加密、40 MiB 以内的 PDF。"}
        }
        .alert("发送到硅基流动识别？",isPresented:$confirm){
            Button("发送并识别"){recognize()};Button("取消",role:.cancel){}
        }message:{Text(mic.audio != nil ? "只发送这段录音，可能产生费用。":"只发送预览中的这一张图片，可能产生费用。")}
        .onChange(of:phase){_,v in if v != .active && mic.recording{mic.stop()}}
        .onDisappear{mic.stop(discard:true);job?.cancel()}
    }
}
