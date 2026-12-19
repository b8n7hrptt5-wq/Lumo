import AppKit
import Speech
import AVFoundation

enum InputPermission: String, LocalizedError {
    case microphone = "麦克风"
    case speech = "语音识别"
    var errorDescription:String? {
        "请在「系统设置 → 隐私与安全性 → \(rawValue)」中允许 Lumo 访问，然后再点麦克风。"
    }
    var pane:String {self == .microphone ? "Privacy_Microphone" : "Privacy_SpeechRecognition"}
}
struct InputRetry: LocalizedError {
    let errorDescription:String?
    init(_ message:String) {errorDescription=message}
}

// One on-device request at a time. Audio is never recorded to disk or passed to WebKit.
@MainActor final class Dictation {
    private var engine:AVAudioEngine?
    private var session:SFSpeechRecognitionTask?
    private var audio:SFSpeechAudioBufferRecognitionRequest?
    private var recognizer:SFSpeechRecognizer?
    private var timeout:Timer?
    private var token=UUID()
    private var latest=""
    private var draining=false
    private var settled=false
    private var continuing=false
    var notify:((String,String)->Void)?
    private var hints=[String]()
    private var playing=false
    private var suspended=false
    private var resume:Task<Void,Never>?
    private var tailUntil=ContinuousClock.now
    #if MIC_GATE_TEST
    private var capturing=false
    func simulateListening(){continuing=true;capturing=true}
    #else
    private var capturing:Bool {engine != nil}
    #endif
    var active:Bool {capturing || suspended || draining}
    // Retire the whole recognition request, including queued partials and
    // its silence timer. Reuse permissions, never the buffered audio.
    func playbackChanged(_ value:Bool){
        playing=value
        if value {
            resume?.cancel();resume=nil
            guard continuing,capturing || draining else{return}
            suspendInput()
        }else{
            tailUntil = .now + .milliseconds(650)
            if suspended {scheduleResume()}
        }
    }
    private func suspendInput(){
        suspended=true
        retireInput()
        notify?("suspended","")
    }
    private func scheduleResume(){
        resume?.cancel()
        let id=token,deadline=tailUntil
        resume=Task { @MainActor [weak self] in
            do {try await Task.sleep(until:deadline,clock:.continuous)} catch{return}
            guard let self,self.token==id,self.suspended,!self.playing,!Task.isCancelled else{return}
            self.suspended=false
            self.resume=nil
            do {
                #if MIC_GATE_TEST
                self.capturing=true
                #else
                try self.listen(id:id)
                #endif
                self.notify?("resumed","")
            }
            catch {self.stop();self.notify?("error",error.localizedDescription)}
        }
    }
    func start(continuous:Bool,hints:[String]=[]) async throws {
        #if CHECK
        throw TeacherError.message("测试版不会打开麦克风。")
        #else
        stop()
        let current=token
        var requested=false
        if AVCaptureDevice.authorizationStatus(for:.audio) == .notDetermined {
            requested=true
            _ = await AVCaptureDevice.requestAccess(for:.audio)
        }
        switch AVCaptureDevice.authorizationStatus(for:.audio) {
        case .authorized: break
        case .restricted: throw TeacherError.message("系统限制了麦克风访问，请检查屏幕使用时间或设备管理设置。")
        default: throw InputPermission.microphone
        }
        // A system prompt may trigger applicationDidResignActive. Never restart
        // a cancelled capture or record in the background after a permission grant.
        guard token==current,NSApp.isActive else {
            if requested {throw InputRetry("麦克风已获准。再点一次麦克风，继续语音输入。")}
            return
        }
        if SFSpeechRecognizer.authorizationStatus() == .notDetermined {
            requested=true
            _ = await withCheckedContinuation { completion in
                SFSpeechRecognizer.requestAuthorization{completion.resume(returning:$0)}
            }
        }
        switch SFSpeechRecognizer.authorizationStatus() {
        case .authorized: break
        case .restricted: throw TeacherError.message("系统限制了语音识别，请检查屏幕使用时间或设备管理设置。")
        default: throw InputPermission.speech
        }
        guard token==current,NSApp.isActive else {
            if requested {throw InputRetry("语音权限已开启。再点一次麦克风就能说话了。")}
            return
        }
        guard let rec=SFSpeechRecognizer(locale:Locale(identifier:MiniMaxSpeech.locale)),rec.supportsOnDeviceRecognition else{
            throw TeacherError.message("本机缺少当前语言的离线听写，请在系统设置中下载或用键盘输入。")
        }
        recognizer=rec
        continuing=continuous
        self.hints=Array(hints.filter{!$0.isEmpty && $0.utf16.count<=40}.prefix(32))
        if continuous && (playing || ContinuousClock.now < tailUntil) {
            suspendInput()
            if !playing {scheduleResume()}
        }else{try listen(id:current)}
        #endif
    }
    private func listen(id:UUID)throws{
        guard token==id,let rec=recognizer,rec.supportsOnDeviceRecognition,NSApp.isActive else{
            throw TeacherError.message("本地语音识别不可用。")
        }
        let inputEngine=AVAudioEngine()
        let input=inputEngine.inputNode
        let format=input.outputFormat(forBus:0)
        guard format.sampleRate>0,format.channelCount>0 else{throw TeacherError.message("找不到可用麦克风。")}
        let request=SFSpeechAudioBufferRecognitionRequest()
        request.requiresOnDeviceRecognition=true
        request.shouldReportPartialResults=true
        request.taskHint = .dictation
        request.contextualStrings=hints
        let tap:AVAudioNodeTapBlock={buffer,_ in request.append(buffer)}
        #if compiler(>=6.4)
        if #available(macOS 27.0,*) {
            do {try input.__installTap(onBus:0,bufferSize:1024,format:format,error:(),block:tap)} catch {
                throw TeacherError.message("无法初始化语音输入，请检查麦克风是否可用。")
            }
        } else {
            input.installTap(onBus:0,bufferSize:1024,format:format,block:tap)
        }
        #else
        input.installTap(onBus:0,bufferSize:1024,format:format,block:tap)
        #endif
        audio=request;engine=inputEngine
        inputEngine.prepare()
        do {try inputEngine.start()}catch{stop();throw TeacherError.message("无法打开麦克风。请检查音频输入设备。")}
        session=rec.recognitionTask(with:request){[weak self] result,error in
            let text=result?.bestTranscription.formattedString
            let final=result?.isFinal==true
            let failed=error != nil
            Task { @MainActor in
                guard let self,self.token==id else{return}
                if self.draining {
                    if let text,!text.isEmpty {self.latest=text}
                    if final || failed {self.settled=true}
                    return
                }
                if let value=text,!value.isEmpty {
                    if value != self.latest {
                        self.latest=value
                        self.notify?("partial",value)
                    }
                    if self.continuing {
                        self.timeout?.invalidate()
                        self.timeout=Timer.scheduledTimer(withTimeInterval:Self.pause(for:value),repeats:false){[weak self] _ in
                            Task { @MainActor in
                                guard let self,self.token==id,!self.draining else{return}
                                await self.drain()
                                if self.token==id && self.continuing && !self.suspended {self.next()}
                            }
                        }
                    }
                }
                if final || failed{
                    if self.continuing && !self.latest.isEmpty && !failed {self.next()}
                    else if failed{
                        self.stop()
                        self.notify?("error","本机识别中断。麦克风已关闭，可重新开始。")
                    }else{
                        let sentence=self.latest
                        self.stop();self.notify?("final",sentence)
                    }
                }
            }
        }
    }
    static func pause(for text:String)->TimeInterval {
        let t=text.trimmingCharacters(in:.whitespacesAndNewlines).lowercased()
        let incomplete=["因为","如果","比如","还有","然后","为什么","我想问","等于","但是"," and"," because"," if","、","，",","]
        return t.count<4 || incomplete.contains(where:{t.hasSuffix($0)}) ? 2.25:1.65
    }
    // Stop the tap immediately but give Speech a chance to finalize the last word.
    // Cancellation (including loss of focus) invalidates the token without waiting.
    private func drain() async {
        if !draining {
            guard let current=engine else{return}
            draining=true;settled=false
            timeout?.invalidate();timeout=nil
            current.stop();current.inputNode.removeTap(onBus:0)
            engine=nil;audio?.endAudio();audio=nil
        }
        let id=token
        for _ in 0..<20 {
            guard token==id,!settled,!Task.isCancelled else{return}
            try? await Task.sleep(for:.milliseconds(35))
        }
    }
    func finish() async ->String {
        let id=token
        continuing=false
        await drain()
        guard token==id else{return ""}
        return stop()
    }
    private func next(){
        let text=latest
        retireInput()
        if !text.isEmpty {notify?("final",text)}
        guard NSApp.isActive,continuing,!suspended else{return}
        do {try listen(id:token)} catch{stop();notify?("error",error.localizedDescription)}
    }
    private func retireInput(){
        #if MIC_GATE_TEST
        capturing=false
        #endif
        token=UUID();draining=false;settled=false
        timeout?.invalidate();timeout=nil
        if let engine{
            engine.stop();engine.inputNode.removeTap(onBus:0)
        }
        audio?.endAudio();session?.cancel()
        engine=nil;audio=nil;session=nil;latest=""
    }
    @discardableResult func stop()->String{
        let text=latest
        resume?.cancel();resume=nil;suspended=false;continuing=false
        retireInput()
        recognizer=nil;hints=[]
        return text
    }
}
