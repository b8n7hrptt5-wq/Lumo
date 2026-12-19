import Foundation

enum CloudSpeech {
    struct Issue:LocalizedError {
        let errorDescription:String?
        init(_ text:String){errorDescription=text}
    }
    // Stable NSString offsets refer to the unmodified reading text in WebKit.
    static func split(_ text:String)->[(offset:Int,text:String)] {
        var result=[(Int,String)](),chunk="",offset=0
        func flush(){
            if !chunk.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty{result.append((offset,chunk))}
            offset+=chunk.utf16.count;chunk=""
        }
        for c in text {
            if c.isNewline {flush();offset+=String(c).utf16.count;continue}
            chunk.append(c)
            if chunk.utf8.count>=840 || (chunk.utf8.count>=420 && "。？！；，、".contains(c)){flush()}
        }
        flush()
        return result
    }
    static func request(_ text:String,speaker:String,key:String)throws->URLRequest {
        guard !text.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty,text.utf8.count<=1024,
              !key.isEmpty,key.utf8.allSatisfy({(33...126).contains($0)}),
              !speaker.isEmpty,speaker.utf8.allSatisfy({(33...126).contains($0)})
        else{throw Issue("无法合成这段文字，请检查密钥、音色或段落长度。")}
        var r=URLRequest(url:URL(string:"https://openspeech.bytedance.com/api/v3/tts/unidirectional/sse")!)
        r.httpMethod="POST";r.timeoutInterval=30
        r.setValue("application/json",forHTTPHeaderField:"Content-Type")
        r.setValue("text/event-stream",forHTTPHeaderField:"Accept")
        r.setValue(key,forHTTPHeaderField:"X-Api-Key")
        r.setValue("seed-tts-2.0",forHTTPHeaderField:"X-Api-Resource-Id")
        let nonce=UUID().uuidString
        r.setValue(nonce,forHTTPHeaderField:"X-Api-Request-Id")
        let parameters:[String:Any]=["text":text,"speaker":speaker,"audio_params":["format":"mp3","sample_rate":24000]]
        r.httpBody=try JSONSerialization.data(withJSONObject:["user":["uid":nonce],"req_params":parameters])
        return r
    }
    struct Stream {
        private var buffer=Data()
        private var received=0
        mutating func consume(_ line:String)throws->Data? {
            received+=line.utf8.count
            guard received<=16*1024*1024 else{throw Issue("音频过大，已停止朗读。")}
            guard line.hasPrefix("data:") else{return nil}
            let data=Data(line.dropFirst(5).utf8)
            guard let event=(try? JSONSerialization.jsonObject(with:data)) as? [String:Any],
                  let number=event["code"] as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID(),
                  let code=number as? Int else{throw Issue("豆包语音返回格式异常。")}
            if code==20000000{
                guard !buffer.isEmpty else{throw Issue("没有收到声音。")}
                return buffer
            }
            guard code==0 else{throw Issue("语音未生成（\(code)），请检查密钥、音色权限和余额。")}
            if let base64=event["data"] as? String {
                guard let bytes=Data(base64Encoded:base64) else {throw Issue("收到的音频不完整。")}
                buffer.append(bytes)
            }else if event["data"] != nil && !(event["data"] is NSNull){throw Issue("收到的音频格式异常。")}
            return nil
        }
    }
    #if !CHECK
    // Reuse the transport (and TLS connection when available) between sentences.
    // Credentials stay on individual requests. No prefetch or automatic retry.
    private static let session:URLSession = {
        let cfg=URLSessionConfiguration.ephemeral
        cfg.urlCache=nil;cfg.httpCookieStorage=nil;cfg.urlCredentialStorage=nil;cfg.timeoutIntervalForResource=70
        cfg.httpShouldSetCookies=false
        return URLSession(configuration:cfg,delegate:NoRedirect(),delegateQueue:nil)
    }()
    static func fetch(_ request:URLRequest) async throws ->Data {
        try Task.checkCancellation()
        let (bytes,response)=try await session.bytes(for:request)
        defer{bytes.task.cancel()}
        guard let http=response as? HTTPURLResponse,http.statusCode==200,response.expectedContentLength<=16*1024*1024 else {
            throw Issue("豆包语音不可用，请检查网络、语音密钥和额度。")
        }
        var stream=Stream()
        for try await line in bytes.lines {
            try Task.checkCancellation()
            if let audio=try stream.consume(line){return audio}
        }
        throw Issue("语音传输中断，未自动重试。")
    }
    #endif
}
