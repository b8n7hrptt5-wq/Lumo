import SwiftUI
import Speech
import Vision
import AVFoundation

struct PhotoQuestion:UIViewControllerRepresentable {
    let completion:(String)->Void
    func makeCoordinator()->Handler{Handler(done:completion)}
    func makeUIViewController(context:Context)->UIImagePickerController {
        let picker=UIImagePickerController()
        picker.sourceType=UIImagePickerController.isSourceTypeAvailable(.camera) ? .camera:.photoLibrary
        picker.delegate=context.coordinator
        return picker
    }
    func updateUIViewController(_ controller:UIImagePickerController,context:Context){}
    final class Handler:NSObject,UINavigationControllerDelegate,UIImagePickerControllerDelegate {
        let done:(String)->Void
        init(done:@escaping(String)->Void){self.done=done}
        func imagePickerControllerDidCancel(_ picker:UIImagePickerController){picker.dismiss(animated:true)}
        func imagePickerController(_ picker:UIImagePickerController,didFinishPickingMediaWithInfo info:[UIImagePickerController.InfoKey:Any]){
            picker.dismiss(animated:true)
            guard let image=info[.originalImage] as? UIImage else{done("");return}
            let scale=min(1,2400/max(image.size.width,image.size.height))
            let size=CGSize(width:image.size.width*scale,height:image.size.height*scale)
            let fmt=UIGraphicsImageRendererFormat();fmt.scale=1
            guard let cg=UIGraphicsImageRenderer(size:size,format:fmt).image(actions:{_ in image.draw(in:CGRect(origin:.zero,size:size))}).cgImage else{done("");return}
            DispatchQueue.global(qos:.userInitiated).async{[done] in
                let request=VNRecognizeTextRequest()
                request.recognitionLevel = .accurate
                request.recognitionLanguages=["zh-Hans","en-US"]
                try? VNImageRequestHandler(cgImage:cg).perform([request])
                let result=request.results?.compactMap{$0.topCandidates(1).first?.string}.joined(separator:"\n") ?? ""
                DispatchQueue.main.async{done(result)}
            }
        }
    }
}

@MainActor final class QuestionVoice:ObservableObject {
    @Published private(set) var phase: VoiceTurn.Phase = .idle
    private var turn = VoiceTurn()
    private var delivery: ((String, Bool) -> Void)?
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var recording = false
    @Published var notice=""
    private let speech=AVSpeechSynthesizer()
    private let engine=AVAudioEngine()
    private var task:SFSpeechRecognitionTask?
    private var token=UUID()
    private var tapped=false
    @Published private(set) var readingAloud=false
    private var synthesis:Task<Void,Never>?
    private var player:AVAudioPlayer?
    func speak(_ text:String,preview:Bool=false,reading:Bool=false){
        stop();notice=""
        let prefs=UserDefaults.standard
        let silicon=prefs.bool(forKey:"sf.speak") && !preview
        if silicon || preview || prefs.bool(forKey:"tts.active"){
            let global=prefs.bool(forKey:"tts.global")
            guard let key=silicon ? Silicon.key():SpeechKey.read(global) else{notice="请在「模型与声音」保存所选服务的密钥。";return}
            let sfModel=Silicon.Service.tts.current,sfVoice=Silicon.voice
            let id=token
            let voice=prefs.string(forKey:"tts.voice") ?? MiniMaxSpeech.voices[0].id
            let rate=reading ? (prefs.object(forKey:"tts.speed") as? Int ?? 100):100
            guard text.utf16.count<=12000 else{notice="本节过长，请分段朗读。";return}
            readingAloud=reading;notice="正在合成语音…"
            synthesis=Task{[weak self] in
                defer{if self?.token==id{self?.readingAloud=false;try? AVAudioSession.sharedInstance().setActive(false,options:.notifyOthersOnDeactivation)}}
                do{
                    var rest=text[...]
                    while !rest.isEmpty{
                        try Task.checkCancellation()
                        var end=rest.index(rest.startIndex,offsetBy:min(1300,rest.count))
                        if end != rest.endIndex,let idx=rest[..<end].lastIndex(where:{"。！？\n".contains($0)}),rest.distance(from:rest.startIndex,to:idx)>400{end=rest.index(after:idx)}
                        let part=String(rest[..<end])
                        rest=rest[end...]
                        let request=silicon ? try Silicon.audioRequest(part,key:key,model:sfModel,voice:sfVoice):try MiniMaxSpeech.request(part,voice:voice,speed:rate,key:key,international:global)
                        let audio=silicon ? try await Silicon.fetch(request):try await MiniMaxSpeech.fetch(request)
                        guard self?.token==id,!Task.isCancelled else{return}
                        let session=AVAudioSession.sharedInstance()
                        try session.setCategory(.playback,mode:.spokenAudio);try session.setActive(true)
                        let player=try AVAudioPlayer(data:audio)
                        guard player.play() else{throw MiniMaxSpeech.Issue("音频播放失败，请检查输出设备。")}
                        self?.player=player;self?.notice=""
                        while player.isPlaying{try await Task.sleep(for:.milliseconds(100))}
                        guard self?.token==id else{return}
                    }
                }catch{
                    if self?.token==id,!Task.isCancelled{self?.notice=(error as? MiniMaxSpeech.Issue)?.errorDescription ?? "没有成功播放语音，请检查网络和语音设置。"}
                }
            }
            return
        }
        guard let voice=AVSpeechSynthesisVoice.speechVoices().first(where:{$0.language==MiniMaxSpeech.locale && $0.gender == .male}) else{
            notice="请先在系统设置中下载对应男声。 "+MiniMaxSpeech.locale;return
        }
        let phrase=AVSpeechUtterance(string:text)
        phrase.voice=voice;phrase.rate=AVSpeechUtteranceDefaultSpeechRate
        speech.speak(phrase)
        if reading{
            readingAloud=true
            let id=token
            synthesis=Task{[weak self] in
                repeat{try? await Task.sleep(for:.milliseconds(180))}
                while self?.token==id && self?.speech.isSpeaking==true && !Task.isCancelled
                if self?.token==id{self?.readingAloud=false}
            }
        }
    }
    private func endCapture(){
        if tapped{
            engine.stop();engine.inputNode.removeTap(onBus:0);tapped=false
        }
        request?.endAudio();request=nil
        if recording{
            try? AVAudioSession.sharedInstance().setActive(false,options:.notifyOthersOnDeactivation)
            try? AVAudioSession.sharedInstance().setCategory(.playback,mode:.spokenAudio)
            recording=false
        }
    }
    func stop(){
        token=UUID()
        turn=VoiceTurn();phase = .idle;delivery=nil
        synthesis?.cancel();synthesis=nil;readingAloud=false
        if player != nil{player?.stop();player=nil;try? AVAudioSession.sharedInstance().setActive(false,options:.notifyOthersOnDeactivation)}
        notice=""
        speech.stopSpeaking(at:.immediate)
        task?.cancel();task=nil
        endCapture()
    }
    private func resolve(_ outcome: VoiceTurn.Outcome){
        phase=turn.phase
        let deliver=delivery
        switch outcome{
        case .wait: return
        case .cancel: stop()
        case .empty: stop();notice="没听清，请再说一次。"
        case .send(let text): stop();deliver?(text,true)
        case .edit(let text): stop();deliver?(text,false)
        }
    }
    func release(cancel:Bool){
        let outcome=turn.release(cancel:cancel)
        resolve(outcome)
        guard phase == .finishing else{return}
        endCapture()
        let id=token
        Task{[weak self] in
            try? await Task.sleep(for:.milliseconds(1600))
            guard let self,self.token==id else{return}
            let outcome=self.turn.timeout()
            self.resolve(outcome)
        }
    }
    private var authorizing=false
    // A system prompt interrupts the original press. Never resume capture after it.
    @discardableResult func prepareVoice() -> Bool{
        guard !authorizing else{return false}
        let speechStatus=SFSpeechRecognizer.authorizationStatus()
        let mic=AVAudioApplication.shared.recordPermission
        if speechStatus == .authorized && mic == .granted{return true}
        let message="请在系统设置中允许麦克风与语音识别。"
        guard speechStatus != .denied,speechStatus != .restricted,mic != .denied else{
            notice=message
            return false
        }
        authorizing=true
        Task{
            defer{authorizing=false}
            let access=await withCheckedContinuation{cont in SFSpeechRecognizer.requestAuthorization{cont.resume(returning:$0)}}
            guard access == .authorized,await AVAudioApplication.requestRecordPermission() else{
                notice=message
                return
            }
        }
        return false
    }
    func listen(hints:[String]=[],_ deliver:@escaping(String,Bool)->Void){
        stop()
        guard prepareVoice() else{return}
        delivery=deliver
        turn.begin();phase=turn.phase
        let id=token
        Task{
            guard token==id else{return}
            guard let recognizer=SFSpeechRecognizer(locale:Locale(identifier:MiniMaxSpeech.locale)),recognizer.supportsOnDeviceRecognition else{stop();notice="本机暂不支持离线听写，可用键盘输入。";return}
            do{
                recording=true
                let session=AVAudioSession.sharedInstance()
                try session.setCategory(.record,mode:.measurement)
                try session.setActive(true)
                let input=engine.inputNode
                let fmt=input.outputFormat(forBus:0)
                guard fmt.sampleRate>0,fmt.channelCount>0 else{throw SyncIssue.invalid}
                let request=SFSpeechAudioBufferRecognitionRequest()
                self.request=request
                request.shouldReportPartialResults=true
                request.requiresOnDeviceRecognition=true
                request.contextualStrings=Array(hints.filter{!$0.isEmpty && $0.utf16.count<=40}.prefix(32))
                input.installTap(onBus:0,bufferSize:1024,format:fmt){buffer,_ in request.append(buffer)}
                tapped=true
                task=recognizer.recognitionTask(with:request){[weak owner=self] result,error in
                    let line=result?.bestTranscription.formattedString
                    let final=result?.isFinal==true
                    Task{@MainActor in
                        guard let self=owner,self.token==id else{return}
                        if final || error == nil{
                            let result=self.turn.recognize(line ?? "",final:final)
                            if final{self.endCapture()}
                            self.resolve(result)
                        }else if self.phase == .finishing || self.phase == .listening{
                            self.endCapture()
                            let outcome=self.turn.recognize("",final:true)
                            self.resolve(outcome)
                        }else if self.phase != .ready{
                            self.stop();self.notice="没听清，请再说一次。"
                        }
                    }
                }
                engine.prepare();try engine.start()
                turn.started();phase=turn.phase
                try? await Task.sleep(for:.seconds(45))
                if self.token==id,self.phase == .listening{
                    stop();notice="录音已到 45 秒，请分段提问。"
                }
            }catch{stop();notice="麦克风暂时无法使用。"}
        }
    }
}
