import AppKit

// The dialog in WebKit owns keyboard navigation, accessible names and actions.
// Mirror only the visible rows, with the same coordinates and no second focus chain.
@MainActor final class NavGlass {
    private var glass:NSView?
    private var buttons=[GlassAction]()
    private var token=""
    private var select:((String,String)->Void)?
    private static let symbols=[
        "vaults":"square.stack.3d.up","lumaHome":"face.smiling","books":"books.vertical",
        "review":"arrow.counterclockwise","exam":"doc.text",
        "history":"chart.bar",
        "stars":"star","library":"folder","settings":"gearshape"
    ]
    func hide(_ key:String?=nil){
        if let key,key != token{return}
        dismissGlass(glass,animated:key != nil)
        glass=nil;buttons.removeAll();select=nil;token=""
    }
    func show(_ data:[String:Any],over reader:NSView,perform:@escaping (String,String)->Void)->Bool{
        guard #available(macOS 26.0,*),let parent=reader.superview,reader.window != nil,
              let key=data["token"] as? String,!key.isEmpty,key.count<64,
              let x=data["x"] as? CGFloat,let y=data["y"] as? CGFloat,
              let w=data["w"] as? CGFloat,let h=data["h"] as? CGFloat,
              (200...330).contains(w),(250...620).contains(h),x>=0,y>=0,
              x+w<=reader.bounds.width+1,y+h<=reader.bounds.height+1,
              let rows=data["rows"] as? [[String:Any]],(8...11).contains(rows.count)
              else{return false}
        let frame=reader.convert(NSRect(x:x,y:reader.isFlipped ? y:reader.bounds.height-y-h,width:w,height:h),to:parent)
        let selected=data["focus"] as? String
        if let glass,token==key,glass.frame==frame,buttons.map(\.op)==rows.compactMap({$0["op"] as? String}){
            for button in buttons {button.keyboardFocus=button.op==selected}
            return true
        }
        hide()
        let sheet=ToolGlass(frame:frame)
        sheet.identifier=NSUserInterfaceItemIdentifier("nav")
        sheet.style = .regular;sheet.cornerRadius=21
        let surface=NSView(frame:sheet.bounds)
        sheet.contentView=surface
        sheet.setAccessibilityElement(false);sheet.setAccessibilityChildren([])
        var last:CGFloat=0
        for row in rows {
            guard let op=row["op"] as? String,let symbol=Self.symbols[op],
                let name=row["name"] as? String,!name.isEmpty,name.count<=250,
                let top=row["top"] as? CGFloat,let height=row["height"] as? CGFloat,
                top>=last,(28...58).contains(height),top+height<=h else{return false}
            if last>0 && top-last>6{
                let rule=NSBox(frame:NSRect(x:17,y:h-round((last+top)/2),width:w-34,height:1))
                rule.boxType = .separator;surface.addSubview(rule)
            }
            let button=GlassAction(title:name,symbol:symbol,op:op)
            button.frame=NSRect(x:8,y:h-top-height,width:w-16,height:height)
            button.navigationRow(name,detail:op=="vaults" ? "切换课程库　⌘K":"")
            button.accent=GlassAction.tint(data["accent"])
            button.keyboardFocus=op==selected
            button.target=self;button.action=#selector(choose(_:))
            surface.addSubview(button);buttons.append(button)
            last=top+height
        }
        glass=sheet;token=key;select=perform
        parent.addSubview(sheet,positioned:.above,relativeTo:reader)
        presentGlass(sheet, x: -7, y: 7)
        return true
    }
    @objc private func choose(_ sender:GlassAction){
        if buttons.contains(sender){select?(token,sender.op)}
    }
    #if CHECK
    func probe(_ pick:String)->[String:Any]{
        guard let glass else{return ["shown":false]}
        glass.layoutSubtreeIfNeeded()
        let hit=buttons.allSatisfy{ button in
            let box=button.convert(button.bounds,to:glass)
            return button.symbolView.image != nil && glass.bounds.contains(box) &&
                glass.hitTest(NSPoint(x:glass.frame.minX+box.midX,y:glass.frame.minY+box.midY)) === button
        }
        var native=false
        if #available(macOS 26.0,*){native=glass is NSGlassEffectView}
        let result:[String:Any]=["shown":true,"native":native,"hit":hit,"ops":buttons.map(\.op),
            "focused":buttons.first(where:{$0.keyboardFocus})?.op ?? ""]
        if let action=buttons.first(where:{$0.op==pick}){action.performClick(nil)}
        return result
    }
    #endif
}
