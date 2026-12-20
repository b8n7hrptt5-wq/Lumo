import AppKit
import PDFKit

/// A temporary responder for one answer. Only AppKit's service pasteboard is read.
@MainActor final class AnswerImport:NSButton,@preconcurrency NSServicesMenuRequestor {
    enum Source {case photo(Data),scan(PDFDocument),sync,file}
    var receive:((Source)->Void)?
    override var acceptsFirstResponder: Bool {true}
    override func validRequestor(forSendType sendType:NSPasteboard.PasteboardType?,returnType:NSPasteboard.PasteboardType?)->Any?{
        if sendType==nil,let type=returnType,receive != nil,
           type == .pdf || NSImage.imageTypes.contains(type.rawValue){return self}
        return super.validRequestor(forSendType:sendType,returnType:returnType)
    }
    func readSelection(from board:NSPasteboard)->Bool{
        guard let receive else{return false}
        if let pdf=board.data(forType:.pdf),pdf.count<=64*1024*1024,
           let doc=PDFDocument(data:pdf),!doc.isLocked,(1...20).contains(doc.pageCount){
            receive(.scan(doc));return true
        }
        if board.types?.contains(.pdf)==true{
            title="扫描件请控制在 20 页、64 MB 内，点此重试";return false
        }
        guard let type=board.availableType(from:[.png,.tiff]+NSImage.imageTypes.map{NSPasteboard.PasteboardType($0)}),
              let bytes=board.data(forType:type),bytes.count<=64*1024*1024,
              let src=CGImageSourceCreateWithData(bytes as CFData,nil),
              let image=CGImageSourceCreateThumbnailAtIndex(src,0,[kCGImageSourceCreateThumbnailFromImageAlways:true,kCGImageSourceCreateThumbnailWithTransform:true,kCGImageSourceThumbnailMaxPixelSize:2048] as CFDictionary),
              let photo=NSBitmapImageRep(cgImage:image).representation(using:.jpeg,properties:[.compressionFactor:0.93])
        else{title="无法读取图片，点击重试";return false}
        receive(.photo(photo));return true
    }
    @objc private func file(){receive?(.file)}
    @objc private func sync(){receive?(.sync)}
    @objc private func devices(){
        guard let w=window,receive != nil,w.makeFirstResponder(self) else{return}
        let menu=NSMenu()
        menu.addItem(withTitle:"选择本机照片或 PDF…",action:#selector(file),keyEquivalent:"").target=self
        menu.addItem(withTitle:"通过 Lumo 自用同步接收照片…",action:#selector(sync),keyEquivalent:"").target=self
        guard let event=NSEvent.mouseEvent(with:.rightMouseDown,location:convert(NSPoint(x:10,y:0),to:nil),
              modifierFlags:[],timestamp:ProcessInfo.processInfo.systemUptime,windowNumber:w.windowNumber,
              context:nil,eventNumber:0,clickCount:1,pressure:1) else{return}
        NSMenu.popUpContextMenu(menu,with:event,for:self)
    }
    static func choose(in parent:NSWindow)async -> Source?{
        let a=NSAlert(),button=AnswerImport(frame:NSRect(x:0,y:0,width:334,height:36))
        a.messageText="从 iPhone 插入答案"
        a.informativeText="在系统菜单里选「拍照」或「扫描文稿」，无需打开手机上的 Lumo。没有看到设备时，请检查两端的 Apple 账户、Wi-Fi 和蓝牙。"
        a.icon=NSImage(systemSymbolName:"iphone.gen3.radiowaves.left.and.right",accessibilityDescription:nil)
        button.title="选择设备或文件…";button.bezelStyle = .rounded
        button.target=button;button.action = #selector(devices)
        a.accessoryView=button
        a.addButton(withTitle:"取消").keyEquivalent="\u{1b}"
        var result:Source?
        button.receive={ [weak parent,weak button] value in
            guard let sheet=button?.window,let parent,sheet.sheetParent===parent else{return}
            button?.receive=nil;result=value
            DispatchQueue.main.async{if sheet.sheetParent===parent{parent.endSheet(sheet,returnCode:.OK)}}
        }
        DispatchQueue.main.asyncAfter(deadline:.now()+0.36){[weak button] in
            if button?.window?.isVisible==true{button?.devices()}
        }
        let action=await a.beginSheetModal(for:parent)
        button.receive=nil
        return action == .OK ? result:nil
    }
}
