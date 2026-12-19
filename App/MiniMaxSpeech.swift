import Foundation

enum MiniMaxSpeech {
    struct Issue: LocalizedError {
        let errorDescription:String?
        init(_ text:String){errorDescription=text}
    }
    static var language:String {UserDefaults.standard.string(forKey:"interfaceLanguage") ?? "zh-Hans"}
    static var locale:String {["en":"en-US","ja":"ja-JP","zh-Hant":"zh-TW"][language] ?? "zh-CN"}
    static var boost:String {["en":"English","ja":"Japanese","zh-Hant":"Chinese"][language] ?? "auto"}
    static var sample:String {
        ["en":"Before we calculate, which two facts do we know?",
         "ja":"計算を始める前に、問題の二つの条件を確認しましょう。",
         "zh-Hant":"先別急著算，看看這道題給了哪兩個條件。"][language] ?? "先别急着算，看看这道题给了哪两个条件。"
    }
    static let voices=[
        (name:"讲题老师",id:"Chinese_casual_instructor_nv1"),
        (name:"青涩青年",id:"male-qn-qingse"),
        (name:"精英青年",id:"male-qn-jingying")
    ]
    static let maxBytes=12*1024*1024
    static func request(_ text:String,voice:String,speed:Int,key:String,international:Bool)throws->URLRequest {
        guard !text.isEmpty,text.utf16.count<=2000,(50...200).contains(speed),
              voices.contains(where:{$0.id==voice}),
              !key.isEmpty,key.utf8.count<=512,key.utf8.allSatisfy({(33...126).contains($0)}) else{
            throw Issue("请检查 MiniMax 密钥、音色与朗读内容。")
        }
        let url=international ? "https://api.minimax.io/v1/t2a_v2":"https://api.minimax.cn/v1/t2a_v2"
        var r=URLRequest(url:URL(string:url)!,timeoutInterval:30)
        r.httpMethod="POST"
        r.setValue("Bearer "+key,forHTTPHeaderField:"Authorization")
        r.setValue("application/json",forHTTPHeaderField:"Content-Type")
        let body:[String:Any]=[
            "language_boost":boost,"model":"speech-2.8-turbo","text":text,"stream":false,"output_format":"hex",
            "voice_setting":["voice_id":voice,"speed":Double(speed)/100,"vol":1,"pitch":0] as [String:Any],
            "audio_setting":["format":"mp3","sample_rate":32000,"bitrate":128000,"channel":1] as [String:Any]]
        r.httpBody=try JSONSerialization.data(withJSONObject:body)
        return r
    }
    static func decode(_ bytes:Data,status:Int)throws->Data{
        guard bytes.count<=maxBytes else{throw Issue("语音响应过大，请缩短朗读内容。")}
        let json=(try? JSONSerialization.jsonObject(with:bytes)) as? [String:Any]
        let code=(json?["base_resp"] as? [String:Any])?["status_code"] as? Int
        let invalid=Issue("请检查 MiniMax 密钥和所选站点。")
        if status==401 || status==403 {throw invalid}
        if status==429{throw Issue("MiniMax 请求过于频繁，请稍后再试。")}
        switch code {
        case 1004,2049:throw invalid
        case 1008:throw Issue("MiniMax 余额不足，请查看平台用量。")
        case 1002:throw Issue("MiniMax 请求达到上限，请稍后再试。")
        case 0 where status==200:break
        default:throw Issue("MiniMax 合成失败（错误码 \(code ?? status)），请检查语音权限与额度。")
        }
        guard let payload=json?["data"] as? [String:Any],payload["status"] as? Int==2,
              let hex=payload["audio"] as? String,!hex.isEmpty,hex.utf8.count%2==0
        else{throw Issue("MiniMax 没有返回完整音频。")}
        func nibble(_ b:UInt8)throws->UInt8 {
            switch b {
            case 48...57:return b-48
            case 65...70:return b-55
            case 97...102:return b-87
            default:throw Issue("MiniMax 音频编码异常。")
            }
        }
        var audio=Data(capacity:hex.utf8.count/2)
        var it=hex.utf8.makeIterator()
        while let a=it.next(),let b=it.next(){audio.append(try nibble(a)<<4 | nibble(b))}
        return audio
    }
    #if !CHECK
    private static let session:URLSession={
        let cfg=URLSessionConfiguration.ephemeral
        cfg.httpShouldSetCookies=false;cfg.httpCookieStorage=nil;cfg.urlCache=nil;cfg.urlCredentialStorage=nil
        cfg.timeoutIntervalForResource=50
        return URLSession(configuration:cfg,delegate:NoRedirect(),delegateQueue:nil)
    }()
    static func fetch(_ request:URLRequest)async throws->Data{
        try Task.checkCancellation()
        let (stream,response)=try await session.bytes(for:request)
        defer{stream.task.cancel()}
        guard let res=response as? HTTPURLResponse,res.expectedContentLength<=maxBytes else{throw Issue("语音响应过大或格式异常。")}
        var bytes=Data()
        for try await byte in stream{
            guard bytes.count<maxBytes else{throw Issue("语音响应过大。")}
            bytes.append(byte)
        }
        try Task.checkCancellation()
        return try decode(bytes,status:res.statusCode)
    }
    #endif
}
