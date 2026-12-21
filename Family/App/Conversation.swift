import SwiftUI

struct Conversation:View {
    @EnvironmentObject var f:Family
    @State private var session=UUID()
    @State private var editingStyle=false
    @State private var removing:Turn?
    @State private var clearChat=false
    @FocusState private var focused:Bool
    @StateObject private var voice=QuestionVoice()
    @Environment(\.scenePhase) private var phase
    @Environment(\.accessibilityReduceMotion) private var reduced
    private var suggestions:[String]{
        if !f.discussing{
            if f.context != nil{return []}
            return ["今天学什么？","还有几道错题？","接着读哪一节？"]
        }
        return (f.cloud ? ["帮我分析这节课"] : [])+["先复习哪一节？","上次到现在有什么变化？","这个知识点掌握了吗？"]
    }
    private var greeting:some View{
        VStack(spacing:10){
            Buddy(reading:false,listening:voice.phase != .idle,composing:focused)
                .frame(width:176,height:152).accessibilityHint("轻点和 Lumo 打招呼")
            Text(voice.phase == .listening ? "我在听":f.context==nil ? "今天想聊点什么？":"哪一步没想通？").font(.title2.weight(.semibold))
            if !f.cloud{
                Button("连接文字模型"){f.assistantSheet = .models}.font(.subheadline.weight(.medium)).foregroundStyle(Color.luma).frame(minHeight:44)
            }
        }.frame(maxWidth:.infinity).padding(.top,focused ? 12:55)
        .animation(reduced ? nil:.smooth(duration:0.26),value:focused)
    }
    private func bubble(_ t:Turn)->some View {
        HStack{
            if t.user{Spacer(minLength:36)}
            VStack(alignment:.leading,spacing:5){
                Text(t.text).lineSpacing(5).textSelection(.enabled).foregroundStyle(.primary)
                    .contextMenu{
                        Button("复制"){UIPasteboard.general.string=t.text}
                        Button("删除这条消息",role:.destructive){removing=t}
                    }
                if !t.user{
                    HStack(spacing:0){
                        if let id=t.retryOf,f.cloud,!f.waiting,f.chat.last?.id==t.id,f.chat.dropLast().last?.id==id {
                            Button{voice.stop();f.retryReply(t)}label:{Label("重新提问",systemImage:"arrow.clockwise").frame(minHeight:44)}.font(.subheadline).foregroundStyle(Color.luma)
                        }
                        Button{UIPasteboard.general.string=t.text;LumoTouch.emit(.select)}label:{CircleIcon(name:"doc.on.doc")}.accessibilityLabel("复制")
                        Button{voice.speak(t.text)}label:{CircleIcon(name:"speaker.wave.2")}.accessibilityLabel("朗读")
                        Button{voice.stop()}label:{CircleIcon(name:"stop")}.accessibilityLabel("停止朗读")
                    }.foregroundStyle(.secondary)
                }
            }.padding(.horizontal,t.user ? 15:0).padding(.vertical,t.user ? 11:0)
             .background(t.user ? Color(uiColor:.secondarySystemBackground):Color.clear,in:RoundedRectangle(cornerRadius:21))
            if !t.user{Spacer(minLength:0)}
        }.transition(reduced ? .identity:.opacity.combined(with:.offset(y:7)))
    }
    private var nextReview:Topic? {
        func priority(_ lesson:Lesson)->Int{lesson.wrong+lesson.retry+lesson.helped}
        guard let next=f.day.lessons.filter(\.follow).sorted(by:{priority($0)>priority($1)}).first else{return nil}
        return f.match(next)
    }
    private var messages:some View {
        ScrollViewReader{p in
            ScrollView{
                LazyVStack(alignment:.leading,spacing:16){
                    if !f.discussing && f.chat.isEmpty {
                        greeting
                    }else if f.discussing,let l=f.lesson ?? f.day.focus{
                        Tile{
                            HStack{SubjectMark(subject:l.subject);Text(l.title).font(.headline);Spacer()}
                            Text(l.facts).lineSpacing(5)
                        }
                    }else if f.discussing{Text(f.day.summary)}
                    if f.chat.isEmpty && !suggestions.isEmpty && (f.discussing || !f.cloud){
                        ScrollView(.horizontal,showsIndicators:false){
                            HStack{
                                ForEach(suggestions,id:\.self){q in
                                    Button(LocalizedStringKey(q)){focused=false;voice.stop();f.send(q)}
                                        .font(.subheadline).padding(.horizontal,14).frame(minHeight:44).background(Color(uiColor:.secondarySystemBackground),in:Capsule())
                                }
                            }
                        }.disabled(f.waiting || voice.phase != .idle)
                    }
                    ForEach(f.chat){t in
                        bubble(t)
                    }
                    if f.discussing,let topic=nextReview{
                        ReviewAction(topic:topic)
                    }
                    if f.waiting{HStack(spacing:8){Buddy(reading:false).frame(width:46,height:42);Text("正在想…").font(.subheadline).foregroundStyle(Color.muted)}}
                    Color.clear.frame(height:1).id("bottom")
                }.animation(reduced ? nil:.smooth(duration:0.24),value:f.chat.count)
            }
            .frame(maxWidth:.infinity,maxHeight:.infinity)
            .scrollBounceBehavior(.always,axes:.vertical)
            .scrollDismissesKeyboard(.interactively)
            .contentShape(Rectangle())
            .simultaneousGesture(TapGesture().onEnded{focused=false})
            .onAppear{if !f.chat.isEmpty{p.scrollTo("bottom",anchor:.bottom)}}
            .onChange(of:f.chat.count){_,_ in withAnimation(reduced ? nil:.easeOut(duration:0.2)){p.scrollTo("bottom",anchor:.bottom)}}
        }
    }
    var body:some View {
        ZStack{
            Color(uiColor:.systemBackground).ignoresSafeArea()
            VStack(spacing:4){
                HStack(spacing:4){
                    Menu{
                        Button("和 Lumo 聊聊"){focused=false;voice.stop();f.changeConversation(false)}
                        Button("课后交流"){focused=false;voice.stop();f.changeConversation(true)}
                        Divider()
                        if !f.discussing {Button("偏好与记忆"){editingStyle=true}}
                        if !f.chat.isEmpty{Button("清空本次对话",role:.destructive){clearChat=true}}
                        Button("设置"){f.settings=true}
                    }label:{
                        HStack(spacing:7){
                            Text(f.discussing ? "课后交流":"Lumo").font(.title3.weight(.semibold))
                            Image(systemName:"chevron.down").font(.caption.bold()).foregroundStyle(Color.muted)
                        }.frame(minHeight:44)
                    }
                    Spacer()
                    Button{voice.stop();f.clearTurns();session=UUID()}label:{CircleIcon(name:"square.and.pencil")}.accessibilityLabel("新对话")
                    Button{f.settings=true}label:{CircleIcon(name:"slider.horizontal.3")}.accessibilityLabel("设置")
                }
                if !f.discussing,let topic=f.context{
                    HStack{
                        Image(systemName:"book")
                        Text(topic.title).lineLimit(1)
                        Spacer()
                        Button{voice.stop();f.ask();session=UUID()}label:{Image(systemName:"xmark").frame(width:44,height:44)}.accessibilityLabel("移除讲义上下文")
                    }.font(.subheadline).foregroundStyle(Color.muted)
                }
                messages
            }.padding(.horizontal,18).padding(.top,6)
        }.foregroundStyle(.primary).buttonStyle(.plain)
        .safeAreaInset(edge:.bottom,spacing:0){
            VStack(spacing:6){
                if let item=f.pendingCalendar{
                    VStack(alignment:.leading,spacing:8){
                        Text(item.detail).font(.subheadline.weight(.medium)).fixedSize(horizontal:false,vertical:true)
                        HStack(spacing:16){
                            Button("取消"){f.respondCalendar(false,id:item.id)}.frame(maxWidth:.infinity,minHeight:44)
                            Button{f.respondCalendar(true,id:item.id)}label:{
                                Text("确认").fontWeight(.semibold).frame(maxWidth:.infinity,minHeight:44)
                                    .background(Color.luma,in:RoundedRectangle(cornerRadius:14)).foregroundStyle(.white)
                            }
                        }
                    }.padding(12).background(.regularMaterial,in:RoundedRectangle(cornerRadius:22)).padding(.horizontal,14)
                    .task(id:item.id){
                        try? await Task.sleep(for:.seconds(90))
                        if !Task.isCancelled{f.respondCalendar(false,id:item.id)}
                    }
                }
                ChatComposer(voice:voice,focused:$focused).id(session).padding(.bottom,6)
            }
        }
        .onChange(of:f.paperSpeech,initial:true){_,id in
            if let id,let turn=f.chat.last,turn.id==id,f.tab==2,!f.discussing,phase == .active{
                f.paperSpeech=nil;voice.speak(turn.text)
            }
        }
        .sheet(isPresented:$editingStyle){PhoneStyleEditor()}
        .alert("删除这条消息？",isPresented:Binding(get:{removing != nil},set:{if !$0{removing=nil}}),presenting:removing){t in
            Button("取消",role:.cancel){}
            Button("删除",role:.destructive){voice.stop();f.stopReply();f.chat.removeAll{$0.id==t.id}}
        }message:{t in Text(String(t.text.prefix(100)))}
        .alert("清空本次对话？",isPresented:$clearChat){
            Button("取消",role:.cancel){}
            Button("清空",role:.destructive){voice.stop();f.clearTurns();session=UUID()}
        }message:{Text("保留学习记录、笔记和已保存的偏好。")}
        .onDisappear{voice.stop();if let item=f.pendingCalendar{f.respondCalendar(false,id:item.id)}}
        .onChange(of:phase){_,p in if p != .active{voice.stop()}}
    }
}
struct Settings:View {
    let open:()->Void
    @EnvironmentObject var f:Family
    @Environment(\.dismiss) var dismiss
    @AppStorage("lumo.touch") private var feedback=true
    @State private var confirm=false
    var body:some View{
        NavigationStack{
            Form{
                Section{NavigationLink{PhoneModels()}label:{Label("模型与声音",systemImage:"waveform")}}header:{Text("Lumo 助手")}footer:{Text("在这里开启自由对话、朗读与识图。")}
                Section{
                    LanguagePicker()
                    Toggle("触觉反馈",isOn:$feedback).onChange(of:feedback){if feedback{LumoTouch.emit(.select)}}
                }header:{Text("语言与交互")}
                Section{
                    NavigationLink{CardSettings()}label:{Label("课后闪卡",systemImage:"rectangle.stack")}
                    NavigationLink{RemindersPage()}label:{Label("学习提醒与小组件",systemImage:"bell")}}
                Section{
                    Button("iCloud 同步",systemImage:"icloud"){dismiss();DispatchQueue.main.asyncAfter(deadline:.now()+0.45){f.connect=true}}
                    if !f.lastUpdate.isEmpty{Text(ui(f.lastUpdate)).font(.footnote).foregroundStyle(Color.muted)}
                    NavigationLink { RelayView() } label: { Label(ui("传送讲义与阅读进度"),systemImage:"arrow.left.arrow.right") }
                }header:{Text("学习资料")}
                if f.link==nil{Section{
                    DisclosureGroup("如何在 Mac 上导出摘要？"){Text("1. 在 Mac 的 Lumo 中打开要分享的课程库。\n2. 点「文件 → 导出家长摘要」，保存 JSON。\n3. 隔空投送到 iPhone，存到「文件」后在这里导入。").font(.subheadline).lineSpacing(5).padding(.vertical,6)}
                    Button("选择摘要文件",systemImage:"square.and.arrow.down",action:open)
                    if FileManager.default.fileExists(atPath:Family.local.path){Button("移除本机摘要",role:.destructive){confirm=true}}
                }header:{Text("接入孩子的学习记录")}footer:{Text("摘要只保存在本机。更新时需要重新导入。对话退出应用后不保留。")}}
            }.navigationTitle("设置").navigationBarTitleDisplayMode(.inline)
            .toolbar{ToolbarItem(placement:.confirmationAction){Button("完成"){dismiss()}}}
            .alert("移除手机上的摘要和本次对话？",isPresented:$confirm){Button("移除",role:.destructive){f.install(nil)};Button("取消",role:.cancel){}}
        }
    }
}

private struct PhoneStyleEditor:View {
    @EnvironmentObject var f:Family
    @Environment(\.dismiss) var dismiss
    @State private var enabled=false
    @State private var text=""
    @State private var owner=""
    @State private var removing=false
    @State private var issue=""
    var body:some View{
        NavigationStack{
            Form{
                Toggle("回答时参考这些偏好",isOn:$enabled)
                Section{
                    TextField("例如 先给结论，再举例子",text:$text,axis:.vertical).lineLimit(3...10)
                } footer:{Text("只保存在本机当前课程库。开启后会随学生提问发送给文字模型，家长摘要不包含这些文字。请勿填写私人信息。")}
                if f.book.studyStyle != nil{Button("删除偏好",role:.destructive){removing=true}}
                if !issue.isEmpty{Text(issue).foregroundStyle(.red)}
            }
            .navigationTitle("偏好与记忆")
            .toolbar{
                ToolbarItem(placement:.cancellationAction){Button("取消"){dismiss()}}
                ToolbarItem(placement:.confirmationAction){Button("保存"){
                    let value=text.trimmingCharacters(in:.whitespacesAndNewlines)
                    if value.isEmpty && f.book.studyStyle != nil{removing=true;return}
                    guard (1...600).contains(value.count),value.range(of:"密钥|密码|身份证|银行卡|sk-|https?:|[0-9]{7}",options:[.regularExpression,.caseInsensitive])==nil else{
                        issue="请填写 1 到 600 字的偏好，避开私人信息。";return
                    }
                    save(value)
                }}
            }
            .onAppear{f.openBook();owner=f.workspaceID;text=f.book.studyStyle ?? "";enabled=f.book.styleEnabled==true}
            .alert("删除本机当前库的偏好？",isPresented:$removing){
                Button("取消",role:.cancel){}
                Button("删除",role:.destructive){save(nil)}
            }
        }
    }
    private func save(_ value:String?){
        guard owner==f.workspaceID,f.changeBook({b in b.studyStyle=value;b.styleEnabled=value==nil ? nil:enabled}) else{issue="未保存，请检查课程库和本机空间。";return}
        dismiss()
    }
}
