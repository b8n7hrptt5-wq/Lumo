import SwiftUI
import Security

final class NoRedirect:NSObject,URLSessionTaskDelegate,@unchecked Sendable {
    func urlSession(_ session:URLSession,task:URLSessionTask,willPerformHTTPRedirection response:HTTPURLResponse,newRequest request:URLRequest,completionHandler:@escaping (URLRequest?)->Void){completionHandler(nil)}
}
enum SpeechKey{
    static func query(_ global:Bool)->[String:Any]{
        [kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:"study.luma.family.minimax",kSecAttrAccount as String:global ? "global":"china"]
    }
    static func read(_ global:Bool)->String?{
        var q=query(global),item:CFTypeRef?
        q[kSecReturnData as String]=true
        guard SecItemCopyMatching(q as CFDictionary,&item)==errSecSuccess,let bytes=item as? Data else{return nil}
        return String(data:bytes,encoding:.utf8)
    }
    static func save(_ value:String,_ global:Bool)->Bool{
        let q=query(global)
        if value.isEmpty{return [errSecSuccess,errSecItemNotFound].contains(SecItemDelete(q as CFDictionary))}
        guard value.utf8.count<=512,value.utf8.allSatisfy({(33...126).contains($0)}) else{return false}
        let fields=[kSecValueData as String:Data(value.utf8),kSecAttrAccessible as String:kSecAttrAccessibleWhenUnlockedThisDeviceOnly] as [String:Any]
        let status=SecItemUpdate(q as CFDictionary,fields as CFDictionary)
        return status==errSecItemNotFound ? SecItemAdd(q.merging(fields){$1} as CFDictionary,nil)==errSecSuccess : status==errSecSuccess
    }
}
struct SpeechSettings:View{
    @AppStorage("tts.active") private var active=false
    @AppStorage("tts.global") private var global=false
    @AppStorage("tts.speed") private var speed=100
    @AppStorage("tts.voice") private var voiceID="Chinese_casual_instructor_nv1"
    @State private var key=""
    @State private var saved=false
    @State private var status=""
    @State private var confirm=false
    @StateObject private var voice=QuestionVoice()
    var body:some View{
        Form{
            Section{
                Picker("MiniMax 站点",selection:$global){Text("国内").tag(false);Text("国际").tag(true)}
                SecureField(saved ? "输入新密钥以更换":"粘贴 MiniMax API Key",text:$key)
                    .textInputAutocapitalization(.never).autocorrectionDisabled().privacySensitive()
                Button("保存到本机钥匙串"){
                    let value=key.trimmingCharacters(in:.whitespacesAndNewlines)
                    guard !value.isEmpty,SpeechKey.save(value,global) else{status="请检查密钥，保存失败。";return}
                    saved=true;key="";status="已保存，尚未请求语音。"
                }.disabled(key.isEmpty)
                Link("充值与余额",destination:URL(string:global ? "https://platform.minimax.io/user-center/payment/balance":"https://platform.minimax.cn/user-center/payment/balance")!)
                if saved{Button("移除此站点密钥",role:.destructive){
                    voice.stop()
                    if SpeechKey.save("",global){active=false;saved=false;key="";status="密钥已移除。"}else{status="未能删除，请重试。"}
                }}
                if !status.isEmpty{Text(status).font(.footnote)}
            }header:{Text("MiniMax · speech-2.8-turbo")}footer:{Text("国内和国际站密钥分别保存。只用于朗读，不影响 DeepSeek 对话或本机听写。")}
            Section{
                Toggle("使用 MiniMax 朗读",isOn:Binding(get:{active},set:{on in if on{confirm=true}else{active=false;voice.stop()}})).disabled(!saved)
                Picker("男声音色",selection:$voiceID){
                    ForEach(MiniMaxSpeech.voices,id:\.id){v in Text(v.name).tag(v.id)}
                }
                Stepper("正文语速　"+String(format:"%.2f",Double(speed)/100)+" 倍",value:$speed,in:70...170,step:5)
                HStack{
                    Button("付费试听"){voice.speak(MiniMaxSpeech.sample,preview:true)}.disabled(!saved)
                    Spacer()
                    Button("停止"){voice.stop()}
                }.buttonStyle(.borderless)
                if !voice.notice.isEmpty{Text(voice.notice).font(.footnote)}
            }footer:{Text("听写和朗读跟随界面语言。关闭时使用系统男声。试听会消耗 MiniMax 额度。")}
        }.navigationTitle("语音模型").navigationBarTitleDisplayMode(.inline)
        .onChange(of:global,initial:true){old,new in
            if old != new{active=false;voice.stop();key="";status=""}
            saved=SpeechKey.read(new) != nil
            if !saved{active=false}
        }.onDisappear{voice.stop()}
        .alert("开启云端朗读？",isPresented:$confirm){
            Button("开启"){UserDefaults.standard.set(false,forKey:"sf.speak");active=true};Button("取消",role:.cancel){}
        }message:{Text("之后轻点朗读会将所选讲义正文、回答或课后信发送给 MiniMax 合成语音，并按你的账户计费。不会发送录音。")}
    }
}
struct ReadLesson:View {
    let topic:Topic
    @StateObject private var voice=QuestionVoice()
    @Environment(\.scenePhase) var phase
    var body:some View{
        VStack(alignment:.leading){
            HStack{
                Button{
                    if voice.readingAloud{voice.stop();return}
                    voice.speak((topic.body+(topic.after ?? [])).joined(separator:"\n").replacingOccurrences(of:"**",with:""),reading:true)
                }label:{
                    Label(voice.readingAloud ? "停止朗读":"朗读正文",systemImage:voice.readingAloud ? "stop.fill":"speaker.wave.2")
                        .font(.subheadline.weight(.medium)).frame(minHeight:44).contentTransition(.opacity)
                }
            }.font(.subheadline).buttonStyle(.borderless)
            if !voice.notice.isEmpty{Text(voice.notice).font(.footnote)}
        }.onDisappear{voice.stop()}.onChange(of:phase){_,p in if p != .active{voice.stop()}}
    }
}
