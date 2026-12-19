import Foundation

enum InterfaceLanguage {
    static let choices = [("zh-Hans","简体中文"),("zh-Hant","繁體中文"),("en","English"),("ja","日本語")]
    static let tables: [String:[String:String]] = Dictionary(uniqueKeysWithValues:choices.map { code,_ in
        let file=Bundle.main.resourceURL!.appendingPathComponent(code+".lproj/Localizable.strings")
        let data=(try? Data(contentsOf:file)) ?? Data()
        let table=(try? PropertyListSerialization.propertyList(from:data,format:nil)) as? [String:String]
        return (code,table ?? [:])
    })
    static var code:String {
        let id=UserDefaults.standard.string(forKey:"interfaceLanguage")
        return choices.first{$0.0==id}?.0 ?? "zh-Hans"
    }
    static func text(_ label:String)->String{tables[code]?[label] ?? label}
    static var bootstrap:String{
        let data=(try? JSONSerialization.data(withJSONObject:tables)) ?? Data()
        return "window.lumaInitialLanguage='"+code+"';window.lumaWords="+String(decoding:data,as:UTF8.self)+";"
    }
}
