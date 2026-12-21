import AppKit
import WebKit
import CryptoKit

enum PocketFile {
    enum Issue:String,LocalizedError,Error {
        case missing="请先在系统设置开启 iCloud 云盘，再尝试同步。"
        case moved="同步文件夹已移动或不可访问，请检查 iCloud 或断开后重连。"
        case invalid="同步内容过大或格式异常。未替换上次内容。"
        case conflict="文件有冲突，请先在 iCloud 云盘检查副本。"
        var errorDescription:String? {rawValue}
    }
    static var drive:URL{FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Mobile Documents/com~apple~CloudDocs",isDirectory:true)}
    static func folder(_ token:String,_ parent:Bool,root:URL=drive)throws->URL {
        guard let uuid=UUID(uuidString:token) else {throw Issue.moved}
        return root.appendingPathComponent("Luma "+(parent ? "家长" : "自用")+" · "+uuid.uuidString.prefix(8),isDirectory:true)
    }
    static func create(parent:Bool,root:URL=drive)throws->String {
        let token=UUID().uuidString
        guard FileManager.default.fileExists(atPath:root.path) else{throw Issue.missing}
        let url=try folder(token,parent,root:root)
        try FileManager.default.createDirectory(at:url,withIntermediateDirectories:false)
        try Data(token.utf8).write(to:url.appendingPathComponent("Luma.id"),options:.withoutOverwriting)
        return token
    }
    static func publish(_ json:String,token:String,parent:Bool,revision:Int,root:URL=drive)throws {
        let limit=parent ? 2_097_152:33_554_432
        guard json.utf8.count<=limit,let object=try JSONSerialization.jsonObject(with:Data(json.utf8)) as? [String:Any],
              let report=object["report"] as? [String:Any],report["format"] as? String=="luma-family",
              parent ? object.count==1:object["student"] != nil else {throw Issue.invalid}
        let dir=try folder(token,parent,root:root)
        let name=parent ? "Family.json":"Study.json"
        let url=dir.appendingPathComponent(name)
        let envelope="{\"version\":1,\"role\":\""+(parent ? "parent":"student")+"\",\"token\":\""+token+"\",\"revision\":"+String(revision)+",\"payload\":"+json+"}"
        let data=Data(envelope.utf8)
        var error:NSError?,failure:Error?
        NSFileCoordinator().coordinate(writingItemAt:url,options:.forReplacing,error:&error){dest in
            do{
                let attrs=try dir.resourceValues(forKeys:[.isDirectoryKey,.isSymbolicLinkKey])
                guard attrs.isDirectory==true,attrs.isSymbolicLink != true,dir.standardizedFileURL==dest.deletingLastPathComponent().standardizedFileURL,
                    (try? String(contentsOf:dir.appendingPathComponent("Luma.id"),encoding:.utf8))==token else{throw Issue.moved}
                if FileManager.default.fileExists(atPath:dest.path) {
                    let meta=try dest.resourceValues(forKeys:[.isRegularFileKey,.isSymbolicLinkKey,.ubiquitousItemHasUnresolvedConflictsKey])
                    guard meta.isRegularFile==true,meta.isSymbolicLink != true,meta.ubiquitousItemHasUnresolvedConflicts != true else {throw Issue.conflict}
                }
                try data.write(to:dest,options:.atomic)
            }catch{failure=error}
        }
        if let e=error {throw e}
        if let e=failure{throw e}
    }
    static func reading(_ token:String,root:URL=drive)throws->String?{
        let folder=try folder(token,false,root:root)
        let url=folder.appendingPathComponent("Reading.json")
        guard FileManager.default.fileExists(atPath:url.path) else{return nil}
        let info=try url.resourceValues(forKeys:[.isRegularFileKey,.isSymbolicLinkKey,.fileSizeKey,.ubiquitousItemHasUnresolvedConflictsKey,.ubiquitousItemDownloadingStatusKey])
        guard info.isRegularFile==true,info.isSymbolicLink != true,info.ubiquitousItemHasUnresolvedConflicts != true,
              (info.fileSize ?? Int.max)<=8_388_608,try String(contentsOf:folder.appendingPathComponent("Luma.id"),encoding:.utf8)==token else{throw Issue.conflict}
        if let status=info.ubiquitousItemDownloadingStatus,status != .current{
            try FileManager.default.startDownloadingUbiquitousItem(at:url);return nil
        }
        var failure:NSError?,result:String?
        NSFileCoordinator().coordinate(readingItemAt:url,options:.withoutChanges,error:&failure){file in
            if let bytes=try? Data(contentsOf:file),let value=try? JSONDecoder().decode([String:String].self,from:bytes),
               value["token"]==token,let raw=value["blocks"],raw.utf8.count<=4_194_304 {result=raw}
        }
        if let failure {throw failure}
        guard let result else{throw Issue.invalid}
        return result
    }
    struct Phone:Decodable{
        let token:String
        let topic:String?
        let title:String?
        let done:Int
        let right:Int
        let date:Double
    }
    static func phone(_ token:String,root:URL=drive)throws->Phone{
        let file=try folder(token,false,root:root).appendingPathComponent("Phone.json")
        let values=try file.resourceValues(forKeys:[.fileSizeKey,.isRegularFileKey,.isSymbolicLinkKey])
        guard values.isRegularFile==true,values.isSymbolicLink != true,(values.fileSize ?? Int.max)<16_384 else{throw Issue.invalid}
        let r=try JSONDecoder().decode(Phone.self,from:Data(contentsOf:file))
        guard r.token==token,r.done>=0,r.right>=0,r.right<=r.done,(r.topic?.count ?? 0)<256,(r.title?.count ?? 0)<512,r.date>0,r.date<4e9 else{throw Issue.invalid}
        return r
    }
}
@MainActor final class PocketSync {
    private let defaults=UserDefaults.standard
    private var running=Set<String>(),status=[String:String](),digest=[String:Data]()
    private var timer:Timer?
    private var current=""
    private var libraryRoot:URL?
    private var generation=0,lastSent=[String:Int](),lastDay=""
    private weak var web:WKWebView?
    func changed(){generation &+= 1}
    func bind(_ web:WKWebView,vault:String,root:URL){
        libraryRoot=root
        self.web=web
        current=vault
        changed()
        if timer==nil{
            timer=Timer.scheduledTimer(withTimeInterval:12,repeats:true){[weak self] _ in
                Task{@MainActor in self?.publish()}
            }
        }
        publish()
    }
    private func key(_ parent:Bool,_ vault:String)->String{"pocket.v1."+vault+(parent ? ".parent":".student")}
    func answerToken(for vault:String)->String?{
        guard !vault.isEmpty else{return nil}
        return defaults.string(forKey:key(false,vault))
    }
    // A second course library can borrow a self-only mailbox for a single photo.
    // Never change the bound library, its publishing preferences or its content.
    func photoMailbox(in window:NSWindow,vault:String,entries:[[String:String]]) async throws -> (vault:String,token:String)?{
        if let token=answerToken(for:vault){return (vault,token)}
        let choices=entries.compactMap{item -> (String,String,String)? in
            guard let id=item["id"],id != vault,let token=answerToken(for:id),
                  let folder=try? PocketFile.folder(token,false) else{return nil}
            return (id,token,folder.lastPathComponent)
        }
        guard !choices.isEmpty else{throw RecognitionRequest.Failure("请先在「文件 → iCloud 同步 → 我的学习」开启自用同步，再让 iPhone 连接同一文件夹。")}
        let alert=NSAlert(),picker=NSPopUpButton(frame:NSRect(x:0,y:0,width:285,height:28))
        alert.messageText="用已连接的 iPhone 拍答案？"
        alert.informativeText="当前课程库没有开启同步。可以借用下方自用文件夹传一次照片。只写入拍照请求和照片，不同步这套课程或题目。"
        picker.addItems(withTitles:choices.map{$0.2})
        picker.setAccessibilityLabel("自用文件夹")
        alert.accessoryView=picker
        alert.addButton(withTitle:"发起拍照");alert.addButton(withTitle:"取消")
        guard await alert.beginSheetModal(for:window) == .alertFirstButtonReturn,choices.indices.contains(picker.indexOfSelectedItem) else{return nil}
        let choice=choices[picker.indexOfSelectedItem]
        return (choice.0,choice.1)
    }
    func forget(_ vault:String){
        for p in [true,false]{defaults.removeObject(forKey:key(p,vault))}
        if current==vault{current=""}
    }
    func configure(_ parent:Bool,vault:String,name:String){
        let k=key(parent,vault)
        let panel=NSAlert()
        let excerpts=NSButton(checkboxWithTitle:parent ? "共享划读原句、划线和手绘所在段落节选":"同步课堂依据（含划读、标注段落、题目与选项节选）",target:nil,action:nil)
        excerpts.sizeToFit()
        let labs=NSButton(checkboxWithTitle:"同步配套的外部模型与离线实验（最多 8 MiB）",target:nil,action:nil)
        labs.sizeToFit()
        panel.messageText=(parent ? "家长只读摘要":"我的学习")+" · "+name
        if let token=defaults.string(forKey:k),let dir=try? PocketFile.folder(token,parent){
            let detail=parent ? "只向家长共享这一个文件夹。请在访达选择「共享 → 协作」，限受邀人、仅查看。":"只在自己的设备选择此文件夹，不要共享给他人。"
            panel.informativeText="iCloud 云盘 / "+dir.lastPathComponent+"\n"+(status[token] ?? "正在准备")+"\n\n"+detail+"\n断开会停止更新，已有的云端文件和共享权限需自行管理。"
            let history=NSButton(checkboxWithTitle:"同步最近 93 天学情，用于月报（默认 7 天）",target:nil,action:nil)
            history.state=defaults.bool(forKey:"history."+token) ? .on:.off
            history.sizeToFit()
            excerpts.state=defaults.bool(forKey:"classroom."+token) ? .on:.off
            labs.state=defaults.bool(forKey:"labs."+token) ? .on:.off
            let options=NSStackView(views:parent ? [history,excerpts]:[history,excerpts,labs])
            options.orientation = .vertical;options.alignment = .leading;options.spacing=8
            options.frame.size=NSSize(width:max(history.frame.width,excerpts.frame.width,labs.frame.width)+8,height:history.frame.height+excerpts.frame.height+(parent ? 10:labs.frame.height+20))
            panel.accessoryView=options
            if parent{panel.informativeText+="\n勾选后，已获邀的家长也能查看这些历史记录。"}
            panel.informativeText+="\n点「完成」保存。缩短范围不会删除手机已保存的摘要。"
            for s in ["完成","在访达显示","立即更新","断开同步"] {panel.addButton(withTitle:s)}
            switch panel.runModal().rawValue {
            case 1000:
                let extended=history.state == .on
                let include=excerpts.state == .on
                let withLabs = !parent && labs.state == .on
                if withLabs != defaults.bool(forKey:"labs."+token) || extended != defaults.bool(forKey:"history."+token) || include != defaults.bool(forKey:"classroom."+token){
                    digest[token]=nil
                    defaults.set(withLabs,forKey:"labs."+token)
                    defaults.set(include,forKey:"classroom."+token)
                    defaults.set(extended,forKey:"history."+token)
                    changed();publish()
                }
            case 1001:NSWorkspace.shared.activateFileViewerSelecting([dir])
            case 1002:digest[token]=nil;changed();publish()
            case 1003:defaults.removeObject(forKey:k)
            default:break
            }
            return
        }
        let info=parent ? "另建家长目录，只放近七天的学习统计、小节名、交卷标题和累计考点。创建后可自行邀请家长只读查看。":"同时选中课堂依据和外部模型时，也同步自己写的阅读提示和原句关联。另建私人目录，包含讲义文字、表格、内嵌演示、计划、收藏、可重练的错题与答案、进度及学情。手机可写回续读位置和练习统计。请勿共享这个目录。"
        panel.informativeText=info+"\n\n在这台 Mac 打开此库期间自动更新。文件为明文，不含密钥、聊天或录音。请确认允许将这些内容存入自己的 iCloud 云盘。"
        if parent {panel.accessoryView=excerpts}
        else {
            let choices=NSStackView(views:[excerpts,labs])
            choices.orientation = .vertical;choices.alignment = .leading
            choices.frame.size=choices.fittingSize
            panel.accessoryView=choices
        }
        panel.addButton(withTitle:"开启同步");panel.addButton(withTitle:"取消")
        guard panel.runModal() == .alertFirstButtonReturn else{return}
        do{
            let token=try PocketFile.create(parent:parent)
            defaults.set(!parent && labs.state == .on,forKey:"labs."+token)
            defaults.set(excerpts.state == .on,forKey:"classroom."+token)
            defaults.set(token,forKey:k)
            changed();publish()
            let note=NSAlert()
            note.messageText=try PocketFile.folder(token,parent).lastPathComponent
            note.informativeText="在 iPhone 打开 Lumo Pocket，点云朵图标，连接上面这个文件夹。"+(parent ? " 不同账户需先在访达邀请家长仅查看。":"")+"\n可从原菜单查看写入状态。"
            note.runModal()
        }catch{NSAlert(error:error).runModal()}
    }
    func handoff(_ vault:String){
        guard let token=defaults.string(forKey:key(false,vault)),let r=try? PocketFile.phone(token) else{
            let a=NSAlert();a.messageText="还没有手机进度";a.informativeText="开启「我的学习」同步后，在手机阅读或重练，再等云盘更新。";a.runModal();return
        }
        let a=NSAlert();a.messageText=r.title ?? "手机练习"
        a.informativeText=Date(timeIntervalSince1970:r.date).formatted()+"\n手机重练 "+String(r.done)+" 题，最近一次答对 "+String(r.right)+" 题。电脑首答和课表不变。"
        if r.topic != nil {a.addButton(withTitle:"接着读")}
        a.addButton(withTitle:"关闭")
        guard a.runModal() == .alertFirstButtonReturn,let id=r.topic,current==vault else{return}
        web?.callAsyncJavaScript("return Pocket.resume(topic)",arguments:["topic":id],in:nil,in:.page){result in
            if (try? result.get() as? Bool) != true {
                let note=NSAlert();note.messageText="请退出练习、关闭面板，或确认小节仍在当前库。";note.runModal()
            }
        }
    }
    private var receivingBlocks=false
    private var receivedBlocks=[String:Data]()
    private func pullBlocks(_ web:WKWebView){
        let vault=current,k=key(false,current),session=sessionID
        guard !receivingBlocks,let token=defaults.string(forKey:k) else{return}
        receivingBlocks=true
        Task { [weak self] in
            guard let self else{return}
            defer {receivingBlocks=false}
            do{
                guard let raw=try await Task.detached(priority:.utility,operation:{try PocketFile.reading(token)}).value,
                      current==vault,session==sessionID,defaults.string(forKey:k)==token else{return}
                let hash=Data(SHA256.hash(data:Data(raw.utf8)))
                guard receivedBlocks[token] != hash else{return}
                let ok=try await web.callAsyncJavaScript("await window.ready;if(session!==vaultSession)return false;return await StudyDesk.receiveBlocks(raw)",arguments:["session":session,"raw":raw],in:nil,contentWorld:.page)
                if ok as? Bool==true {receivedBlocks[token]=hash}
            }catch{status[token]="手机纸书进度未合并。"+error.localizedDescription}
        }
    }
    private func publish(){
        guard !current.isEmpty,let web else{return}
        pullBlocks(web)
        let today=Calendar.current.startOfDay(for:Date()).description
        if today != lastDay{lastDay=today;changed()}
        for parent in [true,false] {
            let k=key(parent,current),version=generation,vault=current
            guard let token=defaults.string(forKey:k),lastSent[token] != version,running.insert(token).inserted else{continue}
            let labRoot = !parent && defaults.bool(forKey:"labs."+token) ? libraryRoot:nil
            let include=defaults.bool(forKey:"classroom."+token)
            web.callAsyncJavaScript("await window.ready;if(vaultSession!==session||!st)throw Error();return JSON.stringify(Pocket.build(role,books,st,day(),Recall.lookup,extended,include))",arguments:["include":include,"extended":defaults.bool(forKey:"history."+token),"session":sessionID,"role":parent ? "parent":"student"],in:nil,in:.page){[weak self] result in
                guard let self else{return}
                guard current==vault,defaults.bool(forKey:"classroom."+token)==include,defaults.string(forKey:k)==token,case let .success(json as String)=result else{running.remove(token);status[token]="正在等待课程加载，稍后重试。";return}
                let hash=Data(SHA256.hash(data:Data(json.utf8)))
                if labRoot == nil && digest[token]==hash {running.remove(token);lastSent[token]=version;return}
                let rev=max(defaults.integer(forKey:k+".rev")+1,Int(Date().timeIntervalSince1970*1000))
                status[token]="正在写入…"
                Task{ [self] in
                    defer{self.running.remove(token)}
                    do{
                        let omitted=try await Task.detached(priority:.utility){
                            guard UserDefaults.standard.string(forKey:k)==token,UserDefaults.standard.bool(forKey:"classroom."+token)==include else{throw PocketFile.Issue.moved}
                            let result=try PocketAssets.pack(json,root:labRoot,includeEdits:include)
                            guard UserDefaults.standard.string(forKey:k)==token,
                                parent || UserDefaults.standard.bool(forKey:"labs."+token)==(labRoot != nil) else {throw PocketFile.Issue.moved}
                            try PocketFile.publish(result.json,token:token,parent:parent,revision:rev)
                            return result.omitted
                        }.value
                        self.digest[token]=hash;self.lastSent[token]=version
                        self.defaults.set(rev,forKey:k+".rev")
                        self.status[token]="已写入 "+Date().formatted()+" · 云端传输以访达为准"+(omitted>0 ? " · 未附带 "+String(omitted)+" 个演示，请在 Mac 查看":"")
                    }catch{self.status[token]="写入失败，稍后重试。"+error.localizedDescription}
                }
            }
        }
    }
    var sessionID=""
}
