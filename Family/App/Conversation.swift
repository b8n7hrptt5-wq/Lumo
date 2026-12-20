import SwiftUI

struct Conversation:View {
    @EnvironmentObject var f:Family
    @State private var session=UUID()
    @FocusState private var focused:Bool
    @StateObject private var voice=QuestionVoice()
    @Environment(\.scenePhase) private var phase
    @Environment(\.accessibilityReduceMotion) private var reduced
    private var suggestions:[String]{
        if !f.discussing{return ["今天学什么？","还有几道错题？","接着读哪一节？"]}
        return (f.cloud ? ["帮我分析这节课"] : [])+["先复习哪一节？","上次到现在有什么变化？","这个知识点掌握了吗？"]
    }
    var body:some View {
        ZStack{
            Sky()
            VStack(spacing:12){
                HStack{
                    Buddy(reading:false).frame(width:52,height:52)
                    VStack(alignment:.leading,spacing:3){
                        Text(LocalizedStringKey(f.discussing ? "课后交流":"问 Lumo")).font(.headline)
                        Text((f.demo ? ui("示例")+" · ":"") + (f.cloud ? "DeepSeek":ui("本机解读"))+" · "+f.day.short).font(.caption).foregroundStyle(Color.muted)
                    }
                    Spacer()
                    Button{voice.stop();f.clearTurns();session=UUID()}label:{CircleIcon(name:"square.and.pencil")}.accessibilityLabel("新对话")
                    Button{f.settings=true}label:{CircleIcon(name:"slider.horizontal.3")}.accessibilityLabel("设置")
                }
                Picker("话题",selection:Binding(get:{f.discussing},set:{summary in
                    focused=false;voice.stop();f.changeConversation(summary)
                })){
                    Text("讲题").tag(false);Text("课后交流").tag(true)
                }.pickerStyle(.segmented)
                ScrollViewReader{p in
                    ScrollView{
                        LazyVStack(alignment:.leading,spacing:16){
                            if !f.discussing && f.chat.isEmpty {
                                VStack(alignment:.leading,spacing:9){
                                    Text(f.context?.title ?? ui("想从哪里开始？")).font(.headline)
                                    Text(LocalizedStringKey(f.context == nil ? "可以问今天还有什么任务，也可以从讲义里选一节来问。":"已带上这一节的内容。说说哪一步卡住了。")).lineSpacing(4)
                                }
                            }else if f.discussing,let l=f.lesson ?? f.day.focus{
                                Tile{
                                    HStack{SubjectMark(subject:l.subject);Text(l.title).font(.headline);Spacer()}
                                    Text(l.facts).lineSpacing(5)
                                }
                            }else if f.discussing{Text(f.day.summary)}
                            if f.chat.isEmpty{
                                ScrollView(.horizontal,showsIndicators:false){
                                    HStack{
                                        ForEach(suggestions,id:\.self){q in
                                            Button(LocalizedStringKey(q)){focused=false;voice.stop();f.send(q)}
                                                .font(.subheadline).padding(.horizontal,14).frame(minHeight:44).background(.white,in:Capsule())
                                        }
                                    }
                                }.disabled(f.waiting || voice.phase != .idle)
                            }
                            ForEach(f.chat){t in
                                HStack{
                                    if t.user{Spacer(minLength:36)}
                                    VStack(alignment:.leading,spacing:5){
                                        if !t.user{HStack{
                                            Text(t.ai ? "Lumo · DeepSeek":"Lumo · 本机解读").font(.caption).foregroundStyle(Color.muted)
                                            Button{voice.speak(t.text)}label:{Image(systemName:"speaker.wave.2").padding(.horizontal,5)}.accessibilityLabel("男声朗读")
                                            Button{voice.stop()}label:{Image(systemName:"stop").padding(4)}.accessibilityLabel("停止朗读")
                                        }}
                                        Text(t.text).lineSpacing(5).textSelection(.enabled).foregroundStyle(t.user ? Color.white:Color.ink)
                                    }.padding(t.user ? 15:6).background(t.user ? Color.luma:Color.clear,in:RoundedRectangle(cornerRadius:21))
                                    if !t.user{Spacer(minLength:21)}
                                }
                            }
                            if f.discussing,let next=f.day.lessons.filter(\.follow).sorted(by:{$0.wrong+$0.retry+$0.helped > $1.wrong+$1.retry+$1.helped}).first,let topic=f.match(next){
                                ReviewAction(topic:topic)
                            }
                            if f.waiting{ProgressView("正在想…")}
                            Color.clear.frame(height:1).id("bottom")
                        }
                    }
                    .frame(maxWidth:.infinity,maxHeight:.infinity)
                    .scrollBounceBehavior(.always,axes:.vertical)
                    .scrollDismissesKeyboard(.immediately)
                    .contentShape(Rectangle())
                    .simultaneousGesture(TapGesture().onEnded{focused=false})
                    .onChange(of:f.chat.count){_,_ in withAnimation(reduced ? nil:.easeOut(duration:0.2)){p.scrollTo("bottom",anchor:.bottom)}}
                }
            }.padding(.horizontal,18).padding(.top,6)
        }.foregroundStyle(Color.ink).buttonStyle(.plain)
        .safeAreaInset(edge:.bottom,spacing:0){
            ChatComposer(voice:voice,focused:$focused).id(session).padding(.bottom,6)
        }
        .onDisappear{voice.stop()}
        .onChange(of:phase){_,p in if p != .active{voice.stop()}}
    }
}
struct Settings:View {
    let open:()->Void
    @EnvironmentObject var f:Family
    @Environment(\.dismiss) var dismiss
    @State private var confirm=false
    @State private var consent=false

    @State private var key=""
    @State private var hasKey=Credentials.read() != nil
    @State private var status=""
    var body:some View{
        NavigationStack{
            Form{
                LanguagePicker()
                Section{
                    NavigationLink{SpeechSettings()}label:{Label("语音模型",systemImage:"waveform")}
                    NavigationLink{CardSettings()}label:{Label("课后闪卡",systemImage:"rectangle.stack")}
                    NavigationLink{RemindersPage()}label:{Label("学习提醒与小组件",systemImage:"bell")}}
                Section{
                    NavigationLink { RelayView() } label: { Label(ui("跨设备接力"),systemImage:"arrow.left.arrow.right") }
                    Button("iCloud 同步",systemImage:"icloud"){dismiss();DispatchQueue.main.asyncAfter(deadline:.now()+0.45){f.connect=true}}
                    Text(ui(f.lastUpdate)).font(.footnote).foregroundStyle(Color.muted)
                }header:{Text("学习资料")}
                if f.link==nil{Section{
                    Text("1. 在 Mac 的 Lumo 中打开要分享的课程库。\n2. 点「文件 → 导出家长摘要」，保存 JSON。\n3. 隔空投送到 iPhone，存到「文件」后在这里导入。").lineSpacing(5)
                    Button("选择摘要文件",systemImage:"square.and.arrow.down",action:open)
                    if FileManager.default.fileExists(atPath:Family.local.path){Button("移除本机摘要",role:.destructive){confirm=true}}
                }header:{Text("接入孩子的学习记录")}footer:{Text("摘要只保存在本机。更新时需要重新导入。对话退出应用后不保留。")}}
                Section{
                    Toggle("使用 DeepSeek",isOn:Binding(get:{f.cloud},set:{on in
                        if on {consent=true}else{f.forgetHistory();f.cloud=false}
                    })).disabled(!hasKey || f.waiting)
                    TextField("模型名称",text:$f.model).textInputAutocapitalization(.never).autocorrectionDisabled()
                    SecureField(LocalizedStringKey(hasKey ? "输入新密钥以更换":"输入自己的 API 密钥"),text:$key).textInputAutocapitalization(.never).autocorrectionDisabled()
                    Button("保存模型与密钥"){
                        let k=key.trimmingCharacters(in:.whitespacesAndNewlines)
                        guard !f.model.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty,(k.isEmpty ? hasKey : Credentials.set(k)) else{status="请检查密钥和模型名称。";return}
                        UserDefaults.standard.set(f.model,forKey:"family.model");key="";hasKey=true;status="已保存在本机，尚未发起请求。"
                    }
                    if hasKey{Button("移除手机端密钥",role:.destructive){
                        if Credentials.set(""){f.forgetHistory();f.cloud=false;hasKey=false;key="";status="手机端密钥已移除。"}
                    }}
                    if !status.isEmpty{Text(status).font(.footnote)}
                }header:{Text("一对一沟通")}footer:{Text("默认用本机统计回答常见问题。云端追问按服务商标准计费，密钥保存在本机钥匙串。讲题和课后交流共用此配置，重启后仍有效。")}
            }.navigationTitle("设置").navigationBarTitleDisplayMode(.inline)
            .toolbar{ToolbarItem(placement:.confirmationAction){Button("完成"){dismiss()}}}
            .alert("移除手机上的摘要和本次对话？",isPresented:$confirm){Button("移除",role:.destructive){f.install(nil)};Button("取消",role:.cancel){}}
            .alert("为讲题和课后交流开启 DeepSeek？",isPresented:$consent){
                Button("同意并开启"){f.forgetHistory();f.cloud=true};Button("取消",role:.cancel){}
            } message:{Text("发送问题时，会将所选日期的学习摘要、对应考点、所选讲义节选和最近 7 条对话发给 DeepSeek，可能产生费用。生成变式另发题干、解析和新题，调用两次。请先取得分享许可，避免输入姓名、学校等身份信息。开关保持到你手动关闭。开启时清空本次对话。")}
        }
    }
}
