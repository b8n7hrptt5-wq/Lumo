import Foundation

// YunTTS IndexTTS-2.5. Submit only once: the first request may consume points.
enum IndexSpeech {
    struct Issue:LocalizedError {
        let errorDescription:String?
        init(_ message:String){errorDescription=message}
    }
    typealias Transport=(URLRequest,Int) async throws -> (Int,Data)
    static func request(_ route:String,key:String,body:[String:Any])throws->URLRequest{
        guard ["submit","status","cancel"].contains(route),!key.isEmpty,key.utf8.count<=512,
              key.utf8.allSatisfy({(33...126).contains($0)}) else{throw Issue("请检查云声配音 API 密钥。")}
        let url=URL(string:"https://www.yuntts.com/api/v1/indextts25/"+route)!
        var r=URLRequest(url:url,timeoutInterval:18)
        r.httpMethod="POST"
        r.setValue("Bearer "+key,forHTTPHeaderField:"Authorization")
        r.setValue("application/json",forHTTPHeaderField:"Content-Type")
        r.httpBody=try JSONSerialization.data(withJSONObject:body)
        return r
    }
    // YunTTS counts each Han character twice, including extension blocks.
    static func units(_ text:String)->Int{
        let han=try! NSRegularExpression(pattern:#"\p{Han}"#)
        return text.unicodeScalars.count+han.numberOfMatches(in:text,range:NSRange(text.startIndex...,in:text))
    }
    static func submit(_ text:String,voice:String,speed:Int,teacher:Bool,key:String)throws->URLRequest {
        guard !text.isEmpty,text.count<=2000,(50...200).contains(speed),
              voice.range(of:"^[a-zA-Z0-9_-]{1,128}$",options:.regularExpression) != nil
        else{throw Issue("请检查文字长度、男声音色 ID 和语速。")}
        var body:[String:Any]=["text":text,"voice_id":voice,"voice_source":"preset",
            "language":"ZH","speed":Double(speed)/100,"emotion_mode":teacher ? "text":"off"]
        if teacher{
            body["emotion_description"]="老师面对学生直接讲题，清晰利落，语气自然，停顿短，重读关键条件。"
            body["emotion_strength"]=0.35
        }
        return try request("submit",key:key,body:body)
    }
    private static func data(_ response:(Int,Data))throws->[String:Any] {
        let object=(try? JSONSerialization.jsonObject(with:response.1)) as? [String:Any]
        switch response.0==200 ? (object?["code"] as? Int ?? 0):response.0 {
        case 200:
            if let result=object?["data"] as? [String:Any]{return result}
        case 401: throw Issue("云声配音密钥无效，请重新填写。")
        case 402: throw Issue("云声配音积分不足。")
        case 403: throw Issue("请检查云声配音会员权限。")
        case 429: throw Issue("云声配音任务较多，请稍后再试。")
        case 400: throw Issue("合成请求未通过，请核对 IndexTTS 2.5 系统音色 ID。")
        default:break
        }
        throw Issue("云声配音返回异常，请先查看平台任务记录。")
    }
    static func fetch(_ submit:URLRequest,key:String,send:Transport,
                      wait:() async throws->Void)async throws->Data {
        try Task.checkCancellation()
        let job=try data(await send(submit,128*1024))
        guard let id=job["task_id"] as? String,!id.isEmpty,id.count<=256 else{throw Issue("未收到任务编号，请先查看云声配音记录。")}
        let status=try request("status",key:key,body:["task_id":id])
        for _ in 0..<30 {
            try await wait()
            try Task.checkCancellation()
            let info=try data(await send(status,128*1024))
            guard info["task_id"] as? String==id else{throw Issue("语音任务编号不一致。")}
            switch info["status"] as? String {
            case "pending","running","queued":continue
            case "completed":
                guard let raw=info["audio_url"] as? String,let url=URL(string:raw),
                      url.scheme=="https",let host=url.host?.lowercased(),
                      url.user==nil,url.password==nil,url.port==nil || url.port==443,
                      host=="yuntts.com" || host.hasSuffix(".yuntts.com") ||
                      (host.hasSuffix(".aliyuncs.com") && host.contains(".oss-"))
                else{throw Issue("音频下载地址无法确认，请在云声配音查看任务。")}
                // Never forward the API key to the object store.
                try Task.checkCancellation()
                let (code,audio)=try await send(URLRequest(url:url,timeoutInterval:30),16*1024*1024)
                guard code==200,!audio.isEmpty else{throw Issue("云端已合成，音频下载失败。")}
                return audio
            case "cancelled","failed","refunded":throw Issue("本次合成未完成，请在云声配音查看任务。")
            default:throw Issue("云声配音的任务状态无法识别。")
            }
        }
        throw Issue("合成等待超时，云端任务可能仍在运行，未重复提交。")
    }
    #if !CHECK
    private static let session:URLSession = {
        let cfg=URLSessionConfiguration.ephemeral
        cfg.urlCache=nil;cfg.httpCookieStorage=nil;cfg.urlCredentialStorage=nil
        cfg.httpShouldSetCookies=false;cfg.timeoutIntervalForResource=45
        return URLSession(configuration:cfg,delegate:NoRedirect(),delegateQueue:nil)
    }()
    private static func transport(_ request:URLRequest,_ limit:Int)async throws->(Int,Data) {
        let (stream,response)=try await session.bytes(for:request)
        defer{stream.task.cancel()}
        guard let res=response as? HTTPURLResponse,res.expectedContentLength<=limit else{throw Issue("语音响应过大。")}
        var bytes=Data()
        for try await b in stream {
            guard bytes.count<limit else{throw Issue("语音响应过大。")}
            bytes.append(b)
        }
        return (res.statusCode,bytes)
    }
    static func run(_ submit:URLRequest,key:String)async throws->Data{
        var pending:String?
        do {
            return try await fetch(submit,key:key,send:{r,n in
                let response=try await transport(r,n)
                if r.url?.lastPathComponent=="submit" {pending=try data(response)["task_id"] as? String}
                if r.url?.lastPathComponent=="status",let info=try? data(response),info["status"] as? String=="completed"{pending=nil}
                return response
            },wait:{try await Task.sleep(nanoseconds:3_000_000_000)})
        } catch {
            if Task.isCancelled,let id=pending,id.count<=256,let cancel=try? request("cancel",key:key,body:["task_id":id]){
                Task.detached{_ = try? await transport(cancel,128*1024)}
            }
            throw error
        }
    }
    #endif
}
