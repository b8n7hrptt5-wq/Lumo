import SwiftUI
import CryptoKit

struct SiliconChoices:View{
    @State private var key=""
    @State private var configured=Silicon.key() != nil
    @State private var info=""
    @State private var remove=false
    @State private var selected=Silicon.Service.chat
    @State private var models=[String]()
    @State private var voices=[String:String]()
    @State private var filter=""
    @State private var revision=0
    @State private var loading=false
    @State private var request=UUID()
    @State private var manual=""
    @State private var customVoice=""
    @State private var modelNote=""
    var changed:()->Void={}
    init(service:Silicon.Service = .chat,changed:@escaping ()->Void = {}){
        _selected=State(initialValue:service)
        self.changed=changed
    }
    private var names:[String]{
        var list=[selected.current]
        for name in (models.isEmpty ? selected.defaults:models) where !list.contains(name){list.append(name)}
        return list.filter{filter.isEmpty || $0.localizedCaseInsensitiveContains(filter)}
    }
    private func saveKey(remove:Bool){
        do{
            try Silicon.save(remove ? "":key.trimmingCharacters(in:.whitespacesAndNewlines))
            key="";configured = !remove;voices=[:];models=[];request=UUID();loading=false
            info=remove ? "密钥已移除":"已保存到本机钥匙串"
            changed()
        }catch{info=error.localizedDescription}
    }
    private func choose(_ value:String){
        guard Silicon.valid(value) else{modelNote="请检查模型 ID";return}
        UserDefaults.standard.set(value,forKey:selected.slot)
        if selected == .tts{UserDefaults.standard.removeObject(forKey:"sf.voice");voices=[:]}
        manual="";filter="";revision+=1;modelNote="已选择 "+value;changed()
    }
    private func refresh(){
        let ticket=UUID(),service=selected
        request=ticket;loading=true;modelNote=""
        Task{
            defer{if request==ticket{loading=false}}
            do{
                let data=try await Silicon.call("models?"+service.filter)
                guard ticket==request else{return}
                models=Silicon.models(data,service)
                modelNote=models.isEmpty ? "没有可列出的模型，可填写官方模型 ID。":"已读取账户模型列表"
                if service == .tts{
                    let voiceData=try await Silicon.call("audio/voice/list")
                    guard ticket==request else{return}
                    voices=[:]
                    for row in voiceData["results"] as? [[String:Any]] ?? []{
                        if let id=row["uri"] as? String,let title=row["customName"] as? String,Silicon.valid(id),row["model"] as? String==service.current{voices[id]=title}
                    }
                }
            }catch{if ticket==request{modelNote=error.localizedDescription}}
        }
    }
    private var voicePicker:some View{
        let current=Silicon.voice
        return Group{
            Picker("音色",selection:Binding(get:{current},set:{id in
                UserDefaults.standard.set(id,forKey:"sf.voice");revision+=1;changed()
            })){
                ForEach(Silicon.voices.indices,id:\.self){i in Text(Silicon.voiceLabels[i]+" · "+Silicon.voices[i]).tag(Silicon.voices[i])}
                ForEach(voices.keys.sorted(),id:\.self){id in Text(voices[id] ?? id).tag(id)}
                if !Silicon.voices.contains(current) && voices[current]==nil{Text(current).tag(current)}
            }
            DisclosureGroup("填写其他音色 ID"){
                TextField("音色 ID 或个人音色 URI",text:$customVoice)
                Button("使用音色"){UserDefaults.standard.set(customVoice,forKey:"sf.voice");revision+=1;changed()}.disabled(!Silicon.valid(customVoice))
            }
        }.id(revision)
    }
    var body:some View{
        Section{
            SecureField(configured ? "留空沿用硅基流动密钥":"硅基流动 API Key",text:$key).privacySensitive()
                #if os(iOS)
                .textInputAutocapitalization(.never).autocorrectionDisabled()
                #endif
            HStack{
                Button("保存密钥"){saveKey(remove:false)}.disabled(key.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty)
                Spacer()
                Link("充值与余额",destination:Silicon.recharge)
                Divider().frame(height:16).padding(.horizontal,3)
                Link("获取密钥",destination:URL(string:"https://cloud.siliconflow.cn/account/ak")!)
            }.buttonStyle(.borderless)
            if !info.isEmpty{Text(info).font(.footnote)}
        }header:{Text(configured ? "硅基流动 · 已配置":"硅基流动")}footer:{
            Text("文字、朗读、听写和识图共用这把密钥。切换模型不会替换 DeepSeek 和 MiniMax 直连密钥。")
        }
        Section{
            Picker("用途",selection:$selected){
                ForEach(Silicon.Service.allCases.filter{$0 != .image && $0 != .video}){s in Text(LocalizedStringKey(s.title)).tag(s)}
            }.pickerStyle(.menu).onChange(of:selected){_,_ in
                request=UUID();models=[];voices=[:];filter="";modelNote="";manual="";loading=false
            }
            LabeledContent("正在使用"){Text(selected.current).font(.callout).textSelection(.enabled).id(revision)}
            DisclosureGroup("更换模型"){
            HStack{
                Button("从账户刷新可选模型"){refresh()}.disabled(!configured || loading)
                if loading{ProgressView().controlSize(.small)}
            }
            if !modelNote.isEmpty{Text(modelNote).font(.footnote).foregroundStyle(.secondary)}
            if models.count>6{TextField("搜索模型",text:$filter)}
            ForEach(names,id:\.self){name in
                Button{choose(name)}label:{
                    HStack{
                        Text(name).multilineTextAlignment(.leading).fixedSize(horizontal:false,vertical:true)
                        Spacer()
                        if name==selected.current{Image(systemName:"checkmark").foregroundStyle(Color.accentColor)}
                    }.contentShape(Rectangle()).padding(.vertical,4)
                }.buttonStyle(.plain)
            }
            DisclosureGroup("填写模型 ID"){
                TextField("平台模型 ID",text:$manual)
                    #if os(iOS)
                    .textInputAutocapitalization(.never).autocorrectionDisabled()
                    #endif
                Button("使用模型"){choose(manual)}.disabled(!Silicon.valid(manual))
            }
            }
            if selected == .tts{voicePicker}
        }header:{Text("按用途选择")}footer:{
            Text("列表随账户权限变化。讲题和批改需要支持 JSON 的对话模型，识图需要视觉模型。请按模型说明搭配音色。")
        }
        Section{
            Link("查看平台价格",destination:URL(string:"https://www.siliconflow.cn/pricing")!)
            if configured{Button("移除硅基流动密钥",role:.destructive){remove=true}}
        }.alert("移除这台设备的硅基流动密钥？",isPresented:$remove){
            Button("移除",role:.destructive){saveKey(remove:true)}
            Button("取消",role:.cancel){}
        }
    }
}

#if os(macOS)
@MainActor enum ModelWindow{
    static func show(in parent:NSWindow,done:@escaping()->Void){
        let sheet=NSPanel(contentRect:NSRect(x:0,y:0,width:540,height:560),styleMask:[.titled,.resizable],backing:.buffered,defer:false)
        sheet.title="模型与声音 · 硅基流动"
        let body=VStack(spacing:0){
            Form{SiliconChoices()}.formStyle(.grouped)
            HStack{Spacer();Button("完成"){[weak sheet] in if let sheet{parent.endSheet(sheet)}}.keyboardShortcut(.defaultAction)}.padding(14)
        }.frame(minWidth:440,minHeight:400)
        sheet.contentView=NSHostingView(rootView:body)
        parent.beginSheet(sheet){_ in done()}
    }
}
#endif
