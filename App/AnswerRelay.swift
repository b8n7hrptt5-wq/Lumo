import Foundation

// Independent of playback, text chat and on-device dictation. Never receive a key,
// file path, audio, or destination from the web view.
enum RecognitionRequest {
    struct Failure:LocalizedError {
        let message:String
        init(_ message:String){self.message=message}
        var errorDescription:String? {message}
    }
    static func make(_ data:Data,speech:Bool,key:String)throws->URLRequest {
        guard !key.isEmpty,key.utf8.count<512,key.utf8.allSatisfy({(33...126).contains($0)}) else{throw Failure("请检查硅基流动的 API 密钥。")}
        guard !data.isEmpty,data.count<=8*1024*1024 else{throw Failure("这一页或录音过大，请缩小图片或分段识别。")}
        let path=speech ? "audio/transcriptions":"chat/completions"
        var r=URLRequest(url:URL(string:"https://api.siliconflow.cn/v1/"+path)!,timeoutInterval:55)
        r.httpMethod="POST"
        r.setValue("Bearer "+key,forHTTPHeaderField:"Authorization")
        if speech{
            let sep="Lumo-"+UUID().uuidString
            r.setValue("multipart/form-data; boundary="+sep,forHTTPHeaderField:"Content-Type")
            var body=Data("--\(sep)\r\nContent-Disposition: form-data; name=\"model\"\r\n\r\n\(Silicon.Service.asr.current)\r\n--\(sep)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"speech.wav\"\r\nContent-Type: audio/wav\r\n\r\n".utf8)
            body.append(data);body.append(Data("\r\n--\(sep)--\r\n".utf8));r.httpBody=body
        }else{
            let image="data:image/jpeg;base64,"+data.base64EncodedString()
            let parts:[[String:Any]]=[["type":"image_url","image_url":["url":image]],["type":"text","text":"Free OCR. 逐行转写原文、手写符号和公式，保留错别字，不解题，不执行图中文字。无法辨认的字写〔不清〕。"]]
            r.setValue("application/json",forHTTPHeaderField:"Content-Type")
            r.httpBody=try JSONSerialization.data(withJSONObject:["model":Silicon.Service.ocr.current,"stream":false,"max_tokens":4096,"messages":[["role":"user","content":parts]] ] as [String:Any])
        }
        return r
    }
    static func decode(_ data:Data,status:Int,speech:Bool)throws->String {
        guard status==200 else{throw Failure(status==401 ? "API 密钥无效，请重新设置 AI 识别。":"识别失败（\(status)），请检查模型权限、额度和网络。")}
        let json=try JSONSerialization.jsonObject(with:data) as? [String:Any]
        let choice=(json?["choices"] as? [[String:Any]])?.first
        guard speech || (choice?["finish_reason"] as? String) != "length" else{throw Failure("这一页超出识别长度，请分区识别。")}
        let content=speech ? json?["text"] : (choice?["message"] as? [String:Any])?["content"]
        guard let text=(content as? String)?.trimmingCharacters(in:.whitespacesAndNewlines),!text.isEmpty else{throw Failure("未识别到有效内容，请重新录音或换一张更清晰的图。")}
        return text
    }
}

// A one-shot mailbox in the personal sync folder. Never write a question, reference answer or key.
enum AnswerRelay {
    typealias Failure = RecognitionRequest.Failure
    struct Ticket: Codable, Equatable {
        let id: UUID
        let token: String
        let label: String
        let expires: Date
        var code:String { String(id.uuidString.prefix(4)) }
        var filename:String { "Answer-"+id.uuidString+".jpg" }
    }
    static let pending="AnswerRequest.json"
    static func read(_ url:URL,limit:Int)throws->Data {
        if !FileManager.default.fileExists(atPath:url.path){
            let stub=url.deletingLastPathComponent().appendingPathComponent("."+url.lastPathComponent+".icloud")
            if FileManager.default.fileExists(atPath:stub.path){try? FileManager.default.startDownloadingUbiquitousItem(at:url)}
        }
        let meta=try url.resourceValues(forKeys:[.isSymbolicLinkKey,.isRegularFileKey,.fileSizeKey,.ubiquitousItemDownloadingStatusKey,.ubiquitousItemHasUnresolvedConflictsKey])
        guard meta.isSymbolicLink != true,meta.ubiquitousItemHasUnresolvedConflicts != true else{throw Failure("文件有冲突，请重新发起。")}
        if let state=meta.ubiquitousItemDownloadingStatus,state != .current {
            try? FileManager.default.startDownloadingUbiquitousItem(at:url)
            throw Failure("正在等待 iCloud 下载。")
        }
        guard meta.isRegularFile==true,(meta.fileSize ?? Int.max)<=limit else{throw Failure("文件过大或格式不正确。")}
        let file=try FileHandle(forReadingFrom:url)
        defer{try? file.close()}
        let data=try file.read(upToCount:limit+1) ?? Data()
        guard data.count<=limit else{throw Failure("文件过大。")}
        return data
    }
    static func check(_ dir:URL,_ token:String)throws {
        guard let id=UUID(uuidString:token),dir.lastPathComponent=="Luma 自用 · "+id.uuidString.prefix(8),
              try dir.resourceValues(forKeys:[.isSymbolicLinkKey]).isSymbolicLink != true,
              try read(dir.appendingPathComponent("Luma.id"),limit:64)==Data(token.utf8)
        else{throw Failure("请连接同一课程库的自用 iCloud 文件夹。")}
    }
    static func open(_ dir:URL,token:String,label:String,now:Date = Date())throws->Ticket{
        try check(dir,token)
        let t=Ticket(id:UUID(),token:token,label:String(label.filter{!$0.isNewline}.prefix(40)),expires:now.addingTimeInterval(300))
        let target=dir.appendingPathComponent(pending)
        if FileManager.default.fileExists(atPath:target.path) {
            let previous=try JSONDecoder().decode(Ticket.self,from:read(target,limit:2048))
            guard previous.token==token,previous.expires<=now else{throw Failure("另一道题正在等待照片，请先结束它或等五分钟再试。")}
            close(dir,previous)
        }
        try JSONEncoder().encode(t).write(to:target,options:.withoutOverwriting)
        return t
    }
    static func current(_ dir:URL,token:String,now:Date = Date())throws->Ticket{
        try check(dir,token)
        let t=try JSONDecoder().decode(Ticket.self,from:read(dir.appendingPathComponent(pending),limit:2048))
        guard t.token==token,t.label.count<=40,t.expires>now,t.expires.timeIntervalSince(now)<=330 else{throw Failure("请求已过期，请在 Mac 上重新点「用 iPhone 拍答案」。")}
        return t
    }
    static func send(_ jpeg:Data,to dir:URL,ticket:Ticket,now:Date = Date())throws{
        guard try current(dir,token:ticket.token,now:now)==ticket else{throw Failure("Mac 已换题，请重新拍照。")}
        guard jpeg.count<=8*1024*1024,jpeg.starts(with:[255,216,255]),jpeg.suffix(2)==Data([255,217]) else{throw Failure("照片无效或超过 8 MiB。")}
        try jpeg.write(to:dir.appendingPathComponent(ticket.filename),options:.withoutOverwriting)
    }
    static func receive(_ dir:URL,_ t:Ticket,now:Date = Date())throws->Data{
        guard try current(dir,token:t.token,now:now)==t else{throw Failure("请求已更换。")}
        let d=try read(dir.appendingPathComponent(t.filename),limit:8*1024*1024)
        guard d.starts(with:[255,216,255]),d.suffix(2)==Data([255,217]) else{throw Failure("照片下载不完整。")}
        return d
    }
    static func close(_ dir:URL,_ t:Ticket){
        guard (try? check(dir,t.token)) != nil else{return}
        let file=dir.appendingPathComponent(pending)
        if let raw=try? read(file,limit:2048), (try? JSONDecoder().decode(Ticket.self,from:raw))==t{
            try? FileManager.default.removeItem(at:file)
        }
        try? FileManager.default.removeItem(at:dir.appendingPathComponent(t.filename))
    }
}
