import SwiftUI

struct PhoneModels:View{
    @EnvironmentObject private var f:Family
    @AppStorage("sf.text") private var sf=false
    @AppStorage("sf.speak") private var readSF=false
    @AppStorage("tts.active") private var mini=false
    @State private var direct=UserDefaults.standard.string(forKey:"family.model") ?? "deepseek-flash"
    @State private var key=""
    @State private var saved=Credentials.read() != nil
    @State private var hasSF=Silicon.key() != nil
    @State private var note=""
    @State private var authorize=false
    @State private var voiceConsent=false
    @State private var speaker=0
    @State private var warning=""
    @StateObject private var player=QuestionVoice()
    private func syncProvider(){
        hasSF=Silicon.key() != nil
        let next=sf ? "sf:"+Silicon.Service.chat.current:direct
        if f.model != next || (sf && !hasSF){
            f.forgetHistory();f.cloud=false;f.model=next
        }
        if !hasSF{readSF=false}
    }
    private var text:some View{
        Section{
            Picker("文字服务",selection:Binding(get:{sf},set:{value in
                key="";note="";sf=value;direct=UserDefaults.standard.string(forKey:"family.model") ?? "deepseek-flash";syncProvider()
            })){
                Text("DeepSeek 直连").tag(false);Text("硅基流动").tag(true)
            }.pickerStyle(.segmented).disabled(f.waiting || f.recitationJob.running || !f.writing.isEmpty)
            if sf{
                Text(Silicon.Service.chat.current).font(.subheadline)
                silicon(.chat)
            }else{
                DisclosureGroup("模型名称"){TextField("模型名称",text:$direct).textInputAutocapitalization(.never).autocorrectionDisabled()}
                SecureField(saved ? "输入新密钥以更换":"DeepSeek API Key",text:$key)
                    .textInputAutocapitalization(.never).autocorrectionDisabled().privacySensitive()
                HStack{
                    Button("保存模型与密钥"){
                        direct=direct.trimmingCharacters(in:.whitespacesAndNewlines)
                        let k=key.trimmingCharacters(in:.whitespacesAndNewlines)
                        guard Silicon.valid(direct),!direct.hasPrefix("sf:"),(k.isEmpty ? saved:(Silicon.valid(k) && Credentials.set(k))) else{note="请检查密钥和模型名称。";return}
                        UserDefaults.standard.set(direct,forKey:"family.model");key="";saved=true;syncProvider();note="已保存在本机，尚未发起请求。"
                    }
                    Spacer()
                    Link("充值与余额",destination:URL(string:"https://platform.deepseek.com/top_up")!)
                }.buttonStyle(.borderless)
                if saved{Button("移除 DeepSeek 密钥",role:.destructive){
                    if Credentials.set(""){f.forgetHistory();f.cloud=false;saved=false;key="";note="手机端密钥已移除。"}
                }}
                if !note.isEmpty{Text(ui(note)).font(.footnote)}
            }
            Toggle("启用文字模型",isOn:Binding(get:{f.cloud},set:{on in
                if on{authorize=true}else{f.forgetHistory();f.cloud=false}
            })).disabled(!(sf ? hasSF:saved) || f.waiting)
        }header:{Text("文字")}footer:{
            Text("问答、制卡、背诵和学情使用同一文字服务。换服务或文字型号后，请重新开启。")
        }
    }
    private var speech:some View{
        Section{
            Picker("朗读服务",selection:Binding(get:{readSF ? 2:mini ? 1:0},set:{value in
                player.stop();warning=""
                if value==0{mini=false;readSF=false}
                else{speaker=value;voiceConsent=true}
            })){
                Text("本机").tag(0);Text("MiniMax").tag(1);Text("硅基流动").tag(2)
            }.pickerStyle(.segmented)
            if !warning.isEmpty{Text(warning).font(.footnote)}
            NavigationLink("MiniMax · 老师音色与密钥"){SpeechSettings()}
            silicon(.tts)
            if readSF{
                Text(Silicon.Service.tts.current+" · "+Silicon.voice).font(.footnote)
                HStack{
                    Button("付费试听"){player.speak(MiniMaxSpeech.sample)}
                    Spacer();Button("停止"){player.stop()}
                }.buttonStyle(.borderless)
                if !player.notice.isEmpty{Text(ui(player.notice)).font(.footnote)}
            }
        }header:{Text("语音")}
    }
    private func silicon(_ kind:Silicon.Service)->some View{
        NavigationLink(hasSF ? "硅基流动 · 管理模型":"硅基流动 · 添加密钥"){
            Form{SiliconChoices(service:kind){syncProvider();player.stop()}}
                .navigationTitle("硅基流动").navigationBarTitleDisplayMode(.inline)
        }
    }
    private func item(_ name:String,_ symbol:String,_ status:String)->some View{
        Label{
            VStack(alignment:.leading,spacing:4){
                Text(name)
                Text(status).font(.subheadline).foregroundStyle(.secondary).lineLimit(2)
            }.padding(.vertical,4)
        }icon:{Image(systemName:symbol).foregroundStyle(Color.luma)}
    }
    @ViewBuilder private func editor(_ chat:Bool)->some View{
        Form{
            if chat{text}else{speech}
        }.navigationTitle(chat ? "聊天与出题":"朗读与音色").navigationBarTitleDisplayMode(.inline)
        .scrollDismissesKeyboard(.interactively)
        .onDisappear{player.stop()}
        .alert("开启 "+f.serviceName+"？",isPresented:$authorize){
            Button("同意并开启"){f.forgetHistory();f.cloud=true};Button("取消",role:.cancel){}
        } message:{Text("发送问题时会将对应考点、学习摘要、所选讲义节选和最近 7 条对话发给所选服务，按 API 计费。变式另发题干、解析和新题。已开启的课后自动制卡也会使用该服务。")}
        .alert(speaker==1 ? "使用 MiniMax 朗读？":"使用硅基流动朗读？",isPresented:$voiceConsent){
            Button("开启"){
                if speaker==1{
                    guard SpeechKey.read(UserDefaults.standard.bool(forKey:"tts.global")) != nil else{warning="请先配置 MiniMax 密钥。";return}
                    readSF=false;mini=true
                }else{
                    guard hasSF else{warning="请先保存硅基流动密钥。";return}
                    mini=false;readSF=true
                }
            }
            Button("取消",role:.cancel){}
        }message:{Text("朗读的讲义、回答或报告会发给所选服务合成语音，按平台价格计费。")}
    }
    var body:some View{
        Form{
            Section{
                NavigationLink{editor(true)}label:{item("聊天与出题","bubble.left.and.text.bubble.right",f.cloud ? f.serviceName+" · 已开启":"尚未开启 · 选择文字模型")}
                NavigationLink{editor(false)}label:{item("朗读与音色","waveform",readSF ? "硅基流动":mini ? "MiniMax":"本机声音")}
                NavigationLink{Form{SiliconChoices(service:.ocr){syncProvider()}}.navigationTitle("识图与听写")}label:{
                    item("识图与听写","text.viewfinder",hasSF ? "硅基流动 · 已配置":"按需配置硅基流动")
                }
            }header:{Text("按用途设置")}footer:{Text("想和 Lumo 聊天，只需先设置文字模型。看讲义、播放互动动画无需配置。")}
            Section{silicon(.chat)}header:{Text("共用账户")}footer:{Text("硅基流动只需保存一次密钥。更换服务不会删除其他账户。")}
        }.navigationTitle("模型与声音").navigationBarTitleDisplayMode(.inline)
        .onAppear{syncProvider()}
    }
}
