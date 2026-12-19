import AppKit

// The reading view stays in place. The bar is a sibling of WebKit, so the
// system can sample the page beneath it and respect accessibility preferences.
@MainActor final class QuickGlass {
    private var sheet:NSView?
    private var surface:NSView?
    private var actions=[GlassAction]()
    private var token=""
    private var help=""
    private var selection:((String,String)->Void)?
    private let caption=NSTextField(labelWithString:"")
    private let setup=NSButton(title:"",target:nil,action:nil)
    func hide(_ key:String?=nil){
        if let key,key != token {return}
        dismissGlass(sheet,animated:key != nil)
        sheet=nil;surface=nil;selection=nil;actions.removeAll();token="";help=""
    }
    func show(_ data:[String:Any],over reader:NSView,perform:@escaping (String,String)->Void)->Bool {
        guard #available(macOS 26.0,*),let parent=reader.superview,reader.window != nil,
            let key=data["token"] as? String,!key.isEmpty,key.count<64,
            let x=data["x"] as? CGFloat,let y=data["y"] as? CGFloat,
            let w=data["w"] as? CGFloat,let h=data["h"] as? CGFloat,
            x.isFinite,y.isFinite,w.isFinite,h.isFinite,(190...350).contains(w),(50...136).contains(h),
            x>=0,y>=0,x+w<=reader.bounds.width+1,y+h<=reader.bounds.height+1 else {return false}
        let frame=reader.convert(NSRect(x:x,y:reader.isFlipped ? y : reader.bounds.height-y-h,width:w,height:h),to:parent)
        let fresh=sheet==nil || token != key
        if fresh {
            hide()
            let glass=ToolGlass(frame:frame)
            glass.identifier=NSUserInterfaceItemIdentifier("quick")
            configureToolGlass(glass)
            glass.cornerRadius=21
            let body=NSView(frame:glass.bounds)
            glass.contentView=body
            sheet=glass;surface=body;token=key;selection=perform
            // The same controls are exposed by the underlying HTML toolbar
            // for keyboard handling. Do not announce each control twice.
            glass.setAccessibilityElement(false)
            glass.setAccessibilityChildren([])
            let commands=[("voice","语音提问","mic"),("type","打字提问","keyboard"),
                          ("explain","讲整页","book"),("read","朗读原文","speaker.wave.2")]
            for (op,title,symbol) in commands {
                let button=GlassAction(title:title,symbol:symbol,op:op)
                button.target=self;button.action=#selector(pick(_:))
                body.addSubview(button);actions.append(button)
            }
            caption.font = .systemFont(ofSize:12.5)
            caption.textColor = .secondaryLabelColor
            caption.lineBreakMode = .byTruncatingTail
            setup.isBordered=false;setup.bezelStyle = .accessoryBarAction
            setup.font = .systemFont(ofSize:13,weight:.medium)
            setup.contentTintColor = GlassAction.tint(data["link"])
            setup.refusesFirstResponder=true;setup.target=self;setup.action=#selector(configure)
            body.addSubview(caption);body.addSubview(setup)
            parent.addSubview(glass,positioned:.above,relativeTo:reader)
            let dx = ((data["ox"] as? CGFloat ?? w/2) - w/2) * 0.14
            let dy = (h/2 - (data["oy"] as? CGFloat ?? h/2)) * 0.2
            presentGlass(glass, x: dx, y: dy)
        }
        guard let sheet,let surface else{return false}
        sheet.frame=frame;surface.frame=sheet.bounds
        (sheet as? NSGlassEffectView)?.cornerRadius=h<=50 ? 25:21
        let selected=data["selected"] as? Int ?? -1
        let read=data["read"] as? String
        let width=(w-10)/4
        for (index,item) in actions.enumerated(){
            item.frame=NSRect(x:5+CGFloat(index)*width,y:h-45,width:width,height:40)
            item.accent=GlassAction.tint(data["accent"])
            item.keyboardFocus=index==selected
            if index==3 {
                item.actionName=read=="pause" ? "暂停朗读":read=="resume" ? "继续朗读":"朗读原文"
                item.symbolView.image=NSImage(systemSymbolName:read=="pause" ? "pause":read=="resume" ? "play":"speaker.wave.2",accessibilityDescription:nil)
            }
        }
        help=data["help"] as? String ?? ""
        caption.isHidden=help.isEmpty;setup.isHidden=help.isEmpty
        if !help.isEmpty {
            caption.stringValue=help=="voiceSet" ? "请先在设置中开启朗读。":"提问和讲解需要先设置文字模型。"
            setup.title=help=="voiceSet" ? "设置语音":"设置模型"
            caption.frame=NSRect(x:16,y:13,width:w-101,height:18)
            setup.frame=NSRect(x:w-78,y:6,width:68,height:32)
        }
        return true
    }
    @objc private func pick(_ sender:GlassAction){selection?(token,sender.op)}
    @objc private func configure(){if !help.isEmpty {selection?(token,"setup")}}
    #if CHECK
    func probe(_ action:String)->[String:Any] {
        guard let sheet,let surface else{return ["shown":false]}
        sheet.layoutSubtreeIfNeeded()
        let boxes=actions.map{$0.convert($0.bounds,to:sheet)}
        let labels=actions.map{$0.symbolView.convert($0.symbolView.bounds,to:sheet).midY}
        let ready=actions.allSatisfy{$0.title.isEmpty && $0.toolTip==$0.actionName && $0.symbolView.image != nil} && boxes.count==4 && boxes.allSatisfy{sheet.bounds.contains($0)}
        var glass=false
        if #available(macOS 26.0,*) { glass=sheet is NSGlassEffectView }
        let hit=actions.allSatisfy { item in
            let p=item.convert(NSPoint(x:item.bounds.midX,y:item.bounds.midY),to:surface)
            return item.hitTest(p) === item
        }
        let delta=(labels.max() ?? 0)-(labels.min() ?? 0)
        let result:[String:Any]=["shown":true,"glass":glass,"ready":ready,"hit":hit,"delta":delta,
             "titles":actions.map(\.actionName),"help":help,"width":sheet.frame.width,"height":sheet.frame.height]
        if let action=actions.first(where:{$0.op==action}){action.performClick(nil)}
        return result
    }
    #endif
}

@MainActor final class GlassAction:NSButton {
    let op:String
    let symbolView=NSImageView()
    private var caption:NSTextField?
    private var subtitle:NSTextField?
    func navigationRow(_ name:String,detail:String){
        let text=NSTextField(labelWithString:name)
        text.font = .systemFont(ofSize:14,weight:detail.isEmpty ? .regular:.medium)
        text.lineBreakMode = .byTruncatingTail
        addSubview(text);caption=text
        if !detail.isEmpty {
            let note=NSTextField(labelWithString:detail)
            note.font = .systemFont(ofSize:11.5)
            note.textColor = .secondaryLabelColor
            addSubview(note);subtitle=note
        }
        layer?.cornerRadius=10
        symbolView.symbolConfiguration = .init(pointSize:14,weight:.regular)
        needsLayout=true
    }
    private var area:NSTrackingArea?
    private var hovering=false
    static func tint(_ value:Any?) -> NSColor {
        guard let hex=value as? String,hex.count==7,hex.first=="#",
              let rgb=Int(hex.dropFirst(),radix:16) else{return .controlAccentColor}
        return NSColor(srgbRed:CGFloat(rgb>>16)/255,green:CGFloat((rgb>>8)&255)/255,blue:CGFloat(rgb&255)/255,alpha:1)
    }
    var accent=NSColor.controlAccentColor {didSet{if accent != oldValue{refresh()}}}
    var selectedTool=false {didSet{if selectedTool != oldValue{refresh()}}}
    var keyboardFocus=false {didSet{if keyboardFocus != oldValue{refresh()}}}
    var actionName:String {
        get{toolTip ?? ""}
        set{toolTip=newValue;setAccessibilityLabel(newValue)}
    }
    init(title:String,symbol:String,op:String){
        self.op=op
        super.init(frame:.zero)
        isBordered=false;refusesFirstResponder=true;focusRingType = .none
        (cell as? NSButtonCell)?.highlightsBy=[]
        self.title="";self.actionName=title
        wantsLayer=true;layer?.cornerRadius=20;layer?.cornerCurve = .continuous
        symbolView.image=NSImage(systemSymbolName:symbol,accessibilityDescription:nil)
        symbolView.symbolConfiguration = .init(pointSize:16,weight:.regular)
        symbolView.contentTintColor = .labelColor
        addSubview(symbolView)
    }
    required init?(coder:NSCoder){fatalError("init(coder:) unavailable")}
    override func hitTest(_ point:NSPoint)->NSView?{super.hitTest(point)==nil ? nil:self}
    override func layout(){
        super.layout()
        if let caption {
            symbolView.frame=NSRect(x:9,y:bounds.midY-11,width:24,height:22)
            let offset:CGFloat=isFlipped ? 1:-1
            caption.frame=NSRect(x:41,y:bounds.midY-9-(subtitle==nil ? 0:8*offset),width:bounds.width-53,height:18)
            subtitle?.frame=NSRect(x:41,y:bounds.midY-8+10*offset,width:bounds.width-53,height:16)
        }else{
            symbolView.frame=NSRect(x:0,y:bounds.midY-11,width:bounds.width,height:22)
        }
    }
    override func updateTrackingAreas(){
        super.updateTrackingAreas()
        if let area{removeTrackingArea(area)}
        let a=NSTrackingArea(rect:.zero,options:[.mouseEnteredAndExited,.activeInKeyWindow,.inVisibleRect],owner:self,userInfo:nil)
        addTrackingArea(a);area=a
    }
    override func mouseEntered(with event:NSEvent){hovering=true;refresh()}
    override func mouseExited(with event:NSEvent){hovering=false;refresh()}
    override func highlight(_ flag:Bool){super.highlight(flag);refresh(flag)}
    private func refresh(_ down:Bool=false){
        symbolView.contentTintColor=hovering || keyboardFocus || down || selectedTool ? accent:.labelColor
        layer?.backgroundColor=accent.withAlphaComponent(down ? 0.22:selectedTool ? 0.16:hovering || keyboardFocus ? 0.10:0).cgColor
        layer?.borderColor=accent.withAlphaComponent(0.8).cgColor
        layer?.borderWidth=keyboardFocus ? 1.5:0
    }
}
