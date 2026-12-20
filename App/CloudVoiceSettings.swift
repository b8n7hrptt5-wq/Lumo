import AppKit
import Security

/// Only display names and preferences leave this type. The API key is never
/// passed to WebKit, a course file, UserDefaults or a study backup.
@MainActor final class CloudVoiceSettings {
    private struct Issue: LocalizedError {
        var errorDescription: String?
        init(_ text: String) { errorDescription=text }
    }
    private static let voices=[
        ("温暖阿虎 2.0","zh_male_wennuanahu_uranus_bigtts"),
        ("云舟 2.0","zh_male_m191_uranus_bigtts")
    ]
    private let store: UserDefaults
    private var current="main"
    #if CHECK
    // Compile out every Keychain operation in the verification target.
    private var memory=[String:String]()
    var simulateFailure=false
    init(testStore: UserDefaults?=nil) {
        store=testStore ?? UserDefaults(suiteName:"study.luma.check.voice."+UUID().uuidString)!
    }
    #else
    init() {store = .standard}
    private func query(_ vault:String,site:SpeechSite?)->[String:Any] {
        [kSecClass as String:kSecClassGenericPassword,
         kSecAttrService as String:(Bundle.main.bundleIdentifier ?? "study.luma")+(site?.service ?? ".doubao.tts.v2"),
         kSecAttrAccount as String:"vault."+vault,
         kSecAttrSynchronizable as String:false]
    }
    #endif
    private func secret(_ vault:String,site:SpeechSite?=nil)throws->String? {
        #if CHECK
        return memory[(site?.service ?? "doubao.")+vault]
        #else
        var q=query(vault,site:site)
        q[kSecReturnData as String]=true
        q[kSecMatchLimit as String]=kSecMatchLimitOne
        var obj:CFTypeRef?
        let result=SecItemCopyMatching(q as CFDictionary,&obj)
        if result==errSecItemNotFound{return nil}
        guard result==errSecSuccess,let data=obj as? Data,let value=String(data:data,encoding:.utf8)
        else{throw Issue("无法读取语音密钥，请检查钥匙串权限。")}
        return value
        #endif
    }
    private func write(_ value:String?,to vault:String,site:SpeechSite?=nil)throws {
        #if CHECK
        if simulateFailure {throw Issue("模拟写入失败。")}
        memory[(site?.service ?? "doubao.")+vault]=value
        #else
        let q=query(vault,site:site)
        guard let value else {
            let code=SecItemDelete(q as CFDictionary)
            guard code==errSecSuccess || code==errSecItemNotFound else{throw Issue("语音已停用，钥匙串未允许删除密钥。")}
            return
        }
        let attrs=[kSecValueData as String:Data(value.utf8)]
        var code=SecItemUpdate(q as CFDictionary,attrs as CFDictionary)
        if code==errSecItemNotFound {
            var item=q
            item[kSecValueData as String]=Data(value.utf8)
            item[kSecAttrAccessible as String]=kSecAttrAccessibleWhenUnlockedThisDeviceOnly
            code=SecItemAdd(item as CFDictionary,nil)
        }
        guard code==errSecSuccess else{throw Issue("语音密钥未能保存到钥匙串。")}
        #endif
    }
    private func slot(_ vault:String)->String {"voice.doubao.v2."+vault}
    private func prefs(_ vault:String)->[String:Any] {store.dictionary(forKey:slot(vault)) ?? [:]}
    private func enabled(_ vault:String)->Bool {
        guard !vault.isEmpty,let flag=prefs(vault)["enabled"] as? NSNumber else{return false}
        return CFGetTypeID(flag)==CFBooleanGetTypeID() && flag.boolValue
    }
    private func index(_ teacher:Bool)->Int {
        let saved=prefs(current)[teacher ? "teacher":"reader"] as? String
        return Self.voices.firstIndex{$0.1==saved} ?? 0
    }
    func status(_ vault:String)->[String:Any] {
        current=vault
        return ["enabled":enabled(vault),"teacher":Self.voices[index(true)].0,"reader":Self.voices[index(false)].0]
    }
    func speaker(_ teacher:Bool)->String {Self.voices[index(teacher)].1}
    private static func valid(_ value:String)->Bool {
        !value.isEmpty && value.utf8.count<=512 && value.utf8.allSatisfy{$0>=33 && $0<=126}
    }
    func key(_ vault:String)throws->String {
        current=vault
        guard enabled(vault) else{throw Issue("请先在当前课程库启用豆包语音。")}
        guard let value=try secret(vault),Self.valid(value) else{throw Issue("请重新设置当前课程库的豆包语音密钥。")}
        return value
    }

    // Parse directly into integer micro-yuan. Never round a budget up.
    static func amount(_ text:String)throws->Int {
        let raw=text.trimmingCharacters(in:.whitespacesAndNewlines)
        let fields=raw.split(separator:".",omittingEmptySubsequences:false)
        let error=Issue("请填写 0.01 到 1000 元之间的月预算，最多六位小数。")
        guard raw.utf8.count<=12,(1...2).contains(fields.count),
              fields.allSatisfy({!$0.isEmpty && $0.utf8.allSatisfy{$0>=48 && $0<=57}}),
              let whole=Int(fields[0]),whole<=1000 else{throw error}
        let fraction=fields.count==2 ? String(fields[1]):""
        guard fraction.count<=6,let micros=Int(fraction+String(repeating:"0",count:6-fraction.count)) else{throw error}
        let result=whole*1_000_000+micros
        guard (10_000...1_000_000_000).contains(result) else{throw error}
        return result
    }
    static func displayAmount(_ amount:Int)->String {
        guard (1...1_000_000_000).contains(amount) else{return ""}
        var fraction=String(format:"%06d",amount%1_000_000)
        while fraction.count>2 && fraction.last=="0" {fraction.removeLast()}
        return String(amount/1_000_000)+"."+fraction
    }
    func apply(vault:String,input:String,amount:String,teacher:Int,reader:Int,saveBudget:(Int)throws->Void)throws {
        let total=try Self.amount(amount)
        guard !vault.isEmpty,Self.voices.indices.contains(teacher),Self.voices.indices.contains(reader)
        else{throw Issue("请重新打开当前课程库的语音设置并选择音色。")}
        let proposed=input.trimmingCharacters(in:.whitespacesAndNewlines)
        if !proposed.isEmpty && !Self.valid(proposed){throw Issue("请检查 X-Api-Key 格式。")}
        let old=try secret(vault)
        guard let value=proposed.isEmpty ? old:proposed,Self.valid(value) else{throw Issue("请填写豆包语音的 X-Api-Key。")}
        let changed=old != value
        if changed {try write(value,to:vault)}
        do {try saveBudget(total)}
        catch {
            if changed {
                do {try write(old,to:vault)}
                catch {
                    try disable(vault,remove:false)
                    throw Issue("预算未保存，密钥回退失败。语音已停用，请重新设置。")
                }
            }
            throw error
        }
        current=vault
        store.set(["enabled":true,"teacher":Self.voices[teacher].1,"reader":Self.voices[reader].1] as [String:Any],forKey:slot(vault))
    }
    func disable(_ vault:String,remove:Bool)throws {
        var record=prefs(vault)
        record["enabled"]=false
        store.set(record,forKey:slot(vault))
        if remove {
            try write(nil,to:vault)
            store.removeObject(forKey:slot(vault))
        }
    }
    func configure(_ window:NSWindow,vault:String,budget:Int,saveBudget:@escaping(Int)throws->Void,
                   done:@escaping(Any?,String?)->Void) {
        #if CHECK
        done(nil,"验证版不接入真实钥匙串或付费语音。")
        #else
        guard !vault.isEmpty,window.attachedSheet==nil else{done(nil,"请先关闭当前对话框。");return}
        current=vault
        let alert=NSAlert()
        alert.messageText="豆包语音合成 2.0"
        alert.informativeText="仅在当前课程库启用。待合成的文字会发给豆包。已播完的正文仅在内存里临时复用，切换课程库或退出会清空。"
        let form=NSView(frame:NSRect(x:0,y:0,width:382,height:226))
        let field=NSSecureTextField(),quota=NSTextField()
        field.placeholderString=prefs(vault)["teacher"]==nil ? "粘贴新版 API 密钥":"留空沿用本库的密钥"
        quota.stringValue=Self.displayAmount(budget);quota.placeholderString="0.01 至 1000"
        let tutor=NSPopUpButton(),reading=NSPopUpButton()
        for chooser in [tutor,reading] {chooser.addItems(withTitles:Self.voices.map{$0.0})}
        tutor.selectItem(at:index(true));reading.selectItem(at:index(false))
        func row(_ title:String,_ control:NSControl,_ y:CGFloat) {
            let label=NSTextField(labelWithString:title)
            label.frame=NSRect(x:0,y:y+3,width:106,height:21)
            control.frame=NSRect(x:110,y:y,width:272,height:27)
            control.setAccessibilityLabel(title)
            form.addSubview(label);form.addSubview(control)
        }
        row("X-Api-Key",field,192)
        row("答疑与复盘",tutor,156)
        row("正文朗读",reading,120)
        row("共享月预算（元）",quota,84)
        let note=NSTextField(wrappingLabelWithString:"和答疑共用月预算，调整后会影响其他课程库。按每万字符 3 元估算，用 UTF-8 字节数保守预扣。失败请求不自动退回预扣额。")
        note.textColor = .secondaryLabelColor;note.font = .systemFont(ofSize:12)
        note.frame=NSRect(x:0,y:0,width:382,height:74)
        form.addSubview(note);alert.accessoryView=form
        alert.addButton(withTitle:enabled(vault) ? "保存设置":"启用并保存")
        alert.addButton(withTitle:"取消")
        if enabled(vault){alert.addButton(withTitle:"停用本库语音")}
        let remove=alert.addButton(withTitle:"删除本库密钥…")
        remove.hasDestructiveAction=true
        let deleteIndex=alert.buttons.count-1
        alert.window.initialFirstResponder=field
        alert.beginSheetModal(for:window){[self] response in
            defer {field.stringValue=""}
            let button=response.rawValue-NSApplication.ModalResponse.alertFirstButtonReturn.rawValue
            if button==deleteIndex {
                let confirmation=NSAlert()
                confirmation.messageText="删除本库的豆包语音密钥？"
                confirmation.informativeText="将停用本库云语音，删除这台 Mac 钥匙串中的对应密钥。其他课程库和模型密钥不受影响。"
                confirmation.addButton(withTitle:"取消")
                confirmation.addButton(withTitle:"删除密钥").hasDestructiveAction=true
                confirmation.beginSheetModal(for:window){[self] choice in
                    guard choice == .alertSecondButtonReturn else{done(false,nil);return}
                    do {try disable(vault,remove:true);done(status(vault),nil)}
                    catch {done(nil,error.localizedDescription)}
                }
                return
            }
            do {
                if button==0 {
                    try apply(vault:vault,input:field.stringValue,amount:quota.stringValue,
                              teacher:tutor.indexOfSelectedItem,reader:reading.indexOfSelectedItem,saveBudget:saveBudget)
                }else if button==2 {try disable(vault,remove:false)}
                else {done(false,nil);return}
                done(status(vault),nil)
            }catch{done(nil,error.localizedDescription)}
        }
        #endif
    }
}

enum SpeechSite:String {
    case mainland="minimaxCN",global="minimaxGlobal",index="index25",silicon="silicon"
    static let ids=MiniMaxSpeech.voices.map{$0.id}
    var mini:Bool{self == .mainland || self == .global}
    var service:String{self == .index ? ".yuntts.index25":"."+rawValue+".tts"}
    var title:String{
        switch self {
        case .mainland:return "MiniMax 国内站"
        case .global:return "MiniMax 国际站"
        case .silicon:return "硅基流动"
        case .index:return "IndexTTS 2.5"
        }
    }
}

extension CloudVoiceSettings {
    private func speechSlot(_ vault:String,site:SpeechSite)->String{"voice"+site.service+"."+vault}
    func speechPrefs(_ vault:String,site:SpeechSite)->[String:Any]{
        if site == .silicon{return ["enabled":store.bool(forKey:"teacher.configured.silicon"),"voice":Silicon.voice,"tutor":100,"reader":100,"cap":100000]}
        return store.dictionary(forKey:speechSlot(vault,site:site)) ?? [:]}
    func speechReady(_ vault:String,site:SpeechSite)->Bool{speechPrefs(vault,site:site)["enabled"] as? Bool == true}
    func saveSpeech(_ vault:String,site:SpeechSite,input:String,voice:String,tutor:Int,reader:Int,cap:Int)throws{
        let id=voice.trimmingCharacters(in:.whitespacesAndNewlines)
        guard !vault.isEmpty,(!site.mini || SpeechSite.ids.contains(id)),id.range(of:"^[A-Za-z0-9_-]{1,128}$",options:.regularExpression) != nil,
              (50...200).contains(tutor),(50...200).contains(reader),(1...1_000_000).contains(cap)
        else{throw Issue("请填写系统男声音色 ID 和 1 到 100 万之间的字符上限。")}
        let proposed=input.trimmingCharacters(in:.whitespacesAndNewlines)
        guard let value=try proposed.isEmpty ? secret(vault,site:site):proposed,Self.valid(value) else{
            throw Issue("请填写\(site.title)的 API 密钥，无需添加 Bearer。")
        }
        if !proposed.isEmpty{try write(value,to:vault,site:site)}
        store.set(["enabled":true,"voice":id,"tutor":tutor,"reader":reader,"cap":cap] as [String:Any],forKey:speechSlot(vault,site:site))
    }
    func removeSpeech(_ vault:String,site:SpeechSite)throws{
        store.removeObject(forKey:speechSlot(vault,site:site))
        try write(nil,to:vault,site:site)
    }
    func speechAuth(_ vault:String,site:SpeechSite,teacher:Bool)throws->(String,String,Int) {
        if site == .silicon{
            guard let key=Silicon.key() else{throw Issue("请先配置硅基流动密钥。")}
            return (Silicon.voice,key,100)
        }
        let pref=speechPrefs(vault,site:site)
        guard speechReady(vault,site:site),let id=pref["voice"] as? String,let speed=pref[teacher ? "tutor":"reader"] as? Int,
              let key=try secret(vault,site:site),Self.valid(key) else{throw Issue("请先配置\(site.title)。")}
        return (id,key,speed)
    }
    func speechUsage(_ vault:String,site:SpeechSite,now:Date=Date())->(String,Int){
        let c=Calendar(identifier:.gregorian).dateComponents([.year,.month],from:now)
        let name="voice.usage.\(site.rawValue).\(vault).\(c.year ?? 0).\(c.month ?? 0)"
        return (name,store.integer(forKey:name))
    }
    func reserveSpeech(_ vault:String,site:SpeechSite,count:Int)throws{
        let (name,used)=speechUsage(vault,site:site)
        guard speechReady(vault,site:site),let cap=speechPrefs(vault,site:site)["cap"] as? Int,used>=0,count>0,count<=cap,used<=cap-count
        else{throw Issue("本月\(site.title)字符额度不足，请查看语音设置。")}
        store.set(used+count,forKey:name)
    }
    #if !CHECK
    func configureSpeech(_ window:NSWindow,vault:String,site:SpeechSite,done:@escaping(Any?,String?)->Void){
        guard window.attachedSheet==nil else{done(nil,"请先关闭对话框。");return}
        let saved=speechPrefs(vault,site:site),alert=NSAlert()
        alert.messageText=site.title
        alert.informativeText=site.mini ? "Speech 2.8 Turbo · 输入对应站点的 API 密钥。仅发送需要朗读的文字，不上传录音。密钥保存在本机钥匙串。":"云声配音会员接口。启用后，朗读文字会提交到云声配音并生成云端音频，不发送麦克风录音。"
        let form=NSView(frame:NSRect(x:0,y:0,width:384,height:site.mini ? 282:254))
        if site.mini,let portal=ProviderPortal(rawValue:site.rawValue){
            form.addSubview(portal.link(site.title,y:256))
        }
        func row(_ title:String,_ input:NSControl,_ y:Int){
            let label=NSTextField(labelWithString:title)
            label.frame=NSRect(x:0,y:y+3,width:110,height:22)
            input.frame=NSRect(x:111,y:y,width:271,height:26)
            input.setAccessibilityLabel(title)
            form.addSubview(label);form.addSubview(input)
        }
        let token=VoiceKeyField(),id=NSTextField(),cap=NSTextField()
        token.placeholderString=speechReady(vault,site:site) ? "留空沿用本库密钥":"粘贴\(site.title) API 密钥"
        id.placeholderString="填已试听的系统男声 voice_id"
        id.stringValue=saved["voice"] as? String ?? ""
        let speeds=[85,90,95,100,105,110,115,120,125,130,140,150]
        func speed(_ name:String,_ initial:Int)->NSPopUpButton {
            let menu=NSPopUpButton()
            let allowed=name=="tutor" ? speeds.filter{$0<=100}:speeds
            menu.addItems(withTitles:allowed.map{String(format:"%.2f ×",Double($0)/100)})
            menu.selectItem(at:allowed.firstIndex(of:saved[name] as? Int ?? initial) ?? 3)
            return menu
        }
        let tutor=speed("tutor",100),reader=speed("reader",100)
        cap.stringValue=String(saved["cap"] as? Int ?? 3000)
        row("API 密钥",token,222)
        token.addPasteButton(to:form)
        let voices=NSPopUpButton()
        voices.addItems(withTitles:MiniMaxSpeech.voices.map{$0.name})
        for (item,voice) in zip(voices.itemArray,MiniMaxSpeech.voices){item.toolTip=voice.id}
        voices.selectItem(at:SpeechSite.ids.firstIndex(of:id.stringValue) ?? 0)
        if site.mini {row("男声",voices,187)} else {row("男声音色 ID",id,187)}
        row("讲题与复盘",tutor,152);row("正文朗读",reader,117);row("每月字符上限",cap,82)
        let note=NSTextField(wrappingLabelWithString:"本库本月已预扣 \(speechUsage(vault,site:site).1) 字符。试听和中途停止都可能计费。汉字计 2，其他字符计 1，失败不回补。实际扣费以平台为准。")
        note.frame=NSRect(x:0,y:0,width:384,height:72);note.textColor = .secondaryLabelColor;note.font = .systemFont(ofSize:12)
        form.addSubview(note);alert.accessoryView=form
        alert.addButton(withTitle:"保存并启用");alert.addButton(withTitle:"取消")
        if speechReady(vault,site:site){alert.addButton(withTitle:"删除密钥…").hasDestructiveAction=true}
        alert.window.initialFirstResponder=token
        alert.beginSheetModal(for:window){[self] result in
            defer{token.stringValue=""}
            if result == .alertThirdButtonReturn {
                let confirm=NSAlert()
                confirm.messageText="删除本课程库的\(site.title)密钥？"
                confirm.addButton(withTitle:"取消")
                confirm.addButton(withTitle:"删除").hasDestructiveAction=true
                confirm.beginSheetModal(for:window){ [self] choice in
                    guard choice == .alertSecondButtonReturn else{done(false,nil);return}
                    do{try removeSpeech(vault,site:site);done(["enabled":false],nil)}catch{done(nil,error.localizedDescription)}
                }
                return
            }
            guard result == .alertFirstButtonReturn else{done(false,nil);return}
            do {
                try saveSpeech(vault,site:site,input:token.stringValue,voice:site.mini ? SpeechSite.ids[voices.indexOfSelectedItem]:id.stringValue,tutor:speeds[tutor.indexOfSelectedItem],reader:speeds[reader.indexOfSelectedItem],cap:Int(cap.stringValue) ?? 0)
                done(["enabled":true],nil)
            }catch{done(nil,error.localizedDescription)}
        }
    }
    #endif
}
