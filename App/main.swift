import AppKit
import WebKit
import AVFoundation
import UniformTypeIdentifiers

@MainActor
final class MaterialView: WKWebView {
    var acceptFiles: (([URL])->Bool)?
    override func draggingEntered(_ sender:NSDraggingInfo)->NSDragOperation {
        sender.draggingPasteboard.types?.contains(.fileURL)==true ? .copy : super.draggingEntered(sender)
    }
    override func draggingUpdated(_ sender:NSDraggingInfo)->NSDragOperation {
        sender.draggingPasteboard.types?.contains(.fileURL)==true ? .copy : super.draggingUpdated(sender)
    }
    override func prepareForDragOperation(_ sender:NSDraggingInfo)->Bool {
        sender.draggingPasteboard.types?.contains(.fileURL)==true || super.prepareForDragOperation(sender)
    }
    override func performDragOperation(_ sender:NSDraggingInfo)->Bool {
        guard sender.draggingPasteboard.types?.contains(.fileURL)==true else{return super.performDragOperation(sender)}
        guard let files=sender.draggingPasteboard.readObjects(forClasses:[NSURL.self],options:[.urlReadingFileURLsOnly:true]) as? [URL],!files.isEmpty else{return false}
        return acceptFiles?(files)==true
    }
}

@MainActor
final class Luma: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate,
                  WKScriptMessageHandlerWithReply, NSToolbarDelegate {
    var window: NSWindow!
    private let offlineLab=OfflineLab()
    private let labPane=LabPane()
    var web: WKWebView!
    private var library: Library!
    private var vaults:CourseVaults!
    private var backup:StudyBackup!
    private let pocket = PocketSync()
    private var vaultSession=UUID().uuidString
    private func grantKey(_ id:String)->String {"teacher.grant."+teacher.providerID+"."+id}
    private var permitsTeacher:Bool {
        if UserDefaults.standard.bool(forKey:grantKey(vaults.active)){return true}
        return teacher.providerID=="deepseek" && (vaults.active=="main" || UserDefaults.standard.bool(forKey:"teacher."+vaults.active))
    }
    private let teacher = PrivateTeacher()
    private var lastTouch = -1.0
    private let sourceCatalog = SourceCatalog()
    private let quickGlass=QuickGlass()
    private let navGlass=NavGlass()
    private let penGlass=PenGlass()
    private var firstLoad=true
    private let recognition=OptionalRecognition()
    private let voice=ReadAloud()
    private let voiceConfig=CloudVoiceSettings()
    private var speechChoiceKey:String {"speech.provider."+vaults.active}
    private func speechStatus()->[String:Any] {
        var result=voiceConfig.status(vaults.active)
        let configured=result["enabled"] as? Bool == true
        let mode=UserDefaults.standard.string(forKey:speechChoiceKey) ?? "off"
        let site=SpeechSite(rawValue:mode)
        let active=site.map{voiceConfig.speechReady(vaults.active,site:$0)} ?? false
        let on=active || (mode=="cloud" && configured)
        for choice in [SpeechSite.mainland,.global,.index,.silicon] {
            result[choice.rawValue+"Enabled"]=voiceConfig.speechReady(vaults.active,site:choice)
        }
        result["cloudEnabled"]=configured
        result["mode"]=on ? mode:"off"
        result["enabled"]=on
        if let site,active {
            let prefs=voiceConfig.speechPrefs(vaults.active,site:site)
            result["teacher"]=site.title;result["reader"]=site.title
            if site == .silicon{result["voiceName"]=Silicon.voice}
            if site.mini,let voice=MiniMaxSpeech.voices.first(where:{$0.id==prefs["voice"] as? String}){
                result["voiceName"]=voice.name
            }
            result["tutorSpeed"]=min(100,prefs["tutor"] as? Int ?? 100);result["readerSpeed"]=prefs["reader"]
        }
        return result
    }
    private let dictation=Dictation()
    private var inputNotice:String?
    private func inputFeedback(_ error:Error) {
        guard !quitting else{return}
        guard NSApp.isActive else {inputNotice=error.localizedDescription;return}
        guard let permission=error as? InputPermission, window.attachedSheet==nil else {
            send("voiceError",error.localizedDescription)
            return
        }
        let alert=NSAlert()
        alert.messageText="Lumo 还不能使用"+permission.rawValue
        alert.informativeText=permission.localizedDescription
        alert.addButton(withTitle:"打开系统设置")
        alert.addButton(withTitle:"暂时打字")
        alert.beginSheetModal(for:window){ response in
            guard response == .alertFirstButtonReturn,
                  let url=URL(string:"x-apple.systempreferences:com.apple.preference.security?"+permission.pane) else{return}
            NSWorkspace.shared.open(url)
        }
    }
    private var examCandidates=[String:[String:String]]()
    private var choosing=false
    private var dropped:(String,String,[URL])?
    private var incoming:CoursePack?
    private var pendingPacks=[URL]()
    private var packReady=false
    func application(_ sender:NSApplication,openFiles filenames:[String]){
        let urls=filenames.map{URL(fileURLWithPath:$0)}
        guard !urls.isEmpty,urls.allSatisfy({["lumopack","lumapack"].contains($0.pathExtension.lowercased())}) else{sender.reply(toOpenOrPrint:.failure);return}
        pendingPacks+=urls
        sender.reply(toOpenOrPrint:.success)
        if packReady{send("openPack")}
    }
    private func stagePack(_ url:URL,_ reply:@escaping (Any?,String?)->Void){
        let dest=library.root,session=vaultSession
        choosing=true
        Task { @MainActor in
            defer{choosing=false}
            do{
                let pack=try await Task.detached(priority:.userInitiated){try CoursePack(url,root:dest)}.value
                guard session==vaultSession else{throw LibraryError.changed}
                incoming=pack
                reply(["pack":pack.id,"files":pack.files.map{$0.lastPathComponent},"models":pack.models.map{["subject":$0.subject,"unit":$0.unit,"section":$0.section,"volume":$0.volume ?? "","title":$0.title]}],nil)
            }catch{reply(nil,"课程包未写入。请检查 courses、papers 和 models 目录。"+error.localizedDescription)}
        }
    }
    private func prepareFiles(_ urls:[URL],_ reply:@escaping (Any?,String?)->Void){
        if urls.count==1,let url=urls.first,["lumopack","lumapack"].contains(url.pathExtension.lowercased()){stagePack(url,reply);return}
        guard (1...20).contains(urls.count) else{choosing=false;reply(nil,"一次最多选择 20 份资料。");return}
        Task { @MainActor in
            defer{choosing=false}
            do{
                let batch=try await Task.detached(priority:.userInitiated){try DocumentImport.prepare(urls,reading:true)}.value
                reply(batch,nil)
            }catch{reply(nil,error.localizedDescription)}
        }
    }
    private var delayedPause: Timer?
    private var quitting = false
    private let titleLabel = NSTextField(labelWithString: "Lumo")
    private let zoomLabel = NSButton(title: "100%", target:nil, action:nil)
    private var flags: [String:NSToolbarItem] = [:]
    private var scale: CGFloat = 1
    private let ids = ["navigation","courses","place","flex","minus","zoom","plus","import"]
    private let names = ["navigation":"显示或隐藏侧边栏 (⌘\\)", "courses":"课程目录 (⌘L)", "minus":"缩小", "zoom":"恢复默认大小", "plus":"放大", "import":"打开资料"]
    private let icons = ["navigation":"sidebar.left","courses":"books.vertical","minus":"minus","plus":"plus","import":"square.and.arrow.down"]
    private let entry = Bundle.main.resourceURL!.appendingPathComponent("Web/index.html")

    func applicationDidFinishLaunching(_ notification: Notification) {
        do {
            #if CHECK || RELEASE_CHECK
            let url = FileManager.default.temporaryDirectory.appendingPathComponent("Luma-" + UUID().uuidString)
            #else
            let url = try FileManager.default.url(for:.applicationSupportDirectory,in:.userDomainMask,appropriateFor:nil,create:true).appendingPathComponent("Luma Mac",isDirectory:true)
            #endif
            vaults=try CourseVaults(at:url,bundled:nil)
            library=try vaults.library()
            backup=StudyBackup(root:library.root,resources:vaults.resources,vault:vaults.active)
        } catch { NSAlert(error:error).runModal(); NSApp.terminate(nil); return }
        menu()
        let box = NSScreen.main!.visibleFrame
        let w = NSWindow(contentRect:box.insetBy(dx:box.width*0.05,dy:box.height*0.05),
                         styleMask:[.titled,.resizable,.closable,.miniaturizable,.fullSizeContentView],backing:.buffered,defer:false)
        window = w
        w.animationBehavior = .documentWindow
        w.title = "Lumo"
        w.titleVisibility = .hidden
        w.titlebarAppearsTransparent = true
        w.toolbarStyle = .unified
        w.minSize = NSSize(width:660,height:510)
        w.delegate = self
        w.isReleasedWhenClosed = false
        w.isRestorable = false
        w.tabbingMode = .disallowed
        let bar = NSToolbar(identifier:"LumaReader")
        bar.delegate = self
        bar.displayMode = .iconOnly
        w.toolbar = bar
        w.backgroundColor = .windowBackgroundColor
        #if CHECK
        w.setFrame(box.insetBy(dx:box.width*0.05,dy:box.height*0.05),display:false)
        #else
        if !w.setFrameUsingName("LumaFrame") {
            let padding = box.insetBy(dx:box.width*0.05,dy:box.height*0.05)
            w.setFrame(padding,display:false)
        }
        w.setFrameAutosaveName("LumaFrame")
        #endif
        let configuration = WKWebViewConfiguration()
        configuration.userContentController.addUserScript(WKUserScript(source:InterfaceLanguage.bootstrap,injectionTime:.atDocumentStart,forMainFrameOnly:true))
        #if CHECK
        configuration.userContentController.addUserScript(WKUserScript(source:"window.checkClock=660",injectionTime:.atDocumentStart,forMainFrameOnly:true))
        #endif
        configuration.websiteDataStore = .nonPersistent()
        configuration.userContentController.addScriptMessageHandler(self,contentWorld:.page,name:"luma")
        let view = MaterialView(frame:.zero,configuration:configuration)
        view.acceptFiles={ [weak self] files in
            guard let self,!self.choosing,!self.quitting,self.window.attachedSheet==nil else{return false}
            let token=UUID().uuidString
            self.dropped=(token,self.vaultSession,files)
            self.send("materialDrop",token)
            DispatchQueue.main.asyncAfter(deadline:.now()+10){[weak self] in
                if self?.dropped?.0==token{self?.dropped=nil}
            }
            return true
        }
        web = view
        voice.notify={ [weak self] value in self?.send("aloud",value) }
        voice.failed={ [weak self] message in self?.send("voiceError",message) }
        #if !CHECK
        voice.speechSettings={ [unowned self] tutor in
            let mode=UserDefaults.standard.string(forKey:self.speechChoiceKey) ?? "off"
            guard let site=SpeechSite(rawValue:mode) else{return nil}
            let (id,key,speed)=try self.voiceConfig.speechAuth(self.vaults.active,site:site,teacher:tutor)
            return (site,id,key,tutor ? min(speed,100):speed)
        }
        voice.speechCharge={ [unowned self] site,count in
            try self.voiceConfig.reserveSpeech(self.vaults.active,site:site,count:count)
        }
        voice.authorize={ [unowned self] isTutor in
            let key=try self.voiceConfig.key(self.vaults.active)
            return (self.voiceConfig.speaker(isTutor),key)
        }
        voice.charge={ [unowned self] in try self.teacher.reserveVoice($0) }
        #endif
        voice.playbackChanged={ [weak self] playing in self?.dictation.playbackChanged(playing) }
        dictation.notify={ [weak self] type,text in self?.send("dictation",["type":type,"text":text]) }
        view.navigationDelegate = self
        view.allowsMagnification = false
        view.translatesAutoresizingMaskIntoConstraints = false
        let container = w.contentView!
        container.addSubview(view)
        let guide = w.contentLayoutGuide as! NSLayoutGuide
        NSLayoutConstraint.activate([view.leadingAnchor.constraint(equalTo:guide.leadingAnchor),
            view.trailingAnchor.constraint(equalTo:guide.trailingAnchor),view.topAnchor.constraint(equalTo:guide.topAnchor),
            view.bottomAnchor.constraint(equalTo:guide.bottomAnchor)])
        view.loadFileURL(entry,allowingReadAccessTo:entry.deletingLastPathComponent())
        #if CHECK
        // Keep the isolated WebKit test window behind the student's work.
        w.orderBack(nil)
        #else
        w.makeKeyAndOrderFront(nil)
        w.makeFirstResponder(view)
        NSApp.activate(ignoringOtherApps:true)
        if UserDefaults.standard.bool(forKey:"fullscreen") { w.toggleFullScreen(nil) }
        #endif
        NSEvent.addLocalMonitorForEvents(matching:.magnify) { [weak self] event in
            guard let self, event.window == self.window else { return event }
            self.scale = max(0.65,min(2.1,self.scale*(1+event.magnification)))
            self.send("pinch", self.scale)
            return nil
        }
    }

    func toolbarDefaultItemIdentifiers(_ toolbar:NSToolbar) -> [NSToolbarItem.Identifier] {
        ids.map { $0 == "flex" ? .flexibleSpace : .init($0) }
    }
    func toolbarAllowedItemIdentifiers(_ toolbar:NSToolbar) -> [NSToolbarItem.Identifier] { toolbarDefaultItemIdentifiers(toolbar) }
    func toolbar(_ toolbar:NSToolbar, itemForItemIdentifier identifier:NSToolbarItem.Identifier, willBeInsertedIntoToolbar flag:Bool) -> NSToolbarItem? {
        let key = identifier.rawValue
        let item = NSToolbarItem(itemIdentifier:identifier)
        item.label = names[key].map(InterfaceLanguage.text) ?? "Lumo"
        item.toolTip = names[key].map(InterfaceLanguage.text)
        item.autovalidates = false
        if key == "place" {
            titleLabel.font = .systemFont(ofSize:14,weight:.medium)
            titleLabel.lineBreakMode = .byTruncatingTail
            titleLabel.widthAnchor.constraint(lessThanOrEqualToConstant:400).isActive = true
            titleLabel.setContentCompressionResistancePriority(.defaultLow,for:.horizontal)
            item.view = titleLabel
            item.visibilityPriority = .low
        } else if key == "zoom" {
            zoomLabel.isBordered = false
            zoomLabel.font = .monospacedDigitSystemFont(ofSize:13,weight:.regular)
            zoomLabel.target = self
            zoomLabel.action = #selector(resetScale)
            zoomLabel.widthAnchor.constraint(equalToConstant:52).isActive = true
            item.view = zoomLabel
        } else if let icon = icons[key] {
            item.image = NSImage(systemSymbolName:icon,accessibilityDescription:item.label)
            item.target = self
            item.action = #selector(command(_:))
        }
        flags[key] = item
        return item
    }

    func menu(setupOnly:Bool=false) {
        let bar = NSMenu()
        NSApp.mainMenu = bar
        func localize(_ m:NSMenu){
            for item in m.items {
                item.title=InterfaceLanguage.text(item.title)
                if let submenu=item.submenu{localize(submenu)}
            }
        }
        defer{localize(bar)}
        func sub(_ title:String) -> NSMenu {
            let item = bar.addItem(withTitle:title,action:nil,keyEquivalent:"")
            let submenu = NSMenu(title:title)
            item.submenu = submenu
            return submenu
        }
        let app = sub("Lumo")
        app.addItem(withTitle:"关于 Lumo",action:#selector(NSApplication.orderFrontStandardAboutPanel(_:)),keyEquivalent:"")
        let languages=NSMenu(title:"界面语言")
        app.addItem(withTitle:"界面语言",action:nil,keyEquivalent:"").submenu=languages
        for (code,name) in InterfaceLanguage.choices {
            let entry=languages.addItem(withTitle:name,action:#selector(languageMenu(_:)),keyEquivalent:"")
            entry.representedObject=code;entry.target=self
            entry.state=InterfaceLanguage.code==code ? .on:.off
        }
        app.addItem(.separator())
        app.addItem(withTitle:"隐藏 Lumo",action:#selector(NSApplication.hide(_:)),keyEquivalent:"h")
        app.addItem(withTitle:"退出 Lumo",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        func add(_ m:NSMenu,_ key:String,_ label:String,_ shortcut:String) {
            let i=m.addItem(withTitle:label,action:#selector(command(_:)),keyEquivalent:shortcut)
            i.representedObject=key; i.target=self
        }
        let file=sub("文件")
        if !setupOnly {
            add(file,"vaults","切换课程库…","k")
            add(file,"import","打开资料…","o")
            add(file,"pdf","导入 PDF 原页…","")
            file.addItem(.separator())
            file.addItem(withTitle:"传送讲义与阅读进度…",action:#selector(openRelay),keyEquivalent:"").target=self
            let cloud=NSMenu(title:"Lumo Pocket")
            file.addItem(withTitle:"iCloud 同步",action:nil,keyEquivalent:"").submenu=cloud
            for (title,action) in [("我的学习…",#selector(studentSync)),("家长只读摘要…",#selector(parentSync)),("接着手机读…",#selector(phoneResume))]{
                cloud.addItem(withTitle:title,action:action,keyEquivalent:"").target=self
            }
            file.addItem(withTitle:"导出家长摘要…",action:#selector(exportFamily),keyEquivalent:"").target=self
        }
        file.addItem(withTitle:"关闭窗口",action:#selector(NSWindow.performClose(_:)),keyEquivalent:"w")
        let edit=sub("编辑")
        if !setupOnly {
            add(edit,"undo","撤销笔迹","z")
            add(edit,"redo","重做笔迹","z")
            edit.items.last?.keyEquivalentModifierMask=[.command,.shift]
        }
        VoiceKeyField.installEditingCommands(in:edit)
        if setupOnly{return}
        let page=sub("阅读")
        add(page,"today","Lumo","t")
        add(page,"courses","课程目录","l")
        add(page,"outline","单元详情","j")
        add(page,"readingPrefs","阅读辅助…","r")
        page.items.last?.keyEquivalentModifierMask=[.command,.shift]
        for (key,label,shortcut) in [("navigation","显示或隐藏侧边栏","\\"),
            ("plus","放大","="),("minus","缩小","-"),("zoom","恢复默认大小","0"),("tools","书写工具","b")] {
            add(page,key,label,shortcut)
        }
        let windows=sub("窗口")
        NSApp.windowsMenu=windows
        windows.addItem(withTitle:"最小化",action:#selector(NSWindow.performMiniaturize(_:)),keyEquivalent:"m")
    }
    @objc private func languageMenu(_ item:NSMenuItem){
        guard let code=item.representedObject as? String else{return}
        setLanguage(code)
    }
    private func setLanguage(_ code:String){
        guard InterfaceLanguage.choices.contains(where:{$0.0==code}) else{return}
        UserDefaults.standard.set(code,forKey:"interfaceLanguage")
        menu(setupOnly:web==nil)
        for (id,item) in flags{
            guard let key=names[id] else{continue}
            item.label=InterfaceLanguage.text(key);item.toolTip=item.label
            if let icon=icons[id]{item.image=NSImage(systemSymbolName:icon,accessibilityDescription:item.label)}
        }
        web?.callAsyncJavaScript("window.LumaLanguage?.set(code)",arguments:["code":code],in:nil,in:.page,completionHandler:nil)
    }
    @objc private func studentSync(){pocket.configure(false,vault:vaults.active,name:vaults.title)}
    @objc private func parentSync(){pocket.configure(true,vault:vaults.active,name:vaults.title)}
    @objc private func phoneResume(){pocket.handoff(vaults.active)}
    @objc private func openRelay() {
        guard !quitting,window.attachedSheet==nil else{return}
        web.evaluateJavaScript("CourseTransfer.open()")
    }
    @objc private func exportFamily() {
        guard !choosing,!quitting,window.attachedSheet==nil,let web else{return}
        let session=vaultSession
        let script="""
            await window.ready;
            if(!st)throw Error('Not ready');
            return JSON.stringify(FamilyReport.make(books,st,day(),Recall.lookup));
        """
        web.callAsyncJavaScript(script,arguments:[:],in:nil,in:.page){ [weak self] result in
            guard let self,self.vaultSession==session,!self.quitting else{return}
            guard case .success(let text as String)=result,text.utf8.count<=2_097_152 else{
                self.send("voiceError","未能生成摘要。请检查记录是否已载入或摘要是否超过 2 MiB。");return
            }
            let panel=NSSavePanel()
            panel.title="导出家长摘要"
            panel.nameFieldStringValue="Lumo-家长摘要-"+Date.now.formatted(.iso8601.year().month().day())+".json"
            panel.allowedContentTypes=[.json]
            panel.message="「"+self.vaults.title+"」近七天的学科、小节、学习时长、答题统计、交卷标题，以及累计核实的考点。文件不加密，不含题面、聊天、笔迹、录音和密钥。请仅分享给信任的家长。"
            panel.beginSheetModal(for:self.window){response in
                guard response == .OK,let url=panel.url,self.vaultSession==session else{return}
                do{try Data(text.utf8).write(to:url,options:.atomic);self.send("voiceError","摘要已保存，可用隔空投送发给家长。")}
                catch{NSAlert(error:error).runModal()}
            }
        }
    }
    @objc func resetScale() { send("zoom") }
    @objc func command(_ sender:AnyObject) {
        if let id = (sender as? NSToolbarItem)?.itemIdentifier.rawValue ?? ((sender as? NSMenuItem)?.representedObject as? String) {
            send(id,id=="navigation" && sender is NSMenuItem ? "keyboard":"")
        }
    }
    func send(_ id:String,_ value:Any = "") {
        web?.callAsyncJavaScript("window.receive?.(id, value)",arguments:["id":id,"value":value],in:nil,in:.page,completionHandler:nil)
    }

    func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage,
                              replyHandler reply:@escaping (Any?,String?)->Void) {
        guard message.frameInfo.isMainFrame, let request = message.body as? [String:Any], let op = request["op"] as? String
        else { reply(nil,"无效请求"); return }
        do {
            guard op=="load" && request["vaultSession"]==nil || (request["vaultSession"] as? String)==vaultSession
            else {throw LibraryError.changed}
            if incoming != nil && ["vaultSwitch","vaultDelete","choose","takeDrop","deleteCourse"].contains(op){throw TeacherError.message("请等课程包写入完成。")}
            if quitting && ["aiCall","speak","micStart","aiSet","voiceSet","speechSet"].contains(op){
                reply(nil,"Lumo 正在退出。");return
            }
            switch op {
            case "feedbackSetting":
                if let enabled=request["enabled"] as? Bool {
                    UserDefaults.standard.set(!enabled,forKey:"lumo.disableTouch")
                }
                reply(!UserDefaults.standard.bool(forKey:"lumo.disableTouch"),nil);return
            case "feedback":
                if UserDefaults.standard.bool(forKey:"lumo.disableTouch"){reply(false,nil);return}
                let now=ProcessInfo.processInfo.systemUptime
                if now-lastTouch>0.12,web.window?.isKeyWindow==true,let kind=request["kind"] as? String {
                    lastTouch=now
                    NSHapticFeedbackManager.defaultPerformer.perform(kind=="select" ? .alignment : kind=="success" ? .levelChange : .generic,performanceTime:.now)
                }
                reply(true,nil);return
            case "penShow":
                let shown=penGlass.show(request,over:web) { [weak self] key,op in
                    self?.send("penAction",["token":key,"op":op])
                }
                if !shown {penGlass.hide()}
                reply(shown,nil);return
            case "penHide":
                if let key=request["token"] as? String {penGlass.hide(key)}
            case "navShow":
                let shown=navGlass.show(request,over:web) { [weak self] token,op in
                    self?.send("navAction",["token":token,"op":op])
                }
                if !shown {navGlass.hide()}
                reply(shown,nil);return
            case "navHide":
                if let key=request["token"] as? String {navGlass.hide(key)}
            case "quickShow":
                let shown=quickGlass.show(request,over:web) { [weak self] token,op in
                    self?.send("quickAction",["token":token,"op":op])
                }
                if !shown {quickGlass.hide()}
                reply(shown,nil);return
            case "quickHide":
                if let key=request["token"] as? String {quickGlass.hide(key)}
            #if CHECK
            case "nextLaunch":firstLoad=true;reply(true,nil);return
            case "penProbe":reply(penGlass.probe(request["pick"] as? String ?? ""),nil);return
            case "navProbe":reply(navGlass.probe(request["pick"] as? String ?? ""),nil);return
            case "quickProbe":reply(quickGlass.probe(request["pick"] as? String ?? ""),nil);return
            #endif
            #if RELEASE_CHECK
            case "testPack":
                pendingPacks.append(library.root.appendingPathComponent("test.lumopack"))
                reply(true,nil);return
            #endif
            case "dropPendingPacks":pendingPacks.removeAll();reply(true,nil);return
            case "packReady":packReady=true;reply(!pendingPacks.isEmpty,nil);return
            case "packNext":
                guard !choosing,incoming==nil,!pendingPacks.isEmpty else{reply(false,nil);return}
                stagePack(pendingPacks.removeFirst(),reply);return
            case "packFile","packFinish","packCancel":
                guard let pack=incoming,pack.root==library.root,request["pack"] as? String==pack.id else{throw LibraryError.changed}
                if op=="packFile"{
                    guard let i=request["index"] as? Int else{throw LibraryError.format}
                    let result=try pack.read(i)
                    reply(result,nil);return
                }
                defer{incoming=nil}
                if op=="packFinish"{try pack.publish()}
                reply(!pendingPacks.isEmpty,nil);return
            case "deleteCourse":
                guard let ids=request["ids"] as? [String],let title=request["title"] as? String,!ids.isEmpty else{throw LibraryError.format}
                let alert=NSAlert(),session=vaultSession
                let note="原始资料、独立试卷、实体书计划和学习记录会保留。"
                if let subject=request["subject"] as? String {
                    guard subject==title,!subject.isEmpty,let count=request["units"] as? Int,(1...ids.count).contains(count),
                          let hidden=request["hidden"] as? Int,(0...count).contains(hidden) else{throw LibraryError.format}
                    let extra=hidden>0 ? "（含 \(hidden) 个已隐藏单元）":""
                    alert.messageText="删除「"+String(subject.prefix(100))+"」的全部导入课程？"
                    alert.informativeText="当前课程库的 \(count) 个单元\(extra)及相关讲义将一起移到废纸篓。\n\n"+note
                }else{
                    alert.messageText="删除《"+String(title.prefix(100))+"》？"
                    alert.informativeText="此单元和关联讲义将移到废纸篓。"+note
                }
                alert.addButton(withTitle:"取消")
                alert.addButton(withTitle:"删除").hasDestructiveAction=true
                alert.beginSheetModal(for:window){[weak self] response in
                    guard response == .alertSecondButtonReturn else{reply(false,nil);return}
                    do{
                        guard let self,session==self.vaultSession,self.incoming==nil else{throw LibraryError.changed}
                        try self.library.removeImported(ids,subject:request["subject"] as? String);reply(true,nil)
                    }catch{reply(nil,error.localizedDescription)}
                };return
            case "skillCopy":
                let guide=try StudySkills.handoff(style:request["style"] as? String)
                let board=NSPasteboard.general
                board.clearContents()
                reply(board.setString(guide,forType:.string),nil);return
            case "interfaceLanguage":
                if let code=request["code"] as? String{setLanguage(code)}
                reply(InterfaceLanguage.code,nil);return
            case "skillGuide":reply(try StudySkills.handoff(style:request["style"] as? String),nil);return
            case "vaultName":
                guard let name=request["name"] as? String else{throw LibraryError.unknown}
                let id=try vaults.name(name,for:request["id"] as? String)
                reply(["index":vaults.summary,"id":id],nil);return
            case "vaultDelete":
                guard let id=request["id"] as? String,!choosing,!quitting,window.attachedSheet==nil else{throw LibraryError.changed}
                let detail=try vaults.removal(id),session=vaultSession
                let alert=NSAlert()
                alert.messageText="删除课程库「"+detail.name+"」？"
                alert.informativeText=detail.impact
                alert.addButton(withTitle:"取消")
                alert.addButton(withTitle:"移到废纸篓").hasDestructiveAction=true
                alert.beginSheetModal(for:window){ [weak self] response in
                    guard let self,response == .alertSecondButtonReturn else{reply(false,nil);return}
                    do {
                        guard self.vaultSession==session,!self.quitting else{throw LibraryError.changed}
                        if let next=try self.vaults.remove(id) {
                            self.dictation.stop();self.voice.resetLibrary();self.teacher.cancelPending()
                            self.delayedPause?.invalidate();self.examCandidates.removeAll()
                            self.library=next;self.vaultSession=UUID().uuidString
                            self.backup=StudyBackup(root:next.root,resources:self.vaults.resources,vault:self.vaults.active)
                        }
                        self.pocket.forget(id)
                        reply(self.vaults.summary,nil)
                    }catch{reply(nil,error.localizedDescription)}
                }
                return
            case "vaultSwitch":
                guard let id=request["id"] as? String,!choosing,!quitting,window.attachedSheet==nil else{throw LibraryError.changed}
                let next=try vaults.open(id)
                dictation.stop();voice.resetLibrary();teacher.cancelPending()
                delayedPause?.invalidate();examCandidates.removeAll()
                library=next;vaultSession=UUID().uuidString
                backup=StudyBackup(root:library.root,resources:vaults.resources,vault:id)
                reply(true,nil);return
            case "examList":
                let files=ExamFiles(root:library.root,resources:vaults.resources)
                Task { @MainActor in
                    do {
                        let all=try await Task.detached(priority:.userInitiated){try files.all()}.value
                        reply(all,nil)
                    }catch{reply(nil,error.localizedDescription)}
                }
                return
            case "examImport":
                guard !choosing else{throw TeacherError.message("正在读取资料，请稍等。")}
                choosing=true
                examCandidates.removeAll()
                let panel=NSOpenPanel(),session=vaultSession
                panel.allowsMultipleSelection=request["restore"] as? Bool != true
                panel.allowedContentTypes=panel.allowsMultipleSelection ? [.json]+DocumentImport.paperExtensions.compactMap{UTType(filenameExtension:$0)} : [.json]
                panel.message=panel.allowsMultipleSelection ? "选一份 Word、PDF、Markdown、文本或 Office 文档，也可按页码多选照片，或批量导入试卷 JSON。":"请选择本次考试原来的试卷 JSON。"
                panel.beginSheetModal(for:window){[weak self] result in
                    guard let self else{reply(nil,nil);return}
                    guard result == .OK else{self.choosing=false;reply(nil,nil);return}
                    let urls=panel.urls,files=ExamFiles(root:self.library.root)
                    Task { @MainActor in
                        defer{self.choosing=false}
                        do {
                            if urls.contains(where:{$0.pathExtension.lowercased() != "json"}){
                                let paper=try await Task.detached(priority:.userInitiated){try DocumentImport.paper(urls)}.value
                                guard session==self.vaultSession else{throw LibraryError.changed}
                                reply(paper,nil);return
                            }
                            let items=try await Task.detached(priority:.userInitiated){try files.readBatch(urls)}.value
                            guard session==self.vaultSession else{throw LibraryError.unknown}
                            for item in items {if let id=item["id"]{self.examCandidates[id]=item}}
                            if items.count==1 {reply(items.first,nil)}else{reply(items,nil)}
                        }catch{reply(nil,error.localizedDescription)}
                    }
                }
                return
            case "examPDFSave":
                guard let raw=request["raw"] as? String,raw.utf8.count<8*1024*1024 else{throw LibraryError.large}
                let id=ExamFiles.hash(Data(raw.utf8))
                try ExamFiles(root:library.root).commit(["raw":raw,"name":"PDF.json","id":id],id:id)
                reply(id,nil);return
            case "examEstimate":
                guard let type=request["type"] as? String,["paperLayout","paperAnswer"].contains(type),let input=request["content"] as? String else{throw LibraryError.unknown}
                reply(try teacher.estimateLesson(input,type:type),nil);return
            case "examDiscard":examCandidates.removeAll()
            case "examCommit":
                guard let id=request["id"] as? String,let item=examCandidates[id] else{throw LibraryError.unknown}
                try ExamFiles(root:library.root).commit(item,id:id)
                examCandidates.removeValue(forKey:id)
            #if CHECK
            case "offlineScenario": teacher.offlineScenario();reply(true,nil);return
            #endif
            case "siliconPanel":
                guard !quitting,window.attachedSheet==nil else{throw LibraryError.unknown}
                let model=Silicon.Service.chat.current
                voice.resetLibrary()
                ModelWindow.show(in:window){[weak self] in
                    guard let self else{return}
                    if self.teacher.providerID=="silicon" && (model != Silicon.Service.chat.current || !UserDefaults.standard.bool(forKey:"teacher.configured.silicon")){
                        try? self.teacher.disable(remove:false)
                    }
                    reply(true,nil)
                }
                return
            case "voiceMode":
                guard let mode=request["mode"] as? String,["off","cloud"].contains(mode) || SpeechSite(rawValue:mode) != nil else{throw LibraryError.unknown}
                if let site=SpeechSite(rawValue:mode),!voiceConfig.speechReady(vaults.active,site:site){reply(nil,"请先配置"+site.title);return}
                if mode=="silicon"{
                    let alert=NSAlert();alert.messageText="使用硅基流动朗读？"
                    alert.informativeText="朗读的文字将发送给硅基流动，按平台价格计费。本库每月最多预扣 10 万字符，讲题使用正常语速。"
                    alert.addButton(withTitle:"开启");alert.addButton(withTitle:"取消")
                    guard alert.runModal() == .alertFirstButtonReturn else{reply(speechStatus(),nil);return}
                }
                if mode=="cloud" && voiceConfig.status(vaults.active)["enabled"] as? Bool != true{reply(nil,"请先配置云语音。");return}
                voice.resetLibrary()
                UserDefaults.standard.set(mode,forKey:speechChoiceKey)
                reply(speechStatus(),nil);return
            case "musicActive":
                reply(MusicActivity.playing(),nil);return
            case "voiceStatus":
                var info=speechStatus()
                #if CHECK
                info["enabled"]=true;info["mode"]="cloud";info["cloudEnabled"]=true
                if ProcessInfo.processInfo.environment["LUMA_VOICE_LAYOUT"]=="1" {
                    info["mode"]="minimaxCN";info["minimaxCNEnabled"]=true
                    info["tutorSpeed"]=120;info["readerSpeed"]=100;info["voiceName"]=MiniMaxSpeech.voices[0].name
                }
                #endif
                reply(info,nil);return
            case "speechSet":
                #if CHECK
                reply(nil,"验证版不配置语音密钥。")
                #else
                voice.resetLibrary()
                guard let raw=request["site"] as? String,let site=SpeechSite(rawValue:raw),site != .silicon else{throw LibraryError.unknown}
                voiceConfig.configureSpeech(window,vault:vaults.active,site:site,done:reply)
                #endif
                return
            case "voiceSet":
                #if CHECK
                reply(nil,"测试版不配置语音密钥。")
                #else
                voice.resetLibrary()
                let amount=teacher.status()["chat"] as? Int ?? 0
                voiceConfig.configure(window,vault:vaults.active,budget:amount,saveBudget:{ [unowned self] in
                    try self.teacher.setVoiceChatBudget($0)
                },done:reply)
                #endif
                return
            case "providerPortal":
                guard let id=request["provider"] as? String,let portal=ProviderPortal(rawValue:id) else{throw LibraryError.unknown}
                reply(portal.open(),nil);return
            case "aiStatus":
                var state=teacher.status()
                if !permitsTeacher {state["enabled"]=false}
                reply(state,nil);return
            case "aiSet":
                guard let p=request["plan"] as? Int,let c=request["chat"] as? Int else {throw LibraryError.unknown}
                let vaultID=vaults.active
                teacher.configure(window,plan:p,chat:c,lockProvider:request["lockProvider"] as? Bool == true){ value,err in
                    if value != nil && err==nil { UserDefaults.standard.set(true,forKey:self.grantKey(vaultID)) }
                    reply(value,err)
                };return
            case "aiOff":
                try teacher.disable(remove:request["remove"] as? Bool == true)
                reply(teacher.status(),nil);return
            case "lessonEstimate":
                guard let input=request["content"] as? String else{throw LibraryError.unknown}
                reply(try teacher.estimateLesson(input),nil);return
            case "paperLookup":
                guard permitsTeacher,let term=request["term"] as? String,(1...420).contains(term.count) else{throw LibraryError.unknown}
                let owner=vaultSession
                Task { @MainActor in
                    do {
                        var parts=URLComponents(string:"https://zh.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrlimit=1&prop=extracts&exintro=1&explaintext=1&exchars=2200&origin=*")!
                        parts.queryItems?.append(URLQueryItem(name:"gsrsearch",value:term))
                        guard let url=parts.url else{throw LibraryError.unknown}
                        var req=URLRequest(url:url,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:15)
                        req.setValue("Lumo/1.0 (educational desktop reader)",forHTTPHeaderField:"User-Agent")
                        let (data,response)=try await URLSession.shared.data(for:req)
                        guard owner==vaultSession,permitsTeacher,(response as? HTTPURLResponse)?.statusCode==200,
                              data.count<500000,let root=try JSONSerialization.jsonObject(with:data) as? [String:Any],
                              let query=root["query"] as? [String:Any],let pages=query["pages"] as? [String:[String:Any]],
                              let page=pages.values.first,let id=page["pageid"] as? Int,
                              let excerpt=page["extract"] as? String,excerpt.count>30 else{
                            reply(nil,"没有找到可引用的资料，请换一个具体知识点。");return
                        }
                        reply(["excerpt":String(excerpt.prefix(2200)),"url":"https://zh.wikipedia.org/?curid=\(id)"],nil)
                    } catch { reply(nil,"联网检索失败。请检查网络或选择其他出题方式。") }
                }
                return
            case "aiCall":
                guard permitsTeacher else{throw TeacherError.message("请先在当前课程库开启答疑。")}
                guard let mode=request["type"] as? String,let input=request["content"] as? String else{throw LibraryError.unknown}
                guard mode != "lesson" else{throw TeacherError.message("请使用外部 AI 智能体制作课程。")}
                let requestedSession=vaultSession
                Task { @MainActor in
                    guard !quitting,requestedSession==vaultSession,permitsTeacher else{reply(nil,"课程库已切换。");return}
                    do {reply(try await teacher.ask(mode,content:input),nil)}
                    catch {reply(nil,error.localizedDescription)}
                }
                return
            case "transferOut","transferIn":
                guard !quitting,window.attachedSheet==nil,!choosing else{throw LibraryError.unknown}
                let session=vaultSession
                if op=="transferOut"{
                    guard let text=request["raw"] as? String,text.utf8.count<=8388608 else{reply(nil,"单章文件超过 8 MiB。");return}
                    let picker=NSSavePanel();picker.allowedContentTypes=[.json];picker.nameFieldStringValue=request["study"] as? Bool == true ? "Lumo-study.json":"Lumo.json"
                    picker.beginSheetModal(for:window){[weak self] response in
                        guard response == .OK,let url=picker.url,self?.vaultSession==session else{reply(false,nil);return}
                        do{try Data(text.utf8).write(to:url,options:.atomic);reply(true,nil)}
                        catch{reply(nil,"文件未能保存。")}
                    }
                }else{
                    let picker=NSOpenPanel();picker.allowedContentTypes=[.json]
                    picker.beginSheetModal(for:window){[weak self] response in
                        guard response == .OK,let url=picker.url,self?.vaultSession==session else{reply("",nil);return}
                        guard let bytes=try? DocumentImport.read(url,limitMB:10),let text=String(data:bytes,encoding:.utf8) else{reply(nil,"无法打开，请选择不超过 10 MiB 的传课文件。");return}
                        reply(text,nil)
                    }
                }
                return
            case "backup": backup.handle(request,window:window,reply:reply);return
            case "practiceLink":
                guard let id=request["id"] as? String,PracticeLinks.open(id) else {reply(nil,"未能打开练习页，请检查默认浏览器后再试。");return}
            case "meetLuma":
                guard let name=request["name"] as? String, name.utf16.count<=40,
                      name.rangeOfCharacter(from:.controlCharacters)==nil else{throw LibraryError.damage}
                #if !CHECK
                UserDefaults.standard.set(name,forKey:"luma.nickname")
                UserDefaults.standard.set(true,forKey:"metLuma")
                #endif
                reply(true,nil);return
            case "load":
                incoming=nil
                quickGlass.hide();navGlass.hide()
                var result=try library.load()
                result["quietLaunch"]=CommandLine.arguments.contains("--resume-after-update");result["applicationLaunch"]=firstLoad && !CommandLine.arguments.contains("--resume-after-update");firstLoad=false
                #if CHECK
                result["metLuma"]=true
                #else
                result["metLuma"]=UserDefaults.standard.bool(forKey:"metLuma")
                result["nickname"]=UserDefaults.standard.string(forKey:"luma.nickname") ?? ""
                #endif
                result["archives"]=library.archiveIndex()
                result["vaults"]=vaults.summary;result["vaultSession"]=vaultSession
                reply(result,nil);return
            case "archived":
                guard let id=request["id"] as? String else {throw LibraryError.archive}
                reply(try library.archived(id),nil);return
            case "save":
                guard let json = request["json"] as? String else { throw LibraryError.damage }
                try library.write(json)
                pocket.changed()
                #if !TRIAL
                backup.didSave()
                #endif
            case "choosePDF":
                guard !choosing else{throw TeacherError.message("已在读取资料，请稍等。")}
                choosing=true
                Task { @MainActor in
                    defer {choosing=false}
                    do {
                        guard let item=try await PagePicker.choose(in:window) else{reply(false,nil);return}
                        reply(["items":[item],"loose":true,"errors":[String]()],nil)
                    }catch{reply(nil,error.localizedDescription)}
                }
                return
            case "linkPaperBlocks":
                guard !choosing else{throw LibraryError.changed}
                choosing=true
                let panel=NSOpenPanel(),session=vaultSession
                panel.allowedContentTypes=[.json]
                panel.message="选择纸书任务数据，按任务编号关联已有计划。"
                panel.beginSheetModal(for:window){[weak self] result in
                    self?.choosing=false
                    guard result == .OK,let url=panel.url else{reply(false,nil);return}
                    guard self?.vaultSession==session,
                          let size=try? url.resourceValues(forKeys:[.fileSizeKey]).fileSize,size<=1_048_576,
                          let body=try? String(contentsOf:url,encoding:.utf8) else{reply(nil,"课表无法读取。");return}
                    reply(body,nil)
                }
                return
            case "bindModels":
                guard !choosing else{throw LibraryError.changed}
                choosing=true
                let panel=NSOpenPanel(),session=vaultSession
                panel.allowedContentTypes=[.json]
                panel.message="选择 models.json。仅关联所在文件夹，不改课程。离线实验须为可信来源的单文件 HTML。"
                panel.beginSheetModal(for:window){[weak self] result in
                    guard let self else{reply(nil,nil);return}
                    defer{self.choosing=false}
                    guard result == .OK,let url=panel.url else{reply(false,nil);return}
                    do{
                        guard session==self.vaultSession else{throw LibraryError.changed}
                        reply(try ModelShelf(root:self.library.root).bind(url),nil)
                    }catch{reply(nil,error.localizedDescription)}
                }
                return
            case "sceneRead","sceneSave":
                let url=try ModelShelf(root:library.root).editURL(request).appendingPathExtension("animations")
                if op=="sceneRead"{
                    if !FileManager.default.fileExists(atPath:url.path){reply("[]",nil);return}
                    let data=try DocumentImport.read(url,limitMB:3)
                    reply(String(decoding:data,as:UTF8.self),nil);return
                }
                guard let raw=request["raw"] as? String,raw.utf8.count<=3145728,try JSONSerialization.jsonObject(with:Data(raw.utf8)) is [Any] else{reply(nil,"动画文件无效或超过 3 MiB。");return}
                try Data(raw.utf8).write(to:url,options:.atomic);reply(true,nil);return
            case "labIndex":reply(try ModelShelf(root:library.root).index(request),nil);return
            case "labSave":try ModelShelf(root:library.root).saveLinks(request);pocket.changed();reply(true,nil);return
            case "labPosition":labPane.position(request);reply(true,nil);return
            case "labStop":labPane.stop(request["n"] as? Int);reply(true,nil);return
            case "modelList","modelOpen":
                let shelf=ModelShelf(root:library.root)
                let folders=try shelf.sources()
                let subject=request["subject"] as? String,unit=request["unit"] as? String,volume=request["volume"] as? String,section=request["section"] as? String
                var items=[ModelShelf.Entry](),origins=[URL]()
                for folder in folders{
                    let matches=try shelf.entries(folder).filter{$0.subject==subject && $0.unit==unit && ($0.volume==nil || $0.volume==volume) && $0.section==section}
                    items+=matches;origins+=Array(repeating:folder,count:matches.count)
                }
                if op=="modelList"{
                    reply(items.map{["title":$0.title,"kind":$0.file.map{($0 as NSString).pathExtension.uppercased()} ?? "PhET ↗"]},nil);return
                }
                guard let index=request["index"] as? Int,items.indices.contains(index),items[index].title==request["title"] as? String else{throw ModelShelf.Issue.changed}
                let item=items[index],folder=origins[index]
                let serial=request["lab"] as? Int
                if serial != nil && request["identity"] as? String != item.identity{throw ModelShelf.Issue.changed}
                if let link=item.url,let address=ModelShelf.Entry.trusted(link){
                    if let serial {
                        Task { @MainActor in
                            do{try await labPane.open(serial,over:web,official:address);reply(["format":"phet"],nil)}
                            catch{reply(nil,error.localizedDescription)}
                        }
                        return
                    }
                    guard NSWorkspace.shared.open(address) else{throw ModelShelf.Issue.site}
                    reply(false,nil);return
                }
                guard let file=item.file else{throw ModelShelf.Issue.invalid}
                let url=folder.appendingPathComponent(file),session=vaultSession
                Task { @MainActor in
                    do{
                        if ["html","htm"].contains(url.pathExtension.lowercased()){
                            let data=try DocumentImport.read(url,limitMB:4)
                            guard let source=String(data:data,encoding:.utf8) else{throw ModelShelf.Issue.invalid}
                            if let serial {
                                guard session==vaultSession else{throw LibraryError.changed}
                                try await labPane.open(serial,over:web,html:source)
                                reply(["format":"html"],nil);return
                            }
                            try await offlineLab.show(source,title:item.title)
                            reply(false,nil)
                        }else{
                            var model=try await Task.detached(priority:.userInitiated){try DocumentImport.demonstration(url,embedded:false)}.value
                            guard session==vaultSession else{throw LibraryError.changed}
                            model["caption"]=item.title
                            reply(model,nil)
                        }
                    }catch{reply(nil,error.localizedDescription)}
                }
                return
            case "chooseDemo":
                guard !choosing else{throw TeacherError.message("正在读取资料，请稍等。")}
                choosing=true
                let panel=NSOpenPanel(),session=vaultSession,embedded=request["embed"] as? Bool == true
                panel.allowedContentTypes=DocumentImport.modelFormats.compactMap{UTType(filenameExtension:$0)}
                panel.message="分子 SDF / CIF / XYZ / PDB、模型 GLB / OBJ / STL、动画 GIF / WebP、视频 MP4 / MOV / M4V / WebM。" + (embedded ? "存入讲义，单个附件不超过 4 MB。":"本次查看，不上传，最大 48 MB。")
                panel.beginSheetModal(for:window){[weak self] result in
                    guard let self else{reply(nil,nil);return}
                    guard result == .OK,let url=panel.url else{self.choosing=false;reply(false,nil);return}
                    Task { @MainActor in
                        defer{self.choosing=false}
                        do {
                            let item=try await Task.detached(priority:.userInitiated){try DocumentImport.demonstration(url,embedded:embedded)}.value
                            guard session==self.vaultSession else{throw LibraryError.changed}
                            reply(item,nil)
                        }catch{reply(nil,error.localizedDescription)}
                    }
                }
                return
            case "choose":
                guard !choosing else{throw TeacherError.message("已在读取资料，请稍等。")}
                choosing=true
                let panel=NSOpenPanel()
                panel.allowsMultipleSelection=true
                panel.message="多选 PDF、图片、Word、Markdown、PPTX、XLSX 或文本，直接加入当前课程库阅读。"
                panel.beginSheetModal(for:window){ [weak self] response in
                    guard let self else {reply(false,nil);return}
                    guard response == .OK else{self.choosing=false;reply(false,nil);return}
                    self.prepareFiles(panel.urls,reply)
                }
                return
            case "takeDrop":
                guard !choosing,let (token,session,urls)=dropped,token==request["token"] as? String,session==vaultSession else{throw LibraryError.changed}
                dropped=nil
                choosing=true
                prepareFiles(urls,reply)
                return
            case "notes":
                guard let notes=request["notes"] as? String,notes.utf16.count<499000 else{throw LibraryError.large}
                reply(["items":[["name":"随手笔记","ext":"txt","id":CourseProof.digest(Data(notes.utf8)),"raw":notes]],"errors":[]],nil)
                return
            case "saveEdition":
                guard let raw=request["raw"] as? String,raw.utf8.count <= 8388608 else {throw LibraryError.large}
                guard let value=try JSONSerialization.jsonObject(with:Data(raw.utf8)) as? [String:Any],
                      let name=value["title"] as? String, !name.isEmpty, value["version"] as? Int==1,
                      let sections=value["sections"] as? [[String:Any]],(1...500).contains(sections.count),
                      value["questions"] is [[String:Any]] else{throw LibraryError.format}
                let id=CourseProof.digest(Data(raw.utf8))
                let dest:Library
                if let key=request["pack"] as? String{
                    guard let pack=incoming,pack.id==key,pack.root==library.root else{throw LibraryError.changed}
                    dest=pack.library
                }else{dest=library}
                try dest.commit(["id":id,"name":name,"ext":"json","raw":raw])
                reply(id,nil);return
            case "chrome":
                titleLabel.stringValue = request["title"] as? String ?? "Lumo"
                titleLabel.toolTip = titleLabel.stringValue
                let pct = request["zoom"] as? Int ?? 100
                scale = Double(pct)/100
                zoomLabel.title = "\(pct)%"
                for k in ["minus","zoom","plus"] { flags[k]?.isEnabled = request["reader"] as? Bool == true }
            case "recognize":
                guard let mode=request["mode"] as? String,!quitting else{reply(nil,"识别不可用。");return}
                let current=vaultSession
                Task { @MainActor in
                    guard current==vaultSession,!quitting,!dictation.active else{reply(nil,"请先结束当前麦克风输入。");return}
                    if mode=="speech"{voice.stop()}
                    do{
                        let active=vaults.active
                        var mailbox=active,token:String?
                        var source:AnswerImport.Source?
                        var mode=mode
                        if mode=="phone"{
                            guard window.attachedSheet==nil else{throw RecognitionRequest.Failure("请先关闭当前弹窗。")}
                            guard let selected=await AnswerImport.choose(in:window),current==vaultSession,!quitting else{reply("",nil);return}
                            switch selected{
                            case .sync:break
                            case .file:mode="scan"
                            default:source=selected;mode="device"
                            }
                        }
                        if mode=="phone"{
                            guard window.attachedSheet==nil else{throw RecognitionRequest.Failure("请先关闭当前弹窗。")}
                            let entries=vaults.summary["entries"] as? [[String:String]] ?? []
                            guard let choice=try await pocket.photoMailbox(in:window,vault:active,entries:entries) else{reply("",nil);return}
                            mailbox=choice.vault;token=choice.token
                            guard current==vaultSession,!quitting,pocket.answerToken(for:mailbox)==token else{throw LibraryError.changed}
                        }
                        let text=try await recognition.handle(mode,in:window,source:source,token:token,label:mailbox==active ? request["label"] as? String:"书面题",valid:{[weak self] in
                            self?.vaultSession==current && self?.quitting==false && (mode != "phone" || self?.pocket.answerToken(for:mailbox)==token)
                        })
                        reply(text,nil)
                    }catch{reply(nil,error.localizedDescription)}
                }
                return
            case "micStart":
                #if CHECK
                if ProcessInfo.processInfo.environment["LUMA_VOICE_LAYOUT"]=="1"{reply(true,nil);return}
                #else
                #endif
                let continuous=request["continuous"] as? Bool == true
                let requestedSession=vaultSession
                Task { @MainActor in
                    guard !quitting,NSApp.isActive,requestedSession==vaultSession else{reply(false,nil);return}
                    do{try await dictation.start(continuous:continuous,hints:request["hints"] as? [String] ?? []);reply(dictation.active,nil)}
                    catch let error as InputPermission {reply(nil,error.localizedDescription);inputFeedback(error)}
                    catch let error as InputRetry {reply(nil,error.localizedDescription);inputFeedback(error)}
                    catch {reply(nil,error.localizedDescription)}
                }
                return
            case "micStop":
                if request["finish"] as? Bool == true {
                    Task { @MainActor in reply(await dictation.finish(),nil) }
                }else{reply(dictation.stop(),nil)}
                return
            case "stop": voice.stop()
            case "speak":
                #if !CHECK
                guard speechStatus()["enabled"] as? Bool==true else{reply(nil,"请在设置中选择可用的语音。");return}
                #endif
                try voice.speak(request)
            case "finish": NSSound(named:"Pop")?.play()
            case "sourceIndex":
                guard vaults.personal else{reply(["files":[],"warnings":[]],nil);return}
                Task { @MainActor in
                    let index = await sourceCatalog.scan()
                    reply(["files":index.files, "warnings":index.warnings],nil)
                }
                return
            case "sourceReveal":
                guard vaults.personal else{throw LibraryError.unknown}
                guard let id = request["id"] as? String else { throw LibraryError.unknown }
                Task { @MainActor in
                    guard let url = await sourceCatalog.resolve(id) else {
                        reply(nil,"文件可能已移动。请刷新目录后再试。")
                        return
                    }
                    NSWorkspace.shared.activateFileViewerSelecting([url])
                    reply(true,nil)
                }
                return
            case "studentSync": studentSync()
            case "library": NSWorkspace.shared.open(library.root)
            default: throw LibraryError.unknown
            }
            reply(true,nil)
        } catch { reply(nil,error.localizedDescription) }
    }
    func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping (WKNavigationActionPolicy)->Void) {
        decisionHandler(action.request.url?.standardizedFileURL == entry.standardizedFileURL ? .allow : .cancel)
    }
    func webView(_ webView:WKWebView,didStartProvisionalNavigation navigation:WKNavigation!) {labPane.stop();quickGlass.hide();navGlass.hide();penGlass.hide()}
    func webView(_ webView:WKWebView,didFinish navigation:WKNavigation!) {
        if let vaults {pocket.sessionID=vaultSession;pocket.bind(webView,vault:vaults.active,root:library.root)}
        #if CHECK
        verify(webView, library: library)
        #elseif RELEASE_CHECK
        verifyRelease(webView, root: library.root)
        #endif
    }
    func webViewWebContentProcessDidTerminate(_ webView:WKWebView) {
        labPane.stop();quickGlass.hide();navGlass.hide();penGlass.hide()
        dictation.stop()
        voice.resetLibrary()
        packReady=false;incoming=nil
        webView.loadFileURL(entry,allowingReadAccessTo:entry.deletingLastPathComponent())
    }
    func windowDidEnterFullScreen(_ notification:Notification) { UserDefaults.standard.set(true,forKey:"fullscreen") }
    func windowDidExitFullScreen(_ notification:Notification) { if !quitting { UserDefaults.standard.set(false,forKey:"fullscreen") } }
    func applicationDidResignActive(_ notification:Notification) {
        quickGlass.hide();navGlass.hide()
        recognition.cancelRecording()
        dictation.stop()
        send("blur")
        delayedPause = Timer.scheduledTimer(withTimeInterval:5,repeats:false) { [weak self] _ in
            Task { @MainActor in if !NSApp.isActive { self?.send("pause") } }
        }
    }
    func applicationDidBecomeActive(_ notification:Notification) {
        delayedPause?.invalidate(); send("active")
        if let message=inputNotice {inputNotice=nil;send("voiceError",message)}
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication)->Bool { true }
    func applicationShouldTerminate(_ sender:NSApplication) -> NSApplication.TerminateReply {
        guard let web else { return .terminateNow }
        dictation.stop()
        voice.stop()
        quitting=true
        web.callAsyncJavaScript("const warning=window.prepareDraftExit?.() || ''; await window.flush?.();return warning;",arguments:[:],in:nil,in:.page) { result in
            if case .success(let value) = result, let warning=value as? String, !warning.isEmpty {
                let alert=NSAlert()
                alert.messageText="讲义还没有全部保存"
                alert.informativeText=warning
                alert.addButton(withTitle:"返回 Lumo")
                alert.addButton(withTitle:"仍然退出")
                if alert.runModal() == .alertFirstButtonReturn {
                    self.quitting=false
                    self.window.makeKeyAndOrderFront(nil)
                    sender.reply(toApplicationShouldTerminate:false)
                    return
                }
            }
            if case .failure(let err) = result {
                let alert=NSAlert()
                alert.messageText="学习进度可能没有保存"
                alert.informativeText=err.localizedDescription
                alert.addButton(withTitle:"返回 Lumo")
                alert.addButton(withTitle:"仍然退出")
                if alert.runModal() == .alertFirstButtonReturn {
                    self.quitting=false
                    self.window.makeKeyAndOrderFront(nil)
                    sender.reply(toApplicationShouldTerminate:false)
                    return
                }
            }
            sender.reply(toApplicationShouldTerminate:true)
        }
        return .terminateLater
    }
}
@main enum Launcher {
    @MainActor static func main() {
        let app = NSApplication.shared
        let delegate = Luma()
        app.delegate=delegate
        #if CHECK
        app.setActivationPolicy(.accessory)
        #else
        app.setActivationPolicy(.regular)
        #endif
        withExtendedLifetime(delegate) { app.run() }
    }
}
