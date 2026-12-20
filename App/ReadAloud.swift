import Foundation
import AVFoundation
import CryptoKit

/// AVAudioPlayer decodes provider audio. There is no system speech fallback.
@MainActor final class ReadAloud:NSObject,AVAudioPlayerDelegate {
    var notify:(([String:Any])->Void)?
    var failed:((String)->Void)?
    private var readID:String?
    // Keep the microphone closed between clips, including network gaps.
    var playbackChanged:((Bool)->Void)?
    private var outputActive=false {
        didSet { if oldValue != outputActive { playbackChanged?(outputActive) } }
    }
    #if !CHECK || PLAYBACK_TEST
    var authorize:((Bool)throws->(String,String))?
    var speechSettings:((Bool)throws->(site:SpeechSite,id:String,key:String,speed:Int)?)?
    var speechCharge:((SpeechSite,Int)throws->Void)?
    var charge:((Int)throws->Void)?
    private var token=UUID()
    #if CHECK
    var testFetch:((URLRequest) async throws->Data)?
    var testPlay:((Data,@escaping (Bool)->Void)->Bool)?
    #else
    private var player:AVAudioPlayer?
    #endif
    private var task:Task<Void,Never>?
    private var remaining=ArraySlice<(offset:Int,text:String)>()
    private var teacher=false
    // Private to this live course library. Keep only confirmed playable book
    // clips. Microphone audio, tutor answers, input text and API keys stay out.
    private var clips=[Data:Data]()
    private var recent=[Data]()
    private var bytes=0
    private var playingClip:(key:Data, audio:Data)?
    private func remember(_ id:Data,_ audio:Data){
        let limit=12*1024*1024
        guard !audio.isEmpty,audio.count<=limit else{return}
        if let old=clips[id]{bytes-=old.count;recent.removeAll{$0==id}}
        while !recent.isEmpty && (recent.count>=128 || bytes+audio.count>limit) {
            bytes-=clips.removeValue(forKey:recent.removeFirst())?.count ?? 0
        }
        recent.append(id);clips[id]=audio;bytes+=audio.count
    }
    private func discard(_ id:Data?){
        guard let id,let old=clips.removeValue(forKey:id) else{return}
        bytes-=old.count;recent.removeAll{$0==id}
    }
    #endif
    private struct Issue:LocalizedError {
        let errorDescription:String?
        init(_ text:String){errorDescription=text}
    }
    func speak(_ request:[String:Any])throws{
        let mode=request["teacher"] as? Bool == true
        let id=request["readID"] as? String
        guard let text=request["text"] as? String,!text.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty,
              text.utf16.count<=16000 else{throw Issue("没有可朗读的文字，或本段过长。")}
        if request["readID"] != nil {
            guard let id,(!mode || id.hasPrefix("guide-") || id.hasPrefix("sample-")),id.range(of:"^[a-z0-9-]{1,64}$",options:.regularExpression) != nil
            else{throw Issue("朗读标识无效，请重新播放。")}
        }
        stop()
        readID=id
        #if !CHECK || PLAYBACK_TEST
        teacher=mode
        remaining=CloudSpeech.split(text)[...]
        do{try next()}catch{readID=nil;remaining=[];throw error}
        #endif
    }
    func resetLibrary(){
        stop()
        #if !CHECK || PLAYBACK_TEST
        clips.removeAll();recent.removeAll();bytes=0
        #endif
    }
    func stop(){end("stopped")}
    private func end(_ type:String,_ message:String=""){
        let id=readID;readID=nil
        #if !CHECK || PLAYBACK_TEST
        if type=="error"{discard(playingClip?.key)}
        playingClip=nil
        token=UUID();task?.cancel();task=nil
        remaining=[]
        #if !CHECK
        player?.delegate=nil;player?.stop();player=nil
        #endif
        #endif
        outputActive=false
        if let id {notify?(["id":id,"type":type,"message":message])}
        else if type=="error"{failed?(message)}
    }
    #if !CHECK || PLAYBACK_TEST
    private func next()throws{
        guard let part=remaining.popFirst() else{end("finished");return}
        let profile=try speechSettings?(teacher)
        let speaker:String,key:String
        if let profile {speaker=MiniMaxSpeech.locale+"-"+profile.site.rawValue+"-\(profile.speed)-"+profile.id+(profile.site == .silicon ? Silicon.Service.tts.current:"");key=profile.key}
        else {
            guard let authorize else{throw Issue("尚未配置豆包语音。")}
            (speaker,key)=try authorize(teacher)
        }
        let cacheID:Data? = !teacher && readID != nil
            ? Data(SHA256.hash(data:Data((speaker+"\0"+part.text).utf8))) : nil
        let cached=cacheID.flatMap{clips[$0]}
        var request:URLRequest?
        if cached==nil {
            if let profile {
                request=profile.site == .silicon ? try Silicon.audioRequest(part.text,key:key,model:Silicon.Service.tts.current,voice:profile.id):profile.site.mini
                    ? try MiniMaxSpeech.request(part.text,voice:profile.id,speed:profile.speed,key:key,international:profile.site == .global)
                    : try IndexSpeech.submit(part.text,voice:profile.id,speed:profile.speed,teacher:teacher,key:key)
            }
            else{request=try CloudSpeech.request(part.text,speaker:speaker,key:key)}
        }
        let current=UUID();token=current
        task=Task { [weak self] in
            // A stop or replacement can reach the main actor before this task
            // starts. Never reserve a cancelled, as yet unsent sentence.
            guard !Task.isCancelled,self?.token==current else{return}
            do{
                let audio:Data
                if let cached {audio=cached}
                else if let request {
                    do{
                        if let profile,let reserve=self?.speechCharge {
                            try reserve(profile.site,IndexSpeech.units(part.text))
                        }else if profile==nil,let charge=self?.charge {
                            try charge(part.text.utf8.count*300)
                        }else{throw Issue("语音额度未配置。")}
                    }
                    catch{self?.end("error",error.localizedDescription);return}
                    #if CHECK
                    guard let fetch=self?.testFetch else{throw Issue("缺少离线测试数据。")}
                    audio=try await fetch(request)
                    #else
                    if let profile {
                        audio=profile.site == .silicon ? try await Silicon.fetch(request):profile.site.mini ? try await MiniMaxSpeech.fetch(request):try await IndexSpeech.run(request,key:key)
                    }
                    else{audio=try await CloudSpeech.fetch(request)}
                    #endif
                }else{throw Issue("未能准备音频。")}
                guard !Task.isCancelled,let self,self.token==current else{return}
                self.outputActive=true
                if let cacheID{self.playingClip=(cacheID,audio)}
                #if CHECK
                guard self.testPlay?(audio,{[weak self] success in
                    guard let self,self.token==current else{return}
                    self.finished(success)
                })==true else{throw Issue("无法播放音频。")}
                #else
                let p=try AVAudioPlayer(data:audio)
                self.player=p;p.delegate=self
                guard p.play() else{throw Issue("无法播放音频。")}
                #endif
                if let id=self.readID{self.notify?(["id":id,"type":"progress","offset":part.offset,"length":part.text.utf16.count])}
            }catch{
                guard let self,self.token==current else{return}
                self.end("error",error is CloudSpeech.Issue || error is IndexSpeech.Issue || error is MiniMaxSpeech.Issue || error is Issue ? error.localizedDescription:"语音未能播放，请检查网络和语音设置。")
            }
        }
    }
    private func finished(_ success:Bool){
        guard success else{end("error","音频播放中断。");return}
        if let clip=playingClip{remember(clip.key,clip.audio)}
        playingClip=nil
        do{try next()}catch{end("error",error.localizedDescription)}
    }
    #if !CHECK
    nonisolated func audioPlayerDidFinishPlaying(_ player:AVAudioPlayer,successfully flag:Bool){
        Task{@MainActor [weak self] in
            guard let self,self.player===player else{return}
            self.player=nil
            self.finished(flag)
        }
    }
    nonisolated func audioPlayerDecodeErrorDidOccur(_ player:AVAudioPlayer,error:Error?){
        Task{@MainActor [weak self] in
            if self?.player===player{self?.end("error","音频无法解码。")}
        }
    }
    #endif
    #endif
}
