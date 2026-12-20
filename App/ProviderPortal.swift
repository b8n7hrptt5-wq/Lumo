import AppKit

// WebKit supplies a provider ID only. No arbitrary navigation, key or query.
enum ProviderPortal:String,CaseIterable {
    case deepseek,minimaxCN,minimaxGlobal,siliconflow
    var url:URL {
        switch self {
        case .siliconflow:return URL(string:"https://cloud.siliconflow.cn/expensebill")!
        case .deepseek:return URL(string:"https://platform.deepseek.com/top_up")!
        case .minimaxCN:return URL(string:"https://platform.minimax.cn/user-center/payment/balance")!
        case .minimaxGlobal:return URL(string:"https://platform.minimax.io/user-center/payment/balance")!
        }
    }
    @MainActor func open()->Bool {
        #if CHECK
        return true
        #else
        return NSWorkspace.shared.open(url)
        #endif
    }
    @MainActor func link(_ label:String,y:CGFloat)->NSButton {
        let button=NSButton(title:label+" 官网充值 ↗",target:nil,action:nil)
        button.isBordered=false
        button.contentTintColor = .linkColor
        button.font = .systemFont(ofSize:12)
        button.toolTip=url.absoluteString
        button.sizeToFit()
        button.frame.origin=NSPoint(x:0,y:y)
        button.target=button
        button.action=#selector(NSButton.openLumaPortal)
        button.identifier=NSUserInterfaceItemIdentifier(rawValue)
        return button
    }
}
private extension NSButton {
    @objc func openLumaPortal(){
        guard let raw=identifier?.rawValue,ProviderPortal(rawValue:raw)?.open()==true else{NSSound.beep();return}
    }
}
