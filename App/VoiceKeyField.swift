import AppKit

@MainActor final class VoiceKeyField:NSSecureTextField {
    static func installEditingCommands(in menu:NSMenu){
        for (label,selector,key) in [("剪切","cut:","x"),("拷贝","copy:","c"),("粘贴","paste:","v"),("全选","selectAll:","a")] {
            menu.addItem(withTitle:label,action:Selector(selector),keyEquivalent:key)
        }
    }

    @discardableResult func addPasteButton(to form:NSView)->NSButton{
        let button=NSButton(title:"粘贴",target:self,action:#selector(pasteKey(_:)))
        button.setAccessibilityLabel("粘贴 API 密钥")
        button.toolTip="替换密钥框中的内容"
        let rect=frame
        frame.size.width=rect.width-70
        button.frame=NSRect(x:rect.maxX-64,y:rect.minY-1,width:64,height:28)
        form.addSubview(button)
        return button
    }

    #if KEY_FIELD_TEST
    let testBoard=NSPasteboard.withUniqueName()
    #endif

    @objc private func pasteKey(_ sender:NSButton){
        // Access the clipboard only in direct response to a click.
        #if KEY_FIELD_TEST
        let board=testBoard
        #else
        let board=NSPasteboard.general
        #endif
        guard let raw=board.string(forType:.string) else{NSSound.beep();return}
        let value=raw.trimmingCharacters(in:.whitespacesAndNewlines)
        guard !value.isEmpty else{NSSound.beep();return}
        window?.makeFirstResponder(self)
        if let editor=currentEditor() as? NSTextView {
            editor.insertText(value,replacementRange:NSRange(location:0,length:editor.string.utf16.count))
        }else{stringValue=value}
    }
}
