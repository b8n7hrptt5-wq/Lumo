import AppKit

@available(macOS 26.0,*)
@MainActor func configureToolGlass(_ glass:NSGlassEffectView) {
    glass.style = .regular
    // Give both palettes the same cool edge on a nearly white page.
    if !NSWorkspace.shared.accessibilityDisplayShouldReduceTransparency {
        glass.tintColor = NSColor(srgbRed:0.35,green:0.60,blue:1,alpha:0.085)
    }
    if #available(macOS 27.0,*) {glass.effectIsInteractive=true}
}

// The WebKit toolbar provides the layout, accessible names and keyboard actions.
// Mirror only visible controls. Ignore clicks from a previous mode or document.
@MainActor final class PenGlass {
    private var glass:NSView?
    private var surface:NSView?
    private var controls=[GlassAction]()
    private var token=""
    private var select:((String,String)->Void)?
    private static let symbols=[
        "pen-read":"text.cursor","pen-pencil":"pencil","pen-mark":"highlighter",
        "pen-laser":"laser.burst","pen-erase":"eraser","pen-undo":"arrow.uturn.backward",
        "pen-redo":"arrow.uturn.forward","pen-clear":"trash"
    ]
    func hide(_ key:String?=nil){
        if let key,key != token{return}
        dismissGlass(glass,animated:key != nil);glass=nil;surface=nil
        controls.removeAll();select=nil;token=""
    }
    private func label(_ title:String,in box:NSRect,center:Bool=false)->NSTextField{
        let v=NSTextField(labelWithString:title)
        v.font = .systemFont(ofSize:13)
        v.alignment=center ? .center:.left
        v.frame=NSRect(x:box.minX,y:box.midY-8.5,width:box.width,height:17)
        return v
    }
    private func accessory(_ button:GlassAction,_ row:[String:Any],selected:Bool)->Bool {
        let id=button.op
        let center=NSPoint(x:button.bounds.midX,y:button.bounds.midY)
        if id.hasPrefix("color-") {
            guard let hex=row["color"] as? String,hex.count==7,hex.first=="#",
                  let rgb=Int(hex.dropFirst(),radix:16) else{return false}
            let color=NSColor(srgbRed:CGFloat(rgb>>16)/255,green:CGFloat((rgb>>8)&255)/255,blue:CGFloat(rgb&255)/255,alpha:1)
            let swatch=NSView(frame:NSRect(x:center.x-9,y:center.y-9,width:18,height:18))
            swatch.wantsLayer=true;swatch.layer?.cornerRadius=9;swatch.layer?.backgroundColor=color.cgColor
            button.addSubview(swatch)
            if selected {
                let ring=NSView(frame:swatch.frame.insetBy(dx:-3,dy:-3))
                ring.wantsLayer=true;ring.layer?.cornerRadius=12;ring.layer?.borderWidth=1.5
                ring.layer?.borderColor=color.cgColor;button.addSubview(ring)
            }
        }else if id.hasPrefix("width-"){
            guard let h=row["weight"] as? CGFloat,(1...18).contains(h) else{return false}
            let nib=NSView(frame:NSRect(x:center.x-9.5,y:center.y-h/2,width:19,height:h))
            nib.wantsLayer=true;nib.layer?.cornerRadius=h/2
            nib.layer?.backgroundColor=(selected ? button.accent:NSColor.labelColor).cgColor
            button.addSubview(nib)
        }else if id.hasPrefix("seconds-") || id=="clear-cancel" || id=="clear-confirm" {
            let caption=id.hasPrefix("seconds-") ? String(id.dropFirst(8))+" 秒":button.actionName
            let text=label(caption,in:button.bounds,center:true)
            if id=="clear-confirm"{text.textColor = .systemRed}
            button.addSubview(text)
        }else{return false}
        button.symbolView.isHidden=true
        return true
    }
    func show(_ data:[String:Any],over reader:NSView,perform:@escaping (String,String)->Void)->Bool {
        guard #available(macOS 26.0,*),let parent=reader.superview,reader.window != nil,
            let key=data["token"] as? String,!key.isEmpty,key.count<64,
            let x=data["x"] as? CGFloat,let y=data["y"] as? CGFloat,
            let w=data["w"] as? CGFloat,let h=data["h"] as? CGFloat,
            x>=0,y>=0,(130...1060).contains(w),(38...190).contains(h),
            x+w<=reader.bounds.width+1,y+h<=reader.bounds.height+1,
            let items=data["items"] as? [[String:Any]],(3...28).contains(items.count) else{return false}
        let frame=reader.convert(NSRect(x:x,y:reader.isFlipped ? y:reader.bounds.height-y-h,width:w,height:h),to:parent)
        let fresh=glass==nil
        if fresh {
            let sheet=ToolGlass(frame:frame)
            sheet.identifier=NSUserInterfaceItemIdentifier("pen")
            configureToolGlass(sheet)
            let body=NSView(frame:sheet.bounds)
            sheet.contentView=body
            sheet.setAccessibilityElement(false);sheet.setAccessibilityChildren([])
            glass=sheet;surface=body
        }
        guard let glass=glass as? NSGlassEffectView,let surface else{return false}
        glass.frame=frame;surface.frame=glass.bounds;glass.cornerRadius=min(h/2,24)
        let rebuild=token != key || surface.subviews.count != items.count
        if rebuild {surface.subviews=[];controls=[]}
        token=key;select=perform
        for (i,row) in items.enumerated(){
            guard let id=row["id"] as? String,let title=row["title"] as? String,title.count<=100,
                  let left=row["x"] as? CGFloat,let top=row["y"] as? CGFloat,
                  let width=row["w"] as? CGFloat,let height=row["h"] as? CGFloat,
                  left>=0,top>=0,width>0,height>0,left+width<=w+1,top+height<=h+1 else{return false}
            let box=NSRect(x:left,y:h-top-height,width:width,height:height)
            if id=="divider" {
                if rebuild{
                    let rule=NSBox(frame:box);rule.boxType = .separator;surface.addSubview(rule)
                }else{surface.subviews[i].frame=box}
                continue
            }
            if id=="prompt" {
                if rebuild{surface.addSubview(label(title,in:box))}
                else{surface.subviews[i].frame=NSRect(x:left,y:box.midY-8.5,width:width,height:17)}
                continue
            }
            let button:GlassAction
            if rebuild {
                let symbol=Self.symbols[id]
                button=GlassAction(title:title,symbol:symbol ?? "circle",op:id)
                button.frame=box;button.layer?.cornerRadius=height/2
                button.accent=GlassAction.tint(data["accent"])
                button.target=self;button.action=#selector(choose(_:))
                let selected=row["selected"] as? Bool==true
                if symbol==nil {
                    guard accessory(button,row,selected:selected) else{return false}
                }else if button.symbolView.image==nil {
                    button.symbolView.image=NSImage(systemSymbolName:"scope",accessibilityDescription:nil)
                }
                button.selectedTool=selected && !id.hasPrefix("color-")
                controls.append(button);surface.addSubview(button)
            }else{
                guard let old=surface.subviews[i] as? GlassAction,old.op==id else{return false}
                button=old;button.frame=box
            }
            button.isEnabled=row["disabled"] as? Bool != true
            button.alphaValue=button.isEnabled ? 1:0.34
            button.keyboardFocus=row["focus"] as? Bool==true
        }
        if fresh{
            parent.addSubview(glass,positioned:.above,relativeTo:reader)
            presentGlass(glass, x: -13, y: -3)
        }
        return true
    }
    @objc private func choose(_ sender:GlassAction){
        if controls.contains(sender),sender.isEnabled{select?(token,sender.op)}
    }
    #if CHECK
    func probe(_ pick:String)->[String:Any]{
        guard let glass,let surface else{return ["shown":false]}
        glass.layoutSubtreeIfNeeded()
        var native=false
        if #available(macOS 26.0,*){native=glass is NSGlassEffectView}
        let hit=controls.allSatisfy{ b in
            surface.bounds.contains(b.frame) && b.symbolView.image != nil &&
            b.hitTest(NSPoint(x:b.frame.midX,y:b.frame.midY)) === b
        }
        let info:[String:Any]=["shown":true,"native":native,"hit":hit,"ops":controls.map(\.op),
            "enabled":controls.filter(\.isEnabled).map(\.op)]
        if let b=controls.first(where:{$0.op==pick&&$0.isEnabled}){b.performClick(nil)}
        return info
    }
    #endif
}
