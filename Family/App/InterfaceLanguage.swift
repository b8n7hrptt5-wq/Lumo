import SwiftUI

enum InterfaceLanguage {
    static let choices = [("zh-Hans","简体中文"),("zh-Hant","繁體中文"),("en","English"),("ja","日本語")]
    static let key = "interfaceLanguage"
    static var code: String {
        let id=UserDefaults.standard.string(forKey:key)
        return choices.first{$0.0 == id}?.0 ?? "zh-Hans"
    }
    static let bundles: [String:Bundle] = Dictionary(uniqueKeysWithValues:choices.compactMap{ option -> (String,Bundle)? in
        guard let url=Bundle.main.url(forResource:option.0,withExtension:"lproj"),let bundle=Bundle(url:url) else{return nil}
        return (option.0,bundle)
    })
}

// Runtime labels only. Course text, answers and personal notes stay verbatim.
func ui(_ key:String,_ numbers:Int...) -> String {
    let format=InterfaceLanguage.bundles[InterfaceLanguage.code]?.localizedString(forKey:key,value:key,table:nil) ?? key
    guard !numbers.isEmpty else{return format}
    return String(format:format,arguments:numbers.map{Int64($0)})
}

struct LanguagePicker:View {
    @AppStorage(InterfaceLanguage.key) private var language="zh-Hans"
    var body:some View{
        Section{
            Picker(selection:$language){
                ForEach(InterfaceLanguage.choices,id:\.0){entry in Text(verbatim:entry.1).tag(entry.0)}
            }label:{Label("界面语言",systemImage:"globe")}
        } footer:{Text("只更改界面语言，讲义和笔记保留原文。")}
    }
}
